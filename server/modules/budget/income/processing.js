'use strict';

const { planFundingChange, incomeEffect } = require('../funding/adjustment');
const { requireGrant } = require('../activation/executionAuthority');
const { requireLocalFundingEnvironment } = require('../shared/localFundingEnvironment');
const { review, previewDecision, currentResult, rpc } = require('./review');
const { invalid } = require('../forecast/calculation');
const { createHash } = require('node:crypto');
const { readFacts: fundingReadFacts } = require('../funding/facts');
const { fingerprint } = require('./configuration');

async function prepareReview(db,id,params,allowFunding=false,grant) {
  if(allowFunding) requireLocalFundingEnvironment(db);
  if (grant) {
    requireGrant(grant, db, id, params.p_month, 'review');
    allowFunding = true;
  }
  const s=await review(db,{p_actor:id.p_actor,p_scope:id.p_scope},params.p_month);
  if(params.input.confirmed!==true) invalid('נדרש אישור מפורש.');
  const preview=previewDecision(s,params.input);
  if(preview.impact_fingerprint!==params.input.impact_fingerprint) invalid('נדרשת סקירת השפעה עדכנית.',409);
  if (preview.decision.kind==='observation') {
    return {args:{p_request_key:id.p_key,p_month:params.p_month,generation:s.work.generation,
      expected:s.inputs.funding,decision:preview.decision,impact:{month:params.p_month,financial_effect:false}}};
  }
  if ((s.work.pending_peers.length || s.work.related_closed_months.length) && preview.proposed.delta!=='0.00') invalid('התקבול עבר בין חודשים. יש להשלים התאמה משותפת או סקירה היסטורית לפני השינוי.',409);
  if(!allowFunding && (preview.decision.action==='independent' || (s.work.approval && preview.proposed.delta!=='0.00'))) invalid('פרסום שינוי המימון ממתין לאימות בסביבה מורשית.',409);
  const effect=allowFunding && preview.effect && preview.proposed.delta!=='0.00' ? preview.effect : null;
  return {args:{p_request_key:id.p_key,p_month:params.p_month,generation:s.work.generation,expected:s.inputs.funding,
    ...(effect && {effect,fingerprint:id.p_hash}),decision:preview.decision,impact:preview.proposed}};
}

// The identity is a function of the durable scope, reporting month and serialized generation.
function systemKey(scope,month,generation) {
  const hex=createHash('sha256').update(JSON.stringify(['budget-income-v1',scope,month,generation])).digest('hex').slice(0,32);
  return [hex.slice(0,8),hex.slice(8,12),'8'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20)].join('-');
}

async function historicalImpact(db,month,funding) {
  const months=new Map([[month,funding]]);
  const transfers=[];
  for (const [source,facts] of months) {
    for (const entry of facts.entries) {
      for(const leg of entry.links || []) {
        const destination=leg.destination_month;
        if(leg.source_month!==source || !destination || destination<=source) continue;
        transfers.push({source,destination,entry:entry.id,operation:entry.operation_id,item:leg.id,
          kind:leg.kind,reversal:entry.reversed_by_operation_id || null});
        if(!months.has(destination)) months.set(destination,await fundingReadFacts(db,destination));
      }
    }
  }
  return {reporting_month:month,months:[...months.keys()],transfers};
}

// All changes through the receipt's ending generation committed in the authorized close.
function onlyFinalizationWrites(row) {
  const versions=[row.work.finalized_generation,row.work.last?.approved_correction_generation].filter(value=>value!=null);
  const ending=versions.reduce((latest,value)=>BigInt(value)>BigInt(latest??0)?value:latest,null);
  if (ending==null || row.work.last?.status!=='reconciled' || !currentResult(row) || row.projection.delta!=='0.00') return false;
  return row.work.changes.every(change=>BigInt(change.generation)<=BigInt(ending) ||
    (change.relation_name==='budget_income_results' && change.kind==='repair'));
}

