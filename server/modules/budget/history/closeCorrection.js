'use strict';

const { requireGrant } = require('../activation/executionAuthority');

const { blocker, finalIncome } = require('../close/review');
const { closeLifecycle, dispositionPreview, carryPreview } = require('../close/preview');
const { compare, add, subtract } = require('../../../utils/money');
const { validate: closeReversalValidate } = require('../close/reverseClose');
const { composeBudgetResult: monthStateComposeBudgetResult } = require('../reporting/monthState');
const { spendingPlans: spendingPlanSpendingPlans } = require('../planning/spendingPlan');
const { breakdown: fundingBreakdown } = require('../funding/state');
const { readFacts } = require('../close/disposition');
const { review: processingReview, correctionDigest: processingCorrectionDigest } = require('../income/review');
const { fingerprint } = require('../income/configuration');
const { requireLocalFundingEnvironment: processingRequireLocalFundingEnvironment } = require('../shared/localFundingEnvironment');

function reject(message, code='23514') { throw Object.assign(new Error(message), {code}); }

const guidance = {
  ownership:'יש לאמת את הבעלות על הסגירה ועל הביטול לפי היסטוריית הפעולות.',
  reversal:'נדרש ביטול מלא ומתועד של הסגירה הקודמת. בדקו את פעולת הסגירה ואת כל ההעברות המקושרות.',
  downstream:'יש לסקור את הסגירות בחודשי היעד לפני שינוי ההעברה. בדקו את החודשים המושפעים להלן.',
  destination:'יעד ההעברה המקורי אינו ניתן לאימות. יש לבדוק את ההעברה המקורית לפני אישור תיקון.',
  new_category:'לקטגוריה זו אין יעד מתועד בסגירה המקורית. נדרשת החלטת בעלים מפורשת על היעד.',
  savings:'הסגירה המקורית כוללת הפקדה לחשבון חיסכון. יש לבדוק את ההפקדה ואת התנועה המקושרת לפני תיקון כספי.',
  income:'יש להסדיר את השינוי בהכנסות ובמימון של החודש הסגור לפני סגירה חוזרת.',
  linked_months:'התיקון נוגע לתנועות ביותר מחודש אחד. יש לבדוק את כל חודשי הדיווח לפני ביצוע השינוי.',
  activation:'תיקון היסטורי דורש הרשאה נפרדת שאינה פעילה.'
};

function historicalBlock(code,extra={}) {
  return {...blocker('HISTORICAL_INCOME'),code,explanation:guidance[code],...extra};
}

async function scopedFacts(db,principal,name,month) {
  const {data,error}=await db.rpc(name,{p_actor:principal.p_actor,p_scope:principal.p_scope,p_month:month});
  if(['PGRST202','42883'].includes(error?.code)) reject('סקירת תיקון היסטורי דורשת גרסת מסד נתונים תואמת. יש לבדוק את גרסת היישום והמסד לפני אישור.');
  if(error) throw error;
  if(!data) reject(guidance.ownership,'42501');
  return data;
}

