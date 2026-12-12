'use strict';

const { invalid } = require('./state');

async function readFacts(db, month) {
  if (typeof month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) invalid('יש לבחור חודש תקציב תקין.');
  const { data, error } = await db.rpc('budget_funding_management_facts', { p_month: month });
  if (error) throw error;
  return data;
}

module.exports = { readFacts };
