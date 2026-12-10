'use strict';

const { parseDecimalRatio, roundDivide } = require('../../../utils/transactionPricing');

function invalid(message) {
  throw Object.assign(new Error(message), { code: '22003' });
}

function isEnvelopeExpense(fact) {
  return typeof fact === 'string' || (!fact.voided && !fact.funded);
}

function actualCents(rows, reduction) {
  let sum = 0n, scale = 1n;
  for (const fact of rows) {
    if (!isEnvelopeExpense(fact)) continue;
    const text = typeof fact === 'string' ? fact : fact.amount;
    if (!/^-?\d+(\.\d+)?$/.test(text)) invalid('Budget actual spending contains a non-finite amount');
    const { numerator, denominator } = parseDecimalRatio(text, 'actual spending');
    const next = scale > denominator ? scale : denominator;
    sum = sum * (next / scale) + numerator * (next / denominator);
    scale = next;
  }
  if (reduction && (sum * 100n) % scale !== 0n) {
    if (reduction === 'existing_exact_guard') invalid('Budget actual spending must fit NUMERIC(18,2) exactly');
    throw Object.assign(new Error(
      `לא ניתן להפחית את התקציב בקטגוריה ${reduction.category} בחודש ${reduction.month} מכיוון שסכום ההוצאות בפועל כולל שברי אגורה. יש לבדוק את התנועות לפני ביצוע ההפחתה.`
    ), { code: 'BUDGET_REDUCTION_PRECISION', month: reduction.month, category: reduction.category });
  }
  const cents = roundDivide(sum * 100n, scale);
  if (cents >= 10n ** 18n || cents <= -(10n ** 18n)) invalid('Budget spending exceeds numeric(18,2)');
  return cents;
}

module.exports = { isEnvelopeExpense, actualCents };
