'use strict';

const { getCarryoverPreview: budgetGetCarryoverPreview, applyCarryover: budgetApplyCarryover, reverseCarryover: budgetReverseCarryover, getMonthDispositionPreview: budgetGetMonthDispositionPreview, applyMonthDisposition: budgetApplyMonthDisposition, reverseMonthDisposition: budgetReverseMonthDisposition } = require('../close/commands');
const supabase = require('../../../config/supabase');
const { sendBudgetError, CARRYOVER_FINGERPRINT_PATTERN } = require('./validation');
const { issue } = require('../activation/executionAuthority');
const { rehearsalEnabled: incomeProcessingRehearsalEnabled } = require('../shared/localFundingEnvironment');
const { blocker, summary } = require('../close/review');

const getCarryoverPreview = async (req, res) => {
  try {
    const { month } = req.query;
    if (!month) return res.status(400).json({ error: 'month query parameter is required' });
    const preview = await budgetGetCarryoverPreview(supabase, month);
    return res.status(200).json(preview);
  } catch (error) {
    return sendBudgetError(res, 'getCarryoverPreview', error);
  }
};

const applyCarryover = async (req, res) => {
  try {
    const {
      destination_month: destinationMonth,
      preview_fingerprint: previewFingerprint,
      request_key: requestKey,
      reason,
    } = req.body || {};
    if (!destinationMonth || !requestKey || !CARRYOVER_FINGERPRINT_PATTERN.test(previewFingerprint || '')) {
      return res.status(400).json({
        error: 'destination_month, request_key, and a valid preview_fingerprint are required',
        code: 'INVALID_CARRYOVER_REQUEST',
      });
    }
    const result = await budgetApplyCarryover(req.budgetDb, {
      destinationMonth, previewFingerprint, requestKey, reason,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendBudgetError(res, 'applyCarryover', error);
  }
};

const reverseCarryover = async (req, res) => {
  try {
    const { request_key: requestKey, reason } = req.body || {};
    if (!requestKey) {
      return res.status(400).json({ error: 'request_key is required', code: 'INVALID_CARRYOVER_REQUEST' });
    }
    const result = await budgetReverseCarryover(req.budgetDb, {
      transferId: req.params.id, requestKey, reason,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendBudgetError(res, 'reverseCarryover', error);
  }
};

const getMonthDispositionPreview = async (req, res) => {
  try {
    const { month } = req.query;
    if (!month) return res.status(400).json({ error: 'month query parameter is required' });
    const access = req.budgetAccess;
    const preview = await budgetGetMonthDispositionPreview(access?.db ?? supabase, month, access && {p_actor:access.p_actor,p_scope:access.p_scope});
    res.set?.('Cache-Control','private, no-store');
    if (preview.final_income?.mode==='forecast' && !incomeProcessingRehearsalEnabled(req.app) && preview.close_lifecycle==='open' &&
        !(access && await issue(access.db, access, month, 'close'))) {

      if (!preview.blockers.some(b=>b.code==='ACTIVATION_REQUIRED')) preview.blockers.push(blocker('ACTIVATION_REQUIRED'));
      preview.blocker_summary=summary(preview.blockers);
      preview.can_apply=false;
    }
    return res.status(200).json(preview);
  } catch (error) {
    return sendBudgetError(res, 'getMonthDispositionPreview', error);
  }
};

const applyMonthDisposition = async (req, res) => {
  try {
    const {
      source_month: sourceMonth,
      preview_fingerprint: previewFingerprint,
      request_key: requestKey,
      reason,
    } = req.body || {};
    if (!sourceMonth || !requestKey || !CARRYOVER_FINGERPRINT_PATTERN.test(previewFingerprint || '')) {
      return res.status(400).json({
        error: 'source_month, request_key, and a valid preview_fingerprint are required',
        code: 'INVALID_MONTH_DISPOSITION_REQUEST',
      });
    }
    const result = await budgetApplyMonthDisposition(req.budgetDb, {
      sourceMonth, previewFingerprint, requestKey, reason, cashConfirmations: req.body.cash_confirmations,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendBudgetError(res, 'applyMonthDisposition', error);
  }
};

const reverseMonthDisposition = async (req, res) => {
  try {
    const { request_key: requestKey, reason } = req.body || {};
    if (!requestKey) {
      return res.status(400).json({
        error: 'request_key is required', code: 'INVALID_MONTH_DISPOSITION_REQUEST',
      });
    }
    const result = await budgetReverseMonthDisposition(req.budgetDb, {
      batchId: req.params.id, requestKey, reason,
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendBudgetError(res, 'reverseMonthDisposition', error);
  }
};

module.exports = { getCarryoverPreview, applyCarryover, reverseCarryover, getMonthDispositionPreview, applyMonthDisposition, reverseMonthDisposition };
