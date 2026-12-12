'use strict';

const { invalid } = require('./calculation');
const { review, rpc } = require('./review');
const { snapshot } = require('./draftSnapshot');

async function saveDraft(db,principal,month,input) {
  const {args,facts,view}=await review(db,principal,month);
  if (facts.funding.closed) invalid('החודש סגור. נדרשת סקירה היסטורית.',409);
  return rpc(db,'save_budget_forecast_draft',{...args,p_expected:facts,p_snapshot:snapshot(view,input)});
}

module.exports = { saveDraft };
