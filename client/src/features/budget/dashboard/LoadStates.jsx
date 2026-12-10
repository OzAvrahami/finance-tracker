import { GlassCard, Skeleton, EmptyState, PrimaryButton, SecondaryButton } from '../../../components/ui/index';
import { Plus } from 'lucide-react';
import { formatBudgetMonth } from '../presentation/budgetMonth';

const BudgetSkeleton = () => (
  <GlassCard className="budget-list-skeleton" padding="18px" aria-label="טעינת פירוט התקציב">
    <span className="u-sr-only" role="status">טוען את התקציב החודשי</span>
    {Array.from({ length: 6 }, (_, index) => (
      <div className="budget-list-skeleton__row" key={index}>
        <Skeleton width="23%" height="18px" />
        <Skeleton width="13%" height="18px" />
        <Skeleton width="13%" height="18px" />
        <Skeleton width="24%" height="8px" />
      </div>
    ))}
  </GlassCard>
);

const BudgetEmpty = ({ month, canAdd, onAdd, onCopy }) => (
  <GlassCard className="budget-empty-card" padding="0">
    <EmptyState
      title={`לא הוגדר תקציב ל${formatBudgetMonth(month)}`}
      description="אפשר להוסיף יעדים לקטגוריות הוצאה או להעתיק את יעדי התקציב מחודש אחר."
      primaryAction={canAdd ? (
        <PrimaryButton type="button" onClick={onAdd}>
          <Plus size={16} aria-hidden="true" />
          הוספת קטגוריה
        </PrimaryButton>
      ) : undefined}
      secondaryAction={(
        <SecondaryButton type="button" onClick={onCopy}>העתקת תקציב</SecondaryButton>
      )}
    />
  </GlassCard>
);

export { BudgetSkeleton, BudgetEmpty };
