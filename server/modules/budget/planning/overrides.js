'use strict';

const { toMinorUnits: cents, fromMinorUnits: money } = require('../../../utils/money');
const { actualCents } = require('../spending/actualSpending');
const { createHash } = require('node:crypto');
const { fingerprintText } = require('../commands/fingerprint');
const { composeCategory: categoryCompositionComposeCategory } = require('../categories/composition');

const max = (a, b) => a > b ? a : b;

const min = (a, b) => a < b ? a : b;

const abs = a => max(a, -a);

function fail(code, message) { throw Object.assign(new Error(message), { code }); }

function publicId(id) { return Number.isSafeInteger(Number(id)) ? Number(id) : id; }

function skipReason(row) {
  if (row.lifecycle !== 'active') return 'inactive_snapshot';
  if (row.override !== null) return 'explicit_month_override';
  if (['manual', 'copied', 'unbudgeted_resolution'].includes(row.starting_kind)) return 'explicit_month_decision';
  if (['set', 'initialize'].includes(row.last_action) && row.last_mode !== 'recurring_propagation') return 'explicit_month_override';
  return null;
}

function change(row, target, facts, future) {
  const base = cents(row.effective_base), funded = cents(row.final_funded), free = cents(row.unallocated);
  const delta = target - base;
  const skipped = future ? skipReason(row) : null;
  const context = { month: row.month, category: facts.category_name };
  const actual = actualCents(row.expenses, delta < 0n && !skipped ? context : null);
  const spent = max(actual, 0n);
  const eligible = max(0n, min(base - spent, funded - spent));
  let reason = skipped;
  if (!reason && delta > free && delta > 0n) reason = 'insufficient_unallocated';
  if (!reason && -delta > eligible && delta < 0n) reason = 'release_blocked';
  const status = skipped ? 'skipped' : reason ? 'blocked' : delta ? 'will_change' : 'unchanged';
  return {
    month: row.month, budget_month_id: publicId(row.month_id), budget_id: publicId(row.budget_id),
    effective_base_before: row.effective_base, effective_base_after: skipped ? row.effective_base : money(target),
    final_funded_before: row.final_funded, final_funded_after: money(skipped ? funded : funded + delta),
    raw_actual: money(actual), unallocated: row.unallocated, delta: money(delta), eligible_release: money(eligible),
    status, required: money(abs(delta)), shortfall: money(status === 'blocked' ? (delta > 0n ? delta-free : -delta-eligible) : 0n),
    ...(future ? { starting_kind: row.starting_kind, fallback_base: row.fallback_base, fallback_source: row.fallback_source,
      effective_actual: money(spent), reason } : { blocked_reason: reason }),
  };
}

function combinedPreview(facts, params) {
  const month = params.p_month, target = cents(params.p_amount);
  if (target < 0n || target >= 10n ** 18n) fail('22023', 'Invalid recurring budget amount');
  if (facts.current !== month) fail('23514', 'BUDGET_MONTH_RECURRING_CURRENT_MONTH_ONLY: select the current month');
  const row = facts.rows.find(r => r.month === month);
  if (!facts.category_type) fail('P0002', 'Category does not exist');
  if (!row || !row.budget_id || row.lifecycle !== 'active' || facts.category_type !== 'expense' || !facts.category_active) {
    fail('23514', 'Combined Budget update requires an active current-month expense budget');
  }
  const current = change(row, target, facts, false);
  const future = facts.rows.filter(r => r.month > month && r.budget_id).map(r => change(r, target, facts, true));
  const material = {
    version: 2, month, budget_month_id: publicId(row.month_id), category_id: publicId(facts.category_id),
    category_type: facts.category_type, category_active: facts.category_active, budget_id: publicId(row.budget_id),
    lifecycle_state: row.lifecycle, requested_target: money(target), effective_base: row.effective_base,
    final_funded: row.final_funded, raw_actual: current.raw_actual, unallocated: row.unallocated,
    recurring_before: facts.recurring, override_before: row.override, fallback_base: row.fallback_base,
    fallback_source: row.fallback_source, incoming_carryover: row.incoming_carryover,
    outgoing_carryover: row.outgoing_carryover, reallocation_net: money(cents(row.incoming_reallocation_resolution) - cents(row.outgoing_reallocation)),
    unbudgeted_resolution: row.unbudgeted_resolution_adjustment, unused_disposition: row.unused_disposition_adjustment,
    other_adjustments: row.other_adjustments, current_month_change: current, future_months_inspected: future,
    future_months_to_change: future.filter(r => r.status === 'will_change'), future_months_skipped: future.filter(r => r.status === 'skipped'),
    future_months_unchanged: future.filter(r => r.status === 'unchanged'),
    blocking_months: [current, ...future].filter(r => r.status === 'blocked'),
  };
  return { ...material, delta: current.delta, resulting_recurring: money(target), can_apply: !material.blocking_months.length,
    fingerprint: createHash('md5').update(fingerprintText(material)).digest('hex') };
}

async function factsFor(db, params, future) {
  const { data, error } = await db.rpc('budget_recurring_change_facts', {
    p_month: params.p_month, p_category: params.p_category_id, p_future: future,
  });
  if (error) throw error;
  return data;
}

async function readCombinedPreview(db, params) {
  return combinedPreview(composedFacts(await factsFor(db, params, true)), params);
}

