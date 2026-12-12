'use strict';

const { rpc, review } = require('./review');
const { requireLocalFundingEnvironment: incomeProcessingRequireLocalFundingEnvironment } = require('../shared/localFundingEnvironment');
const { requireGrant } = require('../activation/executionAuthority');
const { approvalEvidence: processingApprovalEvidence, publicationToken } = require('../income/approvalEvidence');
const { impact, verifyReceiptReview } = require('./impact');
const { invalid } = require('./calculation');

async function prepareApproval(db,identity,params,receiptBoundary,grant) {
  const principal={p_actor:identity.p_actor,p_scope:identity.p_scope};
  const existing=await rpc(db,'owned_budget_receipt',{...principal,p_key:identity.p_key});
  if (existing.state==='committed' && existing.digest===identity.p_hash) return {cached:existing.result};
  if (grant) {
    requireGrant(grant, db, identity, params.p_month, params.input.legacy_replacement != null ? 'replace' : 'publish');
    receiptBoundary = processingApprovalEvidence;
  } else if (receiptBoundary) incomeProcessingRequireLocalFundingEnvironment(db);
  const state=await review(db,principal,params.p_month);

  const dynamic = receiptBoundary===processingApprovalEvidence ? await receiptBoundary(db,principal,state) : null;
  const preview=impact(state,params.input,dynamic?.projection.component_target);
  if (dynamic && (params.input.receipt_fingerprint!==(grant ? publicationToken(principal,state,dynamic,preview,params.input) : dynamic.token) || dynamic.projection.needs_review.length ||
      dynamic.work.related_closed_months.length || dynamic.work.pending_peers.length)) invalid('נדרשת סקירת תקבולים עדכנית לפני אישור התחזית.',409);
  if (params.input.confirmed!==true || preview.blockers.length) invalid(preview.blockers[0] || 'נדרש אישור מפורש.',409);
  if (!receiptBoundary || (preview.replacement && !dynamic)) invalid(preview.activation_message,409);
  const proof=dynamic ? {decisions:dynamic.projection.receipts.map(r=>({id:r.id,line_id:r.line_id,amount:r.amount,
    disposition:r.state,evidence:r.evidence})), remaining:dynamic.projection.sources.map(s=>({line_id:s.id,amount:s.remaining}))}
    : await receiptBoundary(state,preview);
  if (!dynamic) verifyReceiptReview(state,preview,proof);
  const approval={...preview.reviewed,actual_receipts:preview.actual,receipt_decisions:proof.decisions,
    remaining_expectations:proof.remaining,...(dynamic && {reconciliation:dynamic.projection}),
    independent_reviewed:params.input.independent_reviewed===true,funding_effect:preview.effect,
    funding_before:state.facts.funding,...(preview.replacement && {legacy_replacement:preview.replacement})};
  return {args:{p_request_key:identity.p_key,p_month:params.p_month,periods:state.args.p_periods,
    review_expected:state.facts,...(dynamic && {income_generation:dynamic.work.generation}),expected:state.facts.funding,effect:preview.effect,snapshot:approval,fingerprint:identity.p_hash}};
}

module.exports = { prepareApproval };
