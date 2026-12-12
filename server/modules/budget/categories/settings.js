'use strict';

async function getCategoriesWithBudgetSettings(db) {
  const { data, error } = await db.rpc('budget_settings_category_facts', {});
  if (error) throw error;
  return data.map(({ category, category_id, recurring_amount, policy, savings_account_id }) => ({
    ...category,
    id: Number.isSafeInteger(Number(category_id)) ? Number(category_id) : category_id,
    recurring_budget_amount: recurring_amount,
    unused_balance_policy: policy,
    savings_account_id,
  }));
}

const supportedPolicies = new Set(['carry_forward', 'savings', 'return_to_unallocated', 'savings_account']);

function rejectPolicy(message, code) {
  throw Object.assign(new Error(message), { code });
}

function decideUnusedBalancePolicy(facts, policy, explicitDestination) {
  if (!explicitDestination && facts.current_destination !== null) {
    rejectPolicy('קיים יעד חיסכון; יש להשתמש בבחירה המפורשת כדי לשנותו או להסירו', '22023');
  }
  if (policy !== null && !supportedPolicies.has(policy)) {
    rejectPolicy('מדיניות יתרה אינה תקינה', '22023');
  }
  if ((policy === 'savings_account') !== (facts.account_id !== null)) {
    rejectPolicy('יש לבחור יעד רק להעברה לחשבון חיסכון', '22023');
  }
  if (!facts.category_active || facts.category_type !== 'expense' || facts.savings_role !== null) {
    rejectPolicy('בחרו קטגוריית הוצאה פעילה שאינה הפקדה לחיסכון', '22023');
  }
  if (policy === 'savings_account' && facts.account_status !== 'active') {
    rejectPolicy('יש לבחור חשבון חיסכון פעיל ליתרה שלא נוצלה', '23514');
  }
  return { p_category_id: facts.category_id, p_policy: policy, p_account_id: facts.account_id };
}

async function setUnusedBalancePolicy(db, categoryId, body) {
  const { data: facts, error } = await db.rpc('budget_policy_facts', {
    p_category_id: categoryId, p_account_id: body.savings_account_id ?? null,
  });
  if (error) throw error;
  const effect = decideUnusedBalancePolicy(facts, body.policy, Object.hasOwn(body, 'savings_account_id'));
  const result = await db.rpc('persist_budget_policy', { ...effect, p_expected: facts });
  if (result.error) throw result.error;
  return result.data;
}

async function setRecurringDefault(db, category, amount) {
  const { fromMinorUnits, toMinorUnits } = require("../../../utils/money");
  const { data: facts, error } = await db.rpc('budget_default_facts', { p_category: category });
  if (error) throw error;
  if (!facts) rejectPolicy('Category does not exist', 'P0002');
  if (facts.category_type !== 'expense') rejectPolicy('Recurring budgets require an expense category', '23514');
  const minor = amount === null ? null : toMinorUnits(amount);
  if (minor !== null && (minor < 0n || minor >= 10n ** 18n)) rejectPolicy('Invalid recurring amount', '22023');
  const fixed = minor === null ? null : fromMinorUnits(minor);
  const saved = await db.rpc('persist_budget_default', { p_category: category, p_amount: fixed, p_expected: facts });
  if (saved.error) throw saved.error;
  return { category_id: Number.isSafeInteger(Number(category)) ? Number(category) : category, enabled: fixed !== null, amount: fixed };
}

module.exports = { getCategoriesWithBudgetSettings, supportedPolicies, decideUnusedBalancePolicy, setUnusedBalancePolicy, setRecurringDefault };
