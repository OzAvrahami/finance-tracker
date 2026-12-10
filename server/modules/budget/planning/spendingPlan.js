'use strict';

const money = require('../../../utils/money');

const absent = {status:'absent', amount:null};

const unknown = {status:'unknown', amount:null};

const established = (amount, basis) => ({status:'established', amount, basis});

const before = (id, limit) => limit == null || BigInt(id) < BigInt(limit);

const order = (a, b) => BigInt(a.op) < BigInt(b.op) ? -1 : BigInt(a.op) > BigInt(b.op) ? 1 : 0;

function openingPlan(row) {
  if (row.kind === 'manual' && row.operation === 'establish_budget') return {...established(row.opening,'manual'),operation:row.created};
  if (row.kind === 'recurring_default' && row.operation === 'month_initialization') return {...established(row.opening,'recurring'),operation:row.created};
  if (['carryover_only','unbudgeted_resolution'].includes(row.kind) || (row.kind === 'copied' && row.operation === 'copy')) return absent;
  // An initialized monthly override is identified by its audited item below.
  return unknown;
}

function configurationAtCopy(copy, category, month) {
  const config = copy.configuration;
  if (config?.month !== month || !Array.isArray(config.configured) || typeof config.initialized !== 'boolean') return unknown;
  const setting = config.configured.find(row => row.category_id === category);
  if (!setting || !setting.is_active || setting.type !== 'expense') return absent;
  if (setting.override != null) return established(setting.override,'override');
  if (!config.initialized && month >= config.current_month && setting.recurring != null) return established(setting.recurring,'recurring');
  return absent;
}

// Only follow immutable operations preceding the copy. A later source edit or a copy
// back to an earlier month cannot change what was known at the original operation.
function resolver(loadMonth) {
  const factsByMonth = new Map();
  const planByCutoff = new Map();
  function factsFor(month) {
    if (!factsByMonth.has(month)) factsByMonth.set(month,loadMonth(month));
    return factsByMonth.get(month);
  }
  async function resolve(month, category, cutoff) {
    const facts = await factsFor(month);
    const row = facts.categories.find(r => r.category === category && before(r.created,cutoff));
    if (!row) return {active:false,plan:absent};
    const lifecycle = row.lifecycle.filter(e => before(e.op,cutoff)).at(-1);
    const active = !lifecycle || lifecycle.state === 'active';
    let base = openingPlan(row);
    let override = null;
    const events = [
      ...facts.copies.filter(c => BigInt(c.op) >= BigInt(row.created)).map(c => ({...c,kind:'copy'})),
      ...facts.overrides.filter(e => e.category === category),
    ].filter(e => before(e.op,cutoff)).sort(order);

    for (const event of events) {
      if (event.kind !== 'copy') {
        if (event.action === 'remove') {
          override = null;
          if (row.kind === 'monthly_override' && event.fallback_kind === 'recurring_default' && event.fallback != null) {
            base = established(event.fallback,'recurring');
          } else if (row.kind === 'monthly_override' && event.fallback_kind === 'none') base = absent;
        } else if (['set','initialize'].includes(event.action) && event.amount != null) {
          override = {...established(event.amount,event.mode === 'recurring_propagation' ? 'recurring' : 'override'),operation:event.op};
        }
        continue;
      }
      if (override || base.status !== 'absent' || event.skipped?.some(i => String(i.category_id) === category)) continue;
      const match = /^copy\|(\d{4}-(?:0[1-9]|1[0-2]))\|(\d{4}-(?:0[1-9]|1[0-2]))$/.exec(event.fingerprint);
      if (!match || match[2] !== month || match[1] === month) { base = unknown; continue; }
      const source = await get(match[1],category,event.op);
      if (!source.active) {
        if (event.op === row.created) base = unknown;
        continue;
      }
      // A pending recurring plan can predate the first snapshot. The command's
      // immutable result captured its settings; today's default is never a substitute.
      const prior = event.op === row.created ? configurationAtCopy(event,category,month) : absent;
      if (prior.status !== 'absent') base = prior;
      else if (source.plan.status === 'unknown') base = unknown;
      else {
        // A verified carry-only source has no plan to copy. Keep that provenance
        // through another copy without substituting the allocation as spending.
        const inherited = source.plan.status === 'established' ? established(source.plan.amount,'copied') : absent;
        base = {...inherited,source_month:match[1],operation:event.op};
      }
    }
    if (row.kind === 'copied' && base.status === 'absent' && !base.operation) base = unknown;
    return {active,plan:override ?? base};
  }
  function get(month,category,cutoff=null) {
    const key = [month,category,cutoff].join('/');
    if (!planByCutoff.has(key)) planByCutoff.set(key,resolve(month,category,cutoff));
    return planByCutoff.get(key);
  }
  return get;
}

async function spendingPlans(state, loadMonth) {
  const resolve = resolver(loadMonth);
  const plans = new Map();
  for (const row of state.recurring?.pending_categories || []) plans.set(String(row.category_id),established(row.amount,'recurring'));
  for (const row of state.month_overrides?.overrides || []) {
    if (!row.initialized) plans.set(String(row.category_id),established(row.amount,'override'));
  }
  const unresolved = [];
  for (const row of state.categories) {
    if (row.budget_id == null) continue;
    const category = String(row.category_id);
    if (!row.is_active_budget) { plans.delete(category); continue; }
    const resolved = await resolve(state.month,category);
    const plan = resolved.active ? resolved.plan : unknown;
    plans.set(category,plan);
    if (plan.status === 'unknown') unresolved.push({category,name:row.categories?.name || category});
  }
  const categories = Object.fromEntries(plans);
  for (const row of state.categories) {
    const plan = categories[row.category_id];
    if (row.is_active_budget && plan?.amount != null) {
      categories[row.category_id] = {...plan,allocation_difference:money.subtract(row.final_funded,plan.amount)};
    }
  }
  return {categories,unresolved,total:unresolved.length ? null : money.sum([...plans.values()].filter(p=>p.amount!=null).map(p=>p.amount))};
}

module.exports = { spendingPlans };
