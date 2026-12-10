'use strict';

const { initializeRecurringBudgets: budgetInitializeRecurringBudgets, setMonthOverride: budgetSetMonthOverride, getMonthAndRecurringDefaultPreview: budgetGetMonthAndRecurringDefaultPreview, setMonthAndRecurringDefault: budgetSetMonthAndRecurringDefault, removeMonthOverride: budgetRemoveMonthOverride, copyBudgetMonth: budgetCopyBudgetMonth } = require('../planning/commands');
const { sendBudgetError, validateFundedMoney, CARRYOVER_FINGERPRINT_PATTERN } = require('./validation');
const supabase = require('../../../config/supabase');
const { toCompatibilityRows: budgetToCompatibilityRows } = require('../reporting/legacyRows');

const initializeRecurringBudgets = async (req, res) => {
  try {
    const { month, request_key: requestKey, reason } = req.body || {};
    if (!month) {
      return res.status(400).json({ error: 'month is required' });
    }
    const state = await budgetInitializeRecurringBudgets(req.budgetDb, {
      month, requestKey, reason,
    });
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'initializeRecurringBudgets', error);
  }
};

const setMonthOverride = async (req, res) => {
  try {
    const { amount, request_key: requestKey, reason } = req.body || {};
    const { month, categoryId } = req.params;
    if (!month || !categoryId || amount === undefined || !requestKey) {
      return res.status(400).json({
        error: 'month, categoryId, amount, and request_key are required',
        code: 'INVALID_MONTH_OVERRIDE_REQUEST',
      });
    }
    if (!validateFundedMoney(res, 'amount', amount)) return undefined;
    const state = await budgetSetMonthOverride(req.budgetDb, {
      month, categoryId, amount, requestKey, reason,
    });
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'setMonthOverride', error);
  }
};

const getMonthAndRecurringDefaultPreview = async (req, res) => {
  try {
    const { amount } = req.body || {};
    const { month, categoryId } = req.params;
    if (!month || !categoryId || amount === undefined) {
      return res.status(400).json({
        error: 'month, categoryId, and amount are required',
        code: 'INVALID_COMBINED_BUDGET_UPDATE_REQUEST',
      });
    }
    if (!validateFundedMoney(res, 'amount', amount)) return undefined;
    const preview = await budgetGetMonthAndRecurringDefaultPreview(supabase, {
      month, categoryId, amount,
    });
    return res.status(200).json(preview);
  } catch (error) {
    return sendBudgetError(res, 'getMonthAndRecurringDefaultPreview', error);
  }
};

const setMonthAndRecurringDefault = async (req, res) => {
  try {
    const {
      amount,
      request_key: requestKey,
      preview_fingerprint: previewFingerprint,
      reason,
    } = req.body || {};
    const { month, categoryId } = req.params;
    if (!month || !categoryId || amount === undefined || !requestKey
        || !CARRYOVER_FINGERPRINT_PATTERN.test(previewFingerprint || '')) {
      return res.status(400).json({
        error: 'month, categoryId, amount, request_key, and a valid preview_fingerprint are required',
        code: 'INVALID_COMBINED_BUDGET_UPDATE_REQUEST',
      });
    }
    if (!validateFundedMoney(res, 'amount', amount)) return undefined;
    const state = await budgetSetMonthAndRecurringDefault(req.budgetDb, {
      month, categoryId, amount, requestKey, previewFingerprint, reason,
    });
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'setMonthAndRecurringDefault', error);
  }
};

const removeMonthOverride = async (req, res) => {
  try {
    const { request_key: requestKey, reason } = req.body || {};
    const { month, categoryId } = req.params;
    if (!month || !categoryId || !requestKey) {
      return res.status(400).json({
        error: 'month, categoryId, and request_key are required',
        code: 'INVALID_MONTH_OVERRIDE_REQUEST',
      });
    }
    const state = await budgetRemoveMonthOverride(req.budgetDb, {
      month, categoryId, requestKey, reason,
    });
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'removeMonthOverride', error);
  }
};

// POST /api/budgets/copy — copy budget from one month to another
const copyBudget = async (req, res) => {
  try {
    const { fromMonth, toMonth, request_key: requestKey } = req.body;

    if (!fromMonth || !toMonth) {
      return res.status(400).json({ error: 'fromMonth and toMonth are required' });
    }

    const state = await budgetCopyBudgetMonth(req.budgetDb, {
      fromMonth, toMonth, requestKey,
    });
    return res.status(200).json({
      message: 'Budget plan copied with funded provenance',
      data: budgetToCompatibilityRows(state),
      funded_state: state,
    });
  } catch (error) {
    return sendBudgetError(res, 'copyBudget', error);
  }
};

module.exports = { initializeRecurringBudgets, setMonthOverride, getMonthAndRecurringDefaultPreview, setMonthAndRecurringDefault, removeMonthOverride, copyBudget };
