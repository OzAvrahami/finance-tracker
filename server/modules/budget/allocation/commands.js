'use strict';

const { readPreview: readReallocation } = require('./reallocation');
const { callBudgetRpc } = require('../shared/callBudgetRpc');
const { requestKey } = require('../commands/identity');
const { readResolution } = require('./expenseResolution');

const getBudgetReallocationPreview = (supabase, {
  month, sourceKind, sourceCategoryId = null, destinationKind,
  destinationCategoryId = null, amount,
}) => readReallocation(supabase, {
  p_month: month,
  p_source_kind: sourceKind,
  p_source_category_id: sourceCategoryId,
  p_destination_kind: destinationKind,
  p_destination_category_id: destinationCategoryId,
  p_amount: amount,
});

const applyBudgetReallocation = (supabase, {
  month, sourceKind, sourceCategoryId = null, destinationKind,
  destinationCategoryId = null, amount, requestKey: suppliedRequestKey,
  previewFingerprint, reason = null,
}) => callBudgetRpc(supabase, 'apply_budget_reallocation', {
  p_month: month,
  p_source_kind: sourceKind,
  p_source_category_id: sourceCategoryId,
  p_destination_kind: destinationKind,
  p_destination_category_id: destinationCategoryId,
  p_amount: amount,
  p_request_key: requestKey(suppliedRequestKey),
  p_preview_fingerprint: previewFingerprint,
  p_reason: reason,
});

const getDeficitResolutionPreview = (supabase, { month, categoryId, legs }) => (
  readResolution(supabase, 'deficit', {
    p_month: month,
    p_destination_category_id: categoryId,
    p_legs: legs,
  })
);

const applyDeficitResolution = (supabase, {
  month, categoryId, legs, requestKey: suppliedRequestKey,
  previewFingerprint, reason = null,
}) => callBudgetRpc(supabase, 'apply_budget_deficit_resolution', {
  p_month: month,
  p_destination_category_id: categoryId,
  p_legs: legs,
  p_request_key: requestKey(suppliedRequestKey),
  p_preview_fingerprint: previewFingerprint,
  p_reason: reason,
});

const getUnbudgetedResolutionPreview = (supabase, {
  month, categoryId, requestedAmount, legs,
}) => readResolution(supabase, 'unbudgeted', {
  p_month: month,
  p_category_id: categoryId,
  p_requested_amount: requestedAmount,
  p_legs: legs,
});

const applyUnbudgetedResolution = (supabase, {
  month, categoryId, requestedAmount, legs, requestKey: suppliedRequestKey,
  previewFingerprint, reason = null,
}) => callBudgetRpc(supabase, 'apply_budget_unbudgeted_resolution', {
  p_month: month,
  p_category_id: categoryId,
  p_requested_amount: requestedAmount,
  p_legs: legs,
  p_request_key: requestKey(suppliedRequestKey),
  p_preview_fingerprint: previewFingerprint,
  p_reason: reason,
});

const reverseUnbudgetedResolution = (supabase, {
  eventId, requestKey: suppliedRequestKey, reason = null,
}) => callBudgetRpc(supabase, 'reverse_budget_unbudgeted_resolution', {
  p_event_id: eventId,
  p_request_key: requestKey(suppliedRequestKey),
  p_reason: reason,
});

module.exports = { getBudgetReallocationPreview, applyBudgetReallocation, getDeficitResolutionPreview, applyDeficitResolution, getUnbudgetedResolutionPreview, applyUnbudgetedResolution, reverseUnbudgetedResolution };
