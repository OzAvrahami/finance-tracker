'use strict';

const { approvalEvidence } = require('../income/approvalEvidence');
const { impact } = require('./impact');

async function approvalPreview(db, principal, state, input, rehearsal) {
  let income;
  try {
    income = await approvalEvidence(db, principal, state);
  } catch (error) {
    // The preceding 071 schema supports reviewing an unfunded draft.
    if (error.code !== 'PGRST202') throw error;
  }
  if (!income) {
    const { reviewed, ...preview } = impact(state, input);
    return { ...preview, total: reviewed.total, can_publish: false };
  }
  const { reviewed, ...preview } = impact(state, input, income.projection.component_target);
  const canPublish = rehearsal && !income.projection.needs_review.length &&
    !income.work.pending_peers.length && !income.work.related_closed_months.length && !preview.blockers.length;
  return { ...preview, total: reviewed.total, receipt_fingerprint: income.token,
    actual_review: income.projection, can_publish: canPublish };
}

module.exports = { approvalPreview };
