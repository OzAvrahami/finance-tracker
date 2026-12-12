import { Check, X } from 'lucide-react';
import { IconButton, NumberField } from '../../../components/ui/index';
import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';

const formatMonthLabel = (month) => {
  const match = /^(\d{4})-(\d{2})$/.exec(month || '');
  if (!match) return month;
  return new Intl.DateTimeFormat('he-IL', {
    month: 'long', year: 'numeric', timeZone: 'Asia/Jerusalem',
  }).format(new Date(`${month}-01T12:00:00Z`));
};

const PropagationPreview = ({ preview }) => {
  if (!preview) return null;
  const changed = [
    preview.month,
    ...(preview.future_months_to_change || []).map((item) => item.month),
  ].filter(Boolean).map(formatMonthLabel);
  const skipped = (preview.future_months_skipped || []).map((item) => formatMonthLabel(item.month));
  return (
    <div className="budget-inline-editor__propagation" role="status">
      <strong>אישור החלה</strong>
      <span>{`יעודכנו: ${changed.join(', ')}.`}</span>
      {skipped.length > 0 && (
        <span>{`${skipped.join(', ')} יישארו ללא שינוי בגלל התאמה ידנית.`}</span>
      )}
    </div>
  );
};

const BudgetEditor = ({
  row, view, month, value, scope, allowCombined, pending, error, propagationPreview,
  onChange, onScopeChange, onSave, onRemoveOverride, onCancel,
}) => (
  <div className="budget-inline-editor">
    <dl className="budget-inline-editor__context">
      <div>
        <dt>{`תקציב ${month}`}</dt>
        <dd><BudgetMoneyAmount value={row.effectiveBase} /></dd>
      </div>
      <div>
        <dt>תקציב חודשי קבוע</dt>
        <dd>{row.recurringDefault === null || row.recurringDefault === undefined
          ? 'לא הוגדר'
          : <BudgetMoneyAmount value={row.recurringDefault} />}</dd>
      </div>
    </dl>
    <NumberField
      id={`budget-amount-${view}-${row.id}`}
      label={`תקציב החודש עבור ${row.categoryName}`}
      className="budget-inline-editor__field"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      disabled={pending}
      error={error}
    />
    <fieldset className="budget-inline-editor__scope">
      <legend>החלה על</legend>
      <label>
        <input
          type="radio"
          name={`budget-scope-${view}-${row.id}`}
          value="month"
          checked={scope === 'month'}
          disabled={pending}
          onChange={(event) => onScopeChange(event.target.value)}
        />
        רק החודש הזה
      </label>
      {allowCombined && (
        <label>
          <input
            type="radio"
            name={`budget-scope-${view}-${row.id}`}
            value="month_and_future"
            checked={scope === 'month_and_future'}
            disabled={pending}
            onChange={(event) => onScopeChange(event.target.value)}
          />
          החודש הזה וגם להבא
        </label>
      )}
    </fieldset>
    <PropagationPreview preview={propagationPreview} />
    <div className="budget-inline-editor__actions">
      <button
        type="button"
        className="budget-inline-editor__primary"
        disabled={pending || propagationPreview?.can_apply === false}
        onClick={() => onSave(row)}
      >
        <Check size={15} aria-hidden="true" /> {scope === 'month_and_future'
          ? (propagationPreview ? 'אישור ושמירה' : 'סקירת השינוי')
          : 'שמירה'}
      </button>
      {row.monthOverride !== null && row.monthOverride !== undefined && (
        <button type="button" disabled={pending} onClick={() => onRemoveOverride(row)}>
          הסר שינוי לחודש זה
        </button>
      )}
      <IconButton
        type="button"
        size="sm"
        aria-label={`ביטול עריכת תקציב עבור ${row.categoryName}`}
        disabled={pending}
        onClick={onCancel}
      >
        <X size={15} aria-hidden="true" />
      </IconButton>
    </div>
  </div>
);

export { BudgetEditor };
