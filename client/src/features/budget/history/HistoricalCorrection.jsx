import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';
import { useEffect, useState } from 'react';
import { Alert, Dialog, PrimaryButton, SecondaryButton, TextField } from '../../../components/ui/index';
import { getHistoricalClose, previewHistoricalIncome, correctHistoricalIncome, recloseHistoricalMonth } from '../services/budgetApi';
import BudgetSavingsAttribution from '../savings/SavingsAttribution';

const policies={carry_forward:'העברה לתקציב הקטגוריה',return_to_unallocated:'החזרה למימון הפנוי',savings:'רזרבת חיסכון',savings_account:'חשבון חיסכון'};

const money=value=>value==null?'טרם נקבע':<BudgetMoneyAmount value={value}/>;

function CorrectionReview({month,onClose,onRefresh}) {
  const [review,setReview]=useState(null),[reason,setReason]=useState(''),[choices,setChoices]=useState([]);
  const [impactedRows,setImpactedRows]=useState(null);
  const [advanceEvidence,setAdvanceEvidence]=useState({});
  const [impact,setImpact]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [confirmed,setConfirmed]=useState(false),[mode,setMode]=useState('close');
  useEffect(()=>{
    let current=true;
    getHistoricalClose(month).then(r=>{if(current)setReview(r.data);}).catch(e=>{if(current)setError(e.message);});
    return ()=>{current=false;};
  },[month]);
  function invalidate(){setImpact(null);setConfirmed(false);setNotice('');}
  function choose(key,kind,subject,value) {
    invalidate();
    const [action,...target]=value.split(':');
    const next=choices.filter(c=>c.month!==key || c.kind!==kind || c.subject!==subject);
    if(action) next.push({month:key,kind,subject,action,...(action==='match'?{line_id:target.join(':')}:{})});
    setChoices(next);
  }
  const input={source_month:month,reason,choices};
  async function act(task) {
    if(busy)return;
    setBusy(true);setError('');
    try {await task();} catch(e) {setConfirmed(false);setImpact(null);setError(e.response?.data?.error || e.message);}
    finally {setBusy(false);}
  }
  async function refresh() {
    invalidate();setImpactedRows(null);setReview(null);
    setReview((await getHistoricalClose(month)).data);
  }
  async function apply() {
    const body={...input,confirmed:true,preview_fingerprint:mode==='close'?review.fingerprint:impact.fingerprint};
    if(mode==='close') await recloseHistoricalMonth({source_month:month,reason,confirmed:true,preview_fingerprint:body.preview_fingerprint});
    else await correctHistoricalIncome(body);
    setConfirmed(false);setImpact(null);setImpactedRows(null);setChoices([]);setReason('');setReview(null);
    setNotice('התיקון נרשם בהיסטוריה.');await onRefresh?.();
    setReview((await getHistoricalClose(month)).data);
  }
  const rows=impactedRows || (review?[{month,projection:{receipts:review.receipts,sources:review.sources,pending:review.pending,advances:review.advances}}]:[]);
  return <Dialog open size="lg" title={'תיקון חודש סגור · '+month} onClose={()=>!busy && onClose()} closeDisabled={busy}>
    <div className="budget-historical-review budget-forecast-review" dir="rtl" aria-busy={busy}>
      {error && <Alert role="alert">{error}</Alert>}{notice && <p role="status">{notice}</p>}
      {!review && !error && <p role="status">הסקירה נטענת…</p>}
      <SecondaryButton disabled={busy} onClick={()=>act(refresh)}>רענון הסקירה</SecondaryButton>
      {review && <>
        {review.original_legs.some(l=>l.kind==='savings_transfer') && <BudgetSavingsAttribution month={month}
          legs={review.original_legs.filter(l=>l.kind==='savings_transfer')} onRefresh={onRefresh}/>}
        <h3>תצוגה מקדימה של השפעת התיקון</h3>
        <p>סגירה מקורית {review.original} · חודש יעד {review.destination}{review.reversal && ' · ביטול '+review.reversal}</p>
        {review.previous?.income && <details><summary>הכנסות בסגירה המקורית · {money(review.previous.income.supported)}</summary>
          <p>הכנסה בפועל {money(review.previous.income.actual)} · נכללה במימון {money(review.previous.income.included)} · הוחרגה {money(review.previous.income.excluded)}</p>
          <p>תחזית מקורית {money(review.previous.income.original_approved)} · תחזית בעת הסגירה {money(review.previous.income.approved)}</p>
          <p>סכום מדויק <bdi>{review.previous.income.exact}</bdi> ₪ · שארית חודשית <bdi>{review.previous.income.remainder}</bdi> ₪</p>
        </details>}
        {review.corrected_income && <p>הכנסה שנכללה לאחר הסקירה {money(review.corrected_income.included)} · הכנסה שהוחרגה {money(review.corrected_income.excluded)}
          {' · מימון הכנסה לפי העובדות העדכניות '}{money(review.corrected_income.supported)}</p>}
        {review.original_legs.map(l=>{
          const proposed=review.plan.categories.find(row=>String(row.category_id)===l.category);
          return <p key={l.item}>{proposed?.category.name || l.category} · {policies[l.kind==='savings_transfer'?'savings_account':l.policy]} {l.account?.name}
            {' · במקור '}{money(l.original)}{' · יתרה לפי התנועות המעודכנות '}{money(proposed?.eligible_unused)}</p>;
        })}
        {review.reversal_impact && <details><summary>השפעת ביטול הסגירה המקורית</summary>
          {review.reversal_impact.supported ? <>
            {review.reversal_impact.items.map((l,i)=><p key={i}>{review.plan.categories.find(c=>String(c.category_id)===l.category)?.category.name || l.category}
              {' · החזרה למקור '}{money(l.restore)}{' · יתרה צפויה לאחר הביטול '}{money(l.corrected_unused)}</p>)}
            <p>לביטול מפורש יש לפתוח את פעולת הסגירה בהיסטוריית התקציב. לאחר הביטול יש לרענן את סקירת התיקון.</p>
          </>:<p>{review.reversal_impact.reason}</p>}
        </details>}
        <details><summary>חודשים מושפעים והיסטוריית תיקונים</summary>
          {review.months.map(m=><section key={m.month}>
            <h4>{m.month}{m.history.length>0 && ' · קיימת סגירה מתועדת'}</h4>
            <p>מסגרת רשומה {money(m.funding.posted)} · מימון נתמך {money(m.funding.supported)} · הקצאות {money(m.funding.allocated)}
              {' · פער מימון להסדרה '}{money(m.funding.outstanding)}</p>
            {(m.categories || []).map(c=><p key={c.category_id}>{c.name} · הקצאה {money(c.allocated)} · תכנון חודשי {money(c.plan)} · הוצאה בפועל {money(c.spent)}</p>)}
            {m.funding.entries.length>0 && <details><summary>רישומי המימון בחודש {m.month}</summary>
              {m.funding.entries.map(e=><p key={e.id}>{e.label || 'רישום מימון'} · {money(e.amount)} · פעולה <bdi>#{e.operation_id}</bdi>
                {e.reason && e.reason!==e.label && ' · '+e.reason}</p>)}
            </details>}
          </section>)}
          {(review.approved_forecasts || []).map(f=><p key={f.revision}>תחזית מאושרת · גרסה {f.revision} · {money(f.snapshot.total)} · {new Date(f.at).toLocaleDateString('he-IL')}</p>)}
          {[...review.history,...review.income_history].map((h,i)=><p key={h.command || i}>{h.reason}{h.at && ' · '+new Date(h.at).toLocaleString('he-IL')}</p>)}
        </details>
        <label>פעולת תיקון <select value={mode} disabled={busy} onChange={e=>{setMode(e.target.value);invalidate();}}>
          <option value="close">סקירה וסגירה חוזרת</option><option value="income">תנועות שהתקבלו לאחר סגירת החודש</option>
        </select></label>
        <TextField label="סיבה לתיקון ההיסטורי" required maxLength={1000} value={reason} disabled={busy} onChange={e=>{setReason(e.target.value);invalidate();}}/>
        {mode==='income' && <>
          {rows.map(r=><section key={r.month}><h4>סקירת תקבולים · {r.month}</h4>
            {r.projection.receipts.filter(p=>p.classification==='income').map(p=>{
              const c=choices.find(c=>c.month===r.month && c.subject===p.id && c.kind==='receipt');
              return <label key={p.id}>{p.description || 'תקבול '+p.id} · {money(p.amount)} <select disabled={busy}
                value={c?.action==='match'?'match:'+c.line_id:c?.action || ''} onChange={e=>choose(r.month,'receipt',p.id,e.target.value)}>
                <option value="">שמירת ההחלטה הקיימת</option><option value="include">הכללה במימון</option><option value="exclude">החרגה ממימון החודש</option>
                {r.projection.sources.map(s=><option key={s.id} value={'match:'+s.id}>שיוך ל{s.label}</option>)}
              </select></label>;
            })}
            {r.projection.sources.map(s=><label key={s.id}>{s.label} · נותר צפוי {money(s.remaining)} <select disabled={busy}
              value={choices.find(c=>c.kind==='line' && c.month===r.month && c.subject===s.id)?.action || ''}
              onChange={e=>choose(r.month,'line',s.id,e.target.value)}>
              <option value="">שמירת מצב המקור</option><option value="complete">התקבל במלואו</option><option value="no_more">לא צפוי תשלום נוסף</option>
            </select></label>)}
            {r.projection.pending.map(o=><label key={'pending'+o.id}>תצפית קליטה {o.id} · {o.date} <select disabled={busy}
              value={choices.find(c=>c.kind==='observation' && c.month===r.month && c.subject===o.id)?.action || ''}
              onChange={e=>choose(r.month,'observation',o.id,e.target.value)}>
              <option value="">שמירת מצב הקליטה והסקירה</option>
              {o.acknowledged?<option value="revoke">ביטול האישור לתקציב החודש</option>:<option value="acknowledge">אישור שאינה רלוונטית לתקציב החודש</option>}
            </select></label>)}
            {r.projection.advances.filter(a=>a.unsupported!=='0.00').map(a=>{
              const key=r.month+'/'+a.entry,fields=advanceEvidence[key] || {};
              function update(name,value) {
                invalidate();setChoices(choices.filter(c=>!(c.month===r.month && c.kind==='advance' && c.subject===a.entry)));
                setAdvanceEvidence({...advanceEvidence,[key]:{...fields,[name]:value}});
              }
              return <fieldset key={key}><legend>סקירת מקדמה {a.entry} · ללא כיסוי {money(a.unsupported)}</legend>
                <TextField label="מקור מימון עצמאי מאומת" disabled={busy} value={fields.source || ''} onChange={e=>update('source',e.target.value)}/>
                <TextField label="סכום מגובה במקור העצמאי" disabled={busy} inputMode="decimal" value={fields.amount || ''} onChange={e=>update('amount',e.target.value)}/>
                <SecondaryButton disabled={busy || !fields.source?.trim() || !fields.amount} onClick={()=>{
                  invalidate();setChoices([...choices.filter(c=>!(c.month===r.month && c.kind==='advance' && c.subject===a.entry)),
                    {month:r.month,kind:'advance',subject:a.entry,action:'independent',amount:fields.amount,independent_source:fields.source.trim()}]);
                }}>הוספה לסקירת השפעת התיקון</SecondaryButton></fieldset>;
            })}
          </section>)}
          <SecondaryButton disabled={busy || !reason.trim()} onClick={()=>act(async()=>{setConfirmed(false);const next=(await previewHistoricalIncome(input)).data;setImpact(next);setImpactedRows(next.months);})}>בדיקת השפעת התיקון</SecondaryButton>
          {impact?.months.map(m=><p key={m.month}>{m.month} · שינוי במימון הכנסה {money(m.projection.delta)} · פער מימון קודם {money(m.before.outstanding)}
            {m.effect && <> · מימון רשום לאחר התיקון {money(m.effect.after)} · שינוי בפער {money(m.effect.obligation_change)}</>}</p>)}
        </>}
        {(mode==='close'?review.blockers.map(b=>(b.name?b.name+' · ':'')+b.explanation):impact?.blockers || []).map((message,i)=><p key={i}>{message}</p>)}
        {(mode==='close'?review.can_apply:impact?.can_apply) && <>
          <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> בדקתי את הסכומים, היעדים והחודשים המושפעים</label>
          <PrimaryButton disabled={!confirmed || !reason.trim() || busy} onClick={()=>act(apply)}>{mode==='close'?'אישור וסגירה חוזרת':'אישור התיקון'}</PrimaryButton>
        </>}
      </>}
    </div>
  </Dialog>;
}

function BudgetHistoricalCorrection({month,onRefresh}) {
  const [open,setOpen]=useState(false);
  return <><SecondaryButton onClick={()=>setOpen(true)}>תיקון חודש סגור</SecondaryButton>
    {open && <CorrectionReview month={month} onClose={()=>setOpen(false)} onRefresh={onRefresh}/>}</>;
}

export default BudgetHistoricalCorrection;
