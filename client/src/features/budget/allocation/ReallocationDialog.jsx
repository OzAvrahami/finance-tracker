import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { Alert, Dialog, NumberField, PrimaryButton, SecondaryButton, Select } from '../../../components/ui/index';
import { applyBudgetReallocation, getBudgetReallocationPreview } from '../services/budgetApi';
import { compareMoney } from '../../../utils/money';
import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';
import { requestKey, endpoint, apiError, isPositiveMoney } from './allocationInput';

const BudgetReallocationDialog = ({ open, month, rows, unallocated, onClose, onApplied }) => {
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [amount, setAmount] = useState('');
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setSource(''); setDestination(''); setAmount(''); setPreview(null); setError('');
    }
  }, [open]);

  const body = useMemo(() => {
    if (!source || !destination || !isPositiveMoney(amount)) return null;
    const from = endpoint(source);
    const to = endpoint(destination);
    return {
      source_kind: from.kind,
      source_category_id: from.categoryId,
      destination_kind: to.kind,
      destination_category_id: to.categoryId,
      amount,
    };
  }, [amount, destination, source]);

  const review = async () => {
    if (!body || loading) return;
    setLoading(true); setError(''); setPreview(null);
    try {
      const response = await getBudgetReallocationPreview(month, body);
      setPreview(response.data);
    } catch (requestError) {
      setError(apiError(requestError, 'לא ניתן להכין את סקירת העברת התקציב.'));
    } finally { setLoading(false); }
  };

  const apply = async () => {
    if (!body || !preview?.can_apply || applying) return;
    setApplying(true); setError('');
    try {
      await applyBudgetReallocation(month, {
        ...body, registration_nonce: requestKey(), preview_fingerprint: preview.fingerprint,
      });
      onApplied();
      onClose('applied');
    } catch (requestError) {
      setError(apiError(requestError, 'העברת התקציב נכשלה. הפרטים נשמרו ואפשר לסקור שוב.'));
    } finally { setApplying(false); }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="העברת תקציב"
      description="העברה מתוכננת בחודש הנוכחי בלבד, ללא שינוי בסכום המימון הכולל."
      closeDisabled={applying}
      className="budget-funding-dialog"
      footer={(
        <>
          <SecondaryButton type="button" disabled={applying} onClick={review} loading={loading} loadingText="בודק...">
            סקירת ההעברה
          </SecondaryButton>
          <PrimaryButton type="button" disabled={!preview?.can_apply} loading={applying} loadingText="מעביר..." onClick={apply}>
            <ArrowLeftRight size={16} aria-hidden="true" /> העברת התקציב
          </PrimaryButton>
        </>
      )}
    >
      <div className="budget-funding-dialog__fields">
        <Select id="budget-reallocation-source" label="מקור" value={source} onValueChange={(value) => { setSource(value); setPreview(null); }} placeholder="בחירת מקור">
          <option value="unallocated">טרם הוקצה — {unallocated}</option>
          {rows.filter((row) => compareMoney(row.sourceCapacity) > 0).map((row) => (
            <option key={row.id} value={`category:${row.category_id}`}>{row.categoryName} — {row.sourceCapacity}</option>
          ))}
        </Select>
        <Select id="budget-reallocation-destination" label="יעד" value={destination} onValueChange={(value) => { setDestination(value); setPreview(null); }} placeholder="בחירת יעד">
          <option value="unallocated">כסף שטרם הוקצה</option>
          {rows.map((row) => <option key={row.id} value={`category:${row.category_id}`}>{row.categoryName}</option>)}
        </Select>
        <NumberField id="budget-reallocation-amount" label="סכום להעברה" min="0.01" step="0.01" value={amount} onChange={(event) => { setAmount(event.target.value); setPreview(null); }} />
      </div>
      {preview && (
        <div className="budget-funding-preview" aria-label="סקירת העברת תקציב">
          <span>זמין במקור <BudgetMoneyAmount value={preview.source_capacity} /></span>
          <span>יעד לפני <BudgetMoneyAmount value={preview.destination_before} /></span>
          <span>יעד אחרי <BudgetMoneyAmount value={preview.destination_after} /></span>
          <span>טרם הוקצה אחרי <BudgetMoneyAmount value={preview.unallocated_after} /></span>
          {preview.obligation_settlement && <span>להסדרת פער המימון <BudgetMoneyAmount value={preview.obligation_settlement} /></span>}
          {!preview.can_apply && <Alert variant="error">{preview.reason}</Alert>}
        </div>
      )}
      {error && <Alert variant="error" urgent>{error}</Alert>}
    </Dialog>
  );
};

export { BudgetReallocationDialog };
