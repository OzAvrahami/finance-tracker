'use strict';

const { getFundedBudgetMonth } = require('../reporting/fundedMonth');
const { callBudgetRpc } = require('../shared/callBudgetRpc');
const { requestKey } = require('../commands/identity');
const { readDisposition: monthCloseReadDisposition } = require('./disposition');

const getCarryoverPreview = async (supabase, month) => {
  const state = await getFundedBudgetMonth(supabase, month);
  return state?.carryover || null;
};

const applyCarryover = (supabase, {
  destinationMonth,
  previewFingerprint,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'apply_budget_carryover', {
  p_destination_month: destinationMonth,
  p_request_key: requestKey(suppliedRequestKey),
  p_preview_fingerprint: previewFingerprint,
  p_reason: reason,
});

const reverseCarryover = (supabase, {
  transferId,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'reverse_budget_carryover', {
  p_transfer_id: transferId,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

const getMonthDispositionPreview = (supabase, sourceMonth, principal) => (
  monthCloseReadDisposition(supabase, sourceMonth, principal)
);

const applyMonthDisposition = (supabase, {
  sourceMonth,
  previewFingerprint,
  requestKey: suppliedRequestKey,
  reason = null,
  cashConfirmations,
}) => callBudgetRpc(supabase, 'apply_budget_month_disposition', {
  p_source_month: sourceMonth,
  p_request_key: requestKey(suppliedRequestKey),
  p_preview_fingerprint: previewFingerprint,
  p_reason: reason,
  ...(cashConfirmations === undefined ? {} : { p_cash_confirmations: cashConfirmations }),
});

const reverseMonthDisposition = (supabase, {
  batchId,
  requestKey: suppliedRequestKey,
  reason = null,
}) => callBudgetRpc(supabase, 'reverse_budget_month_disposition', {
  p_batch_id: batchId,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

module.exports = { getCarryoverPreview, applyCarryover, reverseCarryover, getMonthDispositionPreview, applyMonthDisposition, reverseMonthDisposition };
