'use strict';

const { fail, carryPreview, closeLifecycle, guidance } = require('./preview');
const { readFacts } = require('./disposition');

async function prepareCarry(db,identity,args) {
  const key=args.p_destination_month;
  const fingerprint='carryover_apply|'+key+'|'+args.p_preview_fingerprint;
  const {data:receipt,error}=await db.rpc('owned_budget_receipt',{p_actor:identity.p_actor,p_scope:identity.p_scope,p_key:identity.p_key});
  if(error)throw error;
  if(receipt?.state==='committed') {
    if(receipt.digest!==identity.p_hash)fail('23505','Request key conflict');
    return {cached:receipt.result};
  }
  if(receipt?.state==='historical') {
    if(receipt.operation_type!=='carryover_out'||receipt.fingerprint!==fingerprint)fail('23505','Request key conflict');
    return {args:{...args,fingerprint,historical:true}};
  }
  const [year,month]=key.split('-').map(Number);
  const source=month===1?String(year-1).padStart(4,'0')+'-12':String(year).padStart(4,'0')+'-'+String(month-1).padStart(2,'0');
  const facts=await readFacts(db,source), plan=carryPreview(facts);
  if (facts.income_review) fail('23514','העברת יתרות לחודש במימון הכנסות מחייבת סקירה וסגירה בחודש המקור.');
  if(plan.reason==='FUNDING_OBLIGATION') fail('23514',plan.close_guidance);
  if(!plan.eligible || !facts.source_id)fail('23514','Carryover requires a funded previous month and current destination');
  const lifecycle=closeLifecycle(facts.closes);
  if(lifecycle!=='open') fail('HISTORICAL_CLOSE_PROTECTED',guidance[lifecycle]);
  if(plan.fingerprint!==args.p_preview_fingerprint)fail('40001','CARRYOVER_PREVIEW_STALE: refresh before confirming');
  return {args:{...args,fingerprint,expected:facts,plan}};
}

module.exports = { prepareCarry };
