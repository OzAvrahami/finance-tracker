'use strict';

const { reportCategoryId, aggregateExpenses } = require('./reportTotals');
const { isEnvelopeExpense } = require('../spending/actualSpending');

async function readReportFacts(supabase, year, withCash = false) {
  // The historical monthly matrix accepts 0000 as an empty range.
  if (year === '0000' && !withCash) return { budgets: [], transactions: [], cash: [] };
  const { data, error } = await supabase.rpc('budget_report_facts', { p_year: Number(year), p_with_cash: withCash });
  if (error) throw error;
  return {
    budgets: data.budgets.map(row => ({ ...row, category_id: reportCategoryId(row.category_id) })),
    transactions: aggregateExpenses(data.expenses.filter(isEnvelopeExpense)),
    cash: data.cash,
  };
}

module.exports = { readReportFacts };
