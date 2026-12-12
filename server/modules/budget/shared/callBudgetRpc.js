'use strict';

const { composeBudgetResult } = require('../reporting/monthState');

const callBudgetRpc = async (supabase, name, params) => {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw error;
  return composeBudgetResult(data);
};

module.exports = { callBudgetRpc };
