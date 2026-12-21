import { useEffect, useRef, useState } from 'react';
import { TechnicalValue, Skeleton, GlassCard, IconButton } from '../../../components/ui/index';
import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';
import { ArrowLeftRight, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Copy, Ellipsis, Plus, RefreshCw, Settings2 } from 'lucide-react';
import { currentCalendarMonth, formatBudgetMonth, shiftBudgetMonth } from '../presentation/budgetMonth';
import { compareMoney } from '../../../utils/money';

const UnavailableValue = () => (
  <TechnicalValue className="budget-summary-metric__value">—</TechnicalValue>
);

const SummaryMetric = ({ label, value, note, tone = 'default', loading, unavailable }) => (
  <div className={`budget-summary-metric budget-summary-metric--${tone}`}>
    <span className="budget-summary-metric__label">{label}</span>
    {loading ? (
      <Skeleton width="65%" height="30px" radius="10px" />
    ) : unavailable ? (
      <UnavailableValue />
    ) : (
      <BudgetMoneyAmount className="budget-summary-metric__value" value={value} />
    )}
    <span className="budget-summary-metric__note">
      {unavailable ? 'הנתון אינו זמין כרגע' : note}
    </span>
  </div>
);

const SecondaryMetric = ({ label, value, note, tone = 'default', loading, unavailable }) => (
  <div className={`budget-summary-secondary__item budget-summary-secondary__item--${tone}`}>
    <div>
      <span className="budget-summary-secondary__label">{label}</span>
      <span className="budget-summary-secondary__note">{unavailable ? 'הנתון אינו זמין כרגע' : note}</span>
    </div>
    {loading ? (
      <Skeleton width="76px" height="22px" radius="8px" />
    ) : unavailable ? (
      <TechnicalValue className="budget-summary-secondary__value">—</TechnicalValue>
    ) : (
      <BudgetMoneyAmount className="budget-summary-secondary__value" value={value} />
    )}
  </div>
);

