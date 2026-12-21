import { compareMoney, subtractMoney } from '../../../utils/money';
import { ChevronDown } from 'lucide-react';
import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';

const isNonZero = (value) => compareMoney(value ?? '0.00') !== 0;

const asOutflow = (value) => subtractMoney('0.00', value ?? '0.00');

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

const BudgetDetailsToggle = ({ row, view, expanded, onToggle }) => (
  <button
    type="button"
    id={`budget-toggle-${view}-${row.id}`}
    className="budget-details-toggle"
    aria-label={`${expanded ? 'הסתרת' : 'הצגת'} פירוט התקציב עבור ${row.categoryName}`}
    aria-expanded={expanded}
    aria-controls={expanded ? `budget-composition-${view}-${row.id}` : undefined}
    onClick={() => onToggle(row)}
  >
    <ChevronDown size={19} aria-hidden="true" />
  </button>
);

const MovementLine = ({ label, value }) => (
  <div className="budget-composition__movement">
    <dt>{label}</dt>
    <dd><BudgetMoneyAmount value={value} signed colorize /></dd>
  </div>
);

const BudgetComposition = ({ row, view }) => {
  const movements = [
    { label: 'יתרה שנכנסה מחודש קודם', value: row.incomingCarryover },
    { label: 'יתרה שהועברה לחודש הבא', value: asOutflow(row.outgoingCarryover) },
    { label: 'התקבל מהעברה או ממימון חריגה', value: row.incomingReallocationResolution },
    { label: 'הועבר לקטגוריה אחרת', value: asOutflow(row.outgoingReallocation) },
    { label: 'התקבל מהקצאת הוצאה שהייתה ללא תקציב', value: row.incomingUnbudgetedResolution },
    { label: 'הועבר להקצאת הוצאה שהייתה ללא תקציב', value: asOutflow(row.outgoingUnbudgetedResolution) },
    { label: 'שינוי בעקבות סגירת חודש', value: row.unusedDispositionAdjustment },
    { label: 'שינויים ממומנים אחרים', value: row.otherAdjustments },
  ].filter((item) => isNonZero(item.value));
  const reconciled = row.composition_reconciled;
  const openingChanged = compareMoney(row.starting, row.effectiveBase) !== 0;
  const hasOverride = row.monthOverride !== null && row.monthOverride !== undefined;

  return (
    <section
      id={`budget-composition-${view}-${row.id}`}
      className="budget-composition"
      tabIndex={-1}
      data-budget-id={row.id}
      aria-label={`פירוט התקציב עבור ${row.categoryName}`}
      data-reconciled={reconciled ? 'true' : 'false'}
    >
      <div className="budget-composition__heading">
        <div>
          <h3>פירוט התקציב</h3>
          <p>כך נבנה תקציב החודש מהבסיס ומהשינויים הממומנים שכבר הוחלו.</p>
        </div>
        <span className="budget-composition__final">
          <span>הוקצה</span>
          <BudgetMoneyAmount value={row.planned} />
        </span>
      </div>

      {row.spending_plan && <div className="budget-spending-plan">
        {row.spending_plan.status === 'established' ? <dl className="budget-owner-facts">
          <div><dt>תכנון ההוצאות לחודש</dt><dd><BudgetMoneyAmount value={row.spending_plan.amount}/></dd>
            {row.spending_plan.source_month && <dd><small>לפי תכנון חודש <bdi>{row.spending_plan.source_month}</bdi> במועד ההעתקה · פעולה <bdi>#{row.spending_plan.operation}</bdi></small></dd>}</div>
          <div><dt>הפרש בין ההקצאה לתכנון</dt><dd><BudgetMoneyAmount value={row.spending_plan.allocation_difference} signed/></dd></div>
        </dl> : <p>{row.spending_plan.status === 'unknown'
          ? 'מקור תכנון ההוצאות אינו מתועד במלואו. יש לבדוק את פעולת המקור. בחודש פתוח שניתן לערוך אפשר לקבוע תכנון מפורש באמצעות עריכת התקציב לחודש זה.'
          : 'לא נקבע תכנון הוצאות לקטגוריה בחודש זה.'}</p>}
      </div>}
      <dl className="budget-composition__equation">
        <div className="budget-composition__base">
          <dt>בסיס התקציב לחודש שנבחר</dt>
          <dd><BudgetMoneyAmount value={row.effectiveBase} /></dd>
          {hasOverride && (
            <small>
              התאמה לחודש זה: <BudgetMoneyAmount value={row.monthOverride} />.
              הסכום הזה מחליף את בסיס החודש ואינו תוספת עליו.
            </small>
          )}
        </div>
        {movements.map((movement) => (
          <MovementLine key={movement.label} {...movement} />
        ))}
        <div className="budget-composition__total">
          <dt>תקציב החודש לאחר כל השינויים</dt>
          <dd><BudgetMoneyAmount value={row.planned} /></dd>
        </div>
      </dl>

      {(openingChanged || row.recurringDefault !== null && row.recurringDefault !== undefined) && (
        <div className="budget-composition__context">
          {openingChanged && (
            <span>
              הסכום שנקבע בתחילת החודש היה <BudgetMoneyAmount value={row.starting} />;
              הוא מוצג כהקשר היסטורי בלבד ואינו הקצאה נוספת.
            </span>
          )}
          {row.recurringDefault !== null && row.recurringDefault !== undefined && (
            <span>
              התקציב החודשי הקבוע כיום הוא <BudgetMoneyAmount value={row.recurringDefault} />.
              זו הגדרה לתכנון חוזר, ולא הוכחה למקור המימון בחודש שנבחר.
            </span>
          )}
        </div>
      )}
      {reconciled === false && (
        <p className="budget-composition__warning" role="status">
          פירוט הרכיבים אינו תואם כרגע לתקציב החודש. הסכום הסופי נשאר הסכום הקובע.
        </p>
      )}
    </section>
  );
};

export { BudgetSignals, BudgetDetailsToggle, BudgetComposition };
