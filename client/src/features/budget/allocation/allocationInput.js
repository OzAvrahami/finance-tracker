import { compareMoney, moneyFromMinorUnits, moneyToMinorUnits } from '../../../utils/money';

const requestKey = () => globalThis.crypto.randomUUID();

const endpoint = (value) => {
  if (value === 'unallocated') return { kind: 'unallocated', categoryId: null };
  return { kind: 'category', categoryId: Number(value.replace('category:', '')) };
};

const apiError = (error, fallback) => error?.response?.data?.error || fallback;

const UNBUDGETED_ERROR_MESSAGES = {
  DEFICIT_RESOLUTION_PREVIEW_STALE: 'נתוני התקציב השתנו מאז הכנת ההצעה. בדקו את מקורות המימון וסקרו שוב.',
  DEFICIT_RESOLUTION_EXCEEDS_DEFICIT: 'המימון הנוסף גבוה מהחריגה הנוכחית. הקטינו את הסכום וסקרו שוב.',
  UNBUDGETED_RESOLUTION_SOURCE_INSUFFICIENT: 'אין מספיק כסף במקור המימון שנבחר. בחרו מקור נוסף או הקטינו את הסכום.',
  SAVINGS_INSUFFICIENT: 'אין מספיק כסף בחיסכון עבור הסכום שנבחר.',
  UNBUDGETED_RESOLUTION_LEG_TOTAL_MISMATCH: 'סכומי מקורות המימון אינם שווים לסכום ההקצאה.',
  UNBUDGETED_RESOLUTION_PREVIEW_STALE: 'נתוני התקציב השתנו מאז הכנת ההצעה. בדקו את הסכום ומקורות המימון ונסו שוב.',
  NO_UNBUDGETED_EXPENSE: 'לא נמצאה עוד הוצאה ללא תקציב בקטגוריה הזאת. רעננו את החודש.',
  UNBUDGETED_RESOLUTION_REQUIRES_FUNDING: 'כדי ליצור את התקציב יש לבחור סכום חיובי ומקורות מימון מתאימים.',
  UNBUDGETED_RESOLUTION_PENDING_OVERRIDE: 'קיימת התאמה חודשית שממתינה לאתחול. יש להשלים אותה לפני יצירת התקציב.',
  BUDGET_MONTH_ALREADY_CLOSED: 'החודש כבר נסגר ואי אפשר לשנות בו את ההקצאה.',
  BUDGET_ACTION_MONTH_FORBIDDEN: 'אי אפשר להקצות תקציב לחודש הזה.',
  CATEGORY_NOT_ACTIVE: 'הקטגוריה אינה פעילה ולכן אי אפשר להקצות לה תקציב.',
  INVALID_BUDGET_CATEGORY: 'הקטגוריה אינה זמינה להקצאת תקציב.',
};

const unbudgetedErrorMessage = (value, fallback = 'לא ניתן להקצות את התקציב. בדקו את הפרטים ונסו שוב.') => {
  const raw = String(value || '');
  const code = raw.match(/([A-Z][A-Z0-9_]+)/)?.[1];
  if (code && UNBUDGETED_ERROR_MESSAGES[code]) return UNBUDGETED_ERROR_MESSAGES[code];
  return /[\u0590-\u05ff]/.test(raw) ? raw : fallback;
};

const unbudgetedApiError = (error, fallback) => unbudgetedErrorMessage(
  error?.response?.data?.code || error?.response?.data?.error,
  fallback
);

const CANONICAL_POSITIVE_MONEY = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;

const isPositiveMoney = (value) => (
  typeof value === 'string' && CANONICAL_POSITIVE_MONEY.test(value) && compareMoney(value) > 0
);

const CANONICAL_NON_NEGATIVE_MONEY = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;

const isValidNonNegativeMoney = (value) => (
  typeof value === 'string' && CANONICAL_NON_NEGATIVE_MONEY.test(value)
);

const canonicalMoney = (value) => moneyFromMinorUnits(moneyToMinorUnits(value));

export { requestKey, unbudgetedErrorMessage, unbudgetedApiError, isPositiveMoney, isValidNonNegativeMoney, canonicalMoney, endpoint, apiError };
