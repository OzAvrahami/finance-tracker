'use strict';

const { history, review } = require('../forecast/review');
const { saveDraft } = require('../forecast/draft');
const { approvalPreview } = require('../forecast/approvalPreview');
const { rehearsalEnabled } = require('../shared/localFundingEnvironment');
const { incomeResponse } = require('./incomeReviewHandlers');

async function response(action, req) {
  const { month } = req.params;
  if (action === 'approve' || action === 'incomeDecision') {
    const command = action === 'approve' ? 'approve_budget_forecast' : 'review_budget_income';
    const result = await req.budgetDb.rpc(command, { p_request_key: req.body.request_key, p_month: month, input: req.body });
    if (result.error) throw result.error;
    return result.data;
  }
  if (action.startsWith('income')) return incomeResponse(action, req);
  const { db, ...principal } = req.budgetAccess;
  if (action === 'history') return history(db, principal, month, req.query.before);
  if (action === 'draft') return saveDraft(db, principal, month, req.body);
  const state = await review(db, principal, month);
  if (action === 'preview') return approvalPreview(db, principal, state, req.body, rehearsalEnabled(req.app));
  return state.view;
}

function endpoint(action) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      return res.json(await response(action, req));
    } catch (error) {
      const status = error.status || ({ PT409: 409, '40001': 409, '23505': 409, '42501': 403, '22023': 400 }[error.code]) || 503;
      const message = error.status || error.code === '22023' ? error.message :
        status === 409 ? 'הנתונים השתנו. נדרשת סקירה חדשה לפני אישור.' :
        status === 403 ? 'אין הרשאה לתחזית.' : 'לא ניתן לאמת את התחזית כעת. יש לטעון שוב.';
      return res.status(status).json({ error: message });
    }
  };
}

module.exports = { endpoint };
