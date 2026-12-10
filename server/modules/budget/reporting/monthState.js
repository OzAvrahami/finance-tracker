'use strict';

const money = require('../../../utils/money');
const { actualCents, isEnvelopeExpense } = require('../spending/actualSpending');
const { composeCategory } = require('../categories/composition');
const { closeLifecycle, carryPreview, guidance } = require('../close/preview');
const { reversalPreview: savingsTransferReversalPreview } = require('../savings/transferPreview');
const { recurringPreview } = require('../planning/initializeRecurring');

const zero = '0.00';

const adjustments = ['override_adjustment_total','incoming_carryover','outgoing_carryover',
  'incoming_reallocation_resolution','outgoing_reallocation','incoming_unbudgeted_resolution',
  'outgoing_unbudgeted_resolution','unused_disposition_adjustment','other_adjustments'];

function identifier(text) {
  return text === null || !Number.isSafeInteger(Number(text)) ? text : Number(text);
}

function total(values) { return money.fromMinorUnits(actualCents(values)); }

function nextMonth(key) {
  const [year,month] = key.split('-').map(Number);
  return month === 12 ? String(year+1).padStart(4,'0')+'-01' : key.slice(0,5)+String(month+1).padStart(2,'0');
}

function composeMonth(raw) {
  const { budget_month_facts_v1: facts, recurring_initialization_facts_v1: recurringFacts, close_history_facts_v1: closes, carry_facts_v1: carry, savings_reversal_facts_v1: savingsHistory, override_list_facts_v1: overrides, current_month_v1: current, ...state } = raw;
  const expenses=facts.expenses.filter(isEnvelopeExpense);
  const byCategory = new Map();
  for (const row of expenses) {
    if (!byCategory.has(row.category_id)) byCategory.set(row.category_id, []);
    byCategory.get(row.category_id).push(row.amount);
  }
  const active = new Set();
  const categories = facts.categories.filter(row=>row.budget_id!==null || byCategory.has(row.category_id)).map(base => {
    const row = Object.hasOwn(base, 'movement_facts') ? {final_funded:null,effective_base:null,fallback_base:null,fallback_source:null,...base,...composeCategory(base.movement_facts)} : base;
    const isActive = row.lifecycle_state === 'active';
    if (isActive) active.add(row.category_id);
    const actual = total(byCategory.get(row.category_id) || []);
    const remaining = isActive ? money.subtract(row.final_funded,actual) : null;
    const components = Object.fromEntries(adjustments.map(field => [field,row[field] ?? zero]));
    return {
      budget_id: identifier(row.budget_id), category_id: identifier(row.category_id), categories: row.categories,
      lifecycle_state: row.lifecycle_state || 'no_budget', is_active_budget: isActive,
      is_active_zero: isActive && money.compare(row.final_funded) === 0, is_unbudgeted: !isActive,
      starting_amount: row.opening_base, starting_kind: row.starting_kind,
      adjustment_total: row.budget_id === null ? zero : money.subtract(row.final_funded,row.opening_base),
      fallback_base: row.fallback_base, fallback_source: row.fallback_source, recurring_default: row.recurring_default,
      month_override: row.current_override, effective_base: row.effective_base, ...components,
      funding_action_adjustment_total: money.subtract(components.incoming_reallocation_resolution,components.outgoing_reallocation),
      unused_balance_policy: row.policy, final_funded: row.final_funded, amount: row.final_funded,
      actual_spent: actual, remaining, deficit: isActive && money.compare(remaining) < 0 ? money.subtract(zero,remaining) : zero,
    };
  });
  const budgets = categories.filter(c => c.budget_id !== null);
  const available = total(facts.entries);
  const allocated = total(budgets.map(c => c.final_funded));
  const activeAllocated = total(budgets.filter(c => c.is_active_budget).map(c => c.final_funded));
  const actual = total(expenses.map(t => t.amount));
  const budgeted = total(expenses.filter(t => active.has(t.category_id)).map(t => t.amount));
  const lifecycle = closes && closeLifecycle(closes);
  const period = state.month;
  const actions = period === current ? 'current' : lifecycle !== 'open' ? 'closed'
    : period > current ? 'future_forbidden' : nextMonth(period) === current ? 'immediately_completed_unclosed' : 'historical_forbidden';
  const overrideRows = overrides?.map(({category_id,category,amount,recurring,budget}) => {
    const composed = composeCategory(budget);
    return {category_id:identifier(category_id),category,amount,initialized:Boolean(budget),
      fallback_base:composed?.fallback_base??recurring??zero,fallback_source:composed?.fallback_source??(recurring===null?'none':'recurring_default'),
      effective_base:composed?.effective_base??amount};
  });
  return { ...state, ...(current && {action_lifecycle:actions}),
    ...(overrideRows && {month_overrides:{eligible:period>=current,month:period,overrides:overrideRows,count:overrideRows.length}}), ...(savingsHistory && { savings_transfer_history: savingsHistory.map(savingsTransferReversalPreview) }), ...(carry && { carryover: carryPreview(carry) }),
    ...(lifecycle && { close_lifecycle: lifecycle, close_guidance: guidance[lifecycle] ?? null }), ...(recurringFacts && { recurring: recurringPreview(recurringFacts) }), categories,
    funding: { available, starting_total: total(budgets.map(c => c.starting_amount)), total_allocated: allocated,
      active_allocated: activeAllocated, inactive_retained_funding: money.subtract(allocated,activeAllocated), unallocated: money.subtract(available,allocated) },
    actuals: { total: actual, budgeted, unbudgeted: money.subtract(actual,budgeted) },
    cash_bridge: { envelope_actuals: actual, cash_expenses: facts.cash_rows ? total(facts.cash_rows) : facts.cash,
      funded_savings_transfers: facts.transfer_rows ? total(facts.transfer_rows) : facts.transfers, manual_savings_deposits: total(expenses.filter(t => t.deposit).map(t => t.amount)) },
  };
}

// Historical receipts without this fact version retain their existing response shape.
function composeBudgetResult(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  if (value.budget_month_facts_v1) return composeMonth(value);
  const result = { ...value };
  for (const key of ['state','source','destination']) {
    if (value[key]?.budget_month_facts_v1) result[key] = composeMonth(value[key]);
  }
  return result;
}

module.exports = { composeBudgetResult };