function recordedPlan(facts,evidence) {
  const root=evidence.roots.at(-1);
  const lifecycle=closeLifecycle(facts.closes);
  const last=facts.closes.at(-1);
  const blockers=[];
  if(!root?.owned || (last?.reversal && !root.reversal_owned)) blockers.push(historicalBlock('ownership'));
  if(lifecycle!=='fully_reversed') blockers.push(historicalBlock('reversal'));
  if(!root || root.operation!==last?.operation || !facts.destination_id || root.destination_id!==facts.destination_id)
    blockers.push(historicalBlock('destination'));
  const downstream=evidence.months.filter(m=>m.month!==facts.source && m.history.length);
  if(downstream.length) blockers.push(historicalBlock('downstream',{months:downstream.map(m=>m.month)}));
  const byCategory=new Map();
  for(const leg of root?.legs || []) {
    const legs=byCategory.get(leg.category) || [];
    legs.push(leg);
    byCategory.set(leg.category,legs);
  }
  const categories=facts.categories.map(c=>{
    const legs=byCategory.get(c.id) || [];
    const leg=legs.length===1 ? legs[0] : null;
    const policy=leg?.kind==='savings_transfer' ? 'savings_account' : leg?.policy;
    return {...c,policy:policy || null,account:leg?.account || null};
  });
  const historicalFacts={...facts,categories};
  const plan=dispositionPreview(historicalFacts,{historicalReview:true});
  for(const row of plan.categories) {
    const id=String(row.category_id);
    const context={category_id:id,name:row.category.name};
    const legs=byCategory.get(id) || [];
    const leg=legs[0];
    if(!legs.length && compare(row.eligible_unused)>0 && row.status!=='ineligible') blockers.push(historicalBlock('new_category',context));
    if(leg && (legs.length!==1 || leg.source_budget!==String(row.source_budget_id) ||
        !['carry_forward','return_to_unallocated','savings','savings_account'].includes(row.policy) ||
        (row.policy!=='savings_account' && leg.destination_id!==facts.destination_id) ||
        (row.policy==='carry_forward' && leg.destination_budget!==categories.find(c=>c.id===id)?.dst)))
      blockers.push(historicalBlock('destination',context));
    if(row.policy==='savings_account') blockers.push(historicalBlock('savings',context));
    if(row.status==='blocked' && (legs.length || row.blocked_reason!=='POLICY_UNCONFIGURED'))
      blockers.push(blocker(row.blocked_reason,context));
  }
  for(const leg of root?.legs || []) if(!plan.categories.some(r=>String(r.category_id)===leg.category)) blockers.push(historicalBlock('destination',{category_id:leg.category}));
  for(const row of plan.precision_blockers || []) blockers.push(row);
  for(const row of plan.deficit_blockers) blockers.push(blocker('SOURCE_DEFICIT',{category_id:row.category_id,amount:row.deficit,name:row.category_name}));
  for(const row of plan.unbudgeted_expense_blockers) blockers.push(blocker('SOURCE_UNBUDGETED',{category_id:row.category_id,amount:row.actual}));
  if(plan.reason==='FUNDING_OBLIGATION') blockers.push(blocker('FUNDING_OBLIGATION',{explanation:plan.close_guidance}));
  return {plan,blockers,root,last,carry:carryPreview(historicalFacts,{historicalReview:true})};
}

async function reversalImpact(db,facts,root,lifecycle) {
  if(!root?.owned || !['closed','reclosed'].includes(lifecycle)) return null;
  const {data,error}=await db.rpc('budget_close_reversal_facts',{p_kind:'close',p_id:root.operation});
  if(error) throw error;
  try {closeReversalValidate('close',data);}
  catch(reason) {
    return {supported:false,reason:root.legs.some(leg=>leg.kind==='savings_transfer')?guidance.savings:
      'יש לבדוק את ההקצאות, ההוצאות והסגירות בחודש היעד לפני ביטול ההעברה.'};
  }
  const categories=facts.categories.map(c=>{
    const legs=root.legs.filter(l=>l.category===c.id);
    if(legs.length!==1) return c;
    const l=legs[0];
    return {...c,src_funded:add(c.src_funded,l.original),dst_funded:l.policy==='carry_forward' && c.dst_funded?
      subtract(c.dst_funded,l.original):c.dst_funded,policy:l.policy,account:l.account,disposed:false,applied:false};
  });
  const plan=dispositionPreview({...facts,categories},{historicalReview:true});
  return {supported:true,operation:root.operation,items:root.legs.map(l=>({category:l.category,restore:l.original,
    policy:l.policy,destination:l.destination_month,corrected_unused:plan.categories.find(r=>String(r.category_id)===l.category)?.eligible_unused || null}))};
}

async function monthImpacts(db,principal,historical) {
  const known=new Map(historical.months.map(row=>[row.month,row.plans]));
  const load=async month=>{
    if(!known.has(month)) known.set(month,await scopedFacts(db,principal,'budget_spending_plan_facts',month));
    return known.get(month);
  };
  const months=[];
  for(const row of historical.months) {
    if(!row.state?.budget_month_facts_v1) reject('נתוני ההקצאות והתכנון לסקירת החודש אינם זמינים בגרסת המסד. יש להשלים את אימות הגרסה.');
    const state=monthStateComposeBudgetResult(row.state);
    const plans=await spendingPlanSpendingPlans(state,load);
    const funding=fundingBreakdown(row.funding);
    months.push({month:row.month,funding,history:row.history,plans,
      categories:state.categories.map(c=>({category_id:c.category_id,name:c.categories?.name,
        allocated:c.final_funded,spent:c.actual_spent,plan:plans.categories[String(c.category_id)]?.amount}))});
  }
  return months;
}

