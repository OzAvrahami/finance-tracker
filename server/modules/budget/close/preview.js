'use strict';

const { createHash } = require('node:crypto');
const { actualCents } = require('../spending/actualSpending');
const { blocker: closeReviewBlocker } = require('./review');
const { toMinorUnits: cents, fromMinorUnits: money } = require('../../../utils/money');
const { fingerprintText } = require('../commands/fingerprint');

const zero = '0.00';

const max = (a,b) => a>b?a:b;

const md5 = text => createHash('md5').update(text).digest('hex');

const id = value => value==null || !Number.isSafeInteger(Number(value)) ? value : Number(value);

const byId = (a,b) => BigInt(a.category_id)<BigInt(b.category_id)?-1:1;

const category = row => ({name:row.name,icon:row.icon,type:'expense'});

function fail(code,message) {throw Object.assign(new Error(message),{code});}

function closeLifecycle(closes) {
  if (!closes.length) return 'open';
  const states = closes.map(close => {
    if (!close.summary) return 'unresolved';
    if (close.reversal && close.legs.every(leg=>leg.reversed)) return 'fully_reversed';
    if (close.reversal || close.legs.some(leg=>leg.reversed)) return 'unresolved';
    return 'closed';
  });
  if (states.includes('unresolved') || states.slice(0,-1).some(s=>s!=='fully_reversed')) return 'unresolved';
  // Multiple pre-cutover close roots can exist after an ordinary re-close. Only
  // verified predecessor and reversal links establish a historical correction.
  if (closes.slice(1).some((close,i)=>close.corrected_close!==closes[i].operation || close.corrected_reversal!==closes[i].reversal)) return 'unresolved';
  if (states.at(-1)==='fully_reversed') return 'fully_reversed';
  return states.length===1?'closed':'reclosed';
}

const guidance = {
  closed:'החודש כבר נסגר. ניתן לצפות בפעולת הסגירה בהיסטוריית התקציב.',
  reclosed:'החודש נסגר מחדש. ניתן לצפות בפעולות הסגירה והתיקון בהיסטוריית התקציב.',
  fully_reversed:'החודש נסגר בעבר וסגירתו בוטלה. כדי לסגור אותו מחדש יש לבצע סקירה ותיקון של סגירת החודש.',
  unresolved:'סגירת החודש בוטלה באופן חלקי או שקיימות פעולות סותרות. יש לבדוק את היסטוריית הסגירה לפני תיקון.',
};

function monthlyActuals(facts,month,precisionBlockers) {
  const totals=new Map();
  for (const row of facts.actuals.filter(r=>r.month===month)) {
    try {
      totals.set(row.category,actualCents(row.amounts,'existing_exact_guard'));
    } catch (error) {
      if (!facts.final_review_version || error.message!=='Budget actual spending must fit NUMERIC(18,2) exactly') throw error;
      const category=facts.categories.find(c=>String(c.id)===String(row.category));
      precisionBlockers.push(closeReviewBlocker('SPENDING_PRECISION',{
        category_id:row.category,name:category?.name,month
      }));
    }
  }
  return totals;
}

function carryCandidates(facts,srcActual,dstActual) {
  return facts.categories.filter(c=>c.policy==='carry_forward' && c.type==='expense').map(c=>{
    const raw=srcActual.get(c.id)??0n, effective=max(raw,0n), eligible=max(cents(c.src_funded??zero)-effective,0n);
    const destActual=dstActual.get(c.id)??0n;
    let reason=null;
    if(!c.applied) {
      if(!c.active) reason='CATEGORY_INACTIVE';
      else if(!c.src) reason='SOURCE_BUDGET_MISSING';
      else if(c.src_status!=='active') reason='SOURCE_BUDGET_INACTIVE';
      else if(eligible<=0n) reason='NO_ELIGIBLE_BALANCE';
      else if(c.dst && c.dst_status!=='active') reason='DESTINATION_BUDGET_INACTIVE';
      else if(!c.dst && !facts.initialized && c.override) reason='MONTH_OVERRIDE_INITIALIZATION_REQUIRED';
      else if(!c.dst && !facts.initialized && c.recurring) reason='RECURRING_INITIALIZATION_REQUIRED';
      else if(!c.dst && destActual>0n) reason='UNBUDGETED_ACTUAL_EXISTS';
      else if(c.dst && destActual>cents(c.dst_funded)) reason='DESTINATION_DEFICIT';
    }
    return { category_id:id(c.id),category:category(c),source_budget_id:id(c.src),destination_budget_id:id(c.dst),
      source_final_funded:c.src_funded??zero,source_raw_actual_spent:money(raw),source_effective_actual_spent:money(effective),
      amount:money(eligible),status:c.applied?'already_applied':reason?'blocked':'ready',reason };
  });
}

