'use strict';

const { processMonth } = require('../income/processing');
const { review, previewDecision, publicReview } = require('../income/review');
const { issue } = require('../activation/executionAuthority');
const { rehearsalEnabled } = require('../shared/localFundingEnvironment');

async function incomeResponse(action, req) {
  const { db, ...principal } = req.budgetAccess;
  const { month } = req.params;
  if (action === 'incomeRepair') {
    const grant = await issue(db, principal, month, 'repair');
    if (process.env.NODE_ENV === 'production' && !grant) {
      throw Object.assign(new Error('ההתאמה אינה פעילה. העבודה הממתינה נשמרה.'), {status:409});
    }
    await processMonth(db, principal, month, { repair:true, grant, action:'repair', allowFunding:rehearsalEnabled(req.app) });
  }
  const state = await review(db, principal, month);
  const enabled = rehearsalEnabled(req.app) || !!await issue(db, principal, month, 'review');
  if (action === 'incomePreview') {
    const preview = previewDecision(state, req.body);
    const needsFunding = preview.decision.action === 'independent' ||
      (state.work.approval && preview.decision.kind !== 'observation' && preview.proposed.delta !== '0.00');
    return {...preview, can_record: enabled || !needsFunding};
  }
  return {...publicReview(state), reconciliation_enabled: enabled};
}

module.exports = { incomeResponse };
