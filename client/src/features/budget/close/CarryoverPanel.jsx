import { ArrowLeftRight } from 'lucide-react';
import { GlassCard, SecondaryButton, Alert, PrimaryButton } from '../../../components/ui/index';
import { formatBudgetMonth } from '../presentation/budgetMonth';
import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';

const carryoverReason = {
  CATEGORY_INACTIVE: 'הקטגוריה אינה פעילה',
  SOURCE_BUDGET_MISSING: 'אין תקציב פעיל בחודש הקודם',
  SOURCE_BUDGET_INACTIVE: 'תקציב החודש הקודם אינו פעיל',
  NO_ELIGIBLE_BALANCE: 'לא נותרה יתרה חיובית כשירה',
  DESTINATION_BUDGET_INACTIVE: 'התקציב בחודש הנוכחי אינו פעיל',
  RECURRING_INITIALIZATION_REQUIRED: 'יש להחיל תחילה את התקציב החוזר',
  UNBUDGETED_ACTUAL_EXISTS: 'קיימת הוצאה ללא תקציב בחודש הנוכחי',
  DESTINATION_DEFICIT: 'קיים גירעון פעיל הדורש טיפול נפרד',
};

const DestinationCarryoverNotice = ({ carryover, onReviewSource }) => {
  const readyCount = carryover.ready_count ?? carryover.ready_categories?.length ?? 0;
  const blockedCount = carryover.blocked_categories?.length || 0;
  const sourceMonth = formatBudgetMonth(carryover.source_month);

  return (
    <GlassCard className="budget-carryover-panel budget-destination-carryover" padding="18px">
      <div className="budget-recurring-panel__heading">
        <div>
          <h2><ArrowLeftRight size={19} aria-hidden="true" /> יש יתרות מ{sourceMonth} שממתינות לטיפול</h2>
          <p>
            זהו מידע בלבד. סקירת היתרות והפעולה הכספית מתבצעות מחודש המקור במסגרת סגירת החודש.
          </p>
        </div>
        <div className="budget-recurring-panel__totals" aria-label="סיכום יתרות שממתינות לטיפול">
          <span>מוכן להעברה <strong><BudgetMoneyAmount value={carryover.total_incoming} /></strong></span>
          <span>קטגוריות מוכנות <strong>{readyCount}</strong></span>
          {blockedCount > 0 && <span>קטגוריות חסומות <strong>{blockedCount}</strong></span>}
        </div>
      </div>
      <div className="budget-recurring-panel__actions">
        <SecondaryButton type="button" onClick={() => onReviewSource(carryover.source_month)}>
          סקירה וסגירת {sourceMonth}
        </SecondaryButton>
      </div>
    </GlassCard>
  );
};

const CarryoverPanel = ({ carryover, applying, error, onApply }) => (
  <GlassCard className="budget-carryover-panel" padding="18px">
    <div className="budget-recurring-panel__heading">
      <div>
        <h2><ArrowLeftRight size={19} aria-hidden="true" /> יתרות מהחודש הקודם</h2>
        <p>
          יתרה כשירה עוברת רק לאחר אישור מפורש. ההעברה מקטינה את המימון בחודש המקור
          ומגדילה אותו באותו סכום בחודש הנוכחי, בלי ליצור כסף חדש.
        </p>
      </div>
      <div className="budget-recurring-panel__totals" aria-label="סיכום יתרות להעברה">
        <span>מוכן להעברה <strong><BudgetMoneyAmount value={carryover.total_incoming} /></strong></span>
      </div>
    </div>

    {carryover.ready_categories?.length > 0 && (
      <ul className="budget-recurring-panel__list" aria-label="יתרות מוכנות להעברה">
        {carryover.ready_categories.map((item) => (
          <li key={item.category_id}>
            <span>{item.category?.icon} {item.category?.name}</span>
            <BudgetMoneyAmount value={item.amount} />
          </li>
        ))}
      </ul>
    )}

    {carryover.blocked_categories?.length > 0 && (
      <details className="budget-carryover-panel__blocked">
        <summary>{carryover.blocked_categories.length} קטגוריות אינן מוכנות להעברה</summary>
        <ul>
          {carryover.blocked_categories.map((item) => (
            <li key={item.category_id}>
              <span>{item.category?.icon} {item.category?.name}</span>
              <span>{item.resolution?.explanation || carryoverReason[item.reason] || 'יש לבדוק את תקציב המקור והיעד ולרענן את הסקירה.'}</span>
            </li>
          ))}
        </ul>
      </details>
    )}

    {carryover.already_applied_categories?.length > 0 && (
      <p className="budget-carryover-panel__applied">
        היתרות כבר הועברו עבור {carryover.already_applied_categories.length} קטגוריות בחודש זה.
      </p>
    )}

    {carryover.ready_categories?.length > 0 && (
      <div className="budget-recurring-panel__actions">
        <PrimaryButton
          type="button"
          loading={applying}
          loadingText="מעביר..."
          onClick={onApply}
        >
          העבר יתרות מהחודש הקודם
        </PrimaryButton>
      </div>
    )}
    {error && <Alert variant="error" urgent>{error}</Alert>}
  </GlassCard>
);

export { DestinationCarryoverNotice, CarryoverPanel };
