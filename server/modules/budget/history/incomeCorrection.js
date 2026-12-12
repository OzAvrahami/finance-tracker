'use strict';

const { requireGrant } = require('../activation/executionAuthority');

const { review: processingReview, reviewedDecision: processingReviewedDecision, correctionDigest: processingCorrectionDigest } = require('../income/review');
const { readFacts } = require('../close/disposition');
const { closeLifecycle } = require('../close/preview');
const { project } = require('../income/reconciliation');
const { historicalIncomeChange } = require('../funding/adjustment');
const { monthImpacts: historicalCloseMonthImpacts, scopedFacts: historicalCloseScopedFacts } = require('./closeCorrection');
const { fundingState } = require('../funding/state');
const { fingerprint } = require('../income/configuration');
const { requireLocalFundingEnvironment: processingRequireLocalFundingEnvironment } = require('../shared/localFundingEnvironment');

function reject(message,code='23514') {throw Object.assign(new Error(message),{code});}

function checkReason(reason) {
  if(typeof reason!=='string' || !reason.trim() || reason.length>1000) reject('נדרשת סיבה לתיקון ההיסטורי.','22023');
  return reason.trim();
}

function relatedMonths(w,changes) {
  return [...new Set(changes.filter(c=>c.relation_name==='transactions').flatMap(c=>c.affected_months.map(d=>d.slice(0,7)))
    .concat(w.pending_peers,w.last?.status==='historical_review'?w.last.affected_closed_months || []:[]))];
}

