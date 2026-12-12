import { absoluteMoney } from '../../../utils/money';
import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';
import { AlertTriangle, TrendingDown } from 'lucide-react';
import { GlassCard } from '../../../components/ui/index';

const InsightList = ({ rows, emptyText, tone, remaining }) => (
  rows.length === 0 ? (
    <p className="budget-insight-card__empty">{emptyText}</p>
  ) : (
    <ul className="budget-insight-list">
      {rows.map((row) => (
        <li key={row.id}>
          <span>{row.categories?.icon} {row.categories?.name}</span>
          <span className={`budget-insight-list__amount budget-insight-list__amount--${tone}`}>
            <BudgetMoneyAmount value={absoluteMoney(row.diff)} />
            {remaining && <span> נותר</span>}
          </span>
        </li>
      ))}
    </ul>
  )
);

const BudgetInsights = ({ insights }) => (
  <section className="budget-insights" aria-labelledby="budget-insights-title">
    <h2 id="budget-insights-title">תמונת מצב לפי קטגוריות</h2>
    <div className="budget-insights__grid">
      <GlassCard className="budget-insight-card budget-insight-card--negative" padding="16px">
        <h3><AlertTriangle size={17} aria-hidden="true" /> החריגות הגבוהות</h3>
        <InsightList
          rows={insights.overBudget}
          emptyText="אין קטגוריות בחריגה מהתקציב."
          tone="negative"
        />
      </GlassCard>
      <GlassCard className="budget-insight-card budget-insight-card--neutral" padding="16px">
        <h3><TrendingDown size={17} aria-hidden="true" /> קטגוריות בניצול נמוך</h3>
        <InsightList
          rows={insights.underUtilized}
          emptyText="לא נמצאו קטגוריות עם יתרה זמינה."
          tone="positive"
          remaining
        />
      </GlassCard>
    </div>
  </section>
);

export { BudgetInsights };
