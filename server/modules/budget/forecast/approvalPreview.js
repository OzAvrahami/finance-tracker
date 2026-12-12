'use strict';

const { issue } = require('../activation/executionAuthority');
const { approvalEvidence, publicationToken } = require('../income/approvalEvidence');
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
  const production = await issue(db, principal, state.view.month, preview.replacement ? 'replace' : 'publish');
  if (!production && !rehearsal && preview.replacement) {
    preview.blockers.push('החלפת מימון היסטורי מחייבת הרשאה נפרדת לחודש זה.');
  }
  const canPublish = (rehearsal || !!production) && !income.projection.needs_review.length &&
    !income.work.pending_peers.length && !income.work.related_closed_months.length && !preview.blockers.length;
  return { ...preview, total: reviewed.total, receipt_fingerprint: production
      ? publicationToken(principal, state, income, preview, input) : income.token,
    publication_enabled: rehearsal || !!production,
    actual_review: income.projection, can_publish: canPublish };
}

module.exports = { approvalPreview };
