import { ProgressBar, TechnicalValue, IconButton } from '../../../components/ui/index';
import { Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { isNonZero, BudgetDetailsToggle, BudgetComposition } from './CategoryComposition';
import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';
import { Fragment } from 'react';
import { BudgetEditor } from './CategoryEditor';

const BudgetProgress = ({ row }) => (
  <div className="budget-progress">
    <div className="budget-progress__meta">
      <span>{row.statusLabel}</span>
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
      onClick={() => onEdit(row)}
    >
      <Pencil size={15} aria-hidden="true" />
    </IconButton>
    <IconButton
      type="button"
      size="sm"
      className="budget-row-actions__delete"
      aria-label={`הסרת תקציב פעיל עבור ${row.categoryName}`}
      disabled={disabled}
      onClick={() => onDelete(row)}
    >
      <Trash2 size={15} aria-hidden="true" />
    </IconButton>
  </div>
);

const BudgetSignals = ({ row }) => {
  const hasFundedChange = [
    row.incomingReallocationResolution,
    row.outgoingReallocation,
    row.incomingUnbudgetedResolution,
    row.outgoingUnbudgetedResolution,
    row.unusedDispositionAdjustment,
    row.otherAdjustments,
  ].some(isNonZero);
  return (
    <div className="budget-category__signals" aria-label={`מאפייני תקציב ${row.categoryName}`}>
      <span className={`budget-status budget-status--${row.tone}`}>{row.statusLabel}</span>
      {row.monthOverride !== null && row.monthOverride !== undefined && (
        <span className="budget-signal">התאמה לחודש</span>
      )}
      {isNonZero(row.incomingCarryover) && <span className="budget-signal">יתרה נכנסת</span>}
      {isNonZero(row.outgoingCarryover) && <span className="budget-signal">יתרה הועברה</span>}
      {hasFundedChange && <span className="budget-signal">שינוי ממומן</span>}
    </div>
  );
};

const CategoryIdentity = ({ row }) => (
  <div className="budget-category">
    {row.categoryIcon && <span className="budget-category__icon" aria-hidden="true">{row.categoryIcon}</span>}
    <div className="budget-category__body">
      <span className="budget-category__name">{row.categoryName}</span>
      <BudgetSignals row={row} />
    </div>
  </div>
);

const RemainingAmount = ({ row, compact = false }) => (
  <div className={`budget-remaining budget-remaining--${row.isDeficit ? 'negative' : 'positive'}`}>
    {!compact && <span className="budget-remaining__label">{row.isDeficit ? 'חריגה' : 'נותר'}</span>}
    <BudgetMoneyAmount value={row.remainingAbsolute} />
  </div>
);

const MonthBudget = ({ row, view, expanded, onToggleDetails, showToggle = true }) => (
  <div className="budget-month-funded">
    <BudgetMoneyAmount className="budget-month-funded__value" value={row.planned} />
    {showToggle && (
      <BudgetDetailsToggle row={row} view={view} expanded={expanded} onToggle={onToggleDetails} />
    )}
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
}) => (
  <section className="budget-list-region" aria-labelledby="budget-list-title">
    <div className="budget-list-heading">
      <div>
        <h2 id="budget-list-title">תקציבים לפי קטגוריה</h2>
        <p>תקציב החודש כולל יתרות ושינויים ממומנים שכבר הוחלו. הפירוט המלא זמין בכל שורה.</p>
      </div>
    </div>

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
        <thead>
          <tr>
            <th scope="col">קטגוריה</th>
            <th scope="col">תקציב החודש</th>
            <th scope="col">הוצאה בפועל</th>
            <th scope="col">נותר / חריגה</th>
            <th scope="col">ניצול</th>
            <th scope="col"><span className="u-sr-only">פעולות</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isEditing = editingId === row.id;
            const expanded = expandedBudgetId === row.id;
            return (
              <Fragment key={row.id}>
                <tr className={`budget-table__row budget-table__row--${row.tone}`}>
                  <td><CategoryIdentity row={row} /></td>
                  <td>
                    <MonthBudget
                      row={row}
                      view="desktop"
                      expanded={expanded}
                      onToggleDetails={onToggleDetails}
                      showToggle={!isEditing}
                    />
                  </td>
                  <td><span className="budget-actual-amount"><BudgetMoneyAmount value={row.actual} /></span></td>
                  <td><RemainingAmount row={row} /></td>
                  <td><BudgetProgress row={row} /></td>
                  <td>
                    {!isEditing && (
                      <BudgetActions
                        row={row}
                        disabled={editPending}
                        onEdit={onStartEdit}
                        onDelete={onRequestDelete}
                        onResolveDeficit={onResolveDeficit}
                        canResolveDeficit={canResolveDeficit}
                      />
                    )}
                  </td>
                </tr>
                {isEditing && (
                  <tr className="budget-table__editor-row">
                    <td colSpan="6">
                      <BudgetEditor
                        row={row}
                        view="desktop"
                        month={selectedMonth}
                        value={editAmount}
                        scope={editScope}
                        allowCombined={allowCombinedEdit}
                        pending={editPending}
                        error={editError}
                        propagationPreview={editPropagationPreview}
                        onChange={onEditAmountChange}
                        onScopeChange={onEditScopeChange}
                        onSave={onSaveEdit}
                        onRemoveOverride={onRemoveOverride}
                        onCancel={onCancelEdit}
                      />
                    </td>
                  </tr>
                )}
                {expanded && !isEditing && (
                  <tr className="budget-table__details-row">
                    <td colSpan="6"><BudgetComposition row={row} view="desktop" /></td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>

    <div className="budget-mobile-list" role="list" aria-label="תקציבים לפי קטגוריית הוצאה">
      {rows.map((row) => {
        const isEditing = editingId === row.id;
        const expanded = expandedBudgetId === row.id;
        return (
          <article key={row.id} className={`budget-mobile-card budget-mobile-card--${row.tone}`} role="listitem">
            <header className="budget-mobile-card__header">
              <CategoryIdentity row={row} />
            </header>
            {isEditing ? (
              <BudgetEditor
                row={row}
                view="mobile"
                month={selectedMonth}
                value={editAmount}
                scope={editScope}
                allowCombined={allowCombinedEdit}
                pending={editPending}
                error={editError}
                propagationPreview={editPropagationPreview}
                onChange={onEditAmountChange}
                onScopeChange={onEditScopeChange}
                onSave={onSaveEdit}
                onRemoveOverride={onRemoveOverride}
                onCancel={onCancelEdit}
              />
            ) : (
              <>
                <dl className="budget-mobile-card__amounts">
                  <div>
                    <dt>תקציב החודש</dt>
                    <dd><BudgetMoneyAmount value={row.planned} /></dd>
                  </div>
                  <div>
                    <dt>הוצאה בפועל</dt>
                    <dd className="budget-actual-amount"><BudgetMoneyAmount value={row.actual} /></dd>
                  </div>
                  <div>
                    <dt>{row.isDeficit ? 'חריגה' : 'נותר'}</dt>
                    <dd><RemainingAmount row={row} compact /></dd>
                  </div>
                </dl>
                <BudgetProgress row={row} />
                <div className="budget-mobile-card__footer">
                  <BudgetDetailsToggle row={row} view="mobile" expanded={expanded} onToggle={onToggleDetails} />
                  <BudgetActions
                    row={row}
                    disabled={editPending}
                    onEdit={onStartEdit}
                    onDelete={onRequestDelete}
                    onResolveDeficit={onResolveDeficit}
                    canResolveDeficit={canResolveDeficit}
                  />
                </div>
                {expanded && <BudgetComposition row={row} view="mobile" />}
              </>
            )}
          </article>
        );
      })}
    </div>
  </section>
);

export default BudgetList;
