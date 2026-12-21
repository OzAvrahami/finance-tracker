import { MoneyAmount } from '../../../components/ui/index';

// Keep whole shekel amounts compact. Inspect the decimal text without
// converting exact amounts to floating point or changing the supplied value.
const BudgetMoneyAmount = ({ value, maximumFractionDigits = 2, ...props }) => (
  <MoneyAmount {...props} value={value}
    data-wide={/^[-+]?\d{7}/.test(String(value)) || undefined}
    minimumFractionDigits={/\.\d*[1-9]/.test(String(value)) ? 2 : 0}
    maximumFractionDigits={maximumFractionDigits} />
);

export default BudgetMoneyAmount;
