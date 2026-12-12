import { MoneyAmount } from '../../../components/ui/index';

const BudgetMoneyAmount = (props) => (
  <MoneyAmount {...props} minimumFractionDigits={0} maximumFractionDigits={2} />
);

export default BudgetMoneyAmount;
