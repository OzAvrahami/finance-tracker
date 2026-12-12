'use strict';

const { validateFundedMoney, sendBudgetError, FUNDING_ENDPOINT_KINDS, CARRYOVER_FINGERPRINT_PATTERN, validateDeficitLegs, validateUnbudgetedResolutionLegs } = require('./validation');
const { establishBudget: budgetEstablishBudget, setBudgetAmount: budgetSetBudgetAmount, removeBudget: budgetRemoveBudget, reactivateBudget: budgetReactivateBudget } = require('../categories/commands');
const { reverseOperation: budgetReverseOperation, reverseBudgetFundingAction: budgetReverseBudgetFundingAction } = require('../funding/commands');
const { getBudgetReallocationPreview: budgetGetBudgetReallocationPreview, applyBudgetReallocation: budgetApplyBudgetReallocation, getDeficitResolutionPreview: budgetGetDeficitResolutionPreview, applyDeficitResolution: budgetApplyDeficitResolution, getUnbudgetedResolutionPreview: budgetGetUnbudgetedResolutionPreview, applyUnbudgetedResolution: budgetApplyUnbudgetedResolution, reverseUnbudgetedResolution: budgetReverseUnbudgetedResolution } = require('../allocation/commands');
const supabase = require('../../../config/supabase');

const establishBudget = async (req, res) => {
  try {
    const {
      month,
      category_id: categoryId,
      starting_amount: startingAmount,
      starting_kind: startingKind = 'manual',
      request_key: requestKey,
      reason,
    } = req.body;
    if (!month || !categoryId || startingAmount === undefined) {
      return res.status(400).json({ error: 'month, category_id, and starting_amount are required' });
    }
    if (!validateFundedMoney(res, 'starting_amount', startingAmount)) return undefined;
    const state = await budgetEstablishBudget(req.budgetDb, {
      month, categoryId, startingAmount, startingKind, requestKey, reason,
    });
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'establishBudget', error);
  }
};

const adjustBudget = async (req, res) => {
  try {
    const { target_amount: targetAmount, request_key: requestKey, reason } = req.body;
    if (targetAmount === undefined) {
      return res.status(400).json({ error: 'target_amount is required' });
    }
    if (!validateFundedMoney(res, 'target_amount', targetAmount)) return undefined;
    const state = await budgetSetBudgetAmount(req.budgetDb, {
      budgetId: req.params.id, targetAmount, requestKey, reason,
    });
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'adjustBudget', error);
  }
};

const removeBudget = async (req, res) => {
  try {
    const { request_key: requestKey, reason } = req.body || {};
    const state = await budgetRemoveBudget(req.budgetDb, {
      budgetId: req.params.id, requestKey, reason,
    });
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'removeBudget', error);
  }
};

const reactivateBudget = async (req, res) => {
  try {
    const {
      additional_amount: additionalAmount = '0.00',
      request_key: requestKey,
      reason,
    } = req.body || {};
    if (!validateFundedMoney(res, 'additional_amount', additionalAmount)) return undefined;
    const state = await budgetReactivateBudget(req.budgetDb, {
      budgetId: req.params.id, additionalAmount, requestKey, reason,
    });
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'reactivateBudget', error);
  }
};

const reverseOperation = async (req, res) => {
  try {
    const { request_key: requestKey, reason } = req.body || {};
    const state = await budgetReverseOperation(req.budgetDb, {
      operationId: req.params.id, requestKey, reason, ...(req.body.fingerprint && { previewFingerprint:req.body.fingerprint }),
    });
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'reverseOperation', error);
  }
};

const getBudgetReallocationPreview = async (req, res) => {
  try {
    const {
      source_kind: sourceKind, source_category_id: sourceCategoryId,
      destination_kind: destinationKind, destination_category_id: destinationCategoryId,
      amount,
    } = req.body || {};
    if (!FUNDING_ENDPOINT_KINDS.has(sourceKind) || !FUNDING_ENDPOINT_KINDS.has(destinationKind)) {
      return res.status(400).json({ error: 'invalid reallocation endpoints', code: 'INVALID_REALLOCATION_REQUEST' });
    }
    if (!validateFundedMoney(res, 'amount', amount, { positive: true })) return undefined;
    const preview = await budgetGetBudgetReallocationPreview(supabase, {
      month: req.params.month, sourceKind, sourceCategoryId,
      destinationKind, destinationCategoryId, amount,
    });
    return res.status(200).json(preview);
  } catch (error) {
    return sendBudgetError(res, 'getBudgetReallocationPreview', error);
  }
};