function fundingCloseBlock(facts, carry, returned = 0n) {
  const income=facts.income_review;
  if (income && (income.generation!==income.processed || income.result?.status!=='reconciled' || income.result?.ready!==true)) {
    return 'נדרשת התאמת הכנסות. יש לבדוק תקבולים, לאשר שלא צפוי תשלום נוסף ולרענן את הסקירה.';
  }
  const rows = facts.funding_obligations || [];
  const source = rows.find(row => row.month === facts.source);
  const destination = rows.find(row => row.month === facts.destination);
  if (source) return 'יש להסדיר פער מימון בסך ' + source.outstanding + ' ש״ח בחודש ' + source.month + ' לפני הסגירה.';
  if (destination && carry > 0n && returned < cents(destination.outstanding)) {
    return 'ההעברה לקטגוריה מחייבת להסדיר תחילה את פער המימון בחודש ' + destination.month + '.';
  }
  return null;
}

function carryPreview(facts, {historicalReview=false}={}) {
  const lifecycle=closeLifecycle(facts.closes);
  const eligible=historicalReview ? facts.source<facts.current : facts.destination===facts.current;
  const precision=[];
  const rows=eligible?carryCandidates(facts,monthlyActuals(facts,facts.source,precision),monthlyActuals(facts,facts.destination,precision)):[];
  if (precision.length) return {eligible:false,can_apply:false,source_month:facts.source,destination_month:facts.destination,
    reason:'SPENDING_PRECISION',ready_categories:[],blocked_categories:precision.map(b=>({category_id:b.category_id,category:{name:b.name},resolution:b})),
    close_guidance:precision[0].explanation};
  const ready=rows.filter(r=>r.status==='ready').map(({status,reason,...fields})=>fields);
  const blocked=rows.filter(r=>r.status==='blocked').map(({category_id,category,source_raw_actual_spent,source_effective_actual_spent,amount,reason})=>
    ({category_id,category,source_raw_actual_spent,source_effective_actual_spent,amount,reason,
      ...(facts.final_review_version && {resolution:closeReviewBlocker(reason,{category_id,name:category.name})})}));
  const already=rows.filter(r=>r.status==='already_applied').map(({category_id,category})=>({category_id,category}));
  const material=[...rows].sort(byId).map(r=>[r.category_id,r.source_budget_id,r.destination_budget_id,r.status,r.source_final_funded,
    r.source_raw_actual_spent,r.source_effective_actual_spent,r.amount,r.reason].join('|')).join(';');
  const total=ready.reduce((n,r)=>n+cents(r.amount),0n);
  const fundingBlock = fundingCloseBlock(facts,total);
  return {eligible:eligible && !fundingBlock,...(fundingBlock && {close_guidance:fundingBlock}),reason:fundingBlock?'FUNDING_OBLIGATION':lifecycle!=='open'?'HISTORICAL_CLOSE_PROTECTED':eligible?null:'CURRENT_MONTH_ONLY',source_month:facts.source,destination_month:facts.destination,
    fingerprint:md5(eligible?['carryover',facts.source,facts.destination,material].join('|'):'carryover|'+facts.destination+'|ineligible'),
    ready_categories:ready,ready_count:ready.length,total_incoming:money(total),already_applied_categories:already,blocked_categories:blocked,can_apply:!fundingBlock && lifecycle==='open' && ready.length>0};
}