const BudgetSummary = ({
  selectedMonth,
  overview,
  onMonthChange,
  summary,
  loading,
  unavailable,
  onOpenCopy,
  onOpenAdd,
  onOpenFunding,
  onOpenExtras,
  onOpenReallocation,
  canReallocate,
  onRefresh,
}) => {
  const [open, setOpen] = useState(false);
  const menu = useRef(null);
  const toggle = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = event => {
      if (!menu.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  const run = action => () => {
    setOpen(false);
    toggle.current?.focus();
    action();
  };

  return <>
    <div className="budget-toolbar-card monthly-toolbar" aria-label="כלי תקציב חודשי">
      <div className="monthly-date">
        <div className="monthly-switch" role="group" aria-label="בחירת חודש תקציב">
          <IconButton type="button" aria-label="חודש קודם" onClick={() => onMonthChange(shiftBudgetMonth(selectedMonth, -1))}>
            <ChevronRight size={18} />
          </IconButton>
          <label>
            <CalendarDays size={17} />
            {formatBudgetMonth(selectedMonth)}
            <ChevronDown size={16} />
            <input type="month" value={selectedMonth} aria-label="חודש התקציב"
              onChange={event => onMonthChange(event.target.value)} />
          </label>
          <IconButton type="button" aria-label="חודש הבא" onClick={() => onMonthChange(shiftBudgetMonth(selectedMonth, 1))}>
            <ChevronLeft size={18} />
          </IconButton>
        </div>
        {selectedMonth !== currentCalendarMonth() && (
          <button className="monthly-today" type="button" onClick={() => onMonthChange(currentCalendarMonth())}>החודש</button>
        )}
      </div>
      <div className="monthly-tools">
        <div ref={menu} className="monthly-more" onKeyDown={event => {
          if (event.key === 'Escape' && open) {
            setOpen(false);
            toggle.current.focus();
          }
        }}>
          <button ref={toggle} type="button" className="monthly-btn" aria-label="פעולות נוספות"
            aria-expanded={open} aria-controls="budget-more-tools" onClick={() => setOpen(!open)}>
            <Ellipsis size={20} /><span>פעולות נוספות</span><ChevronDown size={15} />
          </button>
          <div className="monthly-popover" id="budget-more-tools" hidden={!open}>
            <button type="button" onClick={run(onOpenFunding)}><Plus />הוספת כסף זמין</button>
            {canReallocate && <button type="button" onClick={run(onOpenReallocation)}><ArrowLeftRight />העברת תקציב</button>}
            <button type="button" onClick={run(onOpenCopy)}><Copy />העתקת התקציב לחודש אחר</button>
            {!unavailable && <button type="button" onClick={run(onOpenExtras)}><Settings2 />תחזית וניהול מסגרת התקציב</button>}
            {overview && <button type="button" onClick={run(onRefresh)}><RefreshCw />רענון נתוני החודש</button>}
          </div>
        </div>
        <button type="button" className="monthly-btn monthly-add" onClick={onOpenAdd} aria-label="הוספת קטגוריה">
          <Plus size={19} /><span>הוספת קטגוריה</span>
        </button>
      </div>
    </div>

    {overview || <GlassCard className="budget-overview" padding="20px">
      <div className="budget-summary-grid" aria-label={`סיכום תקציב ${formatBudgetMonth(selectedMonth)}`}>
        <SummaryMetric
          label="מימון תקציבי רשום"
          value={summary.available}
          note="כל המימון שאושר לחודש — גם המוקצה וגם הכסף שטרם הוקצה"
          loading={loading}
          unavailable={unavailable}
        />
        <SummaryMetric
          label="הוקצה לקטגוריות"
          value={summary.allocated}
          note="כל המימון שנמצא בתקציבי קטגוריות, כולל מימון שנשמר בתקציב לא פעיל"
          loading={loading}
          unavailable={unavailable}
        />
        <SummaryMetric
          label="טרם הוקצה"
          value={summary.unallocated}
          note="יתרה רשומה לאחר הקצאות. הקצאה מחייבת אימות של המימון הנתמך"
          tone={compareMoney(summary.unallocated) > 0 ? 'positive' : 'neutral'}
          loading={loading}
          unavailable={unavailable}
        />
        <SummaryMetric
          label="הוצאה בפועל"
          value={summary.totalSpent}
          note="כל הוצאות החודש, כולל הוצאות שעדיין נמצאות מחוץ לתקציב"
          tone="actual"
          loading={loading}
          unavailable={unavailable}
        />
      </div>

      <div className="budget-summary-secondary" aria-label="מידע משלים לתקציב">
        <SecondaryMetric
          label="יתרות בתקציבים פעילים"
          value={summary.remainingBalances}
          note="סכום היתרות החיוביות; חריגות מוצגות בנפרד ואינן מתקזזות כאן"
          tone="positive"
          loading={loading}
          unavailable={unavailable || summary.remainingBalances == null}
        />
        <SecondaryMetric
          label="חריגות לא פתורות"
          value={summary.unresolvedDeficits}
          note="סכום החריגות בקטגוריות פעילות; כסף פנוי אינו מסתיר אותן"
          tone={summary.unresolvedDeficits != null && compareMoney(summary.unresolvedDeficits) > 0 ? 'negative' : 'neutral'}
          loading={loading}
          unavailable={unavailable || summary.unresolvedDeficits == null}
        />
        <SecondaryMetric
          label="רזרבה תקציבית ישנה"
          value={summary.savings}
          note="יתרה תקציבית ללא תנועת כסף; אינה יתרת חשבונות החיסכון"
          loading={loading}
          unavailable={unavailable}
        />
        {compareMoney(summary.inactiveRetainedFunding) !== 0 && (
          <SecondaryMetric
            label="מימון בתקציבים לא פעילים"
            value={summary.inactiveRetainedFunding}
            note="נכלל בסכום שהוקצה לצורך התאמה מלאה למימון החודש"
            loading={loading}
            unavailable={unavailable}
          />
        )}
      </div>
    </GlassCard>}

  </>;
};

export default BudgetSummary;
