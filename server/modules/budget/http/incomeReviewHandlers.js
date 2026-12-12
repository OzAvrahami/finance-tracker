'use strict';

const { processMonth } = require('../income/processing');
const { review, previewDecision, publicReview } = require('../income/review');
const { rehearsalEnabled } = require('../shared/localFundingEnvironment');

async function incomeResponse(action, req) {
  const { db, ...principal } = req.budgetAccess;
  const { month } = req.params;
  if (action === 'incomeRepair') {
    await processMonth(db, principal, month, { repair: true, allowFunding: rehearsalEnabled(req.app) });
  }
  const state = await review(db, principal, month);
  return action === 'incomePreview' ? previewDecision(state, req.body) : publicReview(state);
}

module.exports = { incomeResponse };
