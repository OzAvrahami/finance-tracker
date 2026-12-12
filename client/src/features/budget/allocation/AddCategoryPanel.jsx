import { Plus, X } from 'lucide-react';
import { Alert, GlassCard, IconButton, NumberField, PrimaryButton, SecondaryButton, Select } from '../../../components/ui/index';
import { formatBudgetMonth } from '../presentation/budgetMonth';

const AddBudgetPanel = ({
  open,
  month,
  categories,
  categoryId,
  amount,
  saving,
  error,
  onCategoryChange,
  onAmountChange,
  onSave,
  onClose,
}) => {
  if (!open) return null;

  return (
    <GlassCard className="budget-add-panel" padding="18px">
      <div className="budget-add-panel__heading">
        <div>
          <h2>הוספת קטגוריית הוצאה לתקציב {formatBudgetMonth(month)}</h2>
          <p>אפשר לבחור רק קטגוריית הוצאה שעדיין לא הוגדר עבורה תקציב בחודש הזה.</p>
        </div>
        <IconButton
          type="button"
          size="sm"
          aria-label="סגירת הוספת תקציב"
          disabled={saving}
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </IconButton>
      </div>
      {categories.length === 0 ? (
        <div className="budget-add-panel__unavailable" role="status">
          אין קטגוריות נוספות להוספה
        </div>
      ) : (
        <div className="budget-add-panel__form">
          <Select
            id="budget-new-category"
            label="קטגוריית הוצאה"
            value={categoryId}
            onChange={(event) => onCategoryChange(event.target.value)}
            placeholder="בחירת קטגוריה"
            disabled={saving}
            required
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.icon ? `${category.icon} ` : ''}{category.name}
              </option>
            ))}
          </Select>
          <NumberField
            id="budget-new-amount"
            label="סכום התקציב"
            value={amount}
            onChange={(event) => onAmountChange(event.target.value)}
            disabled={saving}
            required
          />
          <div className="budget-add-panel__actions">
            <SecondaryButton type="button" disabled={saving} onClick={onClose}>ביטול</SecondaryButton>
            <PrimaryButton
              type="button"
              loading={saving}
              loadingText="מוסיף..."
              disabled={!categoryId || amount === ''}
              onClick={onSave}
            >
              <Plus size={16} aria-hidden="true" />
              הוספה
            </PrimaryButton>
          </div>
        </div>
      )}
      {error && <Alert variant="error" urgent>{error}</Alert>}
    </GlassCard>
  );
};

export { AddBudgetPanel };
