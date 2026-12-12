'use strict';

const { parseDecimalRatio, roundDivide } = require('../../../utils/transactionPricing');
const money = require('../../../utils/money');

const MONTH_LABELS = [
  '', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];

// Keep ordinary numeric IDs in the HTTP contract and preserve larger BIGINT identities losslessly.
function reportCategoryId(id) {
  if (id === null) return null;
  return Number.isSafeInteger(Number(id)) ? Number(id) : id;
}

function aggregateExpenses(rows) {
  const groups = new Map();
  for (const row of rows) {
    const month = row.date.slice(0, 7);
    const key = `${month}/${row.category_id}`;
    if (!groups.has(key)) {
      groups.set(key, {
        month, category_id: reportCategoryId(row.category_id),
        category_name: row.category_name, category_icon: row.category_icon,
        numerator: 0n, denominator: 1n,
      });
    }
    const group = groups.get(key);
    if (typeof row.amount !== 'string') throw new TypeError('Missing exact transaction amount');
    const { numerator, denominator } = parseDecimalRatio(row.amount, 'transaction amount');
    // All denominators are powers of ten. Sum at the finer scale and round the group once.
    const scale = denominator > group.denominator ? denominator : group.denominator;
    group.numerator = group.numerator * (scale / group.denominator) + numerator * (scale / denominator);
    group.denominator = scale;
  }
  return Array.from(groups.values(), ({ numerator, denominator, ...category }) => {
    const cents = roundDivide(numerator * 100n, denominator);
    if (cents <= -(10n ** 18n) || cents >= 10n ** 18n) throw new RangeError('Budget actual spending exceeds numeric(18,2)');
    return { ...category, actual_spent_text: money.fromMinorUnits(cents) };
  });
}

function summarizeCash(rows) {
  const totals = { cash_expenses: '0.00', funded_savings_transfers: '0.00', manual_savings_deposits: '0.00' };
  for (const row of rows) {
    totals.cash_expenses = money.add(totals.cash_expenses, row.total_amount);
    if (row.savings?.active && row.savings.source_kind === 'budget_surplus') {
      totals.funded_savings_transfers = money.add(totals.funded_savings_transfers, row.total_amount);
    } else if (row.savings?.active && row.savings.event_kind === 'deposit') {
      totals.manual_savings_deposits = money.add(totals.manual_savings_deposits, row.total_amount);
    }
  }
  return totals;
}

module.exports = { reportCategoryId, aggregateExpenses, summarizeCash, MONTH_LABELS };
