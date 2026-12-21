import { useSearchParams, Link, useLocation, useNavigate } from 'react-router-dom';
import { isBudgetMonth, budgetReviewDestination, readBudgetTarget } from '../navigation/budgetOrigin';
import { currentCalendarMonth } from '../presentation/budgetMonth';
import { useContext, useEffect, useRef } from 'react';

import { Alert, ErrorState } from '../../../components/ui/index';
import { PageHeaderContext } from '../../../context/PageHeaderContext';

import BudgetForecast from '../forecast/BudgetForecast';
import { CategoryBrowser } from '../allocation/CategoryBrowser';
import BudgetOverview from './BudgetOverview';
import BudgetIncomeReceipts from '../income/IncomeReceipts';
import BudgetFundingManagement from '../funding/FundingManagement';
import BudgetSummary from './BudgetSummary';
import BudgetList from '../allocation/CategoryList';
import { CopyBudgetDialog } from '../planning/CopyBudgetDialog';
import { DeleteBudgetDialog } from '../allocation/DeleteBudgetDialog';
import BudgetSavingsTransfers from '../savings/SavingsTransfers';
import { BudgetReallocationDialog } from '../allocation/ReallocationDialog';
import { DeficitResolutionDialog, UnbudgetedResolutionDialog } from '../allocation/AllocationResolutionDialog';
import { AddBudgetPanel } from '../allocation/AddCategoryPanel';
import { BudgetEmpty, BudgetSkeleton } from './LoadStates';
import { BudgetInsights } from './Insights';
import { DestinationCarryoverNotice } from '../close/CarryoverPanel';
import { ManualFundingPanel } from '../funding/ManualFundingPanel';
import { RecurringBudgetPanel } from '../planning/RecurringPanel';
import { MonthClosePanel } from '../close/MonthClosePanel';
import { UnbudgetedExpensesPanel } from '../allocation/UnbudgetedExpensesPanel';

import './budget.css';
import { useBudgetMonth } from './useBudgetMonth';
import { useBudgetActions } from './useBudgetActions';

function focusBudgetDetails(id) {
  const panel = ['desktop', 'mobile']
    .map(view => document.getElementById(`budget-composition-${view}-${id}`))
    .find(element => element?.getClientRects().length);
  panel?.focus({ preventScroll: true });
  panel?.scrollIntoView?.({ block: 'center' });
}

const Budget = () => {
  const [params, setParams] = useSearchParams();
  const month = params.getAll('month').length === 1 && isBudgetMonth(params.get('month'))
    ? params.get('month') : currentCalendarMonth();
  // URL is the sole month owner. A month change also discards month-local dialogs,
  // previews and selections, including when it comes from browser Back/Forward.
  return <BudgetMonth key={month} selectedMonth={month} setSelectedMonth={value => setParams({ month: value })} />;
};

