'use strict';

const { access: identityAccess } = require('../commands/authority');

function fail(res, error) {
  const status = error.status || ({23505:409,22023:400,42501:403}[error.code]) || 503;
  return res.status(status).json({
    code: error.code || 'BUDGET_RECOVERY_UNAVAILABLE',
    error: [400,409].includes(error.status) ? error.message : 'לא ניתן לאמת את הפעולה כעת. שמרו את מזהה הפעולה ובדקו שוב.',
  });
}

async function authorized(req, res) {
  const actor = req.user?.id;
  const db = require("../../../config/supabase");
  const scope = await identityAccess(db, actor);
  if (scope) return { db, p_actor: actor, p_scope: scope };
  res.status(403).json({ code: 'BUDGET_AUTHORITY_REQUIRED', error: 'אין הרשאה לפעולות בתקציב זה.' });
  return null;
}

async function requireBudgetAccess(req, res, next) {
  try {
    const grant = await authorized(req,res);
    if (grant) { req.budgetAccess = grant; next(); }
  } catch (error) { fail(res,error); }
}

module.exports = { authorized, fail, requireBudgetAccess };
