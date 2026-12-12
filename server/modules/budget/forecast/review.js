'use strict';

const { invalid, periods, currentMonth, calculate } = require('./calculation');
const { present: incomePresent, fingerprint: incomeFingerprint } = require('../income/configuration');
const money = require('../../../utils/money');
const { breakdown: fundingBreakdown } = require('../funding/state');
const { legacyFunding } = require('../funding/legacySources');

async function rpc(db,name,args) {
  const {data,error} = await db.rpc(name,args);
  if (error) throw error;
  if (data == null) invalid('אין הרשאה לתחזית בחודש שנבחר.',403);
  return data;
}

function history(db,principal,month,before=null) {
  periods(month);
  if (before != null && !/^[1-9]\d{0,17}$/.test(before)) invalid('גרסת התחזית אינה תקינה.');
  return rpc(db,'budget_forecast_history',{...principal,p_month:month,p_before:before});
}

function suggestedLines(calc) {
  return calc.lines.filter(line => line.available && calc.reliable).map(line => ({
    id:line.id,source:line.source,category:line.category,label:line.label,amount:line.average,
    dates:line.dates,kind:'suggested',
  }));
}

async function review(db,principal,month) {
  const dates = periods(month).map(p => p+'-01');
  const args = {...principal,p_month:month,p_periods:dates};
  const facts = await rpc(db,'budget_forecast_facts',args);
  const rows = await history(db,principal,month);
  if ((rows[0]?.revision || '0') !== facts.revision) invalid('התחזית השתנתה. יש לטעון את הסקירה מחדש.',409);
  const asOf = currentMonth();
  const calculation = calculate(month,facts,asOf);
  const saved = rows[0]?.snapshot;
  const actual = facts.periods[3];
  const receipts = incomePresent(actual,actual.cash.map(r=>r.id),month).receipts;
  const receiptStates = new Map(receipts.map(r=>[r.id,r]));
  const observed = actual.cash.filter(r=>receiptStates.get(r.id).classification!=='outside').map(r=>({
    id:r.id,created:r.created,amount:r.amount,date:r.date,category:r.category,
    classification:receiptStates.get(r.id).classification,
    association:receiptStates.get(r.id).association,needs_review:receiptStates.get(r.id).association_needs_review,
  }));
  const view = {month,revision:facts.revision,fingerprint:incomeFingerprint([asOf,facts]),
    calculation,origin:saved?.origin || calculation,lines:saved?.lines || suggestedLines(calculation),
    previous_approval:saved?.previous_approval || null,last_state:rows[0]?.state || null,
    draft_total:saved?.total ?? money.sum(suggestedLines(calculation).map(line=>line.amount)),
    note:saved?.note || '',coverage_confirmed:saved?.coverage_confirmed || false,
    actual:observed,funding:fundingBreakdown(facts.funding),legacy_sources:legacyFunding(facts),baseline_replacements:facts.baseline_replacements || []};
  if (rows[0]?.state==='approved') view.previous_approval = {revision:rows[0].revision,total:saved.total};
  return {args,facts,view};
}

module.exports = { history, suggestedLines, review, rpc };
