'use strict';

const { toMinorUnits, fromMinorUnits } = require('../../../utils/money');

function recurringPreview(facts) {
  const eligible = facts.month >= facts.current_month;
  const pending = [];
  let required = 0n;
  if (eligible && !facts.initialized) {
    for (const row of facts.configured) {
      if (row.type !== 'expense' || !row.is_active || row.budget_id !== null) continue;
      const hasOverride = row.override !== null;
      const amount = hasOverride ? row.override : row.recurring;
      required += toMinorUnits(amount);
      const numericId = Number(row.category_id);
      pending.push({
        category_id: Number.isSafeInteger(numericId) ? numericId : row.category_id,
        category: { name: row.name, icon: row.icon, type: row.type },
        amount, starting_kind: hasOverride ? 'monthly_override' : 'recurring_default',
        fallback_base: row.recurring ?? '0.00',
        fallback_source: row.recurring === null ? 'none' : 'recurring_default',
      });
    }
  }
  if (required >= 10n ** 18n) throw Object.assign(new RangeError('Recurring defaults exceed numeric(18,2)'), { code: '22003' });
  const shortfall = required - toMinorUnits(facts.unallocated);
  return {
    eligible, initialized: facts.initialized, pending_categories: pending, pending_count: pending.length,
    required: fromMinorUnits(required), unallocated: facts.unallocated,
    shortfall: fromMinorUnits(shortfall > 0n ? shortfall : 0n),
    can_apply: pending.length > 0 && shortfall <= 0n,
  };
}

async function prepareInitialization(db, identity, args) {
  const receipt = await db.rpc('owned_budget_receipt', { p_actor: identity.p_actor, p_scope: identity.p_scope, p_key: identity.p_key });
  if (receipt.error) throw receipt.error;
  if (receipt.data?.state === 'committed') {
    if (receipt.data.digest !== identity.p_hash) throw Object.assign(new Error('Request key conflict'), { code: '23505' });
    return { cached: receipt.data.result };
  }
  const { data: facts, error } = await db.rpc('budget_recurring_initialization_facts', { p_month: args.p_month });
  if (error) throw error;
  const preview = recurringPreview(facts);
  const fingerprint = 'month_initialization|' + args.p_month;
  if (receipt.data?.state === 'historical' && (receipt.data.operation_type !== 'month_initialization' || receipt.data.fingerprint !== fingerprint)) {
    throw Object.assign(new Error('Request key conflict'), { code: '23505' });
  }
  if (!preview.eligible && receipt.data?.state !== 'historical') throw Object.assign(new Error('Recurring budgets cannot be initialized for a historical month'), { code: '22023' });
  if (preview.shortfall !== '0.00') {
    throw Object.assign(new Error(`MONTH_OVERRIDE_INSUFFICIENT_FUNDS: required ${preview.required}, available ${preview.unallocated}, shortfall ${preview.shortfall}`), { code: '23514' });
  }
  // The historical writer created the root even for an empty but eligible first initialization.
  return { args: { ...args, expected: facts, fingerprint, create_root: !facts.initialized,
    openings: preview.pending_categories.map(row => ({ ...row, category_id: String(row.category_id) })) } };
}

module.exports = { prepareInitialization, recurringPreview };
