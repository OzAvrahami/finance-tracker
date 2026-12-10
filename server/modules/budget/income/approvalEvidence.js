'use strict';

const { review } = require('./review');
const { invalid } = require('../forecast/calculation');
const { project } = require('./reconciliation');
const { fingerprint } = require('./configuration');

async function approvalEvidence(db,principal,state) {
  const s=await review(db,principal,state.view.month);
  for(const prior of s.work.approval?.lines || []) {
    const updated=state.view.lines.find(line=>line.id===prior.id);
    if(updated && (updated.source!==prior.source || updated.category!==prior.category)) {
      invalid('שינוי זהות מקור שאושר מחייב שורת תחזית נפרדת ובדיקת שיוך התקבולים.',409);
    }
  }
  const removed=s.projection.sources.filter(l=>l.receipt_ids.length && !state.view.lines.some(n=>n.id===l.id));
  if(removed.length) invalid('למקור שהוסר יש תקבולים משויכים. יש לשמור את שורת המקור או להסדיר את השיוך לפני אישור.',409);
  const projection=project({...s.inputs,lines:state.view.lines});
  return {...s,projection,token:fingerprint([s.token,state.view.fingerprint,projection])};
}

module.exports = { approvalEvidence };