function composedFacts(raw) {
  return {...raw, rows:raw.rows.map(row=>({...row,...categoryCompositionComposeCategory(row.movement_facts)}))};
}

const names = {
  set_budget_month_override: 'set', remove_budget_month_override: 'remove', set_budget_month_and_recurring_default: 'combined',
};

function overridePlan(facts, params, mode) {
  const month = params.p_month, category = params.p_category_id;
  if (month < facts.current) fail('22023', 'HISTORICAL_MONTH_OVERRIDE_FORBIDDEN: select a current or future month');
  const remove = mode === 'remove';
  if (facts.category_type !== 'expense' || (!remove && !facts.category_active)) fail('23514', 'Month overrides require an eligible expense category');
  const row = facts.rows.find(r => r.month === month);
  const budget = row?.budget_id ?? null;
  const fallback = row?.fallback_base ?? facts.recurring ?? '0.00';
  const fallbackSource = row?.fallback_source ?? (facts.recurring === null ? 'none' : 'recurring_default');
  const before = row?.effective_base ?? row?.override ?? fallback;
  const target = remove ? (budget && row.override === null ? before : fallback) : money(cents(params.p_amount));
  if (cents(target) < 0n || cents(target) >= 10n ** 18n) fail('22023', 'Invalid month override');
  const init = !remove && !budget && row?.initialized === true;
  const noop = remove && row?.override == null;
  if (budget && row.lifecycle !== 'active' && !noop) fail('23514', 'Month override requires an active category budget');
  const delta = budget ? cents(target) - cents(before) : 0n;
  if ((delta > 0n || init) && (init ? cents(target) : delta) > cents(row?.unallocated ?? '0.00')) {
    fail('23514', 'MONTH_OVERRIDE_INSUFFICIENT_FUNDS: insufficient unallocated funding');
  }
  let deactivate = false;
  if (budget && !noop && (delta < 0n || remove)) {
    const actual = max(actualCents(row.expenses, delta < 0n ? { month, category: facts.category_name } : 'existing_exact_guard'), 0n);
    const eligible = max(0n,min(cents(before)-actual,cents(row.final_funded)-actual));
    if (-delta > eligible) fail('23514', 'MONTH_OVERRIDE_RELEASE_BLOCKED: requested release exceeds unspent allocation');
    deactivate = remove && cents(fallback) === 0n && cents(row.final_funded) + delta === 0n && actual === 0n &&
      ['incoming_carryover','outgoing_carryover','incoming_reallocation_resolution','outgoing_reallocation',
       'unbudgeted_resolution_adjustment','unused_disposition_adjustment','other_adjustments'].every(field => cents(row[field]) === 0n);
  }
  return {
    mode, type: remove ? 'monthly_override_remove' : 'monthly_override_set', action: remove ? 'remove' : init ? 'initialize' : 'set',
    budget_id: budget, before: init ? fallback : before, target, fallback, fallback_source: fallbackSource,
    initialize: init, deactivate, delta: money(delta), future: [], recurring_before: facts.recurring,
    fingerprint: remove ? `month_override_remove|${month}|${category}` : `month_override_set|${month}|${category}|${target}`,
  };
}

async function prepareOverride(db, identity, name, params) {
  const mode = names[name], combined = mode === 'combined';
  const { data: receipt, error } = await db.rpc('owned_budget_receipt', {
    p_actor: identity.p_actor, p_scope: identity.p_scope, p_key: identity.p_key,
  });
  if (error) throw error;
  if (receipt?.state === 'committed') {
    if (receipt.digest !== identity.p_hash) fail('23505', 'Request key conflict');
    return { cached: receipt.result };
  }
  const type = mode === 'remove' ? 'monthly_override_remove' : 'monthly_override_set';
  if (receipt?.state === 'historical') {
    const base = `month_override_${mode}|${params.p_month}|${params.p_category_id}`;
    const fingerprint = combined ? params.p_preview_fingerprint : mode === 'remove' ? base : base + '|' + money(cents(params.p_amount));
    if (receipt.operation_type !== type || receipt.fingerprint !== fingerprint) fail('23505', 'Request key conflict');
    return { args: { ...params, effect: { mode, type, fingerprint }, historical: true } };
  }
  const expected = await factsFor(db, params, combined);
  const facts = composedFacts(expected);
  const preview = combined ? combinedPreview(facts, params) : null;
  if (preview && preview.fingerprint !== params.p_preview_fingerprint) fail('40001','BUDGET_MONTH_RECURRING_PREVIEW_STALE: refresh the preview');
  if (preview?.blocking_months.length) {
    const blocker = preview.blocking_months[0];
    const reason = blocker.reason || blocker.blocked_reason;
    fail('23514',(reason === 'insufficient_unallocated' ? 'MONTH_OVERRIDE_INSUFFICIENT_FUNDS' : 'MONTH_OVERRIDE_RELEASE_BLOCKED') + ': ' + blocker.month);
  }
  const effect = overridePlan(facts, params, mode);
  if (preview) {
    effect.fingerprint = preview.fingerprint;
    effect.future = preview.future_months_to_change;
  }
  return { args: { ...params, expected, effect } };
}

module.exports = { names, prepareOverride, combinedPreview, readCombinedPreview };
