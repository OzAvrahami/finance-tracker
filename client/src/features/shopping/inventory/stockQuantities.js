import { quantityText } from '../../../../../shared/shoppingQuantities.mjs';

// Inventory accepts twelve whole digits, more than a Shopping list quantity.
function thousandths(value) {
  if (!/^\d{1,12}(?:\.\d{1,3})?$/.test(value)) return null;
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
}

export function preview(product, mode, quantity) {
  const amount = thousandths(quantity);
  if (amount === null) return null;
  if (mode === 'count') return quantityText(amount);
  const current = thousandths(product.quantity);
  if (mode !== 'add' || current === null || amount === 0n) return null;
  const total = current + amount;
  return total < 10n ** 15n ? quantityText(total) : null;
}

export function stepQuantity(quantity, delta) {
  const current = thousandths(quantity);
  if (current === null || ![1, -1].includes(delta)) return null;
  const total = current + BigInt(delta) * 1000n;
  return total >= 0n && total < 10n ** 15n ? quantityText(total) : null;
}

export function checkStockResult(data, { id, body, result }) {
  if (data?.id !== id || data.stock_unit !== body.stock_unit ||
      data.revision !== body.revision + 1 || data.quantity !== result) {
    throw new Error('Unconfirmed inventory change');
  }
}

const invalidQuantity = 'הכמות אינה תקינה. יש להזין מספר שאינו שלילי, עם עד 12 ספרות לפני הנקודה ועד שלוש אחריה.';

export function quantityProblem(product, mode, value) {
  if (value === '' || preview(product, mode, value) !== null) return '';
  const amount = thousandths(value);
  if (amount === null) return invalidQuantity;
  if (amount === 0n) return 'הכמות להוספה חייבת להיות גדולה מאפס.';
  return 'הוספה זו תחרוג מכמות המלאי המרבית.';
}

export function missingStockRoute(error) {
  const { status, data } = error.response ?? {};
  const code = data?.code ?? data?.error;
  return code === 'shopping_route_not_found' || (status === 404 && code !== 'shopping_product_missing') ||
    status === 405 || status === 501;
}

// An unsupported route (including 501) rejects this attempt, but cannot settle an earlier one.
export function keepStockRetry(error, retry) {
  const status = error.response?.status;
  if (missingStockRoute(error) || status === 401 || status === 403) return Boolean(retry);
  return !status || status === 408 || status >= 500;
}

export function stockChangeProblem(error, mode) {
  const { status, data } = error.response ?? {};
  const code = data?.code ?? data?.error;
  if (missingStockRoute(error)) {
    const action = mode === 'count' ? 'שמירת ספירה' : mode === 'add' ? 'הוספה למלאי' : 'שינוי מלאי ביחידה אחת';
    return 'גרסת השרת הנוכחית אינה תומכת ב' + action + '. יש לבדוק אם נדרש עדכון לשרת.';
  }
  if (status === 401 || status === 403) return 'אין הרשאה לעדכון המלאי. יש לבדוק את החשבון הפעיל.';
  if (code === 'shopping_product_missing') return 'המוצר אינו זמין במלאי. יש לבדוק את שיוך הקטגוריה.';
  if (code === 'inventory_count_required') return 'יש לרשום ספירה ראשונה לפני שינוי המלאי.';
  if (code === 'inventory_quantity_range') return 'השינוי יחרוג מטווח הכמויות המותר. יש לבדוק את הכמות.';
  if (code === 'shopping_input_invalid' || code === 'inventory_quantity_invalid' || status === 422 || (status === 400 && !code)) {
    return invalidQuantity;
  }
  if (code === 'shopping_key_conflict') return 'בקשה זו כבר שימשה לעדכון אחר. יש לבדוק את המלאי.';
  if (status === 409 || code === 'shopping_revision_stale') {
    return 'העדכון נדחה כי המלאי השתנה. יש לבדוק את הכמות ואת יחידת המלאי העדכניות לפני פעולה נוספת.';
  }
  if (mode === 'count') {
    if (!status || status === 408 || status >= 500) {
      return 'לא התקבל אישור לספירה. יש לבדוק את המלאי העדכני לפני ספירה נוספת.';
    }
    return 'שמירת הספירה נכשלה. יש לרענן את המלאי ולנסות שוב.';
  }
  if (status === 503 && code !== 'shopping_commit_unknown') {
    return 'שינוי המלאי אינו זמין כרגע. יש לנסות שוב מאוחר יותר.';
  }
  return null;
}
