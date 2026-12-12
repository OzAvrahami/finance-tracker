'use strict';

const { issue, requireGrant } = require('../activation/executionAuthority');
const { requestKey } = require('./identity');
const { commandTypes, prepareCategory } = require('../categories/lifecycle');
const { names: overrideNames, prepareOverride } = require('../planning/overrides');
const { prepareReview: incomeProcessingPrepareReview } = require('../income/processing');
const { prepareApproval: forecastPrepareApproval } = require('../forecast/approval');
const { prepareAdjustment } = require('../funding/prepareAdjustment');
const { prepareReserve } = require('../savings/reserveRetirement');
const { prepareCloseReversal } = require('../close/reverseClose');
const { prepare: historicalIncomePrepare } = require('../history/incomeCorrection');
const { prepare: savingsAttributionPrepare } = require('../savings/attribution');
const { prepare: historicalClosePrepare } = require('../history/closeCorrection');
const { prepareClose } = require('../close/disposition');
const { prepareCarry } = require('../close/carryover');
const { prepareTransfer, prepareSavingsReversal } = require('../savings/transfer');
const { prepareResolutionReversal } = require('../allocation/reverseResolution');
const { prepareResolution } = require('../allocation/expenseResolution');
const { prepareInitialization } = require('../planning/initializeRecurring');
const { prepareCopy } = require('../planning/copyMonth');
const { prepareReversal } = require('../funding/reversal');
const { prepareReallocation } = require('../allocation/reallocation');
const { commitPrepared } = require('./commit');
const { manualFundingEffect } = require('../funding/adjustment');

function commandClient(db, identity, {forecastReceiptBoundary,allowIncomeFunding=false} = {}) {
  async function funded(action, month, prepare) {
    const grant = await issue(db, identity, month, action);
    const plan = await prepare(grant);
    if (grant && !Object.hasOwn(plan,'cached')) requireGrant(grant, db, identity, month, action);
    return plan;
  }
  const handlers = {
    review_budget_income: (connection, ctx, input) => funded('review', input.p_month, grant => incomeProcessingPrepareReview(connection, ctx, input, allowIncomeFunding, grant)),
    approve_budget_forecast: (connection, ctx, input) => funded(
      input.input.legacy_replacement != null ? 'replace' : 'publish', input.p_month,
      grant => forecastPrepareApproval(connection, ctx, input, forecastReceiptBoundary, grant)),
    adjust_budget_funding: prepareAdjustment,
    create_savings_account: (db, ctx, args) => prepareReserve(db, ctx, 'create_savings_account', args),
    correct_savings_event: (db, ctx, args) => prepareReserve(db, ctx, 'correct_savings_event', args),
    reverse_budget_month_disposition: (db, ctx, args) => prepareCloseReversal(db, ctx, 'close', args),
    reverse_budget_carryover: (db, ctx, args) => prepareCloseReversal(db, ctx, 'carry', args),
    correct_budget_historical_income: (db, ctx, args) => funded('historicalIncome', args.p_month,
      grant => historicalIncomePrepare(db, ctx, args, allowIncomeFunding, grant)),
    correct_budget_savings_attribution: (db, ctx, args) => funded('attribution', args.month,
      grant => savingsAttributionPrepare(db, ctx, args, allowIncomeFunding, grant)),
    correct_budget_historical_close: (db, ctx, args) => funded('reclose', args.p_source_month,
      grant => historicalClosePrepare(db, ctx, args, allowIncomeFunding, grant)),
    apply_budget_month_disposition: (db, ctx, args) => funded('close', args.p_source_month, grant => prepareClose(db, ctx, args, allowIncomeFunding, grant)),
    apply_budget_carryover: prepareCarry,
    apply_savings_surplus: prepareTransfer,
    reverse_savings_surplus: prepareSavingsReversal,
    reverse_budget_funding_action: (db, ctx, args) => prepareResolutionReversal(db, ctx, false, args),
    reverse_budget_unbudgeted_resolution: (db, ctx, args) => prepareResolutionReversal(db, ctx, true, args),
    apply_budget_deficit_resolution: (db, ctx, args) => prepareResolution(db, ctx, 'deficit', args),
    apply_budget_unbudgeted_resolution: (db, ctx, args) => prepareResolution(db, ctx, 'unbudgeted', args),
    initialize_budget_recurring_defaults: prepareInitialization,
    copy_funded_budget_month: prepareCopy,
    reverse_funded_budget_operation: prepareReversal,
    apply_budget_reallocation: prepareReallocation,
  };
  return {
    async rpc(name, params) {
      if (requestKey(params.p_request_key) !== identity.p_key) throw new Error('Budget command identity mismatch');
      let prepare = handlers[name];
      if (commandTypes.has(name)) prepare = (db, ctx, args) => prepareCategory(db, ctx, name, args);
      else if (Object.hasOwn(overrideNames, name)) prepare = (db, ctx, args) => prepareOverride(db, ctx, name, args);
      if (prepare) {
        let plan;
        try {
          plan = await prepare(db, identity, params);
        } catch (error) {
          // Another identical execution can commit between reading its receipt and
          // preparing effects. Recover only the result bound to this actor and digest.
          const receipt = await db.rpc('owned_budget_receipt', {
            p_actor: identity.p_actor, p_scope: identity.p_scope, p_key: identity.p_key,
          });
          if (!receipt.error && receipt.data?.state === 'committed' && receipt.data.digest === identity.p_hash) {
            return { data: receipt.data.result };
          }
          throw error;
        }
        if (Object.hasOwn(plan, 'cached')) return { data: plan.cached };
        return commitPrepared(db,identity,name,plan.args);
      }
      const args = name === 'add_manual_budget_funding' ? manualFundingEffect(params) : params;
      return commitPrepared(db,identity,name,args);
    },
  };
}

module.exports = { commandClient };
