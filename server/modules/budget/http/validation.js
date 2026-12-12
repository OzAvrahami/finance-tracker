'use strict';

// Authoritative funded-budget money crosses the HTTP boundary as an exact
// nonnegative decimal string. JSON numbers are deliberately rejected because
// they may already have lost precision before controller validation runs.
const FUNDED_MONEY_PATTERN = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;

const ZERO_MONEY_PATTERN = /^0(?:\.0{1,2})?$/;

const CARRYOVER_FINGERPRINT_PATTERN = /^[0-9a-f]{32}$/;

const FUNDING_ENDPOINT_KINDS = new Set(['category', 'unallocated']);

const DEFICIT_SOURCE_KINDS = new Set(['category', 'unallocated', 'savings']);

const validateFundedMoney = (res, field, value, { positive = false } = {}) => {
  if (typeof value !== 'string' || !FUNDED_MONEY_PATTERN.test(value)) {
    res.status(400).json({
      error: `${field} must be a canonical nonnegative decimal string with at most two decimal places`,
      code: 'INVALID_MONEY_FORMAT',
    });
    return false;
  }
  if (positive && ZERO_MONEY_PATTERN.test(value)) {
    res.status(400).json({
      error: `${field} must be a positive decimal string`,
      code: 'INVALID_MONEY_AMOUNT',
    });
    return false;
  }
  return true;
};

const budgetErrorStatus = (error) => {
  if (error?.code === '42501') return 403;
  if (['BUDGET_REDUCTION_PRECISION','HISTORICAL_CLOSE_PROTECTED'].includes(error?.code)) return 409;
  if (!error?.code || error.code.startsWith('PGRST') || error.code.startsWith('08')) return 503;
  if (error?.code === 'P0002') return 404;
  if (['23505', '23514', '40001', 'PT409', '55000', '0A000'].includes(error?.code)) return 409;
  return 400;
};

const sendBudgetError = (res, label, error) => {
  console.error(`${label} Error:`, error);
  const domainCode = String(error?.message || '').match(/^([A-Z][A-Z0-9_]+):/)?.[1];
  const code = domainCode || error?.code || 'BUDGET_ERROR';
  return res.status(domainCode ? 409 : budgetErrorStatus(error)).json({
    error: error.message,
    code,
  });
};

const validateDeficitLegs = (res, legs) => {
  if (!Array.isArray(legs) || legs.length === 0) {
    res.status(400).json({ error: 'legs must be a non-empty array', code: 'INVALID_DEFICIT_RESOLUTION_REQUEST' });
    return false;
  }
  const seen = new Set();
  for (const leg of legs) {
    if (!leg || !DEFICIT_SOURCE_KINDS.has(leg.source_kind)
        || !validateFundedMoney(res, 'legs[].amount', leg.amount, { positive: true })) return false;
    const categoryId = leg.source_kind === 'category' ? leg.category_id : null;
    if (leg.source_kind === 'category' && !categoryId) {
      res.status(400).json({ error: 'category source legs require category_id', code: 'INVALID_DEFICIT_RESOLUTION_REQUEST' });
      return false;
    }
    const key = `${leg.source_kind}:${categoryId || ''}`;
    if (seen.has(key)) {
      res.status(400).json({ error: 'duplicate deficit funding source', code: 'INVALID_DEFICIT_RESOLUTION_REQUEST' });
      return false;
    }
    seen.add(key);
  }
  return true;
};

const validateUnbudgetedResolutionLegs = (res, legs, requestedAmount) => {
  if (!Array.isArray(legs) || (legs.length === 0 && !ZERO_MONEY_PATTERN.test(requestedAmount))) {
    res.status(400).json({
      error: 'legs must fund the requested allocation (an empty array is valid only for zero-funding reactivation)',
      code: 'INVALID_UNBUDGETED_RESOLUTION_REQUEST',
    });
    return false;
  }
  const seen = new Set();
  for (const leg of legs) {
    if (!leg || !DEFICIT_SOURCE_KINDS.has(leg.source_kind)
        || !validateFundedMoney(res, 'legs[].amount', leg.amount, { positive: true })) return false;
    const categoryId = leg.source_kind === 'category' ? leg.category_id : null;
    if (leg.source_kind === 'category' && !categoryId) {
      res.status(400).json({
        error: 'category source legs require category_id',
        code: 'INVALID_UNBUDGETED_RESOLUTION_REQUEST',
      });
      return false;
    }
    const key = `${leg.source_kind}:${categoryId || ''}`;
    if (seen.has(key)) {
      res.status(400).json({
        error: 'duplicate unbudgeted-resolution funding source',
        code: 'INVALID_UNBUDGETED_RESOLUTION_REQUEST',
      });
      return false;
    }
    seen.add(key);
  }
  return true;
};

module.exports = { sendBudgetError, validateFundedMoney, CARRYOVER_FINGERPRINT_PATTERN, FUNDING_ENDPOINT_KINDS, validateDeficitLegs, validateUnbudgetedResolutionLegs };
