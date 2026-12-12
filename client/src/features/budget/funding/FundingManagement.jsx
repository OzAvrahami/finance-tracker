import Money from '../presentation/BudgetMoneyAmount';
import { SecondaryButton, Alert, Dialog, NumberField, PrimaryButton, TextField } from '../../../components/ui/index';
import { formatBudgetMonth } from '../presentation/budgetMonth';
import { useEffect, useRef, useState } from 'react';
import { applyBudgetFundingAdjustment, getBudgetFundingBreakdown, previewBudgetFundingAdjustment, reverseFundedBudgetOperation } from '../services/budgetApi';

const types = {
  legacy_import: 'מסגרת פתיחה היסטורית · מקור הכסף אינו ידוע',
  manual_available_funds: 'מימון ידני', manual_reduction: 'הפחתה ידנית', total_correction: 'תיקון המסגרת הכוללת',
  carryover_transfer: 'העברת יתרה בין חודשים', unused_disposition_transfer: 'החזרת יתרה בין חודשים',
  savings_transfer: 'העברה לחיסכון', savings_withdrawal: 'העברה מחיסכון',
  obligation_settlement: 'הסדרת פער מימון', source_reconciliation: 'התאמה למקור המימון',
};

const actions = { deduct: 'הפחתת כסף זמין', set_total: 'קביעת מסגרת תקציב כוללת' };

const Metric = ({ label, value, signed }) => <div><dt>{label}</dt><dd><Money value={value} signed={signed} /></dd></div>;

