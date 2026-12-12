'use strict';

const { issue } = require('../activation/executionAuthority');
const { sendBudgetError } = require('./validation');
const { review: historicalIncomeReview } = require('../history/incomeCorrection');
const { rehearsalEnabled: incomeProcessingRehearsalEnabled } = require('../shared/localFundingEnvironment');
const { review: savingsAttributionReview } = require('../savings/attribution');
const { review: historicalCloseReview } = require('../history/closeCorrection');
const { composeBudgetResult: monthStateComposeBudgetResult } = require('../reporting/monthState');

function historicalError(res,label,error) {
  if([400,403,409].includes(error.status)) return res.status(error.status).json({error:error.message,code:'HISTORICAL_REVIEW_REQUIRED'});
  return sendBudgetError(res,label,error);
}

const historicalIncomePreview = async (req,res) => {
  try {
    const {db,p_actor,p_scope}=req.budgetAccess;
    const {view}=await historicalIncomeReview(db,{p_actor,p_scope},req.body.source_month,req.body,
      incomeProcessingRehearsalEnabled(req.app) || !!await issue(req.budgetAccess.db,req.budgetAccess,req.body.source_month,'historicalIncome'));
    res.set('Cache-Control','private, no-store');
    return res.json(view);
  } catch(error) {return historicalError(res,'historicalIncomePreview',error);}
};

const historicalIncomeCorrection = async (req,res) => {
  try {
    const b=req.body;
    const {data,error}=await req.budgetDb.rpc('correct_budget_historical_income',{p_request_key:b.request_key,p_month:b.source_month,
      p_preview_fingerprint:b.preview_fingerprint,reason:b.reason,choices:b.choices,confirmed:b.confirmed});
    if(error) throw error;
    return res.json(data);
  } catch(error) {return historicalError(res,'historicalIncomeCorrection',error);}
};

const savingsAttributionPreview = async (req,res) => {
  try {
    const {db,p_actor,p_scope}=req.budgetAccess;
    const {view}=await savingsAttributionReview(db,{p_actor,p_scope},req.body,
      incomeProcessingRehearsalEnabled(req.app) || !!await issue(req.budgetAccess.db,req.budgetAccess,req.body.month,'attribution'));
    return res.set('Cache-Control','private, no-store').json(view);
  } catch(error) {return historicalError(res,'savingsAttributionPreview',error);}
};

const savingsAttributionApply = async (req,res) => {
  try {
    const {month,leg,reason,balancing_source,balancing_month,source_month,confirmed,preview_fingerprint,request_key}=req.body;
    const {data,error}=await req.budgetDb.rpc('correct_budget_savings_attribution',{
      p_request_key:request_key,month,leg,reason,balancing_source,balancing_month,source_month,confirmed,preview_fingerprint});
    if(error) throw error;
    return res.json(data);
  } catch(error) {return historicalError(res,'savingsAttributionApply',error);}
};

const historicalReview = async (req,res) => {
  try {
    const access=req.budgetAccess;
    const {view}=await historicalCloseReview(access.db,access,req.query.month,
      incomeProcessingRehearsalEnabled(req.app) || !!await issue(req.budgetAccess.db,req.budgetAccess,req.query.month,'reclose'));
    res.set('Cache-Control','private, no-store');
    return res.json(view);
  } catch(error) {return historicalError(res,'historicalReview',error);}
};

const historicalCorrection = async (req,res) => {
  try {
    const b=req.body;
    const {data,error}=await req.budgetDb.rpc('correct_budget_historical_close',{
      p_request_key:b.request_key,p_source_month:b.source_month,p_reason:b.reason,
      p_preview_fingerprint:b.preview_fingerprint,confirmed:b.confirmed});
    if(error) throw error;
    return res.json(monthStateComposeBudgetResult(data));
  } catch(error) {return historicalError(res,'historicalCorrection',error);}
};

module.exports = { historicalIncomePreview, historicalIncomeCorrection, savingsAttributionPreview, savingsAttributionApply, historicalReview, historicalCorrection };
