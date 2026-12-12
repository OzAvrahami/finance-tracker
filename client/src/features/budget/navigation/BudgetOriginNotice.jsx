import { Link } from 'react-router-dom';
import { budgetDestination } from './budgetOrigin';
import { formatBudgetMonth } from '../presentation/budgetMonth';

import './BudgetOriginNotice.css';

function BudgetOriginNotice({ origin }) {
  if (!origin) return null;
  return (
    <nav className="budget-origin-notice" aria-label="הקשר התקציב" dir="rtl">
      <span>תנועות מחוץ לתקציב · {formatBudgetMonth(origin.month)}</span>
      <Link to={budgetDestination(origin)}>חזרה לתקציב</Link>
    </nav>
  );
}

export default BudgetOriginNotice;