async function processMonth(db,principal,month,{allowFunding=false,repair=false,grant,action='worker'}={}) {
  if(allowFunding) requireLocalFundingEnvironment(db);
  if (grant) {
    if (!['worker','repair'].includes(action)) invalid('הרשאה לא תקינה.',403);
    requireGrant(grant, db, principal, month, action);
    allowFunding = true;
  }
  const s=await review(db,principal,month);
  if (grant && (s.closed || s.work.related_closed_months.length)) return {status:'historical_review'};
  if (!s.work.approval && !s.closed) return {status:'awaiting_approval'};
  const args={...principal,p_month:month,p_generation:s.work.generation};
  if(s.work.processed===s.work.generation) {
    const previousStatus=s.work.last?.status;
    const fundingMismatch=previousStatus==='reconciled' && s.projection.delta!=='0.00';
    if(!repair && !fundingMismatch && currentResult(s) && !(allowFunding && previousStatus==='activation_required')) return s.work.last;
    if(!await rpc(db,'refresh_budget_income_job',args)) return {status:'pending'};
    return processMonth(db,principal,month,grant ? {grant,action} : {allowFunding});
  }
  const states=new Map([[month,s]]);
  // Receipt moves can span more than two open months before the worker runs. Resolve the
  // transitive set first and persist all source and destination changes in one transaction.
  for (const row of states.values()) {
    const related=new Set(row.work.changes.filter(c=>c.relation_name==='transactions' && [c.coordinates?.before?.movement,c.coordinates?.after?.movement].includes('income')).flatMap(c=>c.affected_months).map(day=>day.slice(0,7)));
    for (const other of related) {
      if(states.has(other)) continue;
      const peer=await review(db,principal,other);
      if (grant && (peer.closed || peer.work.related_closed_months.length)) return {status:'historical_review'};
      if(peer.work.approval && peer.work.generation!==peer.work.processed) states.set(other,peer);
    }
  }
  const jobs=[];
  try {
    const closedMonths=[...new Set([...states].flatMap(([key,row])=>[
      ...(row.closed && !onlyFinalizationWrites(row) ? [key] : []),...row.work.related_closed_months,
    ]))].sort();
    const historical=closedMonths.length>0;
    for (const key of [...states.keys()].sort()) {
      const row=states.get(key),generation=row.work.generation;
      const claim={...principal,p_month:key,p_generation:generation};
      const token=await rpc(db,'claim_budget_income_job',claim);
      if(!token) {
        for(const job of jobs) await rpc(db,'release_budget_income_job',{p_token:job.p_token,p_error:null});
        return {status:'pending'};
      }
      const job={...claim,p_token:token};jobs.push(job);
      const changed=row.projection.delta!=='0.00';
      let status='reconciled';
      if(historical) status='historical_review';
      else if(changed && !allowFunding) status='activation_required';
      const effect=status==='reconciled' && changed ? incomeEffect(row.inputs.funding,row.projection) : null;
      const evidence={status,month:key,generation,facts_digest:row.identity,approval_revision:row.work.approval_revision,
        final_review_ready:!row.projection.needs_review.length && row.projection.pending.every(o=>o.acknowledged) &&
          row.projection.sources.every(line=>line.completion_confirmed && line.remaining==='0.00'),
        historical_case:historical ? await historicalImpact(db,key,row.inputs.funding) : null,
        projection:row.projection,corrections:row.corrections,changes:row.work.changes,affected_closed_months:closedMonths,closed:row.closed,effect};
      Object.assign(job,{p_key:systemKey(principal.p_scope,key,generation),p_digest:fingerprint(evidence),
        p_evidence:evidence,p_expected:row.inputs.funding,p_effect:effect});
    }
    if (grant) requireGrant(grant, db, principal, month, action);
    const results=await rpc(db,'finish_budget_income_group',{p_jobs:jobs});
    return results[month];
  } catch(error) {
    for (const job of jobs) await rpc(db,'release_budget_income_job',{p_token:job.p_token,p_error:String(error.code || 'retry_required')});
    throw error;
  }
}

module.exports = { prepareReview, systemKey, processMonth };
