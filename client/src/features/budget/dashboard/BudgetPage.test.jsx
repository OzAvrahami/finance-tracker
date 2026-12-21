import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { PageHeaderContext } from '../../../context/PageHeaderContext';
import {
  addManualBudgetFunding, applyBudgetMonthClose, applyBudgetReallocation, applyDeficitResolution, copyBudget,
  applyUnbudgetedResolution,
  getBudgetMonthAndRecurringDefaultPreview,
  getBudgetReallocationPreview, getDeficitResolutionPreview,
  getUnbudgetedResolutionPreview,
  getBudgetMonthClosePreview, getCategories, getFundedBudgetMonth, initializeRecurringBudgets, removeBudgetMonthOverride,
  removeFundedBudget, setBudgetMonthAndRecurringDefault, setBudgetMonthOverride,
} from '../services/budgetApi';
import Budget from './BudgetPage';

const budgetStyles = [
  'src/features/budget/dashboard/layout.css',
  'src/features/budget/close/carryover.css',
  'src/features/budget/allocation/unbudgeted.css',
  'src/features/budget/dashboard/summary.css',
  'src/features/budget/allocation/allocation.css',
  'src/features/budget/funding/funding.css',
  'src/features/budget/allocation/editor.css',
  'src/features/budget/dashboard/insights.css',
  'src/features/budget/dashboard/responsive.css',
  'src/features/budget/close/close.css',
  'src/features/budget/dashboard/overview.css',
  'src/features/budget/history/historical.css',
  'src/features/budget/dashboard/monthly.css',
  'src/features/budget/allocation/categoryBrowser.css',
].map(path => readFileSync(path, 'utf8')).join('\n');

vi.mock('../services/budgetApi', () => ({
  addManualBudgetFunding: vi.fn(), applyBudgetMonthClose: vi.fn(),
  applyBudgetReallocation: vi.fn(), applyDeficitResolution: vi.fn(), copyBudget: vi.fn(),
  applyUnbudgetedResolution: vi.fn(),
  getBudgetMonthAndRecurringDefaultPreview: vi.fn(),
  getBudgetReallocationPreview: vi.fn(), getDeficitResolutionPreview: vi.fn(),
  getUnbudgetedResolutionPreview: vi.fn(),
  getBudgetMonthClosePreview: vi.fn(), getCategories: vi.fn(), getFundedBudgetMonth: vi.fn(),
  initializeRecurringBudgets: vi.fn(),
  removeBudgetMonthOverride: vi.fn(),
  removeFundedBudget: vi.fn(),
  setBudgetMonthOverride: vi.fn(),
  setBudgetMonthAndRecurringDefault: vi.fn(),
}));

const categories = [
  { id: 1, name: 'מזון', icon: '🍎', type: 'expense' },
  { id: 2, name: 'תחבורה', icon: '🚌', type: 'expense' },
  { id: 3, name: 'משכורת', icon: '💼', type: 'income' },
];

const categoryState = (overrides = {}) => ({
  budget_id: 11, category_id: 1, categories: categories[0], lifecycle_state: 'active',
  is_active_budget: true, is_active_zero: false, is_unbudgeted: false,
  starting_amount: '1000.00', starting_kind: 'manual', adjustment_total: '200.00',
  fallback_base: '1000.00', fallback_source: 'manual', recurring_default: '900.00',
  month_override: null, override_adjustment_total: '0.00', effective_base: '1000.00',
  incoming_carryover: '0.00', outgoing_carryover: '0.00', other_adjustments: '200.00',
  incoming_reallocation_resolution: '0.00', outgoing_reallocation: '0.00',
  funding_action_adjustment_total: '0.00',
  final_funded: '1200.00', amount: '1200.00', actual_spent: '750.00',
  remaining: '450.00', deficit: '0.00', composition_reconciled: true, release_capacity: overrides.sourceCapacity ?? '450.00', ...overrides,
});

const fundedState = (overrides = {}) => ({
  month: new Date().toISOString().slice(0, 7), currency: 'ILS',
  funding: {
    available: '1500.00', starting_total: '1000.00', total_allocated: '1200.00',
    positive_balances: '450.00', deficits: '0.00', active_allocated: '1200.00', inactive_retained_funding: '0.00', unallocated: '300.00',
  },
  actuals: { total: '825.00', budgeted: '750.00', unbudgeted: '75.00' },
  categories: [
    categoryState(),
    { budget_id: null, category_id: 2, categories: categories[1], lifecycle_state: 'no_budget', actual_spent: '75.00', is_unbudgeted: true },
  ],
  history: [], funding_action_history: [], action_lifecycle: 'current',
  savings: { balance: '0.00' }, ...overrides,
});

const previousMonth = (month) => {
  const [year, monthNumber] = month.split('-').map(Number);
  return monthNumber === 1
    ? `${year - 1}-12`
    : `${year}-${String(monthNumber - 1).padStart(2, '0')}`;
};

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const setPageHeader = vi.fn();
const renderPage = () => render(
  <MemoryRouter><PageHeaderContext.Provider value={{ setPageHeader }}><Budget /></PageHeaderContext.Provider></MemoryRouter>
);
const settle = async () => {
  renderPage();
  return screen.findByRole('table', { name: 'תקציבים לפי קטגוריית הוצאה' });
};

const openTools = () => userEvent.click(screen.getByRole('button', { name: 'פעולות נוספות' }));
const expandFood = async () => {
  const toggle = screen.queryAllByRole('button', { name: 'הצגת פירוט התקציב עבור מזון' })[0];
  if (toggle) await userEvent.click(toggle);
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('crypto', { randomUUID: vi.fn(() => 'request-key') });
  getCategories.mockResolvedValue({ data: categories });
  getFundedBudgetMonth.mockResolvedValue({ data: fundedState() });
  addManualBudgetFunding.mockResolvedValue({ data: {} });
  setBudgetMonthOverride.mockResolvedValue({ data: {} });
  setBudgetMonthAndRecurringDefault.mockResolvedValue({ data: {} });
  removeBudgetMonthOverride.mockResolvedValue({ data: {} });
  getBudgetMonthAndRecurringDefaultPreview.mockResolvedValue({
    data: {
      month: new Date().toISOString().slice(0, 7),
      fingerprint: 'abcdefabcdefabcdefabcdefabcdefab',
      can_apply: true,
      future_months_to_change: [],
      future_months_skipped: [],
      blocking_months: [],
    },
  });
  copyBudget.mockResolvedValue({ data: {} });
  removeFundedBudget.mockResolvedValue({ data: {} });
  initializeRecurringBudgets.mockResolvedValue({ data: {} });
  applyBudgetMonthClose.mockResolvedValue({ data: {} });
  applyBudgetReallocation.mockResolvedValue({ data: {} });
  applyDeficitResolution.mockResolvedValue({ data: {} });
  applyUnbudgetedResolution.mockResolvedValue({ data: {} });
  getBudgetReallocationPreview.mockResolvedValue({ data: {
    can_apply: true, fingerprint: '1234567890abcdef1234567890abcdef',
    source_capacity: '450.00', destination_before: '0.00', destination_after: '100.00',
    unallocated_after: '300.00',
  } });
  getDeficitResolutionPreview.mockResolvedValue({ data: {
    can_apply: true, fingerprint: 'abcdefabcdefabcdefabcdefabcdefab',
    requested_resolution: '350.00', resulting_funded: '1350.00', remaining_deficit: '150.00',
  } });
  getUnbudgetedResolutionPreview.mockResolvedValue({ data: {
    can_apply: true, fingerprint: 'abcdefabcdefabcdefabcdefabcdefab',
    resolution_mode: 'created', resulting_funded: '75.00', remaining_deficit: '0.00',
  } });
  getBudgetMonthClosePreview.mockResolvedValue({ data: null });
});

