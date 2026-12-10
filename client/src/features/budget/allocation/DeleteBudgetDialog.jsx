import { ConfirmDialog } from '../../../components/ui/index';

const DeleteBudgetDialog = ({ budget, onClose, onConfirm }) => (
  <ConfirmDialog
    open={Boolean(budget)}
    onClose={onClose}
    onConfirm={() => onConfirm(budget)}
    title="הסרת תקציב הקטגוריה"
    message={(
      <>
        להסיר את התקציב הפעיל עבור <strong>{budget?.categoryName}</strong>? הכסף הממומן שעדיין לא נוצל יחזור לסכום שטרם הוקצה. היסטוריית התקציב וההוצאות נשמרות.
      </>
    )}
    confirmLabel="הסרת התקציב"
    cancelLabel="ביטול"
    variant="destructive"
    errorMessage="הסרת התקציב נכשלה. התקציב נשאר פעיל ואפשר לנסות שוב."
  />
);

export { DeleteBudgetDialog };
