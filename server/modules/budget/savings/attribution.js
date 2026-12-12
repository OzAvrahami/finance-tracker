'use strict';

const { requireGrant } = require('../activation/executionAuthority');

const { fundingState } = require('../funding/state');
const { closeLifecycle } = require('../close/preview');
const { toMinorUnits: cents, fromMinorUnits: money } = require('../../../utils/money');
const { actualCents } = require('../spending/actualSpending');
const { fingerprint } = require('../income/configuration');
const { requireLocalFundingEnvironment } = require('../shared/localFundingEnvironment');

const max = (a,b) => a > b ? a : b;

const min = (a,b) => a < b ? a : b;

const validId = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;

function reject(message,status=409) { throw Object.assign(new Error(message),{status}); }

function projection(facts,input,enabled) {
  const {close,history,leg,chain,work} = facts;
  const root = history.roots.at(-1);
  const original = root?.legs.find(row=>row.item===leg.id);
  const source = close.categories.find(c=>c.src===leg.budget);
  const period = history.months.find(m=>m.month===close.source);
  const funding = fundingState(period.funding);
  const blockers = [];
  const affected = history.months.map(m=>m.month);
  const cashMonth = leg.cash_date.slice(0,7);
  if (!enabled) blockers.push('תיקון שיוך לחיסכון דורש הרשאה נפרדת שאינה פעילה.');
  if (!root?.owned || root.operation!==leg.root || !original || !['closed','reclosed'].includes(closeLifecycle(close.closes)) ||
      close.source>=close.current || !source || original.account?.id!==leg.account || !chain.every(c=>c.owned) || facts.unverified_legacy)
    blockers.push('יש לאמת את הבעלות על הסגירה, המקור וההיסטוריה לפני תיקון.');
  const deposited = cents(leg.original);
  if (leg.event!=='deposit' || leg.source_kind!=='budget_surplus' || leg.voided || leg.reversed ||
      leg.cash_type!=='expense' || leg.currency!=='ILS' || leg.cash_category!==leg.entry_category || leg.charge_date!==leg.entry_charge_date ||
      leg.entry_payment_source!==leg.payment_source || leg.cash_date!==leg.effective_date ||
      !affected.includes(cashMonth) || cents(leg.deposit)!==deposited || !/^\d+(?:\.\d+)?$/.test(leg.cash_amount) ||
      !exactAmount(leg.cash_amount,deposited))
    blockers.push('יש לאמת את סכום ההפקדה, החשבון, תאריך הכסף והתנועה המקושרת.');
  if (history.months.some(m=>m.month!==close.source && m.history.length))
    blockers.push('חודש יעד כבר נסגר. יש להסדיר תחילה את השפעת התיקון במורד שרשרת ההעברות.');
  const cutoff=BigInt(work.finalized_generation || 0);
  const changedTransactions=history.journal.filter(c=>c.relation_name==='transactions' && BigInt(c.generation)>cutoff);
  const externalMonths = changedTransactions.flatMap(c=>c.affected_months.map(d=>d.slice(0,7))).filter(m=>m!==close.source);
  if (externalMonths.length || work.pending_peers.length || work.related_closed_months.length)
    blockers.push('זוהה שינוי בין חודשי דיווח. יש לסקור את החודשים המקושרים לפני שיוך מתוך חודש המקור.');
  if (work.approval && (work.failure || work.generation!==work.processed ||
      !['reconciled','historical_review'].includes(work.last?.status) ||
      (work.last.status==='historical_review' && (work.last.projection?.delta!=='0.00' || !work.last.final_review_ready || work.last.affected_closed_months?.some(m=>m!==close.source)))))
    blockers.push('יש להשלים את בדיקת ההכנסות והמימון של החודש.');
  if (cents(funding.outstanding)>0n) blockers.push('יש להסדיר את פער המימון לפני שינוי שיוך.');
  const isActive = c=>c?.active && c.type==='expense' && !c.role && c.src_status==='active' && facts.owned_budgets.includes(c.src);
  if (!isActive(source)) blockers.push('תקציב קטגוריית המקור אינו פעיל או שבעלותו לא אומתה.');
  const actuals = new Map();
  for (const r of close.actuals.filter(r=>r.month===close.source)) {
    try { actuals.set(r.category,actualCents(r.amounts,'existing_exact_guard')); }
    catch (error) { if(error.code!=='22003') throw error; actuals.set(r.category,null); }
  }
  const spent = id=>actuals.has(id)?actuals.get(id):0n;
  const netSpent=spent(leg.category);
  const supported = netSpent===null ? null : max(0n,cents(leg.funded_before)-max(0n,netSpent));
  const last = chain.at(-1);
  const prior = last ? cents(last.evidence.category_after) : deposited;
  const shares = new Map(chain.map(c=>[c.evidence.source,cents(c.evidence.source_after)]));
  const sourceShare = shares.get(input.balancing_source) || 0n;
  if ([...shares.values()].reduce((total,share)=>total+share,prior)!==deposited)
    blockers.push('השיוכים הרשומים אינם מסתכמים לסכום ההפקדה. יש לבדוק את שרשרת התיקונים.');
  const target = supported===null ? null : min(supported,deposited);
  const delta = target===null ? 0n : prior-target;
  const sources = close.categories.filter(c=>c.id!==leg.category && isActive(c)).map(c=>{
    const used=spent(c.id);
    return {id:c.id,budget:c.src,name:c.name,funded:c.src_funded,available:used===null?null:money(max(0n,cents(c.src_funded)-max(used,0n)))};
  });
  sources.push({id:'unallocated',budget:null,name:'המימון הפנוי של חודש המקור',funded:funding.free,available:funding.spendable});
  const balancing = sources.find(s=>s.id===input.balancing_source);
  if (target===null) blockers.push('ההוצאה כוללת שברי אגורה. יש לבדוק את הסכום המדויק לפני רישום.');
  else if (supported>deposited) blockers.push('היתרה המיועדת עולה על ההפקדה שבוצעה. יש לסקור בנפרד הפקדה נוספת רק אם קיימת אסמכתה להעברה בפועל.');
  else if (delta===0n) blockers.push('השיוך הרשום תואם את העובדות. אין הפרש לרישום.');
  if (!balancing) blockers.push('בחרו במפורש מקור איזון מאומת מתוך חודש המקור.');
  else if (delta<0n && -delta>sourceShare)
    blockers.push('יש לבחור מקור שנושא במלוא השיוך המוחזר. אין לבצע החזרה חלקית.');
  else if (balancing.available===null) blockers.push('הוצאות מקור האיזון כוללות שברי אגורה. יש לבדוק את התנועות.');
  else if (delta>cents(balancing.available)) blockers.push('היתרה הזמינה במקור האיזון אינה מספיקה. בחרו מקור נתמך אחר או השאירו את ההפרש לבירור.');
  if (delta<0n && source && -delta>cents(source.src_funded)-max(0n,netSpent || 0n))
    blockers.push('החזרת השיוך תצרוך הקצאה שכבר נוצלה.');
  const freeDelta = balancing?.id==='unallocated' ? -delta : 0n;
  const canPost = blockers.length===0;
  const view = {month:close.source,close:leg.root,leg:leg.id,account:original?.account?.name,account_id:leg.account,
    entry:leg.entry,transaction:leg.transaction,cash_date:leg.cash_date,payment_source:leg.payment_source,
    deposited:money(deposited),category:leg.category,category_name:source?.name,category_before:money(prior),
    category_after:target===null?null:money(target),supported_attribution:supported===null?null:money(supported),
    variance:supported===null?null:money(deposited-supported),undeposited:supported===null?null:money(max(0n,supported-deposited)),
    source:input.balancing_source,source_name:balancing?.name,source_before:money(sourceShare),source_after:target===null || !balancing || sourceShare+delta<0n?null:money(sourceShare+delta),
    attribution_delta:target===null?null:money(delta),
    sources,reason:input.reason,predecessor:last?.operation || null,chain:chain.map(c=>({operation:c.operation,reason:c.evidence.reason,
      category_after:c.evidence.category_after,source_after:c.evidence.source_after,source_name:c.evidence.source_name})),
    funded_at_close:leg.funded_before,reviewed_spending:netSpent===null?null:money(netSpent),
    transaction_evidence:changedTransactions.filter(c=>[c.coordinates?.before?.category,c.coordinates?.after?.category]
      .some(id=>id===leg.category || id===balancing?.id)).map(c=>({generation:c.generation,records:c.receipt_ids,coordinates:c.coordinates})),
    affected_months:[...new Set([...affected,...externalMonths,...work.pending_peers,...work.related_closed_months])].sort(),
    downstream:history.months.filter(m=>m.month!==close.source).map(m=>({month:m.month,closes:m.history.length})),
    funding_before:funding,funding_after:canPost?{...funding,allocated:money(cents(funding.allocated)-freeDelta),
      free:money(cents(funding.free)+freeDelta),spendable:money(cents(funding.spendable)+freeDelta)}:null,
    category_allocation_before:source?.src_funded,category_allocation_after:canPost?money(cents(source.src_funded)+delta):null,
    balancing_allocation_before:balancing?.funded,balancing_allocation_after:canPost?money(cents(balancing.funded)-delta):null,
    account_balance:leg.account_balance,cash_change:'0.00',savings_change:'0.00',funding_change:'0.00',blockers,can_apply:canPost};
  return {view:{...view,fingerprint:fingerprint([facts,input,view])},movement:money(max(delta,-delta)),
    from_budget:delta>0n?balancing?.budget:leg.budget,to_budget:delta>0n?leg.budget:balancing?.budget};
}

