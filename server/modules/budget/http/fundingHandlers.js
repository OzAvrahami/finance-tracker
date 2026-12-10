'use strict';

const { readFacts: fundingReadFacts } = require('../funding/facts');
const supabase = require('../../../config/supabase');
const { breakdown: fundingBreakdown } = require('../funding/state');
const { sendBudgetError, validateFundedMoney } = require('./validation');
const { reversalPreview: fundingReversalPreview, adjustmentPreview: fundingAdjustmentPreview } = require('../funding/adjustment');
const { composeBudgetResult: monthStateComposeBudgetResult } = require('../reporting/monthState');
const { addManualFunding: budgetAddManualFunding } = require('../funding/commands');

const getFundingBreakdown = async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    const facts = await fundingReadFacts(supabase, req.query.month);
    return res.json(fundingBreakdown(facts));
  } catch (error) {
    return sendBudgetError(res, 'getFundingBreakdown', error);
  }
};

const previewFundingAdjustment = async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    const facts = await fundingReadFacts(supabase, req.body?.month);
    const preview = req.body.kind === 'reverse' ? fundingReversalPreview(facts,req.body.operation_id,req.body.reason)
      : fundingAdjustmentPreview(facts,req.body);
    return res.json({ ...preview, breakdown: fundingBreakdown(facts) });
  } catch (error) {
    return sendBudgetError(res, 'previewFundingAdjustment', error);
  }
};

const applyFundingAdjustment = async (req, res) => {
  try {
    const { month, kind, amount, reason, fingerprint, request_key } = req.body;
    if (!['deduct', 'set_total'].includes(kind)) return res.status(400).json({ error: 'סוג התאמה אינו תקין.' });
    const { data, error } = await req.budgetDb.rpc('adjust_budget_funding', {
      p_month: month, p_request_key: request_key, input: { kind, amount, reason, fingerprint },
    });
    if (error) throw error;
    return res.json(monthStateComposeBudgetResult(data));
  } catch (error) {
    return sendBudgetError(res, 'applyFundingAdjustment', error);
  }
};

const addManualFunding = async (req, res) => {
  try {
    const { month, amount, source_label: sourceLabel, request_key: requestKey, reason } = req.body;
    if (!month || amount === undefined || !sourceLabel) {
      return res.status(400).json({ error: 'month, amount, and source_label are required' });
    }
    if (!validateFundedMoney(res, 'amount', amount, { positive: true })) return undefined;
    const state = await budgetAddManualFunding(req.budgetDb, {
      month, amount, sourceLabel, requestKey, reason,
    });
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'addManualFunding', error);
  }
};

module.exports = { getFundingBreakdown, previewFundingAdjustment, applyFundingAdjustment, addManualFunding };