async function review(db,principal,month,input,allow) {
  const reason=checkReason(input.reason);
  if(!Array.isArray(input.choices) || input.choices.length>200 || input.choices.some(c=>!c || typeof c!=='object' ||
    typeof c.subject!=='string' || !/^\d{4}-(0[1-9]|1[012])$/.test(c.month))) reject('יש לבחור החלטות סקירה תקינות.','22023');
  const rows=new Map([[month,null]]);
  const blockers=new Set();
  for(const key of rows.keys()) {
    const state=await processingReview(db,principal,key);
    const {data:history,error}=await db.rpc('budget_historical_close_facts',{...principal,p_month:key});
    if(error) throw error;
    if(!history) reject('נדרשת הרשאה לסקירת החודש.','42501');
    const close=await readFacts(db,key);
    const original=history.roots.at(-1);
    if(key===month && !state.closed) reject('התיקון מיועד לחודש שנסגר בעבר.');
    if(state.closed && (!original?.owned || original.operation!==close.closes.at(-1)?.operation))
      blockers.add('יש לאמת את הבעלות על הסגירה המקורית.');
    const lifecycle=closeLifecycle(close.closes);
    if(lifecycle==='unresolved' || (lifecycle==='fully_reversed' && !original?.reversal_owned))
      blockers.add('סגירה או ביטול חלקיים מצריכים בדיקת היסטוריה.');
    // Existing transfer legs require their own supported reversal before a correction can affect them.
    if(original?.legs.length && lifecycle!=='fully_reversed')
      blockers.add('יש לבדוק ולבטל את ההעברות המקוריות דרך היסטוריית הסגירה לפני תיקון המימון.');
    if(history.months.some(m=>m.month!==key && m.history.length))
      blockers.add('יש להסדיר את הסגירות בחודשי היעד המופיעים בסקירה לפני ביצוע תיקון.');
    const cutoff=[state.work.finalized_generation,history.income_corrections.at(-1)?.ending_generation].reduce(
      (highest,generation)=>BigInt(generation || 0)>BigInt(highest)?generation:highest,'0');
    // Open peers enter through a reviewed historical move. Avoid pulling in older, already settled moves.
    const changes=state.closed ? history.journal.filter(c=>BigInt(c.generation)>BigInt(cutoff))
      : [...(state.work.last?.status==='historical_review'?state.work.last.changes || []:[]),...state.work.changes];
    for(const peer of relatedMonths(state.work,changes)) if(!rows.has(peer)) rows.set(peer,null);
    const choices=[];
    let inputs=state.work.approval ? state.inputs : {...state.inputs,lines:[],decisions:[]};
    let projection=state.work.approval ? state.projection : project(inputs);
    for(const item of input.choices.filter(c=>c.month===key)) {
      if(!state.work.approval) reject('החודש ממומן ידנית. אין תחזית מאושרת לשיוך התקבול.');
      const choice=processingReviewedDecision({...state,projection,inputs},{...item,reason,fingerprint:state.token});
      if(choices.some(c=>c.kind===choice.kind && c.subject===choice.subject)) reject('התקבלה יותר מהחלטה אחת לאותו פריט.');
      const priorChoice=inputs.decisions.findLast(c=>c.kind===choice.kind && c.subject===choice.subject);
      if(priorChoice && Object.keys(choice).filter(k=>k!=='reason').every(k=>choice[k]===priorChoice[k]))
        reject('ההחלטה כבר מתועדת לגבי אותן עובדות. יש לבדוק את השינוי המבוקש.');
      choices.push(choice);
      inputs={...inputs,decisions:[...inputs.decisions,choice]};
      projection=project(inputs);
    }
    if(state.work.approval && projection.needs_review.length)
      blockers.add('יש להכריע כיצד לשייך את התקבולים בחודשים המושפעים.');
    if(state.work.approval && state.closed && (projection.pending.some(o=>!o.acknowledged) ||
        projection.sources.some(s=>!s.completion_confirmed || s.remaining!=='0.00')))
      blockers.add('יש להשלים את הכרעות התקבולים ומקורות ההכנסה של החודש הסגור.');
    const effect=state.work.approval && projection.delta!=='0.00'?historicalIncomeChange(inputs.funding,projection,reason):null;
    const evidence={projection,old:state.work.last?.projection || null,expenses:close.actuals.filter(a=>a.month===key),
      original:original?.operation || null,reversal:close.closes.at(-1)?.reversal || null,lifecycle,
      original_legs:original?.legs || [],downstream:await historicalCloseMonthImpacts(db,principal,history),choices,changes,
      approved_forecasts:history.approved_forecasts,original_snapshot:state.closed?
        (await historicalCloseScopedFacts(db,principal,'budget_final_close_facts',key)).history.at(-1)?.finalization || null:null,
      before:fundingState(inputs.funding),effect};
    const identity=processingCorrectionDigest(state.work,inputs,projection);
    rows.set(key,{month:key,expected:inputs.funding,historical_expected:history,close_expected:close,forecast_expected:state.forecastState.facts,
      periods:state.forecastState.args.p_periods,cutoff,generation:state.work.generation,processed:state.work.processed,identity,evidence});
  }
  if(input.choices.some(c=>!rows.has(c.month))) reject('ההחלטה שייכת לחודש מחוץ לתיקון.');
  const items=[...rows.values()].sort((a,b)=>a.month.localeCompare(b.month));
  const material=items.some(r=>r.evidence.effect || r.evidence.choices.length ||
    r.evidence.changes.some(c=>['transactions','transaction_source_observations','savings_entries','budget_income_revisions'].includes(c.relation_name) &&
       BigInt(c.generation)>BigInt(r.cutoff)));
  if(!material) blockers.add('אין שינוי כספי או עובדה חדשה הממתינים לתיקון.');
  if(!allow) blockers.add('תיקון הכנסות היסטורי דורש הרשאה נפרדת שאינה פעילה.');
  const token=fingerprint([month,reason,items]);
  return {items,view:{month,reason,fingerprint:token,can_apply:blockers.size===0,blockers:[...blockers],
    months:items.map(r=>({month:r.month,...r.evidence}))}};
}

async function prepare(db,id,args,allow,grant) {
  if (grant) {
    requireGrant(grant, db, id, args.p_month, 'historicalIncome');
    allow = true;
  }
  if(!allow) reject('אין הרשאה לתיקון היסטורי.');
  if (!grant) processingRequireLocalFundingEnvironment(db);
  if(args.confirmed!==true) reject('נדרש אישור מפורש.');
  const {items,view}=await review(db,{p_actor:id.p_actor,p_scope:id.p_scope},args.p_month,args,allow);
  if(view.fingerprint!==args.p_preview_fingerprint) reject('הנתונים השתנו. יש לבדוק ולאשר סקירה חדשה.','40001');
  if(!view.can_apply) reject(view.blockers[0]);
  return {args:{p_request_key:id.p_key,p_month:args.p_month,items,reason:view.reason,fingerprint:id.p_hash}};
}

module.exports = { prepare, review };
