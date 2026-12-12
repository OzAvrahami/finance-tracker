'use strict';

const { sumExact } = require('../income/reconciliation');
const { publicReview: processingPublicReview, review: processingReview } = require('../income/review');
const { breakdown, postedSources } = require('../funding/state');
const { present: incomePresent, fingerprint: incomeFingerprint } = require('../income/configuration');
const money = require('../../../utils/money');
const { actualCents } = require('../spending/actualSpending');
const { composeBudgetResult } = require('./monthState');
const { spendingPlans: spendingPlanSpendingPlans } = require('../planning/spendingPlan');

const zero = '0.00';

const difference = (a,b) => sumExact([a,b.startsWith('-') ? b.slice(1) : '-'+b]);

function composeDashboard(state,raw,s,canPublish,plans) {
  const {work,projection:p,forecastState:{view,facts}}=s;
  const review=processingPublicReview(s);
  const fund=breakdown(facts.funding);
  const approved=Boolean(work.approval);
  const config=facts.periods[3];
  const receiptConfig=incomePresent(config,config.cash.map(r=>r.id),state.month);
  const byId=new Map(receiptConfig.receipts.map(r=>[r.id,r]));
  const receipts=p.receipts.map(r=>({id:r.id,category:r.category,source:r.association?.id || null,line:approved ? r.line_id : null,
    date:r.date,amount:r.amount,state:r.state,genuine:r.classification==='income',
    historically_eligible:byId.get(r.id)?.historically_eligible===true,exclusion_reason:byId.get(r.id)?.exclusion_reason}));
  const genuine=receipts.filter(r=>r.genuine);
  const actual=sumExact(genuine.map(r=>r.amount));
  const expenses=sumExact(raw.budget_month_facts_v1.cash_rows);
  const planned = plans.total;
  const active = state.categories.filter(row => row.is_active_budget);
  const positiveBalances = money.sum(active.filter(row => money.compare(row.remaining) > 0).map(row => row.remaining));
  const deficits = money.sum(active.map(row => row.deficit));
  const retainedCategories = state.categories.filter(row => !row.is_active_budget && row.final_funded && money.compare(row.final_funded) > 0)
    .map(row => ({id:row.category_id, name:row.categories?.name, amount:row.final_funded}));
  const remaining=approved ? p.remaining : null;
  // An unresolved receipt may already satisfy an open expectation. Withhold the combined
  // projection until its identity/completion is reviewed. Actual receipts remain visible.
  const overlap=approved && p.sources.some(line=>!line.completion_confirmed && line.remaining!=='0.00' &&
    receipts.some(r=>r.genuine && (p.needs_review.includes(r.id) || (r.state==='excluded' && r.source &&
      r.source===s.inputs.lines.find(l=>l.id===line.id)?.source && !line.remaining_confirmed))));
  const effective=approved && !overlap ? sumExact([actual,remaining]) : null;
  const held=approved && (review.status!=='reconciled' || p.delta!==zero || work.related_closed_months.length>0);
  const sourceRows=p.sources.map(line=>{
    const definition=s.inputs.lines.find(l=>l.id===line.id);
    const historical=receiptConfig.categories.find(c=>c.id===definition.category);
    return {...line,source:definition.source,dates:definition.dates,category:definition.category,
      historically_eligible:historical?.included ?? null};
  });
  const cause=fund.obligation_events.filter(e=>money.compare(e.change)>0).at(-1);
  const byCategory = new Map();
  for (const row of raw.budget_month_facts_v1.expenses) {
    const key = String(row.category_id);
    if (!byCategory.has(key)) byCategory.set(key, []);
    byCategory.get(key).push(row);
  }
  const releaseCapacity = Object.fromEntries(active.map(category => {
    try {
      const spent = actualCents(byCategory.get(String(category.category_id)) || [], {month:state.month,category:category.category_id});
      const balance = money.toMinorUnits(category.final_funded) - (spent > 0n ? spent : 0n);
      return [category.budget_id,money.fromMinorUnits(balance > 0n ? balance : 0n)];
    } catch (error) {
      if (error.code !== 'BUDGET_REDUCTION_PRECISION') throw error;
      return [category.budget_id,zero];
    }
  }));
  const releasable = money.sum(Object.values(releaseCapacity));
  const release=money.compare(fund.outstanding,releasable)>0 ? releasable : fund.outstanding;
  const sources=postedSources(fund,p.advances);
  return {month:state.month, status:review.status, approved, closed:s.closed, can_publish:canPublish,
    calculation:{suggested:(work.approval?.origin || view.origin).suggested_total,
      original:work.original_total,latest:work.approval?.total ?? null,draft:view.last_state==='draft' ? view.draft_total : null,
      coverage:(work.approval?.origin || view.origin).months.map(m=>({month:m.month,status:m.status,reliable:m.reliable})),
      actual,included:p.actual,funded_actual:approved ? (held ? null : p.actual) : zero,excluded:sumExact(genuine.filter(r=>r.state==='excluded').map(r=>r.amount)),
      undecided:sumExact(genuine.filter(r=>p.needs_review.includes(r.id)).map(r=>r.amount)),
      remaining,effective_income:approved ? p.target : null,exact:approved ? p.exact : null,remainder:p.remainder,
      variance:review.forecast_difference,component_target:p.component_target,delta:p.delta},
    planning:{planned,expenses,actual_result:difference(actual,expenses),effective,expected_result:effective===null || planned===null ? null : difference(effective,planned),overlap,unresolved_categories:plans.unresolved},
    funding:{posted:fund.posted,supported:fund.supported,signed_target:fund.net,allocated:fund.allocated,
      retained:fund.retained,retained_categories:retainedCategories,category_release_capacity:releaseCapacity,positive_balances:positiveBalances,deficits,reserve:state.savings?.balance ?? zero,outstanding:fund.outstanding,capacity:held || s.closed ? zero : fund.spendable,
      held:Boolean(held),sources,incoming:money.add(sources.carryover,sources.returned),release_required:release,
      replacement_after_release:money.subtract(fund.outstanding,release),cause:cause?.reason || null},
    sources:approved ? sourceRows : [],receipts,pending:p.pending,advances:p.advances,historical:review.status==='historical_review' || work.related_closed_months.length>0,
    needs_review:p.needs_review.length};
}

