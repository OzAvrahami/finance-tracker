'use strict';

const { toMinorUnits: cents, fromMinorUnits: money } = require('../../../utils/money');
const { actualCents } = require('../spending/actualSpending');

const max = (a,b) => a>b?a:b;

function fail(code,message) { throw Object.assign(new Error(message),{code}); }

function reversal(facts,unbudgeted) {
  if (!facts || facts.reverses !== null || (unbudgeted ? facts.kind !== 'unbudgeted_resolution' || facts.action !== 'apply'
    : !['reallocation','deficit_resolution'].includes(facts.kind))) fail('P0002','Original allocation action does not exist');
  const state=facts.state;
  if (facts.month!==state.current) {
    if (state.closed) fail('23514','BUDGET_MONTH_ALREADY_CLOSED: historical correction required');
    if (facts.month!==state.previous) fail('23514','BUDGET_ACTION_MONTH_FORBIDDEN: select an eligible month');
  }
  if (facts.reversed) fail('23505','Action has already been reversed');
  let required=0n, release=0n, reserve=0n;
  for (const leg of facts.legs) {
    const amount=cents(leg.amount);
    if (leg.kind==='category' && !leg.destination) required+=amount;
    if (facts.budget && leg.destination===facts.budget) release+=amount;
    if (leg.kind==='savings') reserve+=amount;
  }
  const category=state.categories.find(r=>r.budget===facts.budget && facts.budget!==null);
  const funded=cents(category?.funded??'0');
  const amount=cents(facts.amount);
  const blocked=unbudgeted?'UNBUDGETED_RESOLUTION_REVERSAL_BLOCKED':'FUNDING_ACTION_REVERSAL_BLOCKED';
  if (required>cents(state.unallocated) || release>funded || (unbudgeted && (category?.lifecycle!=='active' || funded<amount))) {
    fail('23514',blocked+': insufficient funding or changed lifecycle');
  }
  const raw=actualCents(category?.expenses??[],release>0n?{month:facts.month,category:category?.name}:null);
  if (facts.kind==='reallocation' && release>max(0n,funded-max(raw,0n))) fail('23514',blocked+': destination funds have been spent');
  return {reserve:money(reserve),actual:money(raw),retained:money(max(raw,0n)),funded:money(funded),after:money(funded-amount),
    deficit_after:money(max(raw-(funded-amount),0n)),date:unbudgeted?(facts.month===state.current?state.today:state.end_date):facts.month+'-01'};
}

async function prepareResolutionReversal(db,identity,unbudgeted,args) {
  const item=unbudgeted?args.p_event_id:args.p_action_id;
  const type=unbudgeted?'unbudgeted_resolution_reversal':'funding_action_reversal';
  const fingerprint=(unbudgeted?'unbudgeted_resolution_reverse|':'funding_action_reverse|')+item;
  const receipt=await db.rpc('owned_budget_receipt',{p_actor:identity.p_actor,p_scope:identity.p_scope,p_key:identity.p_key});
  if (receipt.error) throw receipt.error;
  if (receipt.data?.state==='committed') {
    if(receipt.data.digest!==identity.p_hash) fail('23505','Request key conflict');
    return {cached:receipt.data.result};
  }
  const prior=receipt.data?.state==='historical';
  if (prior && (receipt.data.operation_type!==type || receipt.data.fingerprint!==fingerprint)) fail('23505','Request key conflict');
  const {data:facts,error}=await db.rpc('budget_resolution_reversal_facts',{p_item:item});
  if(error) throw error;
  if(!facts) fail('P0002','Original financial action does not exist');
  return {args:{...args,expected:facts,fingerprint,effect:prior?null:reversal(facts,unbudgeted)}};
}

module.exports = { prepareResolutionReversal };
