import { useEffect, useRef, useState } from 'react';
import { Alert, Dialog, PrimaryButton, SecondaryButton, Select, TextField } from '../../../components/ui/index';
import { approveBudgetForecast, getBudgetForecast, getBudgetForecastHistory, previewBudgetForecast, saveBudgetForecastDraft } from '../services/budgetApi';

const coverage = { verified:'כיסוי מלא ומאומת',attested:'כיסוי מלא באישור הבעלים',unknown:'כיסוי לא ידוע',incomplete:'כיסוי חלקי' };

const reasons = { included:'נכללה',category_excluded:'קטגוריה מחוץ לחישוב',excluded_receipt:'החרגה אישית',outside:'מחוץ להכנסה הזכאית',unresolved:'נדרש בירור' };

function Calculation({data}) {
  return <section><h3>הכנסות בשלושת החודשים הקודמים</h3>
    <p>הצעה אוטומטית לחודש {data.month} · {data.suggested_total ?? 'אין ממוצע מאומת'} {data.reliable && '₪'}</p>
    <h4>כיסוי נתונים היסטורי</h4>
    {data.months.map(m=><details key={m.month}><summary>{m.month} · {m.completed ? coverage[m.status] : 'החודש טרם הסתיים'} · {m.eligible_total_exact} ₪</summary>
      <p>{m.evidence} · {m.eligible_count} תנועות זכאיות · {m.approved_count} תנועות רשומות בתוקף · {m.posted_count} רשומות שנבדקו
        {m.zero_income===true && ' · אפס הכנסה מאומת בכיסוי מלא'}</p>
      <ul>{m.categories.map(c=><li key={c.id}>{c.name} · {c.included ? 'כלולה' : 'מחוץ לחישוב'}</li>)}</ul>
      <ul>{m.receipts.map(r=><li key={r.id}>{r.date} · #{r.id} · {r.amount} ₪ · {reasons[r.reason]} {r.exclusion_reason}
        {' · '}{data.sources.find(s=>s.id===r.source)?.name || 'ללא שיוך למקור'} {r.needs_review && '· השיוך דורש בדיקה'}</li>)}</ul>
    </details>)}
    <h4>ממוצעים לפי קטגוריה ומקור</h4>
    <ul>{Object.entries(data.category_averages).map(([id,amount])=><li key={id}>
      {data.months[2].categories.find(c=>c.id===id)?.name || id} · {amount ?? 'חסר כיסוי'} ₪</li>)}</ul>
    <ul>{Object.entries(data.source_averages).map(([id,amount])=><li key={id}>
      {data.sources.find(s=>s.id===id)?.name || 'הכנסה ללא שיוך למקור'} · {amount ?? 'חסר כיסוי'} ₪</li>)}</ul>
    {data.lines.filter(l=>!l.available).map(l=><p key={l.id}>{l.label} · המקור אינו צפוי בחודש הנבחר</p>)}
  </section>;
}

