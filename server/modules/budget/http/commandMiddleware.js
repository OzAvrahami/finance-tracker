'use strict';

const { registrationNonce: identityRegistrationNonce, wireIdentity: identityWireIdentity } = require('../commands/identity');
const { authorized, fail } = require('./commandAccess');
const { signature: identitySignature } = require('../commands/fingerprint');
const { rehearsalEnabled: incomeProcessingRehearsalEnabled } = require('../shared/localFundingEnvironment');
const { commandClient: identityCommandClient } = require('../commands/registry');
const { approvalEvidence: incomeProcessingApprovalEvidence } = require('../income/approvalEvidence');
const { composeBudgetResult } = require('../reporting/monthState');

function monetaryCommand(...writers) {
  return async (req, res, next) => {
    try {
      const registering = req.query.budget_intent === 'register';
      if (registering && req.body?.request_key !== undefined) {
        return res.status(400).json({code:'BUDGET_NEW_INTENT_REQUIRED',error:'בקשה היסטורית מחייבת בירור באמצעות המזהה המקורי.'});
      }
      const nonce = registering ? identityRegistrationNonce(req.body?.registration_nonce) : null;
      const wire = registering ? null : identityWireIdentity(req.body?.request_key);
      const grant = await authorized(req, res);
      if (!grant) return;
      const { db, ...principal } = grant;
      if (!registering && !wire.registered) {
        // An old financial POST cannot execute or register a historical UUID.
        return res.status(409).json({code:'BUDGET_HISTORICAL_RECOVERY_REQUIRED',
          recovery_path:'/api/budgets/funded/receipts/'+wire.key+'/recover',
          error:'יש לברר את הפעולה לפי המזהה, סוג הפעולה וטביעת הבקשה המקוריים.'});
      }
      const path = req.baseUrl + req.path.replace(/\/$/, '');
      const digest = identitySignature(req.method,path,req.body);
      if (registering) {
        const {data,error}=await db.rpc('register_budget_intent',{...principal,p_nonce:nonce,
          p_command:req.method+' '+path,p_hash:digest,p_writers:writers});
        if (error) throw error;
        res.set('Cache-Control','private, no-store');
        return res.status(200).json(data);
      }
      const receipt = await db.rpc('owned_budget_receipt',{...principal,p_key:wire.key});
      if (receipt.error) throw receipt.error;
      const prior=receipt.data;
      if (!prior || prior.state === 'historical') {
        return res.status(409).json({code:'BUDGET_INTENT_REQUIRED',error:'אין פעולה רשומה התואמת למזהה. יש לברר בקשה קודמת לפני פתיחת פעולה חדשה.'});
      }
      if (prior.state === 'cancelled' || (prior.digest && prior.digest !== digest)) {
        return res.status(409).json({code:'BUDGET_IDENTITY_CONFLICT',error:'הבקשה בוטלה או שמזהה הפעולה משויך לפרטים אחרים.'});
      }
      req.body.request_key=wire.key;
      const rehearsal=incomeProcessingRehearsalEnabled(req.app);
      req.budgetDb=identityCommandClient(db,{...principal,p_key:wire.key,p_hash:digest},rehearsal ? {
        allowIncomeFunding:true,forecastReceiptBoundary:incomeProcessingApprovalEvidence,
      } : {});
      if (path === '/api/budgets' && req.method === 'POST') req.budgetPrior={...prior,result:composeBudgetResult(prior.result)};
      return next();
    } catch (error) { return fail(res,error); }
  };
}

module.exports = { monetaryCommand };
