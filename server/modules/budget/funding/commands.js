'use strict';

const { callBudgetRpc } = require('../shared/callBudgetRpc');
const { requestKey } = require('../commands/identity');

const addManualFunding = (supabase, {
  month,
  amount,
  sourceLabel,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'add_manual_budget_funding', {
  p_month: month,
  p_amount: amount,
  p_source_label: sourceLabel,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

const reverseOperation = (supabase, {
  operationId,
  previewFingerprint,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'reverse_funded_budget_operation', {
  p_operation_id: operationId,
  p_request_key: requestKey(suppliedRequestKey),
  ...(previewFingerprint && { p_funding_preview: previewFingerprint }),
  p_reason: reason,
});

const reverseBudgetFundingAction = (supabase, {
  actionId, requestKey: suppliedRequestKey, reason = null,
}) => callBudgetRpc(supabase, 'reverse_budget_funding_action', {
  p_action_id: actionId,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

module.exports = { addManualFunding, reverseOperation, reverseBudgetFundingAction };