function exactAmount(raw,expected) {
  const [whole,fraction='']=raw.split('.');
  return !/[1-9]/.test(fraction.slice(2)) && cents(whole+'.'+fraction.padEnd(2,'0').slice(0,2))===expected;
}

async function review(db,principal,input,enabled) {
  const {month,leg,balancing_source=null,reason=''}=input;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !validId(leg) ||
      (balancing_source!==null && balancing_source!=='unallocated' && !validId(balancing_source)) ||
      (input.source_month!=null && input.source_month!==month) || (input.balancing_month!=null && input.balancing_month!==month) ||
      typeof reason!=='string' || reason.length>1000) reject('פרטי בקשת השיוך אינם תקינים.',400);
  const {data,error}=await db.rpc('budget_savings_attribution_facts',{p_actor:principal.p_actor,p_scope:principal.p_scope,p_month:month,p_leg:leg});
  if(error) throw error;
  if(!data) reject('לא נמצאה הפקדה מקושרת בבעלות מאומתת.',403);
  return {expected:data,...projection(data,{balancing_source,reason:reason.trim()},enabled)};
}

async function prepare(db,identity,args,enabled,grant) {
  if (grant) {
    requireGrant(grant, db, identity, args.month, 'attribution');
    enabled = true;
  }
  if (!grant) requireLocalFundingEnvironment(db);
  if(!enabled || args.confirmed!==true || typeof args.reason!=='string' || !args.reason.trim()) reject('יש להזין סיבה ולאשר במפורש את תיקון השיוך.');
  const {expected,view,movement,from_budget,to_budget}=await review(db,identity,args,enabled);
  if(args.preview_fingerprint!==view.fingerprint) reject('הנתונים השתנו. יש לרענן ולאשר סקירה חדשה.');
  if(!view.can_apply) reject(view.blockers[0]);
  const {sources,chain,...audit}=view;
  return {args:{p_request_key:identity.p_key,month:view.month,leg:view.leg,expected,fingerprint:identity.p_hash,
    evidence:{...audit,movement,from_budget,to_budget}}};
}

module.exports = { prepare, projection, review };
