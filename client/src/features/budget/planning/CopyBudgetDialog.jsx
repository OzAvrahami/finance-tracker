import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { Alert, Dialog, PrimaryButton, SecondaryButton, TextField } from '../../../components/ui/index';
import { formatBudgetMonth } from '../presentation/budgetMonth';

const CopyBudgetDialog = ({ open, sourceMonth, onClose, onCopy }) => {
  const [targetMonth, setTargetMonth] = useState('');
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTargetMonth('');
      setError('');
    }
  }, [open]);

  const handleCopy = async () => {
    if (!targetMonth || copying) return;
    setCopying(true);
    setError('');
    try {
      await onCopy(targetMonth);
      onClose('copied');
    } catch (copyError) {
      const detail = copyError?.response?.data?.error;
      setError(detail || 'העתקת התקציב נכשלה. ודאו שבחודש היעד יש מספיק כסף זמין שטרם הוקצה.');
    } finally {
      setCopying(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="העתקת התקציב לחודש אחר"
      description={`יעדי הקטגוריות של ${formatBudgetMonth(sourceMonth)} יועתקו לחודש שייבחר.`}
      size="sm"
      className="budget-copy-dialog"
      closeDisabled={copying}
      footer={(
        <>
          <SecondaryButton type="button" disabled={copying} onClick={() => onClose('cancelled')}>
            ביטול
          </SecondaryButton>
          <PrimaryButton
            type="button"
            loading={copying}
            loadingText="מעתיק..."
            disabled={!targetMonth}
            onClick={handleCopy}
          >
            <Copy size={16} aria-hidden="true" />
            העתקת התקציב
          </PrimaryButton>
        </>
      )}
    >
      <div className="budget-copy-dialog__source">
        <span>חודש מקור</span>
        <strong>{formatBudgetMonth(sourceMonth)}</strong>
      </div>
      <TextField
        id="budget-copy-target"
        type="month"
        label="חודש יעד"
        value={targetMonth}
        onChange={(event) => setTargetMonth(event.target.value)}
        technicalLtr
        required
        disabled={copying}
      />
      <p className="budget-copy-dialog__note">ההעתקה משתמשת רק בכסף זמין שכבר אושר בחודש היעד. תנועות והוצאות בפועל אינן מועתקות.</p>
      {error && <Alert variant="error" urgent>{error}</Alert>}
    </Dialog>
  );
};

export { CopyBudgetDialog };