describe('monthly presentation', () => {
  const dashboard = (planning, funding = {}) => ({
    approved: true, can_publish: true, sources: [], receipts: [], pending: [], advances: [],
    calculation: { actual: '825.00', coverage: [], remainder: '0.00' },
    planning: { actual_result: '0.00', expenses: '825.00', effective: '900.00', ...planning },
    funding: { capacity: '0.00', outstanding: '0.00', retained_categories: [], sources: {}, ...funding },
  });

  it('renders actual zero separately from a signed projected deficit', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      dashboard: dashboard({ planned: '1000.00', expected_result: '-100.00' }),
    }) });
    await settle();
    expect(screen.getByLabelText('הכנסות והוצאות בפועל')).toHaveTextContent('₪0');
    expect(screen.getByLabelText('תכנון לכל החודש')).toHaveTextContent('−₪100');
    expect(screen.getByLabelText('תכנון לכל החודש')).toHaveTextContent('₪1,000');
  });

  it('groups missing plans, clears search for review and keeps the funding alert visible', async () => {
    const unresolved_categories = [{ category: 1, name: 'מזון' }, { category: 2, name: 'תחבורה' }];
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      dashboard: dashboard({ unresolved_categories, planned: null, expected_result: null }, {
        posted: '1200.00', outstanding: '40.00', release_required: '30.00', replacement_after_release: '10.00',
      }),
      categories: [categoryState(), categoryState({ budget_id: 12, category_id: 2, categories: categories[1] })],
    }) });
    await settle();
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'מזון' } });
    const projection = screen.getByLabelText('תכנון לכל החודש');
    expect(projection).toHaveTextContent('—');
    expect(within(projection).getAllByRole('button')).toHaveLength(1);
    await userEvent.click(within(projection).getByRole('button'));
    expect(search).toHaveValue('');
    expect(screen.getByRole('button', { name: /תכנון חסר/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
    await expandFood();
    expect(within(screen.getByRole('table')).getByRole('button', { name: /עריכת תקציב/ })).toBeEnabled();
    const funding = screen.getByLabelText('מצב המימון');
    expect(funding).toHaveTextContent('סגירת החודש חסומה');
    expect(within(funding).getByRole('alert')).toHaveTextContent('₪40');
    const disclosure = within(funding).getByText('פירוט המימון').closest('details');
    expect(disclosure.open).toBe(false);
    await userEvent.click(within(funding).getByText('פירוט המימון'));
    expect(disclosure.open).toBe(true);
    for (const amount of ['₪30', '₪10']) expect(disclosure).toHaveTextContent(amount);
    await userEvent.click(within(funding).getByRole('button', { name: 'לסקירת ההקצאות' }));
    expect(screen.getByRole('button', { name: /^הכול/ })).toHaveAttribute('aria-pressed', 'true');
    expect(getFundedBudgetMonth).toHaveBeenCalledTimes(1);
  });

  it('opens a single missing plan directly and returns keyboard focus on Escape', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      dashboard: dashboard({ unresolved_categories: [{ category: '1', name: 'מזון' }],
        planned: null, expected_result: null }),
    }) });
    const table = await settle();
    await userEvent.click(screen.getByRole('button', { name: 'לבדיקת התקציב של מזון' }));
    expect(within(table).getByLabelText('פירוט התקציב עבור מזון')).toBeInTheDocument();
    await openTools();
    await userEvent.tab();
    await userEvent.keyboard('{Escape}');
    const toggle = screen.getByRole('button', { name: 'פעולות נוספות' });
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows fractional amounts consistently without losing exact income evidence', async () => {
    const data = dashboard({ actual_result: '8858.20', expenses: '5481.80', expected_result: '-115.10',
      planned: '1015.10' }, { outstanding: '64.50', release_required: '64.50', replacement_after_release: '0.00' });
    data.sources = [{ id: 1, label: 'מקור', effective: '1234.5678', dates: [] }];
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({ dashboard: data }) });
    await settle();
    expect(screen.getByText('+₪8,858.20')).toBeInTheDocument();
    expect(screen.getByText('₪5,481.80')).toBeInTheDocument();
    expect(screen.getByText('−₪115.10')).toBeInTheDocument();
    expect(screen.getByText('₪1,234.5678')).toBeInTheDocument();
    expect(within(screen.getByLabelText('מצב המימון')).getByRole('alert')).toHaveTextContent(
      'חסרים ₪64.50 לכיסוי הסכומים שהוקצו לקטגוריות.');
    expect(screen.getByRole('button', { name: 'לסקירת ההקצאות' })).toBeEnabled();
  });

  it('keeps a non-releasable gap visible without adding a release action', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      dashboard: dashboard({}, { outstanding: '100.00', release_required: '0.00', replacement_after_release: '100.00' }),
    }) });
    await settle();
    const funding = screen.getByLabelText('מצב המימון');
    expect(within(funding).getByRole('alert')).toHaveTextContent('פער מימון להסדרה · ₪100');
    expect(within(funding).queryByRole('button', { name: 'לסקירת ההקצאות' })).toBeNull();
  });

  it('keeps savings and insights independently collapsible without reloading the month', async () => {
    await settle();
    const extras = screen.getByText('פעולות ומידע נוסף');
    const insights = screen.getByText('תמונת מצב לפי קטגוריות');
    expect(extras.closest('details').open).toBe(false);
    expect(insights.closest('details').open).toBe(false);
    await userEvent.click(extras);
    expect(within(extras.closest('details')).getByRole('button', { name: 'העברת עודף לחיסכון' })).toBeEnabled();
    await userEvent.click(insights);
    expect(screen.getByText('החריגות הגבוהות')).toBeVisible();
    expect(screen.getByText('קטגוריות בניצול נמוך')).toBeVisible();
    await userEvent.click(extras);
    expect(insights.closest('details').open).toBe(true);
    expect(getFundedBudgetMonth).toHaveBeenCalledTimes(1);
  });

  it('sorts existing rows, preserves a filtered draft and keeps the full unbudgeted total', async () => {
    const extra = categoryState({ budget_id: 13, category_id: 4, categories: { name: 'ביגוד' },
      actual_spent: '1400.00', remaining: '-200.00', deficit: '200.00' });
    const state = fundedState();
    getFundedBudgetMonth.mockResolvedValue({ data: { ...state, categories: [...state.categories, extra] } });
    const table = await settle();
    await userEvent.selectOptions(screen.getByLabelText('מיון קטגוריות'), 'spent');
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('ביגוד');
    await userEvent.click(screen.getByRole('button', { name: /^בחריגה/ }));
    expect(table).toHaveTextContent('−₪200');
    expect(table).not.toHaveTextContent('מזון');
    await userEvent.click(screen.getByRole('button', { name: /^הכול/ }));
    await expandFood();
    await userEvent.click(within(table).getByRole('button', { name: /עריכת תקציב עבור מזון/ }));
    await userEvent.click(screen.getByRole('button', { name: /^ללא הקצאה/ }));
    expect(within(table).getByRole('button', { name: /ביטול עריכת תקציב/ })).toBeEnabled();
    expect(screen.getByLabelText('סך הוצאות מחוץ לתקציב')).toHaveTextContent('₪75');
    expect(getFundedBudgetMonth).toHaveBeenCalledTimes(1);
    expect(setBudgetMonthOverride).not.toHaveBeenCalled();
  });
});