const BudgetMonth = ({ selectedMonth, setSelectedMonth }) => {
  const [params] = useSearchParams();
  const location = useLocation();
  const browser = useRef(null);
  const restoredLocation = useRef(null);
  const { setPageHeader } = useContext(PageHeaderContext);
  const navigate = useNavigate();
  const month = useBudgetMonth(selectedMonth, params);
  const actions = useBudgetActions(selectedMonth, setSelectedMonth, month);
  const { setExpandedBudgetId } = actions;
  const pendingReview = useRef(null);

  useEffect(() => {
    if (month.loading || restoredLocation.current === location.key) return;
    const target = readBudgetTarget(params);
    if (!target) return;
    const element = document.getElementById(`budget-unbudgeted-${target.category}`)
      || document.getElementById('budget-unbudgeted') || document.getElementById('budget-page');
    element?.focus({ preventScroll: true });
    element?.scrollIntoView?.({ block: 'start' });
    restoredLocation.current = location.key;
  }, [month.loading, location.key, params]);
  useEffect(() => {
    setPageHeader({ title: 'תקציב חודשי', subtitle: 'תקציב חודשי ממומן לפי קטגוריה' });
  }, [setPageHeader]);
  useEffect(() => {
    if (actions.showFundingPanel) document.getElementById('budget-funding-source')?.focus();
  }, [actions.showFundingPanel]);
  useEffect(() => {
    if (actions.showAddPanel) document.getElementById('budget-new-category')?.focus();
  }, [actions.showAddPanel]);

  function resolveClose(b) {
    const category=String(b.category_id || '');
    const row=month.rows.find(r=>String(r.category_id)===category);
    if (['policy','categories'].includes(b.action)) return navigate('/settings?'+new URLSearchParams({
      tab:b.action==='policy'?'budget':'categories',category,closeMonth:selectedMonth}));
    if (['receipt','line','advance','income','observation'].includes(b.action)) return actions.setReceiptReview(b.subject?{kind:b.action,subject:b.subject}:{});
    if (b.action==='refresh') return month.refreshBudgets();
    if (b.action==='funding' && (!b.month || b.month===selectedMonth)) {
      const button = document.getElementById('budget-funding-management');
      const disclosure = button?.closest('details');
      if (disclosure) disclosure.open = true;
      button?.click();
      return;
    }
    if (b.action==='source' && row && b.code==='SOURCE_DEFICIT') return actions.setDeficitTarget(row);
    const targetMonth=b.month || (['initialize','destination','destination-unbudgeted'].includes(b.action)?month.closePreview.destination_month:selectedMonth);
    navigate('/budget?'+new URLSearchParams({month:targetMonth,fromClose:selectedMonth,resolve:b.action,category}));
  }
  useEffect(()=>{
    if(month.loading || !params.get('fromClose')) return;
    const action=params.get('resolve'), category=params.get('category');
    const affected=month.rows.find(r=>String(r.category_id)===category);
    if (affected && ['source','destination'].includes(action)) {
      setExpandedBudgetId(affected.id);
      pendingReview.current = affected.id;
      return;
    }
    const selector=action==='initialize'?'.budget-recurring-panel button':action==='funding'?'#budget-funding-management':
      ['unbudgeted','destination-unbudgeted'].includes(action)?'#budget-unbudgeted-'+category:
      action==='month'?'[aria-label="חודש התקציב"]':'#budget-category-allocations';
    const target=document.querySelector(selector) || document.getElementById('budget-page');
    const disclosure = target?.closest('details');
    if (disclosure) disclosure.open = true;
    target?.focus();target?.scrollIntoView?.({block:'center'});
  }, [params, month.loading, month.rows, setExpandedBudgetId]);

  // Run after expansion commits, when both responsive layouts have mounted.
  useEffect(() => {
    if (pendingReview.current == null || pendingReview.current !== actions.expandedBudgetId) return;
    focusBudgetDetails(pendingReview.current);
    pendingReview.current = null;
  }, [actions.expandedBudgetId, params, month.loading, month.rows]);
  return (
    <div className="budget-page" id="budget-page" tabIndex={-1} aria-label="תקציב חודשי" dir="rtl">
      {isBudgetMonth(params.get('fromClose') || '') && <button type="button" onClick={()=>navigate('/budget?month='+params.get('fromClose')+'&closeReview=1')}>חזרה לסקירת הסגירה</button>}
      <BudgetSummary
        selectedMonth={selectedMonth}
        onMonthChange={actions.changeMonth}
        summary={month.summary}
        overview={month.state.dashboard && !month.loading && !month.pageError && <BudgetOverview data={month.state.dashboard} commandUncertain={month.commandUncertain}
          onReview={target => actions.setReceiptReview(target || {})}
          onReviewPlan={() => {
            browser.current?.show('missing');
            const missing = month.state.dashboard.planning.unresolved_categories;
            if (missing.length !== 1) return;
            const row = month.rows.find(item => String(item.category_id) === String(missing[0].category));
            if (!row || actions.editingId === row.id) return;
            if (actions.expandedBudgetId === row.id) {
              // Already expanded. Only the local filter needs to clear.
              requestAnimationFrame(() => focusBudgetDetails(row.id));
            } else {
              pendingReview.current = row.id;
              setExpandedBudgetId(row.id);
            }
          }}
          onRelease={() => browser.current?.show('all')} />}
        onOpenExtras={() => {
          const extras = document.getElementById('budget-extras');
          if (!extras) return;
          extras.open = true;
          extras.querySelector('summary').focus();
          extras.scrollIntoView?.({ block: 'center' });
        }}
        onRefresh={month.refreshBudgets}
        loading={month.loading}
        unavailable={Boolean(month.pageError)}
        onOpenFunding={() => actions.setShowFundingPanel(true)}
        onOpenCopy={() => actions.setShowCopyDialog(true)}
        onOpenAdd={() => actions.setShowAddPanel(true)}
        onOpenReallocation={() => actions.setShowReallocation(true)}
        canReallocate={month.actionLifecycle === 'current'}
      />

      <ManualFundingPanel
        open={actions.showFundingPanel}
        amount={actions.fundingAmount}
        sourceLabel={actions.fundingSource}
        saving={actions.fundingPending}
        error={actions.fundingError}
        onAmountChange={actions.setFundingAmount}
        onSourceLabelChange={actions.setFundingSource}
        onSave={actions.handleFunding}
        onClose={actions.closeFundingPanel}
      />

      <AddBudgetPanel
        open={actions.showAddPanel}
        month={selectedMonth}
        categories={month.availableCategories}
        categoryId={actions.newCategoryId}
        amount={actions.newAmount}
        saving={actions.addPending}
        error={actions.addError || month.categoriesError}
        onCategoryChange={actions.setNewCategoryId}
        onAmountChange={actions.setNewAmount}
        onSave={actions.handleAdd}
        onClose={actions.closeAddPanel}
      />

      {month.pageError && month.activeBudgets.length > 0 && (
        <Alert variant="error" className="budget-refresh-error">
          {month.pageError} הנתונים האחרונים נשארו מוצגים.
          <button type="button" onClick={month.refreshBudgets}>ניסיון נוסף</button>
        </Alert>
      )}

      {month.loading ? (
        <BudgetSkeleton />
      ) : month.pageError && month.activeBudgets.length === 0 ? (
        <ErrorState
          title="לא ניתן לטעון את התקציב"
          description="אירעה שגיאה בטעינת התקציב הממומן וההוצאות בפועל לחודש שנבחר."
          onRetry={month.refreshBudgets}
        />
      ) : (
        <>
          {month.closePreview?.blockers?.length > 0 && !month.pageError && (
            <div className="monthly-notices">
              <button type="button" onClick={() => document.getElementById('budget-close-review')?.focus()}>
                נדרש טיפול לפני סגירת החודש · לסקירת החסמים
              </button>
            </div>
          )}
          <CategoryBrowser key={location.key} ref={browser}
            rows={month.rows}
            outside={month.pageError ? [] : month.unbudgetedExpenses}
            missing={month.state.dashboard?.planning.unresolved_categories ?? []}
            editingId={actions.editingId}
            renderOutside={categories => (
              <UnbudgetedExpensesPanel
                categories={categories}
                total={month.state.actuals.unbudgeted}
                canAllocate={['current', 'immediately_completed_unclosed'].includes(month.actionLifecycle)}
                onAllocate={actions.setUnbudgetedTarget}
                onReviewTransactions={(category) => {
                  navigate(budgetReviewDestination(selectedMonth, category.category_id));
                }}
              />
            )}
          >
            {rows => <BudgetList
              rows={rows}
              editingId={actions.editingId}
              editAmount={actions.editAmount}
              editScope={actions.editScope}
              editPending={actions.editPending}
              editError={actions.editError}
              editPropagationPreview={actions.editPropagationPreview}
              expandedBudgetId={actions.expandedBudgetId}
              onToggleDetails={(row) => setExpandedBudgetId((current) => (
                current === row.id ? null : row.id
              ))}
              onStartEdit={actions.startEdit}
              onEditAmountChange={actions.changeEditAmount}
              onEditScopeChange={actions.changeEditScope}
              onSaveEdit={actions.handleEdit}
              allowCombinedEdit={selectedMonth === currentCalendarMonth()}
              selectedMonth={selectedMonth}
              onRemoveOverride={actions.handleRemoveOverride}
              onCancelEdit={actions.cancelEdit}
              onRequestDelete={actions.setDeleteTarget}
              onResolveDeficit={actions.setDeficitTarget}
              canResolveDeficit={['current', 'immediately_completed_unclosed'].includes(month.actionLifecycle)}
            />}
          </CategoryBrowser>
          {month.activeBudgets.length === 0 && (
            <BudgetEmpty
              month={selectedMonth}
              canAdd={month.availableCategories.length > 0}
              onAdd={() => actions.setShowAddPanel(true)}
              onCopy={() => actions.setShowCopyDialog(true)}
            />
          )}
        </>
      )}

      {!month.pageError && <details className="monthly-extras" id="budget-extras">
        <summary>פעולות ומידע נוסף</summary>
        <div className="budget-dashboard-actions">
          <Link to={'/settings?income=sources&month='+selectedMonth}>הגדרות מקורות הכנסה</Link>
          <BudgetForecast key={selectedMonth} month={selectedMonth} onApplied={month.refreshBudgets} onReceipts={()=>actions.setReceiptReview({})}/>
          <BudgetFundingManagement month={selectedMonth} refreshVersion={month.requestVersion} allocationHeld={month.commandUncertain || month.loading || Boolean(month.state.dashboard?.funding.held || month.state.dashboard?.closed)}
            onApplied={month.refreshBudgets} onAdd={() => actions.setShowFundingPanel(true)} />
        </div>
        <BudgetSavingsTransfers key={selectedMonth} month={selectedMonth} state={month.state} closePreview={actions.savingsCloseReview} onCloseReview={() => actions.setSavingsCloseReview(null)} onApplied={month.refreshBudgets} />
      </details>}
      {actions.receiptReview && <BudgetIncomeReceipts month={selectedMonth} target={actions.receiptReview} onApplied={month.refreshBudgets} onClose={()=>actions.setReceiptReview(null)}/>}

      {!month.loading && !month.pageError && month.state.recurring?.pending_count > 0 && (
        <RecurringBudgetPanel
          recurring={month.state.recurring}
          applying={actions.recurringPending}
          error={actions.recurringError}
          onApply={actions.handleRecurringInitialization}
          onOpenFunding={() => actions.setShowFundingPanel(true)}
        />
      )}

      {!month.loading && !month.pageError && month.state.carryover?.eligible && month.state.carryover.source_month && (
        (month.state.carryover.ready_categories?.length || 0) > 0
        || (month.state.carryover.blocked_categories?.length || 0) > 0
      ) && (
        <DestinationCarryoverNotice
          carryover={month.state.carryover}
          onReviewSource={actions.changeMonth}
        />
      )}

      {!month.pageError && !month.closePreview && month.closeError && <section><h2>סקירה וסגירת חודש</h2><Alert variant="error" urgent><span>{month.closeError}</span> <button type="button" onClick={month.refreshBudgets}>רענון הסקירה</button></Alert></section>}
      {month.closePreviewLoading && <p role="status">טוען סקירת סגירת חודש…</p>}
      {!month.loading && !month.pageError && (month.closePreview || (month.state.close_lifecycle && month.state.close_lifecycle !== 'open')) && (<section id="budget-close-review" tabIndex={-1}>
        <MonthClosePanel
          preview={month.closePreview ?? month.state}
          history={month.state.unused_disposition_history || []}
          loading={month.closePreviewLoading}
          applying={actions.closePending || month.commandUncertain}
          error={month.closeError}
          onApply={actions.handleMonthClose}
          onResolve={resolveClose} onRefresh={month.refreshBudgets}
        /></section>
      )}

      {!month.loading && !month.pageError && month.activeBudgets.length > 0 && <BudgetInsights insights={month.insights} />}
      <CopyBudgetDialog
        open={actions.showCopyDialog}
        sourceMonth={selectedMonth}
        onClose={() => actions.setShowCopyDialog(false)}
        onCopy={actions.handleCopy}
      />
      <DeleteBudgetDialog
        budget={actions.deleteTarget}
        onClose={() => actions.setDeleteTarget(null)}
        onConfirm={actions.handleDelete}
      />
      <BudgetReallocationDialog
        open={actions.showReallocation}
        month={selectedMonth}
        rows={month.rows}
        unallocated={month.allocationCapacity}
        onClose={() => actions.setShowReallocation(false)}
        onApplied={month.refreshBudgets}
      />
      <DeficitResolutionDialog
        open={Boolean(actions.deficitTarget)}
        month={selectedMonth}
        row={actions.deficitTarget}
        rows={month.rows}
        unallocated={month.allocationCapacity}
        savings={month.state.savings?.balance || '0.00'}
        onClose={() => actions.setDeficitTarget(null)}
        onApplied={month.refreshBudgets}
      />
      <UnbudgetedResolutionDialog
        open={Boolean(actions.unbudgetedTarget)}
        month={selectedMonth}
        category={actions.unbudgetedTarget}
        rows={month.rows}
        unallocated={month.allocationCapacity}
        savings={month.state.savings?.balance || '0.00'}
        onClose={() => actions.setUnbudgetedTarget(null)}
        onApplied={month.refreshBudgets}
      />
    </div>
  );
};

export default Budget;