function dispositionPreview(facts, {historicalReview=false}={}) {
  const precision=[];
  const src=monthlyActuals(facts,facts.source,precision), dst=monthlyActuals(facts,facts.destination,precision);
  if (precision.length) {
    const lifecycle=closeLifecycle(facts.closes);
    return {eligible:false,can_apply:false,close_lifecycle:lifecycle,close_guidance:guidance[lifecycle],reason:'SPENDING_PRECISION',
      precision_blockers:precision,source_month:facts.source,destination_month:facts.destination,categories:[],deficit_blockers:[],unbudgeted_expense_blockers:[]};
  }
  const carry=new Map(carryCandidates(facts,src,dst).map(r=>[String(r.category_id),r]));
  const deficits=[], amounts={carry_forward:0n,return_to_unallocated:0n,savings:0n};
  const rows=facts.categories.filter(c=>c.src).map(c=>{
    const raw=src.get(c.id)??0n, effective=max(raw,0n), funded=cents(c.src_funded), unused=max(funded-effective,0n);
    if(c.src_status==='active' && raw>funded) deficits.push({category_id:id(c.id),category_name:c.name,funded:c.src_funded,actual:money(raw),deficit:money(raw-funded)});
    const forward=carry.get(c.id);
    let reason=null,status='ready';
    if(c.disposed || forward?.status==='already_applied') status='already_applied';
    else if(c.type!=='expense') reason='CATEGORY_NOT_EXPENSE';
    else if(!c.active) reason='CATEGORY_INACTIVE';
    else if(c.src_status!=='active') reason='SOURCE_BUDGET_INACTIVE';
    else if(c.role || unused===0n) status='ineligible';
    else if(c.policy==='savings_account' && c.account?.status!=='active') reason='SAVINGS_REFERENCE_INACTIVE';
    else if(!c.policy) reason='POLICY_UNCONFIGURED';
    else if(c.policy==='carry_forward' && forward?.status!=='ready') reason=forward?.reason??'CARRY_FORWARD_NOT_READY';
    if(reason) status='blocked';
    if(status==='ready' && Object.hasOwn(amounts,c.policy)) amounts[c.policy]+=unused;
    return {category_id:id(c.id),category:category(c),source_budget_id:id(c.src),policy:c.policy,source_final_funded:c.src_funded,
      source_raw_actual:money(raw),source_effective_actual:money(effective),eligible_unused:money(unused),status,blocked_reason:reason,
      savings_account:c.account,cash_confirmation_required:c.policy==null?null:c.policy==='savings_account'};
  });
  const active=new Set(facts.categories.filter(c=>c.src_status==='active').map(c=>c.id));
  const unbudgeted=[...src].filter(([key,value])=>value>0n&&!active.has(key)).map(([key,value])=>({category_id:id(key),actual:money(value)}));
  const material=[...rows].sort(byId).map(r=>[r.category_id,r.source_budget_id,r.policy,r.source_final_funded,r.source_raw_actual,r.source_effective_actual,
    r.eligible_unused,r.status,r.blocked_reason].join('|')).join(';');
  const destGap = cents(facts.funding_obligations?.find(row => row.month === facts.destination)?.outstanding ?? zero);
  const settlement = amounts.return_to_unallocated < destGap ? amounts.return_to_unallocated : destGap;
  const obligationMaterial = facts.funding_obligations?.length ? '|funding:' + JSON.stringify(facts.funding_obligations) : '';
  const fingerprint=md5('month_disposition|'+facts.source+'|'+facts.destination+'|'+material+'|deficits:'+fingerprintText(deficits)+
    '|unbudgeted:'+fingerprintText(unbudgeted)+'|source-funding:'+facts.source_available+'|'+facts.source_free+
    '|destination-funding:'+facts.destination_available+'|'+facts.destination_free+'|savings:'+facts.savings+'|destinations:'+fingerprintText(rows)+obligationMaterial);
  const lifecycle=closeLifecycle(facts.closes);
  const normal=(historicalReview ? facts.source<facts.current : facts.destination===facts.current) && Boolean(facts.source_id);
  const lifecycleEligible=historicalReview ? lifecycle==='fully_reversed' : lifecycle==='open';
  const fundingBlock = fundingCloseBlock(facts,amounts.carry_forward,amounts.return_to_unallocated);
  return {eligible:!fundingBlock && normal && lifecycleEligible,reason:fundingBlock?'FUNDING_OBLIGATION':lifecycle!=='open'?'HISTORICAL_CLOSE_PROTECTED':
    facts.destination!==facts.current?'IMMEDIATELY_COMPLETED_MONTH_ONLY':facts.source_id?null:'SOURCE_MONTH_MISSING',
    close_lifecycle:lifecycle,close_guidance:fundingBlock??guidance[lifecycle]??null,source_month:facts.source,destination_month:facts.destination,
    fingerprint,categories:rows,carry_forward_total:money(amounts.carry_forward),return_to_unallocated_total:money(amounts.return_to_unallocated),
    savings_total:money(amounts.savings),source_available:facts.source_available,source_unallocated:facts.source_free,
    destination_unallocated_before:facts.destination_free,destination_unallocated_after:money(cents(facts.destination_free)+amounts.return_to_unallocated-settlement),
    ...(settlement>0n && {destination_obligation_settlement:money(settlement)}),
    savings_balance_before:facts.savings,savings_balance_after:money(cents(facts.savings)+amounts.savings),
    deficit_blockers:deficits,unbudgeted_expense_blockers:unbudgeted,
    can_apply:!fundingBlock && lifecycleEligible && normal && !deficits.length && !unbudgeted.length && !rows.some(r=>r.status==='blocked') && rows.some(r=>r.status==='ready')};
}

module.exports = { closeLifecycle, dispositionPreview, carryPreview, guidance, fail };