const applyBudgetReallocation = async (req, res) => {
  try {
    const {
      source_kind: sourceKind, source_category_id: sourceCategoryId,
      destination_kind: destinationKind, destination_category_id: destinationCategoryId,
      amount, request_key: requestKey, preview_fingerprint: previewFingerprint, reason,
    } = req.body || {};
    if (!FUNDING_ENDPOINT_KINDS.has(sourceKind) || !FUNDING_ENDPOINT_KINDS.has(destinationKind)
        || !requestKey || !CARRYOVER_FINGERPRINT_PATTERN.test(previewFingerprint || '')) {
      return res.status(400).json({ error: 'invalid reallocation request', code: 'INVALID_REALLOCATION_REQUEST' });
    }
    if (!validateFundedMoney(res, 'amount', amount, { positive: true })) return undefined;
    const result = await budgetApplyBudgetReallocation(req.budgetDb, {
      month: req.params.month, sourceKind, sourceCategoryId, destinationKind,
      destinationCategoryId, amount, requestKey, previewFingerprint, reason,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendBudgetError(res, 'applyBudgetReallocation', error);
  }
};

const getDeficitResolutionPreview = async (req, res) => {
  try {
    const { legs } = req.body || {};
    if (!validateDeficitLegs(res, legs)) return undefined;
    const preview = await budgetGetDeficitResolutionPreview(supabase, {
      month: req.params.month, categoryId: req.params.categoryId, legs,
    });
    return res.status(200).json(preview);
  } catch (error) {
    return sendBudgetError(res, 'getDeficitResolutionPreview', error);
  }
};

const applyDeficitResolution = async (req, res) => {
  try {
    const {
      legs, request_key: requestKey, preview_fingerprint: previewFingerprint, reason,
    } = req.body || {};
    if (!validateDeficitLegs(res, legs)) return undefined;
    if (!requestKey || !CARRYOVER_FINGERPRINT_PATTERN.test(previewFingerprint || '')) {
      return res.status(400).json({
        error: 'request_key and a valid preview_fingerprint are required',
        code: 'INVALID_DEFICIT_RESOLUTION_REQUEST',
      });
    }
    const result = await budgetApplyDeficitResolution(req.budgetDb, {
      month: req.params.month, categoryId: req.params.categoryId, legs,
      requestKey, previewFingerprint, reason,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendBudgetError(res, 'applyDeficitResolution', error);
  }
};

const reverseBudgetFundingAction = async (req, res) => {
  try {
    const { request_key: requestKey, reason } = req.body || {};
    if (!requestKey) return res.status(400).json({ error: 'request_key is required', code: 'INVALID_FUNDING_ACTION_REQUEST' });
    const result = await budgetReverseBudgetFundingAction(req.budgetDb, {
      actionId: req.params.id, requestKey, reason,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendBudgetError(res, 'reverseBudgetFundingAction', error);
  }
};

const getUnbudgetedResolutionPreview = async (req, res) => {
  try {
    const { requested_amount: requestedAmount, legs } = req.body || {};
    if (!validateFundedMoney(res, 'requested_amount', requestedAmount)) return undefined;
    if (!validateUnbudgetedResolutionLegs(res, legs, requestedAmount)) return undefined;
    const preview = await budgetGetUnbudgetedResolutionPreview(supabase, {
      month: req.params.month, categoryId: req.params.categoryId, requestedAmount, legs,
    });
    return res.status(200).json(preview);
  } catch (error) {
    return sendBudgetError(res, 'getUnbudgetedResolutionPreview', error);
  }
};

const applyUnbudgetedResolution = async (req, res) => {
  try {
    const {
      requested_amount: requestedAmount, legs, request_key: requestKey,
      preview_fingerprint: previewFingerprint, reason,
    } = req.body || {};
    if (!validateFundedMoney(res, 'requested_amount', requestedAmount)) return undefined;
    if (!validateUnbudgetedResolutionLegs(res, legs, requestedAmount)) return undefined;
    if (!requestKey || !CARRYOVER_FINGERPRINT_PATTERN.test(previewFingerprint || '')) {
      return res.status(400).json({
        error: 'request_key and a valid preview_fingerprint are required',
        code: 'INVALID_UNBUDGETED_RESOLUTION_REQUEST',
      });
    }
    const result = await budgetApplyUnbudgetedResolution(req.budgetDb, {
      month: req.params.month, categoryId: req.params.categoryId, requestedAmount,
      legs, requestKey, previewFingerprint, reason,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendBudgetError(res, 'applyUnbudgetedResolution', error);
  }
};

const reverseUnbudgetedResolution = async (req, res) => {
  try {
    const { request_key: requestKey, reason } = req.body || {};
    if (!requestKey) return res.status(400).json({
      error: 'request_key is required', code: 'INVALID_UNBUDGETED_RESOLUTION_REQUEST',
    });
    const result = await budgetReverseUnbudgetedResolution(req.budgetDb, {
      eventId: req.params.id, requestKey, reason,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendBudgetError(res, 'reverseUnbudgetedResolution', error);
  }
};

module.exports = { establishBudget, adjustBudget, removeBudget, reactivateBudget, reverseOperation, getBudgetReallocationPreview, applyBudgetReallocation, getDeficitResolutionPreview, applyDeficitResolution, reverseBudgetFundingAction, getUnbudgetedResolutionPreview, applyUnbudgetedResolution, reverseUnbudgetedResolution };
