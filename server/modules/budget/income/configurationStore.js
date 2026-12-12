'use strict';

const { reject, selection, present, plan } = require('./configuration');

async function request(db, principal, ids, month, input) {
  const args = {...principal,...selection(ids,month)};
  const {data:facts,error} = await db.rpc('budget_income_facts',args);
  if (error) throw error;
  if (!facts) reject('אין הרשאה להגדרות התחזית.',403);
  if (!input) return present(facts,ids,month);
  if (['association','exclusion'].includes(input.kind) && !ids.includes(input.subject)) reject('יש לבחור את התנועה לפני העדכון.');
  const effect = plan(facts,input,month);
  const saved = await db.rpc('append_budget_income_revision',{ ...args,p_expected:facts,...effect });
  if (saved.error) throw saved.error;
  return {version:saved.data};
}

module.exports = { request };
