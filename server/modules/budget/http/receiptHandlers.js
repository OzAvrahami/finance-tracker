'use strict';

const { registrationNonce: identityRegistrationNonce, wireIdentity: identityWireIdentity } = require('../commands/identity');
const { authorized, fail } = require('./commandAccess');
const { recover: recoveryRecover } = require('../commands/legacyRecovery');
const { composeBudgetResult } = require('../reporting/monthState');

async function handleReceipt(req, res, rpc) {
  try {
    res.set('Cache-Control', 'private, no-store');
    const registration = req.params.nonce ? identityRegistrationNonce(req.params.nonce) : null;
    const wire = registration ? null : identityWireIdentity(req.params.key);
    const grant = await authorized(req, res);
    if (!grant) return;
    const { db, ...principal } = grant;
    if (!registration && !wire.registered) {

      const evidence=rpc==='recover_historical' ? req.body??{} : {};
      return res.status(200).json(await recoveryRecover(db,principal,wire.key,evidence.command_type,evidence.request_fingerprint));
    }
    if(rpc==='recover_historical') return res.status(400).json({code:'BUDGET_HISTORICAL_KEY_REQUIRED',error:'נדרש המזהה המקורי של הפעולה ההיסטורית.'});
    let response;
    if (registration) {
      response = await db.rpc('budget_registration_status',{...principal,p_nonce:registration,p_cancel:req.method==='POST'});
    } else {
      const locator = { ...principal, p_key: wire.key };
      response = await db.rpc('owned_budget_receipt', locator);
      if (!response.error && response.data) {
        if (response.data.state === 'historical') response = { data:null };
        else if (rpc === 'fence_unconfirmed_budget_command') response = await db.rpc(rpc,locator);
      }
    }
    const { data, error } = response;
    if (error) throw error;
    return res.status(data ? 200 : 202).json(data ? { ...data, result: composeBudgetResult(data.result) } : { state: 'unconfirmed' });
  } catch (error) { return fail(res, error); }
}

const getReceipt = (req, res) => handleReceipt(req, res, 'owned_budget_receipt');

const fenceReceipt = (req, res) => handleReceipt(req, res, 'fence_unconfirmed_budget_command');

const recoverHistorical=(req,res)=>handleReceipt(req,res,'recover_historical');

module.exports = { getReceipt, fenceReceipt, recoverHistorical };