function Entry({ entry, evidence, onReverse, busy }) {
  return <li>
    <div className="funding-entry-heading"><strong>{entry.reverses_entry_id ? 'ביטול פעולה' : types[entry.source_kind] || 'תנועת מימון'}</strong>
      <Money value={entry.amount} signed /></div>
    <p>{entry.label}{entry.reason && entry.reason !== entry.label && ' · ' + entry.reason}</p>
    <small>תאריך תחולה <bdi>{entry.effective_date}</bdi> · נרשם <time dateTime={entry.recorded_at}>{new Date(entry.recorded_at).toLocaleString('he-IL')}</time></small>
    <p><small>פעולה <bdi>#{entry.operation_id}</bdi> · רישום <bdi>#{entry.id}</bdi>
      {(entry.parent_id || entry.origin_operation_id) && ' · פעולת מקור #' + (entry.parent_id || entry.origin_operation_id)}
      {entry.reverses_entry_id && ' · ביטול רישום #' + entry.reverses_entry_id}
      {entry.reverses_operation_id && ' · ביטול פעולה #' + entry.reverses_operation_id}
      {entry.reversed_by_entry_id && ' · בוטל ברישום #' + entry.reversed_by_entry_id}
      {entry.reversed_by_operation_id && ' · פעולת ביטול #' + entry.reversed_by_operation_id}
      {entry.links.map(link => <span key={link.id}> · העברה <bdi>#{link.id}</bdi> {link.source_month && formatBudgetMonth(link.source_month)}
        {link.destination_month && ' אל ' + formatBudgetMonth(link.destination_month)}
        {link.savings_event_id && ' · תנועת חיסכון #' + link.savings_event_id}</span>)}</small></p>
    {entry.reversal_supported && <SecondaryButton type="button" disabled={busy} onClick={() => onReverse(entry)}>סקירת ביטול פעולה #{entry.operation_id}</SecondaryButton>}
    {evidence?.legacy_replacement && <p>החלפת מסגרת היסטורית · רישומי מקור {evidence.legacy_replacement.entries.map(row=>row.id).join(', ')} · מימון שהוחלף <Money value={evidence.legacy_replacement.total}/> · רכיב הכנסה מאושר <Money value={evidence.source_target}/></p>}
    {evidence && <p>מסגרת לפני הפעולה <Money value={evidence.posted_before} /> · אחרי הפעולה <Money value={evidence.posted_after} /></p>}
  </li>;
}

function BudgetFundingManagement({ month, refreshVersion, onApplied, onAdd, allocationHeld }) {
  const [open, setOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [kind, setKind] = useState(null);
  const [original, setOriginal] = useState(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const submitLock = useRef(false);
  const launcher = useRef(null);
  const revision = useRef(0);
  useEffect(() => {
    if (!open) return;
    let current = true;
    active.current = true;
    revision.current++;
    setData(null);
    setPreview(null);
    setError('');
    getBudgetFundingBreakdown(month).then(response => {
      if (current) setData(response.data);
    }).catch(() => { if (current) setError('טעינת מסגרת התקציב נכשלה. אפשר לנסות שוב.'); });
    return () => { current = false; active.current = false; };
  }, [open, month, reload, refreshVersion]);

  function select(action, originalEntry = null) { setOriginal(originalEntry); setKind(action); setAmount(''); setReason(''); setPreview(null); setError(''); }
  function close() { if (!submitLock.current) { setOpen(false); select(null); } }
  async function submit(confirm) {
    if (submitLock.current || (confirm && !preview?.can_apply)) return;
    submitLock.current = true;
    const version = revision.current;
    setBusy(true);
    setError('');
    const input = { month, kind, reason, ...(original ? { operation_id:original.operation_id } : { amount }) };
    try {
      if (confirm) {
        if (original) await reverseFundedBudgetOperation(original.operation_id,{ reason, fingerprint:preview.fingerprint });
        else await applyBudgetFundingAdjustment({ ...input, fingerprint: preview.fingerprint });
        if (active.current) { select(null); onApplied(); setReload(x => x + 1); }
      } else {
        const result = await previewBudgetFundingAdjustment(input);
        if (active.current && revision.current === version) {
          setPreview(result.data);
          setData(result.data.breakdown);
        }
      }
    } catch (e) {
      if (active.current) {
        setPreview(null);
        setError(confirm ? (e.message || 'יש לבדוק את מצב הפעולה לפני שליחה נוספת.') :
          (e.response?.data?.error || 'טעינת הסקירה נכשלה. אפשר לנסות שוב.'));
      }
    } finally { submitLock.current = false; setBusy(false); }
  }
  const evidence = new Map(data?.obligation_events?.map(event => [event.operation_id, event]));
  return <>
    <SecondaryButton type="button" id="budget-funding-management" ref={launcher} onClick={() => setOpen(true)}>ניהול מסגרת התקציב</SecondaryButton>
    <Dialog open={open} onClose={close} returnFocusRef={launcher} closeDisabled={busy} size="lg"
      footer={kind && data && <PrimaryButton form="funding-adjustment" type="submit" disabled={busy || (!amount && !original) || !reason.trim() || (preview && !preview.can_apply)}>
        {busy ? 'בודק את הפעולה…' : preview ? 'אישור וביצוע ההתאמה' : 'הצגת סקירה'}
      </PrimaryButton>}
      title="ניהול מסגרת התקציב" description={formatBudgetMonth(month) + ' · מסגרת לתכנון התקציב. יתרת חשבון הבנק מוצגת בנפרד.'}>
      <div dir="rtl" className="budget-funding-management">
        {error && <Alert variant="error" urgent>{error}</Alert>}
        {!data && (error ? <SecondaryButton onClick={() => setReload(x => x + 1)}>טעינה מחדש</SecondaryButton> : <p role="status">טוען את רישומי המימון…</p>)}
        {data && <>
          <dl className="funding-metrics">
            <Metric label="מימון תקציבי רשום" value={data.posted} /><Metric label="מימון נתמך" value={data.supported} />
            <Metric label="סך ההקצאות" value={data.allocated} /><Metric label="מתוכן בקטגוריות לא פעילות" value={data.retained} />
            <Metric label="פער מימון להסדרה" value={data.outstanding} /><Metric label="כסף זמין להקצאה" value={allocationHeld ? '0.00' : data.spendable} />
          </dl>
          {allocationHeld && <p role="status">הקצאה נוספת ממתינה לאימות מצב החודש.</p>}
          {data.outstanding !== '0.00' && <Alert>יעד המימון החתום הוא <Money value={data.net} signed />. הפער הוא התאמה במסגרת התקציב. מימון נוסף ישמש תחילה להסדרתו.</Alert>}
          <div className="budget-add-panel__actions">
            <SecondaryButton disabled={busy} onClick={() => { close(); onAdd(); }}>הוספת כסף זמין</SecondaryButton>
            {Object.entries(actions).map(([key, label]) => <SecondaryButton key={key} disabled={busy} onClick={() => select(key)}>{label}</SecondaryButton>)}
          </div>
          {kind && <form id="funding-adjustment" onSubmit={e => { e.preventDefault(); submit(Boolean(preview)); }}>
            <h3>{original ? 'ביטול פעולת מימון #' + original.operation_id : actions[kind]}</h3>
            {original ? <p>{original.label} · <Money value={original.amount} signed /></p> : <NumberField step="0.01" min="0" id="funding-adjust-amount" label={kind === 'deduct' ? 'סכום להפחתה' : 'מסגרת כוללת מבוקשת'} value={amount}
              onChange={e => { setAmount(e.target.value); setPreview(null); }} disabled={busy} required />}
            <TextField id="funding-adjust-reason" label="סיבה להתאמה" value={reason}
              onChange={e => { setReason(e.target.value); setPreview(null); }} disabled={busy} required />
            {preview && <section aria-live="polite"><h4>סקירה לפני אישור</h4><dl className="funding-metrics">
              <Metric label="סכום השינוי" value={preview.delta} signed /><Metric label="מסגרת אחרי השינוי" value={preview.proposed} />
              <Metric label="מימון עצמאי" value={preview.independent} signed /><Metric label="מתוכו להסדרת הפער" value={preview.settlement} />
              <Metric label="סכום לא מוקצה כיום" value={preview.unallocated} /><Metric label="סכום לא מוקצה לאחר השינוי" value={preview.proposed_unallocated} />
              <Metric label="זמין להקצאה לאחר השינוי" value={preview.proposed_spendable} />
            </dl>{!preview.can_apply && <Alert variant="error">{preview.release_required !== '0.00' ?
              <>יש לשחרר תחילה <Money value={preview.release_required} /> מהקצאות קיימות. ניתן לשחרר רק סכומים שטרם נוצלו.</> :
              'לא ניתן לבצע את השינוי במצב החודש הנוכחי. יש לבדוק את המימון והיסטוריית הסגירה.'}
              {preview.support_required && preview.support_required !== '0.00' && <> גם לאחר שחרור כל ההקצאות יש להשלים מימון בסך <Money value={preview.support_required} />.</>}</Alert>}</section>}
          </form>}
          <h3>מקורות ותנועות מימון</h3>
          {data.entries.length ? <ul className="funding-entries">{data.entries.map(entry => <Entry key={entry.id} entry={entry} evidence={evidence.get(entry.operation_id)} busy={busy} onReverse={entry => select('reverse',entry)} />)}</ul> : <p>בחודש זה טרם נרשמו תנועות מימון.</p>}
          {data.obligation_events?.some(e => e.change !== '0.00' && e.change !== '0') && <details><summary>היסטוריית הסדרת פערים</summary>
            <ul>{data.obligation_events.map(event => <li key={event.operation_id}>פעולה #{event.operation_id} · שינוי בפער <Money value={event.change} signed /> · יעד חתום <Money value={event.signed_target} signed /></li>)}</ul>
          </details>}
        </>}
      </div>
    </Dialog>
  </>;
}

export default BudgetFundingManagement;