describe('canonical funded monthly read', () => {
  it('loads canonical funded totals separately from all actual spending', async () => {
    await settle();
    const month = new Date().toISOString().slice(0, 7);
    expect(getFundedBudgetMonth).toHaveBeenCalledWith(month, { dashboard: true });
    expect(setPageHeader).toHaveBeenCalledWith({ title: 'תקציב חודשי', subtitle: 'תקציב חודשי ממומן לפי קטגוריה' });
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    const summary = screen.getByLabelText(/סיכום תקציב/);
    expect(within(summary).getByText('₪1,500')).toBeInTheDocument();
    expect(within(summary).getByText('₪1,200')).toBeInTheDocument();
    expect(within(summary).getByText('₪300')).toBeInTheDocument();
    expect(within(summary).getByText('₪825')).toBeInTheDocument();
    expect(within(summary).getByText('הוקצה לקטגוריות')).toBeInTheDocument();
    expect(within(summary).getByText('טרם הוקצה')).toBeInTheDocument();
    const secondary = screen.getByLabelText('מידע משלים לתקציב');
    expect(within(secondary).getByText('יתרות בתקציבים פעילים')).toBeInTheDocument();
    expect(within(secondary).getByText('₪450')).toBeInTheDocument();
    expect(within(secondary).getByText('חריגות לא פתורות')).toBeInTheDocument();
    expect(within(secondary).getByText('רזרבה תקציבית ישנה')).toBeInTheDocument();
    const unbudgetedHeading = screen.getByRole('heading', { name: 'הוצאות מחוץ לתקציב' });
    expect(unbudgetedHeading).toBeInTheDocument();
    expect(screen.getByText(/תחבורה/)).toBeInTheDocument();
    expect(within(screen.getByLabelText('סך הוצאות מחוץ לתקציב')).getByText('₪75')).toBeInTheDocument();
    const toolbarCard = screen.getByLabelText('כלי תקציב חודשי').closest('.budget-toolbar-card');
    const unbudgetedPanel = unbudgetedHeading.closest('.budget-unbudgeted-panel');
    const summaryCard = summary.closest('.budget-overview');
    const categoryList = screen.getByRole('table', { name: 'תקציבים לפי קטגוריית הוצאה' });
    expect(toolbarCard.compareDocumentPosition(unbudgetedPanel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(summaryCard.compareDocumentPosition(unbudgetedPanel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(categoryList.compareDocumentPosition(unbudgetedPanel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders every active funded row in both desktop and mobile views', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      funding: { ...fundedState().funding, total_allocated: '1700.00', active_allocated: '1700.00' },
      categories: [
        categoryState(),
        categoryState({
          budget_id: 12, category_id: 2, categories: categories[1],
          starting_amount: '500.00', fallback_base: '500.00', effective_base: '500.00',
          adjustment_total: '0.00', other_adjustments: '0.00', final_funded: '500.00',
          amount: '500.00', actual_spent: '0.00', remaining: '500.00',
        }),
      ],
    }) });

    const table = await settle();
    const mobile = screen.getByRole('list', { name: 'תקציבים לפי קטגוריית הוצאה' });
    expect(within(table).getByText('מזון')).toBeInTheDocument();
    expect(within(table).getByText('תחבורה')).toBeInTheDocument();
    expect(within(mobile).getByText('מזון')).toBeInTheDocument();
    expect(within(mobile).getByText('תחבורה')).toBeInTheDocument();
  });

  it('renders all unbudgeted expenses as one responsive financial list with bounded actions', async () => {
    const unbudgeted = [
      [3, 'Electronics', '🔌', '17.90', '₪17.90'],
      [10, 'לא ידוע', '❓', '2607.70', '₪2,607.70'],
      [11, 'תחבורה ציבורית', '🚌', '264.00', '₪264'],
      [14, 'בילוי ופנאי', '🎭', '536.00', '₪536'],
      [15, 'סופר פארם', '🧴', '466.86', '₪466.86'],
      [16, 'מנוי', '🧾', '1602.72', '₪1,602.72'],
      [20, 'צעצועים ומשחקים', '🧸', '1160.86', '₪1,160.86'],
      [31, 'קניות באינטרנט', '🛒', '492.87', '₪492.87'],
      [32, 'פיננסי / עמלות / ריביות', '🏦', '68.00', '₪68'],
      [37, 'כבישי אגרה', '🛣️', '17.49', '₪17.49'],
      [40, 'אינטרנט', '🌐', '439.92', '₪439.92'],
      [47, 'רפואה פרטית', '🩺', '2980.00', '₪2,980'],
    ];
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      actuals: { total: '11404.32', budgeted: '750.00', unbudgeted: '10654.32' },
      categories: [
        categoryState(),
        ...unbudgeted.map(([categoryId, name, icon, actualSpent]) => ({
          budget_id: null,
          category_id: categoryId,
          categories: { name, icon, type: 'expense', is_active: true },
          lifecycle_state: 'no_budget',
          actual_spent: actualSpent,
          is_unbudgeted: true,
        })),
      ],
    }) });

    await settle();
    const details = screen.getByRole('table', { name: 'פירוט הוצאות מחוץ לתקציב' });
    expect(details).toHaveAttribute('data-responsive-layout', 'table-to-stacked-rows');
    expect(within(details).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'קטגוריה', 'סכום בפועל', 'מצב', 'פעולות',
    ]);
    expect(within(details).getAllByRole('row')).toHaveLength(13);
    unbudgeted.forEach(([, name, , , displayedAmount]) => {
      const row = within(details).getByRole('row', { name: `${name}, ללא תקציב` });
      expect(within(row).getByText(name)).toBeInTheDocument();
      expect(row).toHaveTextContent(displayedAmount);
      expect(within(row).getByText('ללא תקציב')).toBeInTheDocument();
      expect(row.querySelector('.budget-unbudgeted-panel__category')).toBeInTheDocument();
      expect(row.querySelector('.budget-unbudgeted-panel__amount')).toBeInTheDocument();
      expect(row.querySelector('.budget-unbudgeted-panel__actions')).toBeInTheDocument();
      expect(within(row).getByText('סכום בפועל')).toHaveClass('budget-unbudgeted-panel__mobile-label');
    });
    expect(within(details).getAllByRole('button', { name: 'הקצה תקציב' })).toHaveLength(12);
    expect(within(details).getAllByRole('button', { name: 'בדוק / תקן תנועות' })).toHaveLength(12);
    expect(within(screen.getByLabelText('סך הוצאות מחוץ לתקציב')).getByText('₪10,654.32')).toBeInTheDocument();
    expect(getUnbudgetedResolutionPreview).not.toHaveBeenCalled();
    expect(applyUnbudgetedResolution).not.toHaveBeenCalled();
  });

  it('stacks unbudgeted rows on mobile without a forced horizontal table', () => {
    expect(budgetStyles).toMatch(/@container budget \(max-width: 760px\)[\s\S]*\.budget-unbudgeted-panel__row[\s\S]*grid-template-areas:/);
    expect(budgetStyles).toMatch(/\.budget-unbudgeted-panel__actions > \*[\s\S]*width: 100% !important/);
    expect(budgetStyles).not.toMatch(/\.budget-unbudgeted-panel__table\s*\{[^}]*overflow-x\s*:/);
  });

  it('shows pending carryover read-only and navigates to the source month close workflow', async () => {
    const destinationMonth = fundedState().month;
    const sourceMonth = previousMonth(destinationMonth);
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      carryover: {
        eligible: true,
        source_month: sourceMonth,
        destination_month: destinationMonth,
        total_incoming: '11100.09',
        ready_count: 4,
        ready_categories: [
          { category_id: 1, category: categories[0], amount: '264.09' },
          { category_id: 2, category: categories[1], amount: '10836.00' },
        ],
        blocked_categories: [{ category_id: 23, reason: 'SOURCE_BUDGET_MISSING' }],
        already_applied_categories: [],
      },
    }) });
    getBudgetMonthClosePreview.mockResolvedValue({ data: {
      source_month: sourceMonth, destination_month: destinationMonth,
      fingerprint: '0123456789abcdef0123456789abcdef', categories: [],
      carry_forward_total: '0.00', return_to_unallocated_total: '0.00', savings_total: '0.00',
      destination_unallocated_before: '0.00', destination_unallocated_after: '0.00',
      savings_balance_after: '0.00', deficit_blockers: [], unbudgeted_expense_blockers: [],
      can_apply: false,
    } });

    await settle();
    expect(screen.getByText(/יש יתרות מ.*שממתינות לטיפול/)).toBeInTheDocument();
    const carryoverSummary = screen.getByLabelText('סיכום יתרות שממתינות לטיפול');
    expect(within(carryoverSummary).getByText('₪11,100.09')).toBeInTheDocument();
    expect(within(carryoverSummary).getByText('4')).toBeInTheDocument();
    expect(within(carryoverSummary).getByText('1')).toBeInTheDocument();
    expect(applyBudgetMonthClose).not.toHaveBeenCalled();
    expect(getBudgetMonthClosePreview).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /סקירה וסגירת/ }));
    await waitFor(() => expect(getBudgetMonthClosePreview).toHaveBeenCalledWith(sourceMonth));
    expect(screen.getByLabelText('חודש התקציב')).toHaveValue(sourceMonth);
    expect(await screen.findByText('סקירה וסגירת חודש')).toBeInTheDocument();
    expect(applyBudgetMonthClose).not.toHaveBeenCalled();
  });

  it('renders final funded, actual, remaining, and the responsive duplicate', async () => {
    const table = await settle();
    expect(within(table).getByText('הוקצה')).toBeInTheDocument();
    expect(within(table).getByText('₪1,200')).toBeInTheDocument();
    expect(within(table).getByText('₪750')).toBeInTheDocument();
    expect(within(table).getByText('₪450')).toBeInTheDocument();
    expect(within(table).queryByText(/בסיס התקציב/)).not.toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'הצגת פירוט התקציב עבור מזון' })).toHaveAttribute('aria-expanded', 'false');
    const mobile = screen.getByRole('list', { name: 'תקציבים לפי קטגוריית הוצאה' });
    expect(within(mobile).getByText('מזון')).toBeInTheDocument();
    expect(within(mobile).getByText('הוקצה')).toBeInTheDocument();
    await expandFood();
    expect(within(table).getByRole('button', { name: 'עריכת תקציב עבור מזון' })).toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'הסרת תקציב פעיל עבור מזון' })).toBeInTheDocument();
    expect(within(mobile).getByRole('button', { name: 'עריכת תקציב עבור מזון' })).toBeInTheDocument();
    expect(within(mobile).getByRole('button', { name: 'הסרת תקציב פעיל עבור מזון' })).toBeInTheDocument();
  });

  it('keeps long category identity readable and moves mobile actions out of the name header', async () => {
    const longName = 'פיננסי / עמלות / ריביות והוצאות בנקאיות ארוכות במיוחד';
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      categories: [categoryState({ categories: { ...categories[0], name: longName } })],
      actuals: { total: '750.00', budgeted: '750.00', unbudgeted: '0.00' },
    }) });
    const table = await settle();
    const desktopName = within(table).getByText(longName);
    expect(desktopName).toHaveClass('budget-category__name');
    const nameRule = budgetStyles.match(/\.budget-category__name\s*\{([^}]*)\}/)?.[1] || '';
    expect(nameRule).toMatch(/overflow-wrap:\s*anywhere/);
    expect(nameRule).not.toMatch(/text-overflow|white-space:\s*nowrap/);

    const mobile = screen.getByRole('list', { name: 'תקציבים לפי קטגוריית הוצאה' });
    const card = within(mobile).getByRole('listitem');
    await userEvent.click(within(card).getByRole('button', { name: `הצגת פירוט התקציב עבור ${longName}` }));
    expect(within(card.querySelector('.budget-mobile-card__header')).queryByRole('button', { name: /עריכת/ })).toBeNull();
    expect(card.querySelector('.budget-mobile-card__footer')).toContainElement(
      within(card).getByRole('button', { name: `עריכת תקציב עבור ${longName}` }),
    );
  });

  it('reconciles expanded composition without adding a monthly override on top of its base', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      funding: { ...fundedState().funding, total_allocated: '2000.00', active_allocated: '2000.00' },
      actuals: { total: '600.00', budgeted: '600.00', unbudgeted: '0.00' },
      categories: [categoryState({
        starting_amount: '1000.00', fallback_base: '1000.00', recurring_default: '900.00',
        month_override: '1500.00', override_adjustment_total: '500.00', effective_base: '1500.00',
        incoming_carryover: '400.00', outgoing_carryover: '100.00',
        incoming_reallocation_resolution: '200.00', outgoing_reallocation: '50.00',
        incoming_unbudgeted_resolution: '100.00', outgoing_unbudgeted_resolution: '25.00',
        unused_disposition_adjustment: '-75.00', other_adjustments: '50.00',
        final_funded: '2000.00', actual_spent: '600.00', remaining: '1400.00',
      })],
    }) });
    const table = await settle();
    expect(within(table).queryByText('הסכום שנקבע בתחילת החודש היה')).not.toBeInTheDocument();
    await userEvent.click(within(table).getByRole('button', { name: 'הצגת פירוט התקציב עבור מזון' }));
    expect(within(table).getByText('התאמה לחודש')).toBeInTheDocument();
    const details = within(table).getByLabelText('פירוט התקציב עבור מזון');
    expect(details).toHaveAttribute('data-reconciled', 'true');
    expect(within(details).getByText(/הסכום הזה מחליף את בסיס החודש ואינו תוספת עליו/)).toBeInTheDocument();
    expect(within(details).getByText('יתרה שנכנסה מחודש קודם')).toBeInTheDocument();
    expect(within(details).getByText('יתרה שהועברה לחודש הבא')).toBeInTheDocument();
    expect(within(details).getByText('שינוי בעקבות סגירת חודש')).toBeInTheDocument();
    expect(within(details).getAllByText('₪2,000')).toHaveLength(2);
    expect(within(details).getByText(/התקציב החודשי הקבוע כיום הוא/)).toHaveTextContent('₪900');
  });

  it('preserves an explicit zero monthly override as visible detail rather than treating it as missing', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      funding: { ...fundedState().funding, total_allocated: '0.00', active_allocated: '0.00' },
      actuals: { total: '0.00', budgeted: '0.00', unbudgeted: '0.00' },
      categories: [categoryState({
        starting_amount: '1000.00', fallback_base: '1000.00', recurring_default: '1000.00',
        month_override: '0.00', override_adjustment_total: '-1000.00', effective_base: '0.00',
        adjustment_total: '-1000.00', other_adjustments: '0.00', final_funded: '0.00',
        actual_spent: '0.00', remaining: '0.00', is_active_zero: true,
      })],
    }) });
    const table = await settle();
    await userEvent.click(within(table).getByRole('button', { name: 'הצגת פירוט התקציב עבור מזון' }));
    expect(within(table).getByText('התאמה לחודש')).toBeInTheDocument();
    const details = within(table).getByLabelText('פירוט התקציב עבור מזון');
    expect(within(details).getByText(/התאמה לחודש זה:/)).toHaveTextContent('₪0');
    expect(details).toHaveAttribute('data-reconciled', 'true');
  });

  it('shows positive budget balances, deficits, and Savings as separate non-netted concepts', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      funding: {
        positive_balances: '500.00', deficits: '200.00', available: '2300.00', starting_total: '2300.00', total_allocated: '2000.00',
        active_allocated: '2000.00', inactive_retained_funding: '0.00', unallocated: '300.00',
      },
      actuals: { total: '1700.00', budgeted: '1700.00', unbudgeted: '0.00' },
      savings: { balance: '700.00' },
      categories: [
        categoryState({ final_funded: '1200.00', actual_spent: '700.00', remaining: '500.00' }),
        categoryState({
          budget_id: 12, category_id: 2, categories: categories[1], final_funded: '800.00',
          effective_base: '800.00', starting_amount: '800.00', fallback_base: '800.00',
          other_adjustments: '0.00', actual_spent: '1000.00', remaining: '-200.00', deficit: '200.00',
        }),
      ],
    }) });
    await settle();
    const secondary = screen.getByLabelText('מידע משלים לתקציב');
    expect(within(secondary).getByText('יתרות בתקציבים פעילים').parentElement.parentElement).toHaveTextContent('₪500');
    expect(within(secondary).getByText('חריגות לא פתורות').parentElement.parentElement).toHaveTextContent('₪200');
    expect(within(secondary).getByText('רזרבה תקציבית ישנה').parentElement.parentElement).toHaveTextContent('₪700');
    expect(within(secondary).queryByText('₪300')).not.toBeInTheDocument();
  });

  it('shows deficit without consuming the unallocated balance', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      actuals: { total: '1400.00', budgeted: '1400.00', unbudgeted: '0.00' },
      categories: [categoryState({ actual_spent: '1400.00', remaining: '-200.00', deficit: '200.00' })],
    }) });
    await settle();
    expect(screen.getAllByText('גירעון').length).toBeGreaterThan(0);
    expect(screen.getAllByText('−₪200').length).toBeGreaterThan(0);
    expect(within(screen.getByLabelText(/סיכום תקציב/)).getByText('₪300')).toBeInTheDocument();
  });

  it('preserves active zero as a real row', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      funding: { ...fundedState().funding, total_allocated: '0.00', active_allocated: '0.00' },
      actuals: { total: '0.00', budgeted: '0.00', unbudgeted: '0.00' },
      categories: [categoryState({ starting_amount: '0.00', adjustment_total: '0.00', final_funded: '0.00', actual_spent: '0.00', remaining: '0.00', is_active_zero: true })],
    }) });
    await settle();
    expect(screen.getAllByText('תקציב אפס פעיל').length).toBeGreaterThan(0);
  });

  it('ignores a stale month response', async () => {
    const first = deferred();
    const second = deferred();
    getFundedBudgetMonth.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    renderPage();
    fireEvent.change(screen.getByLabelText('חודש התקציב'), { target: { value: '2026-07' } });
    second.resolve({ data: fundedState({ month: '2026-07', categories: [categoryState({ categories: categories[1] })] }) });
    expect((await screen.findAllByText('תחבורה')).length).toBeGreaterThan(0);
    first.resolve({ data: fundedState() });
    await waitFor(() => expect(screen.queryByText('מזון')).not.toBeInTheDocument());
  });

  it('clears expanded details when the selected month changes', async () => {
    const table = await settle();
    await userEvent.click(within(table).getByRole('button', { name: 'הצגת פירוט התקציב עבור מזון' }));
    expect(within(table).getByLabelText('פירוט התקציב עבור מזון')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('חודש התקציב'), { target: { value: '2026-07' } });
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenLastCalledWith('2026-07', { dashboard: true }));
    const nextTable = await screen.findByRole('table', { name: 'תקציבים לפי קטגוריית הוצאה' });
    expect(within(nextTable).queryByLabelText('פירוט התקציב עבור מזון')).not.toBeInTheDocument();
    expect(within(nextTable).getByRole('button', { name: 'הצגת פירוט התקציב עבור מזון' }))
      .toHaveAttribute('aria-expanded', 'false');
  });

  it('labels a changed recurring default as current configuration, not historical month funding', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      categories: [categoryState({
        starting_amount: '100.00', starting_kind: 'legacy_import', fallback_base: '100.00',
        recurring_default: '900.00', month_override: '500.00', effective_base: '500.00',
        override_adjustment_total: '400.00', adjustment_total: '400.00', other_adjustments: '0.00',
        final_funded: '500.00', actual_spent: '200.00', remaining: '300.00',
      })],
      funding: { ...fundedState().funding, total_allocated: '500.00', active_allocated: '500.00' },
      actuals: { total: '200.00', budgeted: '200.00', unbudgeted: '0.00' },
    }) });
    const table = await settle();
    const row = within(table).getByText('מזון').closest('tr');
    expect(row).toHaveTextContent('₪500');
    expect(row).not.toHaveTextContent('₪100');
    expect(row).not.toHaveTextContent('₪900');

    await userEvent.click(within(table).getByRole('button', { name: 'הצגת פירוט התקציב עבור מזון' }));
    const details = within(table).getByLabelText('פירוט התקציב עבור מזון');
    expect(within(details).getByText(/הסכום שנקבע בתחילת החודש היה/)).toHaveTextContent('₪100');
    expect(within(details).getByText(/התקציב החודשי הקבוע כיום הוא/)).toHaveTextContent('₪900');
    expect(within(details).getByText(/לא הוכחה למקור המימון בחודש שנבחר/)).toBeInTheDocument();
  });

  it('shows the initial skeleton, a retryable load error, and recovers on retry', async () => {
    const first = deferred();
    getFundedBudgetMonth.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ data: fundedState() });
    renderPage();
    expect(screen.getByLabelText('טעינת פירוט התקציב')).toBeInTheDocument();
    first.reject(new Error('network'));
    expect(await screen.findByRole('heading', { name: 'לא ניתן לטעון את התקציב' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ניסיון נוסף' }));
    expect(await screen.findByRole('table', { name: 'תקציבים לפי קטגוריית הוצאה' })).toBeInTheDocument();
    expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2);
  });

  it('preserves zero, near-limit, fully-used, and over-budget semantics', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      categories: [
        categoryState({ budget_id: 1, final_funded: '100.00', actual_spent: '0.00', remaining: '100.00' }),
        categoryState({ budget_id: 2, final_funded: '100.00', actual_spent: '70.00', remaining: '30.00' }),
        categoryState({ budget_id: 3, final_funded: '100.00', actual_spent: '100.00', remaining: '0.00' }),
        categoryState({ budget_id: 4, final_funded: '100.00', actual_spent: '150.00', remaining: '-50.00', deficit: '50.00' }),
      ],
    }) });
    await settle();
    expect(screen.getAllByText('ללא הוצאה').length).toBeGreaterThan(0);
    expect(screen.getAllByText('קרוב למגבלה').length).toBeGreaterThan(0);
    expect(screen.getAllByText('נוצל במלואו').length).toBeGreaterThan(0);
    expect(screen.getAllByText('גירעון').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('progressbar').some((progress) => progress.getAttribute('aria-valuetext') === '150% — גירעון')).toBe(true);
  });

  it('renders and resubmits exact canonical decimals without Number round-tripping', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      funding: {
        available: '9007199254740993.31', starting_total: '9007199254740993.31',
        total_allocated: '9007199254740993.31', active_allocated: '9007199254740993.31',
        inactive_retained_funding: '0.00', unallocated: '0.00',
      },
      actuals: { total: '0.30', budgeted: '0.30', unbudgeted: '0.00' },
      categories: [
        categoryState({
          final_funded: '9007199254740993.01', amount: '9007199254740993.01',
          fallback_base: '9007199254740993.01', effective_base: '9007199254740993.01',
          actual_spent: '0.30', remaining: '9007199254740992.71', deficit: '0.00',
        }),
        categoryState({
          budget_id: 12, category_id: 2, categories: categories[1],
          starting_amount: '0.30', adjustment_total: '0.00', final_funded: '0.30',
          amount: '0.30', actual_spent: '0.00', remaining: '0.30', deficit: '0.00',
        }),
      ],
    }) });
    await settle();
    expect(screen.getAllByText('₪9,007,199,254,740,993.01').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₪0.30').length).toBeGreaterThan(0);
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'עריכת תקציב עבור מזון' })[0]);
    const input = document.getElementById('budget-amount-desktop-11');
    expect(input.value).toBe('9007199254740993.01');
    await userEvent.click(screen.getAllByRole('button', { name: 'שמירה' })[0]);
    expect(setBudgetMonthOverride).toHaveBeenCalledWith(new Date().toISOString().slice(0, 7), 1, {
      amount: '9007199254740993.01', registration_nonce: 'request-key',
    });
  });
});

