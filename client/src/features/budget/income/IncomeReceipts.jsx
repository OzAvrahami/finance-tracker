import { useEffect, useRef, useState } from 'react';
import { moneyFromMinorUnits } from '../../../utils/money';
import { Alert, Dialog, PrimaryButton, SecondaryButton, Select, TextField } from '../../../components/ui/index';
import { getIncomeReconciliation, previewIncomeDecision, recordIncomeDecision, retryIncomeReconciliation } from '../services/budgetApi';

const incomeReceiptLabels={awaiting:'ממתין לתקבול',partial:'הכנסה שהתקבלה חלקית',complete:'הכנסה שהתקבלה במלואה',
  overdue:'מועד הקבלה עבר',no_more:'לא צפוי תשלום נוסף',matched:'שויך למקור',unexpected:'הכנסה בלתי צפויה',
  corrected:'התקבול השתנה ונדרשת בדיקת שיוך',ambiguous:'נדרשת התאמת הכנסות',excluded:'הוחרג ממימון החודש',included:'נכלל במימון החודש'};

const processingStatus={
  awaiting_approval:'אפשר לסקור את התקבולים. יצירת מימון מחייבת אישור תחזית.',
  failed:'עיבוד ההתאמה נכשל. ניתן לנסות שוב.',
  pending:'התאמת ההכנסה ממתינה לעיבוד. הקצאה חדשה ממתינה להשלמת ההתאמה.',
  historical_review:'נדרשת סקירה היסטורית עקב שינוי בחודש שנסגר. המימון מעוכב עד להסדרה.',
  activation_required:'המימון המעודכן טרם פורסם. פרסום השינוי מעוכב עד להפעלה מאושרת.',
  reconciled:'ההתאמה אומתה.',
};

const actions={observation:[['acknowledge','אישור שאינה רלוונטית לתקציב החודש'],['revoke','ביטול האישור לחודש זה']],receipt:[['match','התאמת הכנסה למקור'],['include','הכללה במימון החודש'],['exclude','החרגה ממימון החודש']],
  line:[['complete','אישור קבלה מלאה'],['no_more','אישור שלא צפוי תשלום נוסף'],['more','עדכון הסכום שעדיין צפוי'],['reset','שחזור הצפי לפי התחזית']],
  advance:[['link','קיזוז מקדמה מתקבול'],['independent','אישור מקור מימון עצמאי']]};

