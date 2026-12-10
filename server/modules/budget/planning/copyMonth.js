'use strict';

const { toMinorUnits, fromMinorUnits } = require('../../../utils/money');
const { actualCents } = require('../spending/actualSpending');

function reject(code, message) { throw Object.assign(new Error(message), { code }); }

function copyEffects(facts) {
  if (!facts.source_exists) reject('P0001','Source month has no funded budget');
  const active = facts.categories.filter(row => row.source_state === 'active');
  if (!active.length) reject('P0001','Source month has no active category budgets');
  let additions = 0n, releases = 0n;
  const effects = [];
  for (const row of active) {
    if (row.override !== null) continue;
    const target = toMinorUnits(row.target_funded ?? '0');
    const opening = toMinorUnits(row.source_funded);
    const delta = opening - target;
    if (delta < 0n) {
      const raw = actualCents(row.expenses, { month: facts.to_month, category: row.category_id });
      const spent = raw > 0n ? raw : 0n;
      if (-delta > target - spent) reject('23514', 'Copy cannot release spent funding from target category ' + row.category_id);
      releases -= delta;
    } else additions += delta;
    if (additions >= 10n ** 18n || releases >= 10n ** 18n) reject('22003','Copy exceeds numeric(18,2)');
    effects.push({ category_id: row.category_id, budget_id: row.target_id,
      opening: row.target_id === null ? row.source_funded : null,
      movement: row.target_id === null ? '0.00' : fromMinorUnits(delta), activate: row.target_state !== 'active' });
  }
  if (additions > toMinorUnits(facts.unallocated) + releases) reject('23514','Insufficient destination funding for copy');
  return effects;
}

async function prepareCopy(db, identity, args) {
  const from = args.p_from_month, to = args.p_to_month;
  if (from === to) reject('22023','Source and target budget months must differ');
  const receipt = await db.rpc('owned_budget_receipt',{p_actor:identity.p_actor,p_scope:identity.p_scope,p_key:identity.p_key});
  if (receipt.error) throw receipt.error;
  if (receipt.data?.state === 'committed') {
    if (receipt.data.digest !== identity.p_hash) reject('23505','Request key conflict');
    return { cached: receipt.data.result };
  }
  const fingerprint = `copy|${from}|${to}`;
  const historical = receipt.data?.state === 'historical';
  if (historical && (receipt.data.operation_type !== 'copy' || receipt.data.fingerprint !== fingerprint)) reject('23505','Request key conflict');
  const { data: facts, error } = await db.rpc('budget_month_copy_facts',{p_from:from,p_to:to});
  if (error) throw error;
  const skipped = facts.categories.filter(row => row.source_state === 'active' && row.override !== null)
    .map(row => ({ category_id: row.category_id, amount: row.override, reason: 'MONTH_OVERRIDE_PRESERVED' }));
  return { args: { ...args, expected: facts, fingerprint, skipped, effects: historical ? [] : copyEffects(facts) } };
}

module.exports = { prepareCopy };
