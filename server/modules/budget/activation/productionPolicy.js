'use strict';

const { uuid } = require('../commands/identity');

const switches = ['FORECAST_PUBLICATION','INCOME_RECONCILIATION','INCOME_WORKER','LEGACY_REPLACEMENT'];
const validId = value => typeof value === 'string' && uuid.test(value) && !/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(value);

// Only the composition root supplies environment and the configured service client.
// The permanent owner/scope pair is also checked against the live database on each grant.
function productionPolicy(env, db) {
  const actor = env.BUDGET_PRODUCTION_OWNER_ID;
  const scope = env.BUDGET_PRODUCTION_SCOPE_ID;
  const url = env.SUPABASE_URL;
  if (env.NODE_ENV !== 'production' || env.RAILWAY_ENVIRONMENT_NAME !== 'production' ||
      env.RAILWAY_GIT_BRANCH !== 'main' || !validId(env.RAILWAY_DEPLOYMENT_ID) ||
      !/^[a-f0-9]{40}$/.test(env.RAILWAY_GIT_COMMIT_SHA || '') ||
      !validId(actor) || !validId(scope) || actor === scope ||
      !/^https:\/\/[a-z]{20}\.supabase\.co$/.test(url || '') || db?.supabaseUrl !== url ||
      env.BUDGET_LOCAL_RECONCILIATION === '1') return null;

  const flags = switches.map(name => env['BUDGET_' + name + '_ENABLED']);
  if (flags.some(value => value !== undefined && value !== 'false' && value !== 'true')) return null;
  const [publish, reconcile, worker, replace] = flags.map(value => value === 'true');
  const month = env.BUDGET_LEGACY_REPLACEMENT_MONTH;
  const historicalIncome = env.BUDGET_HISTORICAL_INCOME_MONTH;
  const reclose = env.BUDGET_HISTORICAL_RECLOSE_MONTH;
  const attribution = env.BUDGET_SAVINGS_ATTRIBUTION_MONTH;
  const validMonth = value => typeof value === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value);
  if ([historicalIncome, reclose, attribution].some(value => value !== undefined && !validMonth(value))) return null;
  if (!reconcile || !worker || (replace && (!publish || !validMonth(month))) ||
      (!replace && month !== undefined)) return null;
  return Object.freeze({ actor, scope, url, publish, historicalIncome, reclose, attribution, replacementMonth: replace ? month : null,
    deployment: env.RAILWAY_DEPLOYMENT_ID, revision: env.RAILWAY_GIT_COMMIT_SHA });
}

module.exports = { productionPolicy };