function BudgetIncomeReceipts({month,onClose,target,onApplied}) {
  const [view,setView]=useState(null),[form,setForm]=useState(null),[preview,setPreview]=useState(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const locked=useRef(false);
  useEffect(()=>{let active=true;
    getIncomeReconciliation(month).then(r=>{if(active){setView(r.data);if(target?.kind)begin(target.kind,target.subject,r.data);}}).catch(()=>{if(active)setError('טעינת התאמות ההכנסה נכשלה. יש לרענן את הסקירה.');});
    return ()=>{active=false;};
  },[month,target]);
  async function run(fn) {
    if(locked.current)return;
    locked.current=true;setBusy(true);setError('');
    try {await fn();} catch(e){setError(e.response?.data?.error || 'התוצאה טרם אומתה. יש לבדוק את מצב הפעולה לפני ניסיון חוזר.');}
    finally {locked.current=false;setBusy(false);}
  }
  function begin(kind,subject,current=view) {setNotice('');setPreview(null);const acknowledged=kind==='observation' && current?.pending.find(o=>o.id===subject)?.acknowledged;setForm({kind,subject,action:acknowledged?'revoke':actions[kind][0][0],reason:'',line_id:'',receipt_id:'',remaining:'',amount:'',independent_source:''});}
  function field(key) {return {value:form[key],onChange:e=>{setPreview(null);setForm({...form,[key]:e.target.value});}};}
  async function refresh() {setView((await getIncomeReconciliation(month)).data);setPreview(null);}
  const payload={...form,fingerprint:view?.fingerprint};
  return <Dialog open title={'התאמת הכנסות · '+month} size="lg" onClose={onClose} closeDisabled={busy}>
    <section dir="rtl" aria-busy={busy} className="settings-dialog__form">
      {error && <Alert variant="error" urgent>{error}</Alert>}{notice && <p role="status">{notice}</p>}
      {!view && !error && <p role="status">טוען את נתוני התקבולים…</p>}
      <SecondaryButton disabled={busy} onClick={()=>run(refresh)}>רענון הסקירה</SecondaryButton>
      {view && <fieldset disabled={busy}><legend>{view.approved?'תחזית מאושרת':'סקירה לפני אישור תחזית'}</legend>
        <p>הכנסות שהתקבלו בפועל ונכללו · {view.actual} ₪</p><p>הכנסות שעדיין צפויות · {view.remaining} ₪</p>
        <p>מימון הכנסות מעודכן לפי הסקירה · {view.target} ₪</p><p>שארית מדויקת לחודש · {view.remainder} ₪</p>
        {view.original_approved && <p>תחזית מאושרת · {view.original_approved} ₪ · הפרש מהתחזית · {view.forecast_difference} ₪</p>}
        <p>מימון תקציבי רשום · {view.posted} ₪ · יתרה לא מוקצית לפי הרישום · {view.spendable} ₪</p>
        <p>פער מימון להסדרה · {view.outstanding} ₪</p>
        <p>הפרש מול רכיב ההכנסות הרשום · {view.delta} ₪</p>
        <p role="status">{view.closed?'החודש סגור. תיקון מחייב סקירה היסטורית.':processingStatus[view.status] || 'יש לרענן את סקירת ההכנסות.'}</p>
        {view.reconciliation_enabled===false && <p role="status">התאמת מימון אוטומטית אינה פעילה. עבודה ממתינה נשמרת, וניתן לסקור את התקבולים.</p>}
        <SecondaryButton disabled={view.closed || view.reconciliation_enabled===false} onClick={()=>run(async()=>{await retryIncomeReconciliation(month);await refresh();onApplied?.();})}>בדיקה ועיבוד מחדש</SecondaryButton>
        <h3>מקורות צפויים</h3>
        {view.sources.map(s=><p key={s.id}>{s.label} · {incomeReceiptLabels[s.status]} · התקבל {s.actual} ₪ · צפוי {s.remaining} ₪
          {!s.remaining_confirmed && ' · יתרת הצפי טרם אושרה'}
          <SecondaryButton disabled={view.closed} onClick={()=>begin('line',s.id)}>סקירת מקור {s.label}</SecondaryButton></p>)}
        <h3>סקירת תקבולים</h3>
        {view.receipts.map(r=><p key={r.id}>#{r.id} · {r.date} · {r.amount} ₪ · {incomeReceiptLabels[r.state]}
          <SecondaryButton disabled={view.closed} onClick={()=>begin('receipt',r.id)}>סקירת תקבול {r.id}</SecondaryButton></p>)}
        {view.corrections.map(c=><p key={c.generation}>תיקון או ביטול של תקבול #{c.before.id} · {c.before.date} · {c.before.amount} ₪ · {c.after ? c.after.date+' · '+c.after.amount+' ₪' : 'בוטל'}</p>)}
        {view.pending.map(o=><div key={o.id}><p>תצפית {o.id} · {o.date} · ממתינה לאישור תנועה</p>
          <p>מקור {o.source || 'לא זוהה'} · גרסת הראיה {o.revision || 'לא זמינה'}
            {o.amount_minor!=null && <> · {o.currency==='ILS' && /^-?\d+$/.test(o.amount_minor)
              ? <bdi>{moneyFromMinorUnits(BigInt(o.amount_minor))} ₪</bdi>
              : <><bdi>{o.amount_minor}</bdi> ביחידות המטבע הקטנות {o.currency}</>}</>}
            {o.reason==='refund_semantics_required' && ' · זיכוי הממתין לבדיקת סיווג כהחזר'}</p>
          <p>{o.status==='acknowledged'?'אושר שאינה רלוונטית לתקציב החודש.':o.status==='changed'?'הראיה השתנתה. האישור הקודם פג ונדרשת סקירה חדשה.':'נדרשת בדיקת הרלוונטיות לתקציב החודש.'}</p>
          {view.approved && !view.closed && <SecondaryButton onClick={()=>begin('observation',o.id)}>{o.acknowledged?'ביטול האישור לחודש זה':'אישור שאינה רלוונטית לתקציב החודש'}</SecondaryButton>}</div>)}
        {view.advances.map(a=><p key={a.entry}>מקדמה {a.entry} · מכוסה {a.covered} ₪ · ללא תמיכה {a.unsupported} ₪</p>)}
        {view.manual.map(m=><p key={m.id}>{m.label} · {m.amount} ₪ <SecondaryButton disabled={view.closed} onClick={()=>begin('advance',m.id)}>סקירת מקדמה {m.id}</SecondaryButton></p>)}
        {form && <fieldset><legend>סקירת שינוי · {form.subject}</legend>
          {form.kind==='observation' && <p>ההחלטה חלה רק על סגירת חודש {month}. התצפית תישאר ממתינה בקליטה; לא תיווצר תנועה או התאמת מימון.</p>}
          <Select label="פעולה" {...field('action')}>{actions[form.kind].filter(([key])=>form.kind!=='observation' || (key==='revoke')===Boolean(view.pending.find(o=>o.id===form.subject)?.acknowledged)).map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select>
          {form.action==='match' && <Select label="מקור צפוי" {...field('line_id')}><option value="">בחירה</option>{view.lines.map(l=><option key={l.id} value={l.id}>{l.label}</option>)}</Select>}
          {form.action==='independent' && <><TextField label="מקור המימון העצמאי המאומת" {...field('independent_source')}/><TextField label="הסכום שיש לו מימון עצמאי" inputMode="decimal" {...field('amount')}/></>}
          {form.action==='link' && <><Select label="מקור צפוי למקדמה" {...field('line_id')}><option value="">לפי התקבול שנבחר</option>{view.lines.map(l=><option key={l.id} value={l.id}>{l.label}</option>)}</Select><Select label="תקבול לקיזוז" {...field('receipt_id')}><option value="">בחירה</option>{view.receipts.filter(r=>['matched','included'].includes(r.state)).map(r=><option key={r.id} value={r.id}>{r.date} · #{r.id} · {r.amount} ₪</option>)}</Select><TextField label="סכום הקיזוז" inputMode="decimal" {...field('amount')}/></>}
          {form.action==='more' && <TextField label="סכום שעדיין צפוי" inputMode="decimal" {...field('remaining')}/>}
          <TextField label="סיבה והראיה להחלטה" required {...field('reason')}/>
          <SecondaryButton onClick={()=>run(async()=>setPreview((await previewIncomeDecision(month,payload)).data))}>סקירת השפעה</SecondaryButton>
          {preview && <><p>מימון לפי הסקירה · לפני {preview.current.target} ₪ · אחרי {preview.proposed.target} ₪</p>
            {preview.effect && <p>שינוי ברישום {preview.effect.principal} ₪ · כסף זמין לאחר השינוי {preview.effect.spendable} ₪ · פער להסדרה {preview.effect.outstanding} ₪</p>}
            {preview.can_record===false && <p role="status">החלטה זו משנה מימון ומחייבת התאמה פעילה.</p>}
            <PrimaryButton disabled={preview.can_record===false} onClick={()=>run(async()=>{await recordIncomeDecision(month,{...payload,impact_fingerprint:preview.impact_fingerprint,confirmed:true});await refresh();onApplied?.();setForm(null);setNotice('ההחלטה נרשמה. מצב העיבוד מוצג בסקירה.');})}>אישור ההחלטה</PrimaryButton></>}
        </fieldset>}
      </fieldset>}
    </section></Dialog>;
}

export { incomeReceiptLabels };

export default BudgetIncomeReceipts;