describe('funded budget commands', () => {
  it('previews recurring defaults without mutation and applies them only after explicit confirmation', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      recurring: {
        eligible: true, initialized: false, pending_count: 2,
        pending_categories: [
          { category_id: 1, category: categories[0], amount: '100.00' },
          { category_id: 2, category: categories[1], amount: '0.00' },
        ],
        required: '100.00', unallocated: '300.00', shortfall: '0.00', can_apply: true,
      },
    }) });
    await settle();
    expect(initializeRecurringBudgets).not.toHaveBeenCalled();
    expect(screen.getByText('תקציבים חוזרים ממתינים')).toBeInTheDocument();
    expect(screen.getByLabelText('סיכום תקציבים חוזרים')).toHaveTextContent('₪100');
    await userEvent.click(screen.getByRole('button', { name: 'החלת תקציבים חוזרים' }));
    expect(initializeRecurringBudgets).toHaveBeenCalledWith({
      month: new Date().toISOString().slice(0, 7), registration_nonce: 'request-key',
    });
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
  });

  it('shows the exact recurring shortfall and routes to manual funding without initializing', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      recurring: {
        eligible: true, initialized: false, pending_count: 1,
        pending_categories: [{ category_id: 2, category: categories[1], amount: '500.00' }],
        required: '500.00', unallocated: '300.00', shortfall: '200.00', can_apply: false,
      },
    }) });
    await settle();
    expect(screen.getByText('חסר').parentElement).toHaveTextContent('₪200');
    expect(screen.queryByRole('button', { name: 'החלת תקציבים חוזרים' })).not.toBeInTheDocument();
    const fundingButtons = screen.getAllByRole('button', { name: 'הוספת כסף זמין' });
    await userEvent.click(fundingButtons[fundingButtons.length - 1]);
    expect(document.getElementById('budget-funding-source')).toBeInTheDocument();
    expect(initializeRecurringBudgets).not.toHaveBeenCalled();
  });

  it('explains a fully reversed close and suppresses ordinary execution', async () => {
    const guidance = 'החודש נסגר בעבר וסגירתו בוטלה. כדי לסגור אותו מחדש יש לבצע סקירה ותיקון של סגירת החודש.';
    getBudgetMonthClosePreview.mockResolvedValue({ data: {close_lifecycle:'fully_reversed',close_guidance:guidance,can_apply:false} });
    await settle();
    await userEvent.click(screen.getByRole('button', {name:'חודש קודם'}));
    expect(await screen.findByRole('heading',{name:'היסטוריית סגירת חודש'})).toBeInTheDocument();
    expect(screen.getByText(guidance)).toHaveAttribute('role','status');
    expect(screen.queryByRole('button',{name:'אישור וסגירת החודש'})).not.toBeInTheDocument();
    expect(applyBudgetMonthClose).not.toHaveBeenCalled();
  });

  it('previews a mixed month close without mutation and applies only after confirmation', async () => {
    const preview = {
      source_month: '2026-08', destination_month: '2026-09',
      fingerprint: '0123456789abcdef0123456789abcdef',
      categories: [{
        category_id: 1, category: categories[0], policy: 'savings',
        eligible_unused: '400.00', status: 'ready', blocked_reason: null,
      }],
      carry_forward_total: '0.00', return_to_unallocated_total: '0.00', savings_total: '400.00',
      destination_unallocated_before: '300.00', destination_unallocated_after: '300.00',
      savings_balance_after: '400.00', deficit_blockers: [], unbudgeted_expense_blockers: [],
      can_apply: true,
    };
    getBudgetMonthClosePreview.mockResolvedValue({ data: preview });
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'חודש קודם' }));
    expect(await screen.findByText('סקירה וסגירת חודש')).toBeInTheDocument();
    expect(applyBudgetMonthClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('סיכום סגירת חודש')).toHaveTextContent('₪400');
    await userEvent.click(screen.getByRole('button', { name: 'אישור וסגירת החודש' }));
    expect(applyBudgetMonthClose).toHaveBeenCalledWith({
      source_month: expect.stringMatching(/^\d{4}-\d{2}$/),
      registration_nonce: 'request-key', preview_fingerprint: preview.fingerprint,
    });
  });

  it('retains the close review when PostgreSQL reports a stale preview', async () => {
    getBudgetMonthClosePreview.mockResolvedValue({ data: {
      source_month: '2026-08', destination_month: '2026-09',
      fingerprint: '0123456789abcdef0123456789abcdef',
      categories: [{ category_id: 1, category: categories[0], policy: 'carry_forward', eligible_unused: '400.00', status: 'ready' }],
      carry_forward_total: '400.00', return_to_unallocated_total: '0.00', savings_total: '0.00',
      destination_unallocated_before: '0.00', destination_unallocated_after: '0.00', savings_balance_after: '0.00',
      deficit_blockers: [], unbudgeted_expense_blockers: [], can_apply: true,
    } });
    applyBudgetMonthClose.mockRejectedValue({
      response: { data: { code: 'MONTH_DISPOSITION_PREVIEW_STALE' } },
    });
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'חודש קודם' }));
    await userEvent.click(await screen.findByRole('button', { name: 'אישור וסגירת החודש' }));
    expect(await screen.findByText('סקירת סגירת החודש השתנתה. רעננו ובדקו שוב לפני האישור.')).toBeInTheDocument();
    expect(screen.getByText('סקירה וסגירת חודש')).toBeInTheDocument();
  });

  it('shows carryover composition separately from the immutable base', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      categories: [categoryState({
        starting_amount: '1000.00',
        adjustment_total: '400.00',
        incoming_carryover: '400.00',
        final_funded: '1400.00',
        actual_spent: '600.00',
        remaining: '800.00',
      })],
    }) });
    const table = await settle();
    expect(within(table).queryByText(/בסיס התקציב לחודש שנבחר/)).not.toBeInTheDocument();
    await userEvent.click(within(table).getByRole('button', { name: 'הצגת פירוט התקציב עבור מזון' }));
    const details = within(table).getByLabelText('פירוט התקציב עבור מזון');
    expect(within(details).getByText('בסיס התקציב לחודש שנבחר')).toBeInTheDocument();
    expect(within(details).getByText('יתרה שנכנסה מחודש קודם')).toBeInTheDocument();
    expect(within(details).getAllByText('₪1,400').length).toBeGreaterThan(0);
    expect(within(details).getByText('+₪400')).toBeInTheDocument();
  });

  it('shows close blockers and never calls apply while deficits remain', async () => {
    getBudgetMonthClosePreview.mockResolvedValue({ data: {
      source_month: '2026-08', destination_month: '2026-09',
      fingerprint: '0123456789abcdef0123456789abcdef', categories: [],
      carry_forward_total: '0.00', return_to_unallocated_total: '0.00', savings_total: '0.00',
      destination_unallocated_before: '0.00', destination_unallocated_after: '0.00', savings_balance_after: '0.00',
      deficit_blockers: [{ category_id: 1 }], unbudgeted_expense_blockers: [{ category_id: 2 }],
      can_apply: false,
    } });
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'חודש קודם' }));
    expect(await screen.findByText(/לא ניתן לסגור את החודש/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'אישור וסגירת החודש' })).not.toBeInTheDocument();
    expect(applyBudgetMonthClose).not.toHaveBeenCalled();
  });

  it('adds confirmed manual funds with a source label and idempotency key', async () => {
    await settle();
    await openTools();
    fireEvent.click(screen.getByRole('button', { name: 'הוספת כסף זמין' }));
    await waitFor(() => expect(document.getElementById('budget-funding-source')).toBeInTheDocument());
    await userEvent.type(document.getElementById('budget-funding-source'), 'יתרה מאושרת בחשבון');
    await userEvent.type(document.getElementById('budget-funding-amount'), '500');
    await userEvent.click(screen.getByRole('button', { name: 'הוספת כסף זמין' }));
    expect(addManualBudgetFunding).toHaveBeenCalledWith({ month: new Date().toISOString().slice(0, 7), amount: '500', source_label: 'יתרה מאושרת בחשבון', registration_nonce: 'request-key' });
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
  });

  it('reuses the manual funding identity after a lost response, then gives a new addition a fresh identity', async () => {
    crypto.randomUUID.mockReturnValueOnce('first').mockReturnValueOnce('second');
    addManualBudgetFunding.mockRejectedValueOnce(new Error('response lost'));
    await settle();
    const openAndFill = async () => {
      await openTools();
      await userEvent.click(screen.getByRole('button', { name: 'הוספת כסף זמין' }));
      await userEvent.type(document.getElementById('budget-funding-source'), 'מקור');
      await userEvent.type(document.getElementById('budget-funding-amount'), '10');
    };
    const submit = () => userEvent.click(screen.getByRole('button', { name: 'הוספת כסף זמין' }));
    await openAndFill();
    await submit();
    await submit();
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
    await openAndFill();
    await submit();
    expect(addManualBudgetFunding.mock.calls.map(([body]) => body.registration_nonce)).toEqual(['first', 'first', 'second']);
  });

  it('stores an uninitialized month-only base, including an explicit zero', async () => {
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'הוספת קטגוריה' }));
    const select = await screen.findByLabelText(/^קטגוריית הוצאה/);
    expect(within(select).queryByRole('option', { name: /מזון/ })).not.toBeInTheDocument();
    expect(within(select).getByRole('option', { name: /תחבורה/ })).toBeInTheDocument();
    expect(within(select).queryByRole('option', { name: /משכורת/ })).not.toBeInTheDocument();
    await userEvent.selectOptions(select, '2');
    await userEvent.type(screen.getByLabelText(/^סכום התקציב/), '0');
    await userEvent.click(screen.getByRole('button', { name: 'הוספה' }));
    expect(setBudgetMonthOverride).toHaveBeenCalledWith(
      new Date().toISOString().slice(0, 7), 2, { amount: '0', registration_nonce: 'request-key' },
    );
  });

  it('surfaces insufficient funding and preserves the entered allocation', async () => {
    setBudgetMonthOverride.mockRejectedValueOnce({ response: { data: { error: 'Insufficient unallocated funds' } } });
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'הוספת קטגוריה' }));
    await userEvent.selectOptions(await screen.findByLabelText(/^קטגוריית הוצאה/), '2');
    await userEvent.type(screen.getByLabelText(/^סכום התקציב/), '640');
    await userEvent.click(screen.getByRole('button', { name: 'הוספה' }));
    expect(await screen.findByText(/אין מספיק כסף שטרם הוקצה/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^סכום התקציב/)).toHaveValue(640);
  });

  it('changes only the selected month base through the bounded override command', async () => {
    await settle();
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'עריכת תקציב עבור מזון' })[0]);
    const input = document.getElementById('budget-amount-desktop-11');
    expect(screen.getAllByText(/תקציב חודשי קבוע/).length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText('רק החודש הזה')[0]).toBeChecked();
    await userEvent.clear(input);
    await userEvent.type(input, '1300');
    await userEvent.click(screen.getAllByRole('button', { name: 'שמירה' })[0]);
    expect(setBudgetMonthOverride).toHaveBeenCalledWith(new Date().toISOString().slice(0, 7), 1, {
      amount: '1300', registration_nonce: 'request-key',
    });
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
  });

  it('keeps future-month inline editing month-only and leaves future recurring changes in Settings', async () => {
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'חודש הבא' }));
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'עריכת תקציב עבור מזון' })[0]);
    expect(screen.getAllByLabelText('רק החודש הזה')[0]).toBeChecked();
    expect(screen.queryByLabelText('החודש הזה וגם להבא')).not.toBeInTheDocument();
  });

  it('atomically updates this month and the recurring default, then removes an override separately', async () => {
    getBudgetMonthAndRecurringDefaultPreview.mockResolvedValueOnce({ data: {
      month: new Date().toISOString().slice(0, 7),
      fingerprint: 'abcdefabcdefabcdefabcdefabcdefab', can_apply: true,
      future_months_to_change: [{ month: '2026-10' }, { month: '2026-12' }],
      future_months_skipped: [{ month: '2026-11', reason: 'explicit_month_override' }],
      blocking_months: [],
    } });
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      categories: [categoryState({
        month_override: '1500.00', effective_base: '1500.00',
        incoming_carryover: '400.00', other_adjustments: '100.00', final_funded: '2000.00',
      })],
    }) });
    await settle();
    expect(screen.queryByText(/בסיס מקורי/)).not.toBeInTheDocument();
    expect(screen.queryByText(/בסיס אפקטיבי/)).not.toBeInTheDocument();
    await expandFood();
    expect(screen.getAllByText('התאמה לחודש').length).toBeGreaterThan(0);
    expect(screen.getAllByText('יתרה נכנסת').length).toBeGreaterThan(0);

    await userEvent.click(screen.getAllByRole('button', { name: 'עריכת תקציב עבור מזון' })[0]);
    const input = document.getElementById('budget-amount-desktop-11');
    expect(screen.getAllByText(/תקציב חודשי קבוע/)[0].parentElement).toHaveTextContent('₪900');
    expect(screen.getAllByText(new RegExp(`תקציב ${new Date().toISOString().slice(0, 7)}`))[0].parentElement)
      .toHaveTextContent('₪1,500');
    await userEvent.clear(input);
    await userEvent.type(input, '1600');
    await userEvent.click(screen.getAllByLabelText('החודש הזה וגם להבא')[0]);
    await userEvent.click(screen.getAllByRole('button', { name: 'סקירת השינוי' })[0]);
    expect(getBudgetMonthAndRecurringDefaultPreview).toHaveBeenCalledWith(
      new Date().toISOString().slice(0, 7), 1, { amount: '1600' },
    );
    expect((await screen.findAllByText(/יעודכנו:/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/יישארו ללא שינוי בגלל התאמה ידנית/)[0]).toBeInTheDocument();
    expect(setBudgetMonthAndRecurringDefault).not.toHaveBeenCalled();
    await userEvent.click(screen.getAllByRole('button', { name: 'אישור ושמירה' })[0]);
    expect(setBudgetMonthAndRecurringDefault).toHaveBeenCalledWith(
      new Date().toISOString().slice(0, 7), 1, {
        amount: '1600', registration_nonce: 'request-key',
        preview_fingerprint: 'abcdefabcdefabcdefabcdefabcdefab',
      },
    );
    expect(setBudgetMonthOverride).not.toHaveBeenCalled();

    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'עריכת תקציב עבור מזון' })[0]);
    await userEvent.click(screen.getAllByRole('button', { name: 'הסר שינוי לחודש זה' })[0]);
    expect(removeBudgetMonthOverride).toHaveBeenCalledWith(
      new Date().toISOString().slice(0, 7), 1, { registration_nonce: 'request-key' },
    );
  });

  it('shows the no-eligible-expense-categories state', async () => {
    getCategories.mockResolvedValue({ data: [categories[0], categories[2]] });
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'הוספת קטגוריה' }));
    expect(screen.getByText('אין קטגוריות נוספות להוספה')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^קטגוריית הוצאה/)).not.toBeInTheDocument();
  });

  it('cancels an edit without sending a mutation', async () => {
    await settle();
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'עריכת תקציב עבור מזון' })[0]);
    const input = document.getElementById('budget-amount-desktop-11');
    await userEvent.clear(input);
    await userEvent.type(input, '825');
    await userEvent.click(screen.getAllByRole('button', { name: 'ביטול עריכת תקציב עבור מזון' })[0]);
    expect(document.getElementById('budget-amount-desktop-11')).not.toBeInTheDocument();
    expect(setBudgetMonthOverride).not.toHaveBeenCalled();
  });

  it('retains the exact entered value when an edit fails', async () => {
    setBudgetMonthOverride.mockRejectedValueOnce(new Error('save failed'));
    await settle();
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'עריכת תקציב עבור מזון' })[0]);
    const input = document.getElementById('budget-amount-desktop-11');
    await userEvent.clear(input);
    await userEvent.type(input, '825.37');
    await userEvent.click(screen.getAllByRole('button', { name: 'שמירה' })[0]);
    expect((await screen.findAllByText(/שמירת התקציב נכשלה/)).length).toBeGreaterThan(0);
    expect(input.value).toBe('825.37');
    expect(getFundedBudgetMonth).toHaveBeenCalledTimes(1);
  });

  it('retains the entered amount and combined scope after an atomic update failure', async () => {
    setBudgetMonthAndRecurringDefault.mockRejectedValueOnce({
      response: { data: { error: 'MONTH_OVERRIDE_RELEASE_BLOCKED: exact details' } },
    });
    await settle();
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'עריכת תקציב עבור מזון' })[0]);
    const input = document.getElementById('budget-amount-desktop-11');
    await userEvent.clear(input);
    await userEvent.type(input, '500.00');
    await userEvent.click(screen.getAllByLabelText('החודש הזה וגם להבא')[0]);
    await userEvent.click(screen.getAllByRole('button', { name: 'סקירת השינוי' })[0]);
    await userEvent.click(screen.getAllByRole('button', { name: 'אישור ושמירה' })[0]);
    expect((await screen.findAllByText(/MONTH_OVERRIDE_RELEASE_BLOCKED/)).length).toBeGreaterThan(0);
    expect(input.value).toBe('500');
    expect(screen.getAllByLabelText('החודש הזה וגם להבא')[0]).toBeChecked();
    expect(getFundedBudgetMonth).toHaveBeenCalledTimes(1);
  });

  it('shows a blocking propagated month during review and never attempts apply', async () => {
    getBudgetMonthAndRecurringDefaultPreview.mockResolvedValueOnce({ data: {
      month: new Date().toISOString().slice(0, 7),
      fingerprint: 'abcdefabcdefabcdefabcdefabcdefab', can_apply: false,
      future_months_to_change: [], future_months_skipped: [],
      blocking_months: [{ month: '2026-11', reason: 'release_blocked' }],
    } });
    await settle();
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'עריכת תקציב עבור מזון' })[0]);
    await userEvent.click(screen.getAllByLabelText('החודש הזה וגם להבא')[0]);
    await userEvent.click(screen.getAllByRole('button', { name: 'סקירת השינוי' })[0]);
    expect((await screen.findAllByText(/לא ניתן להחיל את השינוי על 2026-11/)).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'אישור ושמירה' })[0]).toBeDisabled();
    expect(setBudgetMonthAndRecurringDefault).not.toHaveBeenCalled();
  });

  it('maps removal to the provenance-preserving command', async () => {
    await settle();
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'הסרת תקציב פעיל עבור מזון' })[0]);
    expect(screen.getByRole('heading', { name: 'הסרת תקציב הקטגוריה' })).toBeInTheDocument();
    expect(screen.getByText(/היסטוריית התקציב וההוצאות נשמרות/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'הסרת התקציב' }));
    expect(removeFundedBudget).toHaveBeenCalledWith(11, { registration_nonce: 'request-key' });
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
  });

  it('cancels removal without mutation and retains the dialog and row after failure', async () => {
    await settle();
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'הסרת תקציב פעיל עבור מזון' })[0]);
    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(removeFundedBudget).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'הסרת תקציב הקטגוריה' })).not.toBeInTheDocument();

    removeFundedBudget.mockRejectedValueOnce(new Error('remove failed'));
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'הסרת תקציב פעיל עבור מזון' })[0]);
    await userEvent.click(screen.getByRole('button', { name: 'הסרת התקציב' }));
    expect(await screen.findByText(/הסרת התקציב נכשלה/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'הסרת תקציב הקטגוריה' })).toBeInTheDocument();
    expect(screen.getAllByText('מזון').length).toBeGreaterThan(0);
    expect(getFundedBudgetMonth).toHaveBeenCalledTimes(1);
  });

  it('copies atomically and reports destination funding failures', async () => {
    copyBudget.mockRejectedValueOnce({ response: { data: { error: 'Insufficient unallocated funds in destination month' } } });
    await settle();
    await openTools();
    await userEvent.click(screen.getByRole('button', { name: 'העתקת התקציב לחודש אחר' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/^חודש יעד/), { target: { value: '2026-09' } });
    await userEvent.click(within(dialog).getByRole('button', { name: 'העתקת התקציב' }));
    expect(copyBudget).toHaveBeenCalledWith({ fromMonth: new Date().toISOString().slice(0, 7), toMonth: '2026-09', registration_nonce: 'request-key' });
    expect(await screen.findByText(/Insufficient unallocated funds/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^חודש יעד/)).toHaveValue('2026-09');
  });

  it('closes a successful copy flow and refreshes canonical funded state', async () => {
    await settle();
    await openTools();
    await userEvent.click(screen.getByRole('button', { name: 'העתקת התקציב לחודש אחר' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/יעדי הקטגוריות.*יועתקו לחודש/)).toBeInTheDocument();
    expect(within(dialog).getByText(/כסף זמין שכבר אושר בחודש היעד/)).toBeInTheDocument();
    expect(within(dialog).getByText(/תנועות והוצאות בפועל אינן מועתקות/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/^חודש יעד/), { target: { value: '2026-09' } });
    await userEvent.click(within(dialog).getByRole('button', { name: 'העתקת התקציב' }));

    expect(copyBudget).toHaveBeenCalledWith({
      fromMonth: new Date().toISOString().slice(0, 7),
      toMonth: '2026-09',
      registration_nonce: 'request-key',
    });
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('previews and applies a current-month category reallocation without mutating on open', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      categories: [
        categoryState({ sourceCapacity: '450.00' }),
        categoryState({
          budget_id: 12, category_id: 2, categories: categories[1],
          starting_amount: '500.00', fallback_base: '500.00', effective_base: '500.00',
          adjustment_total: '0.00', other_adjustments: '0.00', final_funded: '500.00',
          actual_spent: '0.00', remaining: '500.00', sourceCapacity: '500.00',
        }),
      ],
    }) });
    await settle();
    await openTools();
    await userEvent.click(screen.getByRole('button', { name: 'העברת תקציב' }));
    expect(getBudgetReallocationPreview).not.toHaveBeenCalled();
    fireEvent.change(document.getElementById('budget-reallocation-source'), { target: { value: 'category:1' } });
    fireEvent.change(document.getElementById('budget-reallocation-destination'), { target: { value: 'category:2' } });
    fireEvent.change(document.getElementById('budget-reallocation-amount'), { target: { value: '100.00' } });
    await userEvent.click(screen.getByRole('button', { name: 'סקירת ההעברה' }));
    expect(getBudgetReallocationPreview).toHaveBeenCalledWith(fundedState().month, {
      source_kind: 'category', source_category_id: 1,
      destination_kind: 'category', destination_category_id: 2, amount: '100.00',
    });
    expect(applyBudgetReallocation).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'העברת התקציב' }));
    expect(applyBudgetReallocation).toHaveBeenCalledWith(fundedState().month, {
      source_kind: 'category', source_category_id: 1,
      destination_kind: 'category', destination_category_id: 2, amount: '100.00',
      registration_nonce: 'request-key', preview_fingerprint: '1234567890abcdef1234567890abcdef',
    });
  });

  it('refreshes the Budget category, source and summary after covering the 400/530/130 deficit', async () => {
    const state = fundedState({
      funding: { available: '700.00', total_allocated: '400.00', unallocated: '300.00' },
      actuals: { total: '530.00', budgeted: '530.00', unbudgeted: '0.00' },
      categories: [categoryState({ final_funded: '400.00', actual_spent: '530.00', remaining: '-130.00', deficit: '130.00' })],
    });
    getFundedBudgetMonth.mockResolvedValue({ data: state });
    getDeficitResolutionPreview.mockResolvedValue({ data: { can_apply: true, fingerprint: 'deficit-130', requested_resolution: '130.00', resulting_funded: '530.00', remaining_deficit: '0.00' } });
    applyDeficitResolution.mockImplementation(async () => {
      getFundedBudgetMonth.mockResolvedValue({ data: {
        ...state,
        funding: { ...state.funding, total_allocated: '530.00', unallocated: '170.00' },
        categories: [categoryState({ final_funded: '530.00', actual_spent: '530.00', remaining: '0.00', deficit: '0.00' })],
      } });
      return { data: {} };
    });
    await settle();
    await expandFood();
    await userEvent.click(screen.getAllByRole('button', { name: 'פתרון חריגה' })[0]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'פתרון החריגה' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'פתרון החריגה' }));
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'פתרון חריגה' })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/סיכום תקציב/)).toHaveTextContent('530');
    expect(screen.getByLabelText(/סיכום תקציב/)).toHaveTextContent('170');
    expect(applyUnbudgetedResolution).not.toHaveBeenCalled();
    expect(applyDeficitResolution.mock.calls[0][2].legs).toEqual([{ source_kind: 'unallocated', amount: '130.00' }]);
  });

  it('submits an exact multi-source partial deficit resolution and retains choices on stale preview', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      savings: { balance: '500.00' },
      categories: [
        categoryState({
          budget_id: 11, category_id: 1, final_funded: '1000.00', actual_spent: '1500.00',
          remaining: '-500.00', deficit: '500.00', sourceCapacity: '0.00',
        }),
        categoryState({
          budget_id: 12, category_id: 2, categories: categories[1],
          starting_amount: '500.00', fallback_base: '500.00', effective_base: '500.00',
          adjustment_total: '0.00', other_adjustments: '0.00', final_funded: '500.00',
          actual_spent: '100.00', remaining: '400.00', sourceCapacity: '400.00',
        }),
      ],
    }) });
    applyDeficitResolution.mockRejectedValue({
      response: { data: { error: 'DEFICIT_RESOLUTION_PREVIEW_STALE: refresh' } },
    });
    await settle();
    await expandFood();
    const resolveButtons = screen.getAllByRole('button', { name: 'פתרון חריגה' });
    expect(resolveButtons).toHaveLength(2);
    await userEvent.click(resolveButtons[0]);
    fireEvent.change(screen.getByLabelText('סכום להקצאה'), { target: { value: '350.00' } });
    fireEvent.change(document.getElementById('unbudgeted-source-unallocated'), { target: { value: '100.00' } });
    await userEvent.click(screen.getByRole('button', { name: 'הוספת מקור נוסף' }));
    await userEvent.selectOptions(screen.getByLabelText('מקור נוסף'), 'savings');
    fireEvent.change(screen.getByLabelText('סכום להעברה'), { target: { value: '100.00' } });
    await userEvent.click(screen.getByRole('button', { name: 'הוספת מקור נוסף' }));
    await userEvent.selectOptions(screen.getAllByLabelText('מקור נוסף')[1], 'category:2');
    fireEvent.change(screen.getAllByLabelText('סכום להעברה')[1], { target: { value: '150.00' } });
    const legs = [
      { source_kind: 'unallocated', amount: '100.00' },
      { source_kind: 'savings', amount: '100.00' },
      { source_kind: 'category', category_id: 2, amount: '150.00' },
    ];
    await waitFor(() => expect(getDeficitResolutionPreview).toHaveBeenCalledWith(fundedState().month, 1, { legs }));
    expect(screen.getByLabelText('סקירת פתרון חריגה')).toHaveTextContent('150');
    await userEvent.click(screen.getByRole('button', { name: 'פתרון החריגה' }));
    expect(applyDeficitResolution).toHaveBeenCalledWith(fundedState().month, 1, {
      legs, registration_nonce: 'request-key', preview_fingerprint: 'abcdefabcdefabcdefabcdefabcdefab',
    });
    expect(await screen.findByText(/נתוני התקציב השתנו מאז הכנת ההצעה/)).toBeInTheDocument();
    expect(document.getElementById('unbudgeted-source-unallocated')).toHaveValue(100);
    expect(screen.getAllByLabelText('סכום להעברה')[0]).toHaveValue(100);
    expect(screen.getAllByLabelText('סכום להעברה')[1]).toHaveValue(150);
    expect(screen.getByRole('button', { name: 'פתרון החריגה' })).toBeDisabled();
    expect(applyUnbudgetedResolution).not.toHaveBeenCalled();
  });

  it('limits Move budget to current month while keeping deficit resolution in the completed unclosed month', async () => {
    const current = fundedState().month;
    getFundedBudgetMonth.mockImplementation((month) => Promise.resolve({ data: fundedState({
      month,
      action_lifecycle: month === current ? 'current' : 'immediately_completed_unclosed',
      categories: [categoryState({
        final_funded: '1000.00', actual_spent: '1200.00', remaining: '-200.00', deficit: '200.00',
      })],
    }) }));
    await settle();
    await openTools();
    expect(screen.getByRole('button', { name: 'העברת תקציב' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'חודש קודם' }));
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenLastCalledWith(previousMonth(current), { dashboard: true }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'העברת תקציב' })).not.toBeInTheDocument());
    await expandFood();
    expect(screen.getAllByRole('button', { name: 'פתרון חריגה' })).toHaveLength(2);
  });

  it('keeps reallocation and resolution provenance separate from base, carryover, and residual adjustments', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      categories: [categoryState({
        incoming_carryover: '400.00', other_adjustments: '100.00',
        incoming_reallocation_resolution: '200.00', outgoing_reallocation: '50.00',
        funding_action_adjustment_total: '150.00', final_funded: '1650.00', remaining: '900.00',
      })],
    }) });
    const table = await settle();
    await userEvent.click(within(table).getByRole('button', { name: 'הצגת פירוט התקציב עבור מזון' }));
    const details = within(table).getByLabelText('פירוט התקציב עבור מזון');
    expect(within(details).getByText('יתרה שנכנסה מחודש קודם')).toBeInTheDocument();
    expect(within(details).getByText('התקבל מהעברה או ממימון חריגה')).toBeInTheDocument();
    expect(within(details).getByText('הועבר לקטגוריה אחרת')).toBeInTheDocument();
    expect(within(details).getByText('שינויים ממומנים אחרים')).toBeInTheDocument();
  });

  it('renders an empty funded month distinctly from a zero active budget', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      funding: {
        available: '0.00', starting_total: '0.00', total_allocated: '0.00',
        active_allocated: '0.00', inactive_retained_funding: '0.00', unallocated: '0.00',
      },
      actuals: { total: '0.00', budgeted: '0.00', unbudgeted: '0.00' },
      categories: [],
    }) });
    renderPage();
    expect(await screen.findByRole('heading', { name: /לא הוגדר תקציב/ })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'תקציבים לפי קטגוריית הוצאה' })).not.toBeInTheDocument();
  });

  it('defaults a 27.36 allocation to 1500.00 unallocated funds and applies only its current preview', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      funding: {
        ...fundedState().funding,
        available: '2700.00',
        unallocated: '1500.00',
      },
      actuals: { total: '777.36', budgeted: '750.00', unbudgeted: '27.36' },
      categories: [categoryState(), {
        budget_id: null, category_id: 2,
        categories: { ...categories[1], name: 'מנוי' },
        lifecycle_state: 'no_budget', final_funded: '0.00', actual_spent: '27.36', is_unbudgeted: true,
      }],
    }) });
    getUnbudgetedResolutionPreview.mockResolvedValue({ data: {
      can_apply: true, fingerprint: 'allocation-fingerprint', resolution_mode: 'created',
      resulting_funded: '27.36', remaining_deficit: '0.00',
    } });

    await settle();
    expect(screen.getByRole('button', { name: 'בדוק / תקן תנועות' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'הקצה תקציב' }));
    const dialog = screen.getByRole('dialog', { name: 'הקצאת תקציב למנוי' });

    expect(within(dialog).getByLabelText('סכום להקצאה')).toHaveValue(27.36);
    expect(within(dialog).getByText('הוצאה בפועל').parentElement).toHaveTextContent('₪27.36');
    expect(within(dialog).getByText('מימון קיים בקטגוריה').parentElement).toHaveTextContent('₪0');
    expect(within(dialog).getByLabelText('הצעת הקצאה')).toHaveTextContent('כסף שטרם הוקצה');
    expect(within(dialog).getByLabelText('הצעת הקצאה')).toHaveTextContent('₪1,472.64');
    expect(within(dialog).queryByLabelText('סכום ממקור זה')).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/חיסכון/)).not.toBeInTheDocument();

    await waitFor(() => expect(getUnbudgetedResolutionPreview).toHaveBeenCalledWith(
      new Date().toISOString().slice(0, 7), 2,
      { requested_amount: '27.36', legs: [{ source_kind: 'unallocated', amount: '27.36' }] }
    ));
    const applyButton = within(dialog).getByRole('button', { name: 'הקצה תקציב למנוי' });
    await waitFor(() => expect(applyButton).toBeEnabled());
    await userEvent.click(applyButton);
    await waitFor(() => expect(applyUnbudgetedResolution).toHaveBeenCalledWith(
      new Date().toISOString().slice(0, 7), 2,
      {
        requested_amount: '27.36', legs: [{ source_kind: 'unallocated', amount: '27.36' }],
        registration_nonce: 'request-key', preview_fingerprint: 'allocation-fingerprint',
      }
    ));
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
  });

  it('allows a chosen 200.00 monthly budget when recorded spending is only 27.36', async () => {
    const initialState = fundedState({
      funding: {
        ...fundedState().funding,
        available: '2700.00',
        unallocated: '1500.00',
      },
      actuals: { total: '777.36', budgeted: '750.00', unbudgeted: '27.36' },
      categories: [categoryState(), {
        budget_id: null, category_id: 2,
        categories: { ...categories[1], name: 'מנוי' },
        lifecycle_state: 'no_budget', final_funded: '0.00', actual_spent: '27.36', is_unbudgeted: true,
      }],
    });
    const allocatedState = fundedState({
      funding: {
        ...initialState.funding,
        total_allocated: '1400.00',
        active_allocated: '1400.00',
        unallocated: '1300.00',
      },
      actuals: { total: '777.36', budgeted: '777.36', unbudgeted: '0.00' },
      categories: [categoryState(), categoryState({
        budget_id: 22, category_id: 2, categories: { ...categories[1], name: 'מנוי' },
        starting_amount: '0.00', starting_kind: 'unbudgeted_resolution',
        effective_base: '0.00', adjustment_total: '200.00',
        incoming_unbudgeted_resolution: '200.00', other_adjustments: '0.00',
        final_funded: '200.00', amount: '200.00', actual_spent: '27.36',
        remaining: '172.64', deficit: '0.00',
      })],
    });
    getFundedBudgetMonth
      .mockResolvedValueOnce({ data: initialState })
      .mockResolvedValueOnce({ data: allocatedState });
    getUnbudgetedResolutionPreview.mockResolvedValue({ data: {
      can_apply: true, fingerprint: 'chosen-budget-fingerprint', resolution_mode: 'created',
      amount_needed_to_cover_actual: '27.36', requested_allocation: '200.00',
      resulting_funded: '200.00', remaining_deficit: '0.00',
    } });

    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'הקצה תקציב' }));
    const dialog = screen.getByRole('dialog', { name: 'הקצאת תקציב למנוי' });
    const amount = within(dialog).getByLabelText('סכום להקצאה');
    await userEvent.clear(amount);
    await userEvent.type(amount, '200');

    await waitFor(() => expect(getUnbudgetedResolutionPreview).toHaveBeenLastCalledWith(
      new Date().toISOString().slice(0, 7), 2,
      { requested_amount: '200.00', legs: [{ source_kind: 'unallocated', amount: '200.00' }] }
    ));
    expect(within(dialog).getByLabelText('הצעת הקצאה')).toHaveTextContent('₪200');
    expect(within(dialog).getByLabelText('הצעת הקצאה')).toHaveTextContent('₪1,300');
    expect(within(dialog).getByText('תקציב לאחר ההקצאה').parentElement).toHaveTextContent('₪200');
    const applyButton = within(dialog).getByRole('button', { name: 'הקצה תקציב למנוי' });
    await waitFor(() => expect(applyButton).toBeEnabled());
    await userEvent.click(applyButton);
    await waitFor(() => expect(applyUnbudgetedResolution).toHaveBeenCalledWith(
      new Date().toISOString().slice(0, 7), 2,
      {
        requested_amount: '200.00', legs: [{ source_kind: 'unallocated', amount: '200.00' }],
        registration_nonce: 'request-key', preview_fingerprint: 'chosen-budget-fingerprint',
      }
    ));
    await waitFor(() => expect(getFundedBudgetMonth).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText('הוצאות מחוץ לתקציב')).not.toBeInTheDocument());
    const allocatedRow = screen.getAllByText('מנוי')
      .map((name) => name.closest('tr'))
      .find(Boolean);
    expect(allocatedRow).toHaveTextContent('₪200');
    expect(allocatedRow).toHaveTextContent('₪27.36');
    expect(allocatedRow).toHaveTextContent('₪172.64');
  });

  it('updates the default proposal when the requested amount changes without showing the old source grid', async () => {
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'הקצה תקציב' }));
    const dialog = screen.getByRole('dialog', { name: 'הקצאת תקציב לתחבורה' });
    const amount = within(dialog).getByLabelText('סכום להקצאה');

    await userEvent.clear(amount);
    await userEvent.type(amount, '50');

    await waitFor(() => expect(getUnbudgetedResolutionPreview).toHaveBeenLastCalledWith(
      new Date().toISOString().slice(0, 7), 2,
      { requested_amount: '50.00', legs: [{ source_kind: 'unallocated', amount: '50.00' }] }
    ));
    expect(within(dialog).getByLabelText('הצעת הקצאה')).toHaveTextContent('₪250');
    expect(within(dialog).queryByLabelText(/מזון.*זמין/)).not.toBeInTheDocument();
  });

  it('opens progressive source selection for a shortfall and validates explicit source capacity', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      funding: { ...fundedState().funding, available: '1220.00', unallocated: '20.00' },
      savings: { balance: '100.00' },
    }) });
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'הקצה תקציב' }));
    const dialog = screen.getByRole('dialog', { name: 'הקצאת תקציב לתחבורה' });

    expect(within(dialog).getByLabelText('סכום ממקור זה')).toHaveValue(20);
    expect(within(dialog).getByText(/חסר מקור מימון ל־55.00/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('מקור נוסף')).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'הוספת מקור נוסף' }));
    const source = within(dialog).getByLabelText('מקור נוסף');
    await userEvent.selectOptions(source, 'category:1');
    const sourceAmount = within(dialog).getByLabelText('סכום להעברה');
    await userEvent.type(sourceAmount, '500');
    expect(within(dialog).getByText('אחד ממקורות המימון גבוה מהסכום הזמין בו.')).toBeInTheDocument();
    expect(getUnbudgetedResolutionPreview).not.toHaveBeenCalled();

    await userEvent.clear(sourceAmount);
    await userEvent.type(sourceAmount, '55');
    await waitFor(() => expect(getUnbudgetedResolutionPreview).toHaveBeenLastCalledWith(
      new Date().toISOString().slice(0, 7), 2,
      {
        requested_amount: '75.00',
        legs: [
          { source_kind: 'unallocated', amount: '20.00' },
          { source_kind: 'category', category_id: 1, amount: '55.00' },
        ],
      }
    ));

    await userEvent.selectOptions(source, 'savings');
    expect(sourceAmount).toHaveValue(null);
    await userEvent.type(sourceAmount, '55');
    await waitFor(() => expect(getUnbudgetedResolutionPreview).toHaveBeenLastCalledWith(
      new Date().toISOString().slice(0, 7), 2,
      {
        requested_amount: '75.00',
        legs: [
          { source_kind: 'unallocated', amount: '20.00' },
          { source_kind: 'savings', amount: '55.00' },
        ],
      }
    ));
  });

  it('labels inactive resolution as reactivation and invalidates a stale preview without losing inputs', async () => {
    getFundedBudgetMonth.mockResolvedValue({ data: fundedState({
      categories: [categoryState(), {
        budget_id: 22, category_id: 2, categories: categories[1], lifecycle_state: 'inactive',
        final_funded: '100.00', actual_spent: '175.00', is_unbudgeted: true,
      }],
      actuals: { total: '925.00', budgeted: '750.00', unbudgeted: '175.00' },
    }) });
    getUnbudgetedResolutionPreview.mockResolvedValue({ data: {
      can_apply: true, fingerprint: 'stale-fingerprint',
      resolution_mode: 'reactivated', resulting_funded: '175.00', remaining_deficit: '0.00',
    } });
    applyUnbudgetedResolution.mockRejectedValue({ response: { data: {
      error: 'UNBUDGETED_RESOLUTION_PREVIEW_STALE: refresh',
    } } });
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'הקצה תקציב' }));
    const dialog = screen.getByRole('dialog', { name: 'הקצאת תקציב לתחבורה' });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('הפעלת תקציב קיים מחדש')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('סכום להקצאה')).toHaveValue(75);
    const applyButton = within(dialog).getByRole('button', { name: 'הקצה תקציב לתחבורה' });
    await waitFor(() => expect(applyButton).toBeEnabled());
    await userEvent.click(applyButton);
    expect(await screen.findByText('נתוני התקציב השתנו מאז הכנת ההצעה. בדקו את הסכום ומקורות המימון ונסו שוב.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('סכום להקצאה')).toHaveValue(75);
    expect(applyButton).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'נסה שוב' })).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'שינוי מקור המימון' }));
    expect(within(dialog).getByLabelText('סכום ממקור זה')).toHaveValue(75);
  });
});
