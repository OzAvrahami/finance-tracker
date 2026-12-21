import { AlertTriangle, Shapes } from 'lucide-react';
import { PrimaryButton, SecondaryButton } from '../../../components/ui/index';
import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';

const UnbudgetedExpensesPanel = ({
  categories, total, canAllocate, onAllocate, onReviewTransactions,
}) => (
  <section className="budget-unbudgeted-panel" id="budget-unbudgeted" tabIndex={-1} aria-label="הוצאות מחוץ לתקציב">
    <div className="budget-unbudgeted-panel__heading">
      <div>
        <h2><AlertTriangle size={19} aria-hidden="true" /> הוצאות מחוץ לתקציב</h2>
        <p className="u-sr-only">ההוצאות הבאות אינן משויכות לתקציב קטגוריה פעיל. יש להקצות להן תקציב או לבדוק את התנועות.</p>
      </div>
      <div className="budget-unbudgeted-panel__total" aria-label="סך הוצאות מחוץ לתקציב">
        <span>סך הכול</span>
        <strong><BudgetMoneyAmount value={total} /></strong>
      </div>
    </div>
    <div
      className="budget-unbudgeted-panel__table"
      role="table"
      aria-label="פירוט הוצאות מחוץ לתקציב"
      data-responsive-layout="table-to-stacked-rows"
    >
      <div className="budget-unbudgeted-panel__table-head u-sr-only" role="row">
        <span role="columnheader">קטגוריה</span>
        <span role="columnheader">סכום בפועל</span>
        <span role="columnheader">מצב</span>
        <span role="columnheader" className="budget-unbudgeted-panel__actions-heading">פעולות</span>
      </div>
      <div role="rowgroup">
        {categories.map((item) => {
          const categoryName = item.categories?.name || 'ללא קטגוריה';
          return (
            <div
              className="budget-unbudgeted-panel__row"
              id={`budget-unbudgeted-${item.category_id ?? 'uncategorized'}`}
              tabIndex={-1}
              role="row"
              aria-label={`${categoryName}, ללא תקציב`}
              key={item.category_id ?? 'uncategorized'}
            >
              <div className="budget-unbudgeted-panel__category" role="cell">
                <span className="budget-category__icon" aria-hidden="true">{item.categories?.icon || <Shapes size={18} />}</span>
                <span className="budget-category__name">{categoryName}</span>
              </div>
              <div className="budget-unbudgeted-panel__amount" role="cell">
                <span className="budget-unbudgeted-panel__mobile-label">סכום בפועל</span>
                <BudgetMoneyAmount value={item.actual_spent} />
              </div>
              <span className="budget-unbudgeted-panel__status" role="cell">ללא תקציב</span>
              <div className="budget-unbudgeted-panel__actions" role="cell">
                {item.category_id && (
                  <PrimaryButton
                    type="button"
                    size="sm"
                    disabled={!canAllocate || item.categories?.is_active === false || item.categories?.type !== 'expense'}
                    onClick={() => onAllocate(item)}
                  >
                    הקצה תקציב
                  </PrimaryButton>
                )}
                <SecondaryButton type="button" size="sm" onClick={() => onReviewTransactions(item)}>
                  בדוק / תקן תנועות
                </SecondaryButton>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  </section>
);

export { UnbudgetedExpensesPanel };
