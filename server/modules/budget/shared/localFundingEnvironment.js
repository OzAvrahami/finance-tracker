'use strict';

const { invalid } = require('../forecast/calculation');

function localFundingEnvironment(db,env=process.env) {
  if(env.NODE_ENV!=='test' || !env.SUPABASE_URL) return false;
  const endpoints=[env.SUPABASE_URL,db?.supabaseUrl].filter(Boolean);
  return endpoints.every(endpoint=>{
    try { return ['localhost','127.0.0.1','[::1]'].includes(new URL(endpoint).hostname); }
    catch { return false; }
  });
}

function requireLocalFundingEnvironment(db) {
  if(!localFundingEnvironment(db)) invalid('פרסום המימון מאושר רק בסביבת בדיקה מקומית.',409);
}

function rehearsalEnabled(app) {
  return app.locals.budgetIncomeRehearsal===true && localFundingEnvironment();
}

module.exports = { requireLocalFundingEnvironment, localFundingEnvironment, rehearsalEnabled };