function categoryCompositionMatches(row) {
  if (row.final_funded == null || row.effective_base == null) return null;
  const additions = [row.effective_base,row.incoming_carryover,row.incoming_reallocation_resolution,
    row.incoming_unbudgeted_resolution,row.unused_disposition_adjustment,row.other_adjustments];
  const releases = [row.outgoing_carryover,row.outgoing_reallocation,row.outgoing_unbudgeted_resolution];
  return money.compare(money.subtract(money.sum(additions),money.sum(releases)),row.final_funded) === 0;
}

async function dashboardMonth(db,principal,month,canPublish) {
  const read=async()=>{
    const {data,error}=await db.rpc('get_funded_budget_month',{p_month:month});
    if(error)throw error;
    return data;
  };
  const before=await read();
  const review=await processingReview(db,principal,month);
  const state=composeBudgetResult(before);
  const plans=await spendingPlanSpendingPlans(state,async period=>{
    const {data,error}=await db.rpc('budget_spending_plan_facts',{...principal,p_month:period});
    if (error) throw error;
    if (!data) throw Object.assign(new Error('אין הרשאה לקריאת תכנון התקציב.'),{status:403});
    return data;
  });
  const after=await read();
  if(incomeFingerprint(before)!==incomeFingerprint(after)) throw Object.assign(new Error('הנתונים השתנו בזמן הטעינה. יש לרענן את החודש.'),{code:'PT409',status:409});

  const funding=review.forecastState.facts.funding;
  if (money.compare(funding.posted,state.funding.available) || money.compare(funding.allocated,state.funding.total_allocated)) {
    throw Object.assign(new Error('המסגרת השתנתה. יש לרענן את הסקירה.'),{code:'PT409',status:409});
  }
  const dashboard = composeDashboard(state,after,review,canPublish,plans);
  const {positive_balances, deficits, category_release_capacity} = dashboard.funding;
  return {...state, funding:{...state.funding,positive_balances,deficits}, dashboard,
    categories:state.categories.map(row=>({...row,spending_plan:plans.categories[row.category_id] ?? null,
      release_capacity:category_release_capacity[row.budget_id] ?? zero,
      composition_reconciled:categoryCompositionMatches(row)}))};
}

module.exports = { composeDashboard, dashboardMonth };
