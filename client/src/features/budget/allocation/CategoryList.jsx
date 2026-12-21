import { ProgressBar, TechnicalValue, IconButton } from '../../../components/ui/index';
import { Shapes, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { compareMoney } from '../../../utils/money';
import { BudgetSignals, BudgetDetailsToggle, BudgetComposition } from './CategoryComposition';
import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';
import { Fragment, useEffect, useRef } from 'react';
import { BudgetEditor } from './CategoryEditor';

const BudgetProgress = ({ row }) => (
  <div className="budget-progress">
    <div className="budget-progress__meta">
      <span className="u-sr-only">{row.statusLabel}</span>
      <TechnicalValue>{row.percent}%</TechnicalValue>
    </div>
    <ProgressBar
      value={row.percent}
      max={Math.max(100, row.percent)}
      tone={{ warning: 'warn', negative: 'neg' }[row.tone] || 'primary'}
      height={7}
      aria-label={`ניצול תקציב ${row.categoryName}`}
      aria-valuetext={`${row.percent}% — ${row.statusLabel}`}
    />
  </div>
);

const BudgetActions = ({ row, disabled, onEdit, onDelete, onResolveDeficit, canResolveDeficit }) => (
  <div className="budget-row-actions">
    {row.isDeficit && canResolveDeficit && (
      <button type="button" className="budget-row-actions__resolve" disabled={disabled} onClick={() => onResolveDeficit(row)}>
        <ShieldCheck size={14} aria-hidden="true" /> פתרון חריגה
      </button>
    )}
    <IconButton
      type="button"
      size="sm"
      aria-label={`עריכת תקציב עבור ${row.categoryName}`}
      disabled={disabled}
      title="עריכת תקציב" onClick={() => onEdit(row)}
    >
      <Pencil size={15} aria-hidden="true" />
    </IconButton>
    <IconButton
      type="button"
      size="sm"
      className="budget-row-actions__delete"
      aria-label={`הסרת תקציב פעיל עבור ${row.categoryName}`}
      disabled={disabled}
      title="הסרת תקציב" onClick={() => onDelete(row)}
    >
      <Trash2 size={15} aria-hidden="true" />
    </IconButton>
  </div>
);

const CategoryIdentity = ({ row, expanded, onToggle, view, editing }) => (
  <button className="budget-category" type="button" disabled={editing}
    aria-expanded={expanded} aria-controls={expanded ? `budget-composition-${view}-${row.id}` : undefined}
    onClick={() => onToggle(row)}>
    <span className="budget-category__icon" aria-hidden="true">{row.categoryIcon || <Shapes size={18} />}</span>
    <span className="budget-category__body">
      <span className="budget-category__name">{row.categoryName}</span>
      {row.isDeficit && <small>חריגה מההקצאה</small>}
    </span>
  </button>
);

const RemainingAmount = ({ row }) => (
  <div className={`budget-remaining budget-remaining--${row.isDeficit ? 'negative' : compareMoney(row.remaining) > 0 ? 'positive' : 'neutral'}`}>
    <BudgetMoneyAmount value={row.remaining} />
  </div>
);

const BudgetList = ({
  rows,
  editingId,
  editAmount,
  editScope,
  editPending,
  editError,
  editPropagationPreview,
  expandedBudgetId,
  onToggleDetails,
  onStartEdit,
  onEditAmountChange,
  onEditScopeChange,
  onSaveEdit,
  allowCombinedEdit,
  selectedMonth,
  onRemoveOverride,
  onCancelEdit,
  onRequestDelete,
  onResolveDeficit,
  canResolveDeficit,
}) => {
  const lastEditor = useRef(null);
  useEffect(() => {
    const id = editingId ?? lastEditor.current;
    lastEditor.current = editingId;
    if (id == null) return;
    const control = editingId == null ? 'toggle' : 'amount';
    const target = ['desktop', 'mobile']
      .map(view => document.getElementById(`budget-${control}-${view}-${id}`))
      .find(element => element?.getClientRects().length);
    (target ?? document.getElementById('budget-category-allocations'))?.focus();
  }, [editingId]);

  function details(row, view) {
    if (editingId === row.id) return (
      <BudgetEditor row={row} view={view} month={selectedMonth}
        value={editAmount} scope={editScope} allowCombined={allowCombinedEdit}
        pending={editPending} error={editError} propagationPreview={editPropagationPreview}
        onChange={onEditAmountChange} onScopeChange={onEditScopeChange}
        onSave={onSaveEdit} onRemoveOverride={onRemoveOverride} onCancel={onCancelEdit} />
    );
    if (expandedBudgetId !== row.id) return null;
    return <>
      <div className="budget-mobile-card__footer monthly-row-actions">
        <BudgetSignals row={row} />
        <BudgetActions row={row} disabled={editPending} onEdit={onStartEdit}
          onDelete={onRequestDelete} onResolveDeficit={onResolveDeficit} canResolveDeficit={canResolveDeficit} />
      </div>
      <BudgetComposition row={row} view={view} />
    </>;
  }

  function identity(row, view) {
    return <CategoryIdentity row={row} view={view} expanded={expandedBudgetId === row.id}
      editing={editingId === row.id} onToggle={onToggleDetails} />;
  }

  function toggle(row, view) {
    return editingId !== row.id && <BudgetDetailsToggle row={row} view={view}
      expanded={expandedBudgetId === row.id} onToggle={onToggleDetails} />;
  }

  return <>
    <div className="budget-table-wrap">
      <table className="budget-table">
        <caption className="u-sr-only">תקציבים לפי קטגוריית הוצאה</caption>
        <colgroup>
          <col className="budget-col-category" />
          <col className="budget-col-planned" />
          <col className="budget-col-actual" />
          <col className="budget-col-remaining" />
          <col className="budget-col-progress" />
          <col className="budget-col-actions" />
        </colgroup>
        <thead><tr>
          <th scope="col">קטגוריה</th>
          <th scope="col" title="הסכום שהוקצה כולל יתרות ושינויים ממומנים. הפירוט המלא זמין בכל שורה.">הוקצה</th>
          <th scope="col">הוצאה בפועל</th>
          <th scope="col">נותר / חריגה</th>
          <th scope="col">ניצול ההקצאה</th>
          <th scope="col"><span className="u-sr-only">פעולות</span></th>
        </tr></thead>
        <tbody>
          {rows.map(row => {
            const extra = details(row, 'desktop');
            return <Fragment key={row.id}>
              <tr className={`budget-table__row budget-table__row--${row.tone}`}>
                <td>{identity(row, 'desktop')}</td>
                <td><BudgetMoneyAmount value={row.planned} /></td>
                <td><BudgetMoneyAmount value={row.actual} /></td>
                <td><RemainingAmount row={row} /></td>
                <td><BudgetProgress row={row} /></td>
                <td>{toggle(row, 'desktop')}</td>
              </tr>
              {extra && <tr className={editingId === row.id ? 'budget-table__editor-row' : 'budget-table__details-row'}>
                <td colSpan="6">{extra}</td>
              </tr>}
            </Fragment>;
          })}
        </tbody>
      </table>
    </div>
    <div className="budget-mobile-list" role="list" aria-label="תקציבים לפי קטגוריית הוצאה">
      {rows.map(row => (
        <article key={row.id} className={`budget-mobile-card budget-mobile-card--${row.tone}`} role="listitem">
          <header className="budget-mobile-card__header">
            {identity(row, 'mobile')}
            {toggle(row, 'mobile')}
          </header>
          {editingId !== row.id && <>
            <dl className="budget-mobile-card__amounts">
              <div><dt>הוקצה</dt><dd><BudgetMoneyAmount value={row.planned} /></dd></div>
              <div><dt>הוצאה בפועל</dt><dd><BudgetMoneyAmount value={row.actual} /></dd></div>
              <div><dt>{row.isDeficit ? 'חריגה' : 'נותר'}</dt><dd><RemainingAmount row={row} /></dd></div>
            </dl>
            <BudgetProgress row={row} />
          </>}
          {details(row, 'mobile')}
        </article>
      ))}
    </div>
  </>;
};

export default BudgetList;
