'use strict';

const { rpc } = require('./review');
const { processMonth } = require('./processing');

async function scan(db,options) {
  const jobs=await rpc(db,'budget_income_jobs',{});
  const failures=[];
  for(const {month,...principal} of jobs) {
    try { await processMonth(db,principal,month,options); }
    catch(error) { failures.push({month,code:error.code || 'retry_required'}); }
  }
  return failures;
}

module.exports = { scan };
