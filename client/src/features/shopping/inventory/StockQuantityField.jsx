import { Minus, Plus } from 'lucide-react';
import { IconButton, TextField } from '../../../components/ui';
import { preview, quantityProblem, stepQuantity } from './stockQuantities';

// The draft moves in whole units. Typed decimals keep their own precision until save.
export default function StockQuantityField({
  product, mode, value, onValueChange, disabled, ...props
}) {
  function next(delta) {
    const quantity = stepQuantity(value === '' ? '0' : value, delta);
    return quantity !== null && preview(product, mode, quantity) !== null ? quantity : null;
  }
  function step(delta) {
    const quantity = next(delta);
    return (
      <IconButton type="button" size="touch" disabled={disabled || quantity === null}
        title={delta === 1 ? 'הגדלת הכמות ביחידה אחת' : 'הקטנת הכמות ביחידה אחת'}
        onClick={() => onValueChange(quantity)}>
        {delta === 1 ? <Plus size={18} aria-hidden="true" /> : <Minus size={18} aria-hidden="true" />}
      </IconButton>
    );
  }
  return (
    <TextField
      {...props}
      className="inventory-quantity-field"
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      required
      inputMode="decimal"
      dir="ltr"
      leading={step(1)}
      trailing={step(-1)}
      onKeyDown={event => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        const quantity = next(event.key === 'ArrowUp' ? 1 : -1);
        if (!disabled && quantity !== null) onValueChange(quantity);
      }}
      error={quantityProblem(product, mode, value)}
    />
  );
}
