'use strict';

const { callBudgetRpc } = require('../shared/callBudgetRpc');
const { requestKey } = require('../commands/identity');
const { readCombinedPreview } = require('./overrides');

const copyBudgetMonth = (supabase, {
  fromMonth,
  toMonth,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'copy_funded_budget_month', {
  p_from_month: fromMonth,
  p_to_month: toMonth,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

const initializeRecurringBudgets = (supabase, {
  month,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'initialize_budget_recurring_defaults', {
  p_month: month,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

const setMonthOverride = (supabase, {
  month,
  categoryId,
  amount,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'set_budget_month_override', {
  p_month: month,
  p_category_id: categoryId,
  p_amount: amount,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

const getMonthAndRecurringDefaultPreview = (supabase, {
  month,
  categoryId,
  amount,
}) => readCombinedPreview(supabase, {
  p_month: month,
  p_category_id: categoryId,
  p_amount: amount,
});

const setMonthAndRecurringDefault = (supabase, {
  month,
  categoryId,
  amount,
  requestKey: suppliedRequestKey,
  previewFingerprint,
  reason = null,
}) => callBudgetRpc(supabase, 'set_budget_month_and_recurring_default', {
  p_month: month,
  p_category_id: categoryId,
  p_amount: amount,
  p_request_key: requestKey(suppliedRequestKey),
  p_preview_fingerprint: previewFingerprint,
  p_reason: reason,
});

const removeMonthOverride = (supabase, {
  month,
  categoryId,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'remove_budget_month_override', {
  p_month: month,
  p_category_id: categoryId,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

module.exports = { copyBudgetMonth, initializeRecurringBudgets, setMonthOverride, getMonthAndRecurringDefaultPreview, setMonthAndRecurringDefault, removeMonthOverride };