async function review(db,principal,month,allow=false) {
  if(!/^\d{4}-(0[1-9]|1[012])$/.test(month)) reject('יש לבחור חודש תקין.','22023');
  const facts=await readFacts(db,month);
  const historical=await scopedFacts(db,principal,'budget_historical_close_facts',month);
  const final=await scopedFacts(db,principal,'budget_final_close_facts',month);
  const {plan,blockers,root,last,carry}=recordedPlan(facts,historical);
  const previous=final.history.find(h=>h.operation===last?.operation);
  let income={mode:'manual',snapshot:null};
  let corrected=null,recloseResult=null;
  if(final.work.approval) {
    const fresh=await processingReview(db,{p_actor:principal.p_actor,p_scope:principal.p_scope},month);
    corrected=fresh.projection;
    recloseResult={status:'reconciled',projection:corrected,facts_digest:fresh.identity,
      historical_identity:processingCorrectionDigest(fresh.work,fresh.inputs,corrected),changes:[],affected_closed_months:[]};
    if(fresh.work.generation!==final.work.generation) reject('הסקירה השתנתה. יש לרענן את הנתונים.','40001');
    if(fresh.work.generation!==fresh.work.processed || fresh.work.failure)
      blockers.push(blocker(fresh.work.failure?'FAILED_INCOME':'PENDING_INCOME'));
    if(corrected.delta!=='0.00') blockers.push(historicalBlock('income'));
    income=finalIncome({...final.work,last:{status:'reconciled',projection:corrected,facts_digest:fresh.identity}},final.funding);
    blockers.push(...income.blockers);
  }
  const cutoff=[final.work.finalized_generation,historical.income_corrections.at(-1)?.ending_generation].reduce(
    (highest,value)=>BigInt(value || 0)>BigInt(highest)?value:highest,'0');
  const changes=historical.journal.filter(c=>BigInt(c.generation)>BigInt(cutoff));
  const related=new Set([...final.work.pending_peers,...changes.filter(c=>c.relation_name==='transactions').flatMap(c=>c.affected_months.map(d=>d.slice(0,7)))]);
  related.delete(month);
  if(related.size) blockers.push(historicalBlock('linked_months',{months:[...related].sort()}));
  const zero=!plan.categories.some(c=>c.status==='ready');
  if(zero && !final.work.approval && !previous?.finalization?.zero_transfer) blockers.push(blocker('NO_READY_CATEGORIES'));
  if(!allow) blockers.push(historicalBlock('activation'));
  if(!facts.source_id || facts.source>=facts.current) blockers.push(blocker('SOURCE_MONTH_MISSING'));
  const months=await monthImpacts(db,principal,historical);
  const reversal_impact=await reversalImpact(db,facts,root,plan.close_lifecycle);
  const token=fingerprint([facts,historical,final,corrected,months,reversal_impact]);
  const view={month,reversal_impact,destination:facts.destination,lifecycle:plan.close_lifecycle,original:root?.operation,
    reversal:last?.reversal,previous:previous?.finalization,approvals:final.approvals,original_legs:root?.legs || [],
    changes,last_case:final.work.last?.historical_case,months,approved_forecasts:historical.approved_forecasts,income_history:historical.income_corrections,
    receipts:corrected?.receipts || [],sources:corrected?.sources || [],pending:corrected?.pending || [],advances:corrected?.advances || [],
    corrected_income:income.snapshot,expenses:facts.actuals,history:historical.corrections,plan,blockers,zero_transfer:zero,
    can_apply:plan.eligible && !blockers.length,fingerprint:token};
  return {view,facts,historical,final,carry,recloseResult};
}

async function prepare(db,id,args,allow,grant) {
  if (grant) {
    requireGrant(grant, db, id, args.p_source_month, 'reclose');
    allow = true;
  }
  if(!allow) reject(guidance.activation);
  if (!grant) processingRequireLocalFundingEnvironment(db);
  if(args.confirmed!==true || typeof args.p_reason!=='string' || !args.p_reason.trim() || args.p_reason.length>1000)
    reject('נדרשים סיבה מפורטת ואישור מפורש לתיקון.','22023');
  const {view,facts,historical,final,carry,recloseResult}=await review(db,id,args.p_source_month,allow);
  if(view.fingerprint!==args.p_preview_fingerprint) reject('ההשפעה השתנתה. יש לפתוח סקירה חדשה ולאשר שוב.','40001');
  if(!view.can_apply) reject(view.blockers[0]?.explanation || guidance.reversal);
  const correction={original:view.original,reversal:view.reversal,reason:args.p_reason.trim(),
    preview:view.fingerprint,original_legs:view.original_legs,months:view.months.map(m=>m.month),changes:view.changes};
  const finalization={month:view.month,destination:view.destination,mode:view.corrected_income?'forecast':'manual',
    zero_transfer:view.zero_transfer,preview:view.fingerprint,income:view.corrected_income,approvals:view.approvals};
  return {args:{...args,fingerprint:id.p_hash,plan:view.plan,carry,cash:[],expected:facts,historical_expected:historical,
    final_expected:final,reclose_result:recloseResult,historical_correction:correction,income_finalization:finalization}};
}

module.exports = { prepare, scopedFacts, recordedPlan, monthImpacts, review };
