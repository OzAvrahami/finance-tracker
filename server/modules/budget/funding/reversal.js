'use strict';

const { reject, decideReversal } = require('./reversalPolicy');
const { readFacts: fundingReadFacts } = require('./facts');
const { reversalPreview: fundingReversalPreview } = require('./adjustment');

async function prepareReversal(db, identity, args) {
  const receipt=await db.rpc('owned_budget_receipt',{p_actor:identity.p_actor,p_scope:identity.p_scope,p_key:identity.p_key});
  if (receipt.error) throw receipt.error;
  if (receipt.data?.state === 'committed') {
    if (receipt.data.digest !== identity.p_hash) reject('23505','Request key conflict');
    return {cached:receipt.data.result};
  }
  const {data:facts,error}=await db.rpc('budget_reversal_facts',{p_operation:args.p_operation_id});
  if (error) throw error;
  if (!facts) reject('P0002','Budget operation does not exist');
  let fundingExpected;
  if (args.p_funding_preview) {

    fundingExpected = await fundingReadFacts(db,facts.month);
    const preview = fundingReversalPreview(fundingExpected,String(args.p_operation_id),args.p_reason);
    if (args.p_funding_preview !== preview.fingerprint) reject('40001','מסגרת התקציב השתנתה. יש לבדוק ולאשר שוב את הביטול.');
  }
  const fingerprint='reverse|'+facts.id;
  const historical=receipt.data?.state === 'historical';
  if (historical && (receipt.data.operation_type!=='reversal' || receipt.data.fingerprint!==fingerprint)) reject('23505','Request key conflict');
  return {args:{...args,...(fundingExpected && {funding_preview_expected:fundingExpected}),expected:facts,fingerprint,effect:historical ? null : {...decideReversal(facts),reverse_parent:facts.parent}}};
}

module.exports = { prepareReversal };
