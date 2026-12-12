'use strict';

const { callBudgetRpc } = require('../shared/callBudgetRpc');
const { requestKey } = require('../commands/identity');

const establishBudget = (supabase, {
  month,
  categoryId,
  startingAmount,
  startingKind = 'manual',
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'establish_funded_budget', {
  p_month: month,
  p_category_id: categoryId,
  p_starting_amount: startingAmount,
  p_starting_kind: startingKind,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

const setBudgetAmount = (supabase, {
  budgetId,
  targetAmount,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'set_funded_budget_amount', {
  p_budget_id: budgetId,
  p_target_amount: targetAmount,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

const removeBudget = (supabase, {
  budgetId,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'remove_funded_budget', {
  p_budget_id: budgetId,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

const reactivateBudget = (supabase, {
  budgetId,
  additionalAmount = '0.00',
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'reactivate_funded_budget', {
  p_budget_id: budgetId,
  p_additional_amount: additionalAmount,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

module.exports = { establishBudget, setBudgetAmount, removeBudget, reactivateBudget };
