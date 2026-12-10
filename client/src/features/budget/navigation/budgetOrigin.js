import { isCalendarDate } from '../../../utils/calendarDate';

const originKeys = ['origin', 'budgetMonth', 'budgetSection', 'budgetCategory'];

const isBudgetMonth = value => typeof value === 'string' && isCalendarDate(`${value}-01`);

// Origin is independent of editable list criteria. Invalid origin is discarded as
// a unit, never used as an arbitrary return URL and never invalidates list filters.
function readBudgetOrigin(params) {
  if (originKeys.some(key => params.getAll(key).length !== 1)) return null;
  const category = params.get('budgetCategory');
  if (params.get('origin') !== 'budget' || !isBudgetMonth(params.get('budgetMonth'))
    || params.get('budgetSection') !== 'unbudgeted'
    || !(category === 'uncategorized' || (/^[1-9]\d*$/.test(category) && Number.isSafeInteger(Number(category))))) return null;
  return { month: params.get('budgetMonth'), section: 'unbudgeted', category };
}

function budgetOriginParams(origin) {
  return new URLSearchParams({ origin: 'budget', budgetMonth: origin.month,
    budgetSection: origin.section, budgetCategory: origin.category });
}

const budgetDestination = origin => `/budget?${new URLSearchParams({
  month: origin.month, section: origin.section, category: origin.category,
})}`;

function budgetReviewDestination(month, categoryId) {
  const params = budgetOriginParams({ month, section: 'unbudgeted', category: String(categoryId ?? 'uncategorized') });
  params.set('month', month);
  params.set(categoryId == null ? 'uncategorized' : 'categoryId', categoryId == null ? '1' : String(categoryId));
  return `/transactions?${params}`;
}

function readBudgetTarget(params) {
  if (['month', 'section', 'category'].some(key => params.getAll(key).length !== 1)) return null;
  return readBudgetOrigin(new URLSearchParams({ origin: 'budget', budgetMonth: params.get('month'),
    budgetSection: params.get('section'), budgetCategory: params.get('category') }));
}

export { isBudgetMonth, readBudgetOrigin, budgetOriginParams, budgetDestination, budgetReviewDestination, readBudgetTarget, originKeys };
