'use strict';

const { callBudgetRpc } = require('../shared/callBudgetRpc');

const getFundedBudgetMonth = (supabase, month) => (
  callBudgetRpc(supabase, 'get_funded_budget_month', { p_month: month })
);

module.exports = { getFundedBudgetMonth };
