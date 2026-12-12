'use strict';

const { toMinorUnits, fromMinorUnits } = require('../../../utils/money');
const { actualCents } = require('../spending/actualSpending');

const commandTypes = new Map([
  ['establish_funded_budget', 'establish_budget'], ['set_funded_budget_amount', 'adjustment'],
  ['remove_funded_budget', 'removal'], ['reactivate_funded_budget', 'reactivation'],
]);

function reject(code, message) { throw Object.assign(new Error(message), { code }); }

function amount(value) {
  const cents = toMinorUnits(value);
  if (cents < 0n || cents >= 10n ** 18n) reject('22023', 'Amount must be a nonnegative two-decimal value');
  return cents;
}

function categoryEffect(name, args, facts, historical) {
  const type = commandTypes.get(name);
  const budget = facts.budget_id, category = facts.category_id;
  const effect = { type, movement: '0.00', lifecycle: null, actual: null };
  if (type === 'establish_budget') {
    const start = fromMinorUnits(amount(args.p_starting_amount));
    if (!['manual', 'copied'].includes(args.p_starting_kind)) reject('22023', 'Runtime starting_kind must be manual or copied');
    if (facts.category_type !== 'expense') reject('23503', 'Category is not an expense category');
    Object.assign(effect, { opening: start, kind: args.p_starting_kind, lifecycle: 'active',
      fingerprint: `establish|${facts.month}|${category}|${start}|${args.p_starting_kind}` });
  } else {
    if (!budget) reject('P0002', 'Budget does not exist');
    if (type === 'removal') effect.fingerprint = `remove|${budget}`;
    if (type === 'reactivation') effect.fingerprint = `reactivate|${budget}|${fromMinorUnits(amount(args.p_additional_amount))}`;
    if (type === 'adjustment') effect.fingerprint = `set_amount|${budget}|${fromMinorUnits(amount(args.p_target_amount))}`;
  }
  if (historical) {
    if (historical.operation_type !== type || historical.fingerprint !== effect.fingerprint) reject('23505', 'Request key conflict');
    return effect;
  }
  const available = toMinorUnits(facts.unallocated);
  if (type === 'establish_budget') {
    if (budget) reject('23505', 'A monthly budget snapshot already exists for this category');
    if (amount(effect.opening) > available) reject('23514', 'Insufficient unallocated funds');
  } else if (type === 'reactivation') {
    if (facts.lifecycle !== 'inactive') reject('55000', 'Budget is not inactive');
    const increase = amount(args.p_additional_amount);
    if (increase > available) reject('23514', 'Insufficient unallocated funds');
    Object.assign(effect, { movement: fromMinorUnits(increase), lifecycle: 'active' });
  } else {
    if (facts.lifecycle !== 'active') reject('55000', 'Budget is inactive; reactivate it before adjusting funding');
    const funded = toMinorUnits(facts.funded);
    const reduction = { month: facts.month, category: facts.category_name || category };
    if (type === 'adjustment') {
      const delta = amount(args.p_target_amount) - funded;
      if (delta !== 0n) {
        const remaining = funded - actualCents(facts.expenses, delta < 0n ? reduction : null);
        if (delta > available && delta > 0n) reject('23514', 'Insufficient unallocated funds');
        if (delta < 0n && -delta > (remaining > 0n ? remaining : 0n)) reject('23514', 'Cannot release spent funding');
      }
      effect.movement = fromMinorUnits(delta);
    } else {
      const actual = actualCents(facts.expenses);
      const remaining = funded - actual;
      if (remaining > 0n) actualCents(facts.expenses, reduction);
      Object.assign(effect, { movement: fromMinorUnits(remaining > 0n ? -remaining : 0n), lifecycle: 'inactive', actual: fromMinorUnits(actual) });
    }
  }
  return effect;
}

async function prepareCategory(db, identity, name, args) {
  const receipt = await db.rpc('owned_budget_receipt', { p_actor: identity.p_actor, p_scope: identity.p_scope, p_key: identity.p_key });
  if (receipt.error) throw receipt.error;
  if (receipt.data?.state === 'committed') {
    if (receipt.data.digest !== identity.p_hash) reject('23505','Request key conflict');
    return { cached: receipt.data.result };
  }
  const { data: facts, error } = await db.rpc('budget_category_command_facts', {
    p_month: args.p_month ?? null, p_category: args.p_category_id ?? null, p_budget: args.p_budget_id ?? null,
  });
  if (error) throw error;
  const effect = categoryEffect(name,args,facts,receipt.data?.state === 'historical' ? receipt.data : null);
  return { args: { ...args, expected: facts, effect } };
}

module.exports = { commandTypes, prepareCategory };
