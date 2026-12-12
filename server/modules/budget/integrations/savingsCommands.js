'use strict';

const { monetaryCommand } = require('../http/commandMiddleware');
const { wireIdentity: identityWireIdentity } = require('../commands/identity');
const { fail } = require('../http/commandAccess');

async function savingsReserveCommand(req, res, next) {
  try {
    const input = req.body || {};
    const owned = monetaryCommand(req.params.id ? 'correct_savings_event' : 'create_savings_account');
    const overlap = input.replacement?.legacy_overlap_amount ?? input.legacy_overlap_amount;
    if (typeof overlap === 'string' && /^\d+(\.\d+)?$/.test(overlap) && /[1-9]/.test(overlap)) {
      return owned(req, res, next);
    }
    // Historic Savings writers already require UUIDs. Let their existing validation handle invalid input.
    let key;
    try { key = identityWireIdentity(input.request_key).key; } catch {
      if (req.query.budget_intent !== 'register') return next();
      key=null;
    }
    const { data, error } = await require("../../../config/supabase").rpc('budget_savings_reserve_link', {
      p_key: key, p_entry: req.params.id ?? null,
    });
    if (error) throw error;
    if (data) return owned(req,res,next);
    if (req.query.budget_intent === 'register') return res.status(400).json({code:'SAVINGS_BUDGET_INTENT_NOT_APPLICABLE',error:'הפעולה אינה מקושרת לתקציב.'});
    return next();
  } catch (error) { return fail(res,error); }
}

module.exports = { savingsReserveCommand };
