import { absoluteMoney, approximateMoneyRatio, compareMoney } from '../../../utils/money';

import { currentCalendarMonth, previousCalendarMonth } from '../presentation/budgetMonth';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../context/auth-context';
import { pendingBudgetCommand, watchBudgetCommand } from '../commands/commandRecovery';

import { getCategories, getFundedBudgetMonth, getBudgetMonthClosePreview } from '../services/budgetApi';

const emptyState = (month) => ({
  month,
  currency: 'ILS',
  funding: {
    available: '0.00',
    starting_total: '0.00',
    total_allocated: '0.00',
    active_allocated: '0.00',
    inactive_retained_funding: '0.00',
    unallocated: '0.00',
  },
  actuals: { total: '0.00', budgeted: '0.00', unbudgeted: '0.00' },
  categories: [],
  history: [],
  unused_disposition_history: [],
  savings: { balance: '0.00' },
  month_overrides: { eligible: false, month, overrides: [], count: 0 },
  recurring: {
    eligible: false, initialized: false, pending_categories: [], pending_count: 0,
    required: '0.00', unallocated: '0.00', shortfall: '0.00', can_apply: false,
  },
  carryover: {
    eligible: false, reason: 'CURRENT_MONTH_ONLY', source_month: null, destination_month: month,
    fingerprint: '', ready_categories: [], ready_count: 0, total_incoming: '0.00',
    already_applied_categories: [], blocked_categories: [], can_apply: false,
  },
  funding_action_history: [],
  action_lifecycle: null,
});