function ForecastReview({month,onClose,onApplied}) {
  const [data,setData]=useState(null),[lines,setLines]=useState([]),[note,setNote]=useState('');
  const [imports,setImports]=useState([]),[replacementReason,setReplacementReason]=useState('');
  const [confirmed,setConfirmed]=useState(false),[manual,setManual]=useState(false);
  const [preview,setPreview]=useState(null),[history,setHistory]=useState(null),[dirty,setDirty]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const lock=useRef(false),mounted=useRef(true);
  function load(review,reset) {
    setData(review);setPreview(null);setManual(false);setImports([]);setReplacementReason('');
    if(reset) {setLines(review.lines);setNote(review.note);setConfirmed(review.coverage_confirmed);setDirty(false);}
  }
  useEffect(()=>{
    let active=true;
    mounted.current=true;
    getBudgetForecast(month).then(r=>{if(active) load(r.data,true);}).catch(e=>{if(active) setError(e.response?.data?.error || 'טעינת התחזית נכשלה.');});
    return ()=>{active=false;mounted.current=false;};
  },[month]);
  async function action(fn) {
    if(lock.current) return;
    lock.current=true;setBusy(true);setError('');setNotice('');
    try {await fn();} catch(e){setError(e.response?.data?.error || 'התוצאה טרם אומתה. יש לטעון את הסקירה מחדש.');}
    finally {lock.current=false;if(mounted.current) setBusy(false);}
  }
  function change(next) {setLines(next);setDirty(true);setPreview(null);}
  function edit(id,patch) {change(lines.map(line=>line.id===id ? {...line,...patch}:line));}
  async function save() {
    await saveBudgetForecastDraft(month,{fingerprint:data.fingerprint,lines,note,coverage_confirmed:confirmed});
    load((await getBudgetForecast(month)).data,true);setHistory(null);setNotice('הטיוטה נשמרה.');
  }
  const input={fingerprint:data?.fingerprint,independent_reviewed:manual,
    ...(imports.length && {legacy_replacement:{entries:imports,reason:replacementReason}})};
  return <Dialog open title={'תחזית הכנסות · '+month} size="lg" onClose={()=>!busy && onClose()} closeDisabled={busy}>
    <section dir="rtl" className="settings-dialog__form budget-forecast-review" aria-busy={busy}>
      {busy && <p role="status">בודק את הסקירה העדכנית…</p>}
      {error && <Alert variant="error" urgent>{error}</Alert>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">טוען תחזית…</p>}
      <SecondaryButton disabled={busy} onClick={()=>action(async()=>{load((await getBudgetForecast(month)).data,!dirty);setNotice(dirty?'הסקירה עודכנה. העריכות נשמרו בטופס ויש להשוות לפני שמירה.':'הסקירה עודכנה.');})}>רענון והשוואה</SecondaryButton>
      {data && <fieldset disabled={busy}><legend>{data.last_state==='approved'?'תחזית מאושרת':data.last_state==='draft'?'טיוטת תחזית':'הצעה אוטומטית'}</legend>
        <details><summary>פרטי חישוב התחזית</summary><Calculation data={data.calculation}/></details>
        {data.revision!=='0' && <details><summary>ההצעה המקורית שנשמרה</summary><Calculation data={data.origin}/></details>}
        <p>סכום התחזית בסקירה האחרונה {data.draft_total} ₪{data.previous_approval && ' · אישור קודם '+data.previous_approval.total+' ₪'}</p>
        {dirty && <details><summary>השוואה לשורות השמורות לפני אישור העריכות</summary>
          <ul>{data.lines.map(l=><li key={l.id}>{l.label} · {l.amount} ₪</li>)}</ul><p>{data.note}</p></details>}
        <p>תחזית היא הכנסה צפויה. תקבולים בפועל ויתרות בחשבונות מוצגים בנפרד.</p>
        <p>מימון תקציבי רשום {data.funding.posted} ₪ · כסף זמין להקצאה {data.funding.spendable} ₪</p>
        <details><summary>תקבולים שנרשמו בפועל ({data.actual.length}) ומקורות מימון קיימים</summary>
          <ul>{data.actual.map(r=><li key={r.id}>{r.date} · #{r.id} · {r.amount} ₪</li>)}</ul>
          <ul>{data.funding.entries.map(r=><li key={r.id}>{r.label} · {r.amount} ₪</li>)}</ul>
        </details>
        <h3>מקורות הכנסה והתאמות ידניות</h3>
        {lines.map((line,index)=><fieldset key={line.id}><legend>{line.label || 'הכנסה צפויה'} · {index+1}</legend>
          <TextField label="שם ההכנסה" value={line.label} onChange={e=>edit(line.id,{label:e.target.value})}/>
          <TextField label="סכום צפוי בשקלים" inputMode="decimal" value={line.amount} onChange={e=>edit(line.id,{amount:e.target.value})}/>
          <Select label="קטגוריית הכנסה" value={line.category || ''} onChange={e=>edit(line.id,{category:e.target.value || null,source:null})}>
            <option value="">ללא קטגוריה</option>{data.calculation.months[2].categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select label="מקור הכנסה" value={line.source || ''} onChange={e=>{const s=data.calculation.sources.find(s=>s.id===e.target.value);
            edit(line.id,{source:s?.id || null,category:s?.category || line.category});}}>
            <option value="">ללא שיוך למקור</option>{data.calculation.sources.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</Select>
          <Select label="סוג התחזית" value={line.kind} onChange={e=>edit(line.id,{kind:e.target.value})}>
            <option value="suggested">מההצעה ההיסטורית</option><option value="manual">התאמה ידנית</option><option value="once">חד־פעמית</option><option value="temporary">זמנית</option></Select>
          {line.dates.map((date,i)=><div key={i}><TextField type="date" label={'מועד קבלה '+(i+1)} value={date} onChange={e=>edit(line.id,{dates:line.dates.map((d,j)=>i===j?e.target.value:d)})}/>
            <SecondaryButton onClick={()=>edit(line.id,{dates:line.dates.filter((_,j)=>j!==i)})}>הסרת מועד {i+1}</SecondaryButton></div>)}
          <SecondaryButton onClick={()=>edit(line.id,{dates:[...line.dates,'']})}>הוספת מועד קבלה</SecondaryButton>
          <SecondaryButton onClick={()=>change(lines.filter(r=>r.id!==line.id))}>הסרת שורה {index+1}</SecondaryButton>
        </fieldset>)}
        <SecondaryButton onClick={()=>change([...lines,{id:crypto.randomUUID(),source:null,category:null,kind:'once',label:'',amount:'',dates:[]}])}>הוספת הכנסה צפויה · הכנסות חד־פעמיות</SecondaryButton>
        <TextField label="הערות והתאמות ידניות" value={note} onChange={e=>{setNote(e.target.value);setDirty(true);setPreview(null);}}/>
        {(!data.calculation.reliable || !data.origin.reliable) && <label><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setDirty(true);setPreview(null);}}/> בדקתי את מגבלות הכיסוי ואת ההערכה הידנית</label>}
        <PrimaryButton onClick={()=>action(save)}>שמירת טיוטה</PrimaryButton>
        <SecondaryButton onClick={()=>action(async()=>{setHistory((await getBudgetForecastHistory(month)).data);})}>היסטוריית תחזיות</SecondaryButton>
        {history && <><ul>{history.map(r=><li key={r.revision}><details><summary>{r.state==='approved'?'אישור':'טיוטה'} · גרסה {r.revision} · {r.snapshot.total} ₪</summary>
          <p>{r.recorded_at} · {r.actor_id} · {r.snapshot.note}</p><ul>{r.snapshot.lines.map(l=><li key={l.id}>{l.label} · {l.amount} ₪ · {l.dates.join(', ')}</li>)}</ul>
        </details></li>)}</ul>{history.length>0 && history.length%10===0 && <SecondaryButton onClick={()=>action(async()=>{const next=(await getBudgetForecastHistory(month,history.at(-1).revision)).data;setHistory([...history,...next]);if(!next.length)setNotice('הוצגו כל הגרסאות.');})}>גרסאות קודמות</SecondaryButton>}</>}
        {data.legacy_sources?.length>0 && <fieldset><legend>תיקון מימון היסטורי</legend>
          <h4>סקירת מקור המימון</h4><p>מקור הכסף של היבוא ההיסטורי אינו ידוע. יש לבחור רק את רישומי המימון שהתחזית מחליפה.</p>
          {data.legacy_sources.map(row=><label key={row.id}><input type="checkbox" disabled={!row.verified || row.replaced}
            checked={imports.includes(row.id)} onChange={e=>{setImports(e.target.checked?[...imports,row.id]:imports.filter(id=>id!==row.id));setPreview(null);}}/>
            רישום {row.id} · פעולה {row.operation_id} · {row.amount} ₪ · {row.label}
            {row.replaced?' · הוחלף באישור קודם':!row.verified?' · נדרש אימות בעלות על פעולת המקור':''}</label>)}
          {imports.length>0 && <TextField label="סיבה להחלפת המימון ההיסטורי" required value={replacementReason}
            onChange={e=>{setReplacementReason(e.target.value);setPreview(null);}}/>}
          {data.baseline_replacements?.map(r=><p key={r.command_key}>תיקון מאושר · גרסת תחזית {r.revision} · {r.replacement.total} ₪ · {r.replacement.reason}</p>)}
        </fieldset>}
        <label><input type="checkbox" checked={manual} onChange={e=>{setManual(e.target.checked);setPreview(null);}}/> בדקתי את המימון הידני ושייכתי כל מקדמה להכנסה הצפויה. יתרת המימון הידני עצמאית.</label>
        <SecondaryButton disabled={dirty} onClick={()=>action(async()=>setPreview((await previewBudgetForecast(month,input)).data))}>
          {data.previous_approval?'עדכון תחזית מאושרת':'אישור התחזית'} · סקירת השפעה</SecondaryButton>
        {preview && <section aria-label="השפעת האישור"><p>תחזית {preview.total} ₪ · מימון רשום {data.funding.posted} ₪</p>
          <p>מימון היסטורי {preview.baseline.legacy} ₪ · תנועות מימון ידני {preview.baseline.manual} ₪ · העברה נכנסת {preview.baseline.carryover} ₪ · יתרות שהוחזרו {preview.baseline.returned} ₪</p>
          <p>הקצאות {preview.baseline.allocated} ₪ · פער מימון להסדרה {preview.baseline.outstanding} ₪ · מימון נתמך {preview.baseline.supported} ₪</p>
          {preview.replacement && <section aria-label="תצוגה מקדימה של השפעת התיקון"><h4>החלפת מימון היסטורי בתחזית מאושרת</h4>
            <p>מסגרת מוחלפת {preview.replacement.total} ₪ · רכיב הכנסות מוצע {preview.effect?.source_target} ₪</p>
            {preview.replacementImpact && <dl>
              {Object.entries({'שינוי נדרש ביעד המימון':preview.effect.independent,'שינוי שהמסגרת מאפשרת לרשום':preview.replacementImpact.posted_delta,
                'מימון תקציבי רשום לאחר התיקון':preview.effect.after,'מימון נתמך לאחר התיקון':preview.replacementImpact.supported,
                'פער מימון להסדרה':preview.effect.outstanding,'כסף זמין להקצאה':preview.effect.spendable}).map(([label,amount])=>
                  <div key={label}><dt>{label}</dt><dd><bdi>{amount}</bdi> ₪</dd></div>)}</dl>}
            <p>{preview.replacement.reason}</p></section>}
          {preview.effect && !preview.replacement && !preview.blockers.length && <p>הפרש רכיב התחזית {preview.effect.independent} ₪ · מימון מוצע {preview.effect.after} ₪ · זמין להקצאה {preview.effect.spendable} ₪</p>}
          <ul>{preview.blockers.map(text=><li key={text}>{text}</li>)}</ul>
          {!preview.can_publish && <p role="status">{preview.publication_enabled===false
            ? 'פרסום המימון אינו זמין כעת. הטיוטה נשמרת ואינה משנה את המימון.'
            : preview.activation_message}</p>}
          <PrimaryButton disabled={!preview.can_publish || preview.blockers.length>0} onClick={()=>action(async()=>{await approveBudgetForecast(month,{...input,receipt_fingerprint:preview.receipt_fingerprint,confirmed:true});onApplied?.();load((await getBudgetForecast(month)).data,true);})}>אישור מפורש ופרסום המימון</PrimaryButton>
        </section>}
      </fieldset>}
    </section>
  </Dialog>;
}

function BudgetForecast({month,onReceipts,onApplied}) {
  const [open,setOpen]=useState(false);
  return <><SecondaryButton onClick={()=>setOpen(true)}>תחזית הכנסות</SecondaryButton>
    <SecondaryButton onClick={onReceipts}>התאמת הכנסות</SecondaryButton>
    {open && <ForecastReview key={month} month={month} onApplied={onApplied} onClose={()=>{setOpen(false);onApplied?.();}}/>}</>;
}

export default BudgetForecast;