const enrichBudget = (budget, releaseCapacity) => {
  const planned = budget.final_funded ?? '0.00';
  const actual = budget.actual_spent ?? '0.00';
  const remaining = budget.remaining;
  const plannedComparison = compareMoney(planned);
  const remainingComparison = compareMoney(remaining);
  const percent = plannedComparison > 0 ? Math.round(approximateMoneyRatio(actual, planned)) : 0;
  const sourceCapacity = releaseCapacity ?? budget.release_capacity ?? '0.00';

  let tone = 'default';
  let statusLabel = 'תקין';
  if (remainingComparison < 0) {
    tone = 'negative';
    statusLabel = 'גירעון';
  } else if (plannedComparison > 0 && percent === 100) {
    tone = 'warning';
    statusLabel = 'נוצל במלואו';
  } else if (percent >= 70) {
    tone = 'warning';
    statusLabel = 'קרוב למגבלה';
  } else if (percent === 0) {
    tone = 'neutral';
    statusLabel = plannedComparison === 0 ? 'תקציב אפס פעיל' : 'ללא הוצאה';
  }

  return {
    ...budget,
    id: budget.budget_id,
    amount: planned,
    planned,
    starting: budget.starting_amount ?? '0.00',
    adjustments: budget.adjustment_total ?? '0.00',
    fallbackBase: budget.fallback_base ?? budget.starting_amount ?? '0.00',
    fallbackSource: budget.fallback_source ?? budget.starting_kind ?? 'none',
    recurringDefault: budget.recurring_default,
    monthOverride: budget.month_override,
    effectiveBase: budget.effective_base ?? budget.starting_amount ?? '0.00',
    overrideAdjustments: budget.override_adjustment_total ?? '0.00',
    incomingCarryover: budget.incoming_carryover ?? '0.00',
    outgoingCarryover: budget.outgoing_carryover ?? '0.00',
    otherAdjustments: budget.other_adjustments ?? '0.00',
    incomingReallocationResolution: budget.incoming_reallocation_resolution ?? '0.00',
    outgoingReallocation: budget.outgoing_reallocation ?? '0.00',
    fundingActionAdjustment: budget.funding_action_adjustment_total ?? '0.00',
    incomingUnbudgetedResolution: budget.incoming_unbudgeted_resolution ?? '0.00',
    outgoingUnbudgetedResolution: budget.outgoing_unbudgeted_resolution ?? '0.00',
    unusedDispositionAdjustment: budget.unused_disposition_adjustment ?? '0.00',
    actual,
    remaining,
    remainingAbsolute: absoluteMoney(remaining),
    isDeficit: remainingComparison < 0,
    percent,
    tone,
    statusLabel,
    sourceCapacity,
    categoryName: budget.categories?.name || 'קטגוריה ללא שם',
    categoryIcon: budget.categories?.icon || '',
  };
};
export function useBudgetMonth(selectedMonth, params) {

  const actor = useAuth().user?.id;
  const [commandUncertain, setCommandUncertain] = useState(() => Boolean(actor && pendingBudgetCommand(actor)));
  const [requestVersion, setRequestVersion] = useState(0);
  const [query, setQuery] = useState({ month: null, version: -1, state: emptyState(currentCalendarMonth()), error: null });
  const [categories, setCategories] = useState([]);
  const [categoriesError, setCategoriesError] = useState('');
  const [closePreview, setClosePreview] = useState(null);
  const [closePreviewLoading, setClosePreviewLoading] = useState(false);
  const [closeError, setCloseError] = useState('');
  useEffect(() => { const refresh = () => setRequestVersion(v => v + 1); window.addEventListener('finance:cash-changed', refresh); return () => window.removeEventListener('finance:cash-changed', refresh); }, []);
  useEffect(() => {
    if (!actor) return;
    let pending = Boolean(pendingBudgetCommand(actor));
    setCommandUncertain(pending);
    return watchBudgetCommand(actor, () => {
      const next = Boolean(pendingBudgetCommand(actor));
      if (pending && !next) setRequestVersion(version => version + 1);
      pending = next;
      setCommandUncertain(next);
    });
  }, [actor]);
  const loading = query.month !== selectedMonth || query.version !== requestVersion;
  const state = query.month === selectedMonth ? query.state : emptyState(selectedMonth);
  const pageError = !loading && query.error;
  const allocationCapacity = commandUncertain || loading || pageError ? '0.00' : state.dashboard?.funding.capacity ?? state.funding.unallocated;
  const activeBudgets = useMemo(
    () => state.categories.filter((category) => category.budget_id && category.lifecycle_state === 'active'),
    [state.categories]
  );
  useEffect(() => {
    let active = true;
    getCategories()
      .then((response) => {
        if (!active) return;
        setCategories(response.data);
        setCategoriesError('');
      })
      .catch(() => {
        if (!active) return;
        setCategoriesError('לא ניתן היה לטעון את קטגוריות ההוצאה. אפשר לנסות שוב ברענון העמוד.');
      });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    const month = selectedMonth;
    const version = requestVersion;

    getFundedBudgetMonth(month, { dashboard: true })
      .then((response) => {
        if (!active) return;
        setQuery({ month, version, state: response.data, error: null });
      })
      .catch(() => {
        if (!active) return;
        setQuery((current) => ({
          month,
          version,
          state: current.month === month ? current.state : emptyState(month),
          error: 'לא ניתן היה לטעון את התקציב החודשי.',
        }));
      });

    return () => { active = false; };
  }, [selectedMonth, requestVersion]);
  useEffect(() => {
    let active = true;
    if (selectedMonth !== previousCalendarMonth(currentCalendarMonth()) && (!state.close_lifecycle || state.close_lifecycle==='open')) {
      setClosePreview(null);
      setClosePreviewLoading(false);
      return () => { active = false; };
    }
    setClosePreviewLoading(true);
    setClosePreview(null);
    setCloseError('');
    getBudgetMonthClosePreview(selectedMonth)
      .then((response) => {
        if (active) {
          setClosePreview(response.data);
          if (params.get('closeReview')==='1') requestAnimationFrame(()=>document.getElementById('budget-close-review')?.focus());
        }
      })
      .catch(() => {
        if (active) setCloseError('לא ניתן לטעון את סקירת סגירת החודש.');
      })
      .finally(() => {
        if (active) setClosePreviewLoading(false);
      });
    return () => { active = false; };
  }, [selectedMonth, requestVersion,state.close_lifecycle]);
  const capacities = state.dashboard?.funding.category_release_capacity;
  const rows = useMemo(() => activeBudgets.map(row => enrichBudget(row, capacities?.[row.budget_id])), [activeBudgets, capacities]);
  const actionLifecycle = state.action_lifecycle || (
    selectedMonth === currentCalendarMonth()
      ? 'current'
      : selectedMonth === previousCalendarMonth(currentCalendarMonth())
        ? 'immediately_completed_unclosed'
        : 'historical_forbidden'
  );
  const unbudgetedExpenses = useMemo(
    () => state.categories.filter((category) => category.is_unbudgeted
      && compareMoney(category.actual_spent ?? '0.00') > 0),
    [state.categories]
  );
  const summary = useMemo(() => ({
    available: state.funding.available,
    allocated: state.funding.total_allocated,
    unallocated: state.funding.unallocated,
    totalSpent: state.actuals.total,
    remainingBalances: state.dashboard?.funding.positive_balances ?? state.funding.positive_balances,
    unresolvedDeficits: state.dashboard?.funding.deficits ?? state.funding.deficits,
    savings: state.savings?.balance ?? '0.00',
    inactiveRetainedFunding: state.funding.inactive_retained_funding ?? '0.00',
  }), [rows, state]);
  const insights = useMemo(() => {
    const withDiff = activeBudgets.map((budget) => ({
      ...budget,
      id: budget.budget_id,
      amount: budget.final_funded,
      diff: budget.remaining,
    }));
    const overBudget = withDiff
      .filter((budget) => compareMoney(budget.diff) < 0)
      .sort((a, b) => compareMoney(a.diff, b.diff))
      .slice(0, 3);
    const underUtilized = withDiff
      .filter((budget) => compareMoney(budget.diff) > 0 && compareMoney(budget.final_funded) > 0)
      .sort((a, b) => compareMoney(b.diff, a.diff))
      .slice(0, 3);
    return { overBudget, underUtilized };
  }, [activeBudgets]);
  const availableCategories = useMemo(() => {
    const snapshotCategoryIds = new Set(
      state.categories.filter((category) => category.budget_id).map((category) => category.category_id)
    );
    const overrideCategoryIds = new Set(
      (state.month_overrides?.overrides || []).map((override) => override.category_id)
    );
    return categories.filter((category) => category.type === 'expense'
      && !snapshotCategoryIds.has(category.id) && !overrideCategoryIds.has(category.id));
  }, [categories, state.categories, state.month_overrides]);
  const refreshBudgets = () => setRequestVersion((version) => version + 1);
  return {
    commandUncertain, requestVersion, categoriesError, closePreview, setClosePreview,
    closePreviewLoading, closeError, setCloseError, loading, state, pageError,
    allocationCapacity, activeBudgets, rows, actionLifecycle, unbudgetedExpenses, summary,
    insights, availableCategories, refreshBudgets,
  };
}
