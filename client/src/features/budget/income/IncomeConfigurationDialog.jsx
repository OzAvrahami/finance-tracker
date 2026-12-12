import { useEffect, useRef, useState } from 'react';
import { Alert, SecondaryButton, Dialog, PrimaryButton, Select, TextField } from '../../../components/ui/index';
import { getBudgetIncomeHistory, getBudgetIncomeConfiguration, saveBudgetIncomeConfiguration } from '../services/budgetApi';

const patterns = { regular:'סדיר', temporary:'זמני', irregular:'לא סדיר', once:'חד־פעמי' };

const coverageLabels = { unknown:'הכיסוי לא ידוע', incomplete:'כיסוי חלקי', attested:'כיסוי מלא באישור הבעלים', verified:'כיסוי מלא עם ראיה מאומתת' };

const blank = { name:'', category:'', active:true, start:'', end:'', expected:'', additional_dates:[], pattern:'', schedule:'', evidence:'' };

function History({kind,subject}) {
  const [rows,setRows]=useState([]);
  const [more,setMore]=useState(true);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const live=useRef(true);
  useEffect(()=>{live.current=true;return ()=>{live.current=false;};},[]);
  async function read() {
    setLoading(true);setError('');
    try {
      const {data}=await getBudgetIncomeHistory(kind,subject,rows.at(-1)?.revision);
      if(live.current) {setRows(previous=>[...previous,...data]);setMore(data.length===25);}
    } catch(e) {if(live.current) setError(e.response?.data?.error || 'טעינת ההיסטוריה נכשלה.');}
    finally {if(live.current) setLoading(false);}
  }
  return <div>{rows.length>0 && <ol>{rows.map(row=><li key={row.revision}>
    <time dateTime={row.recorded_at}>{new Date(row.recorded_at).toLocaleString('he-IL')}</time> · {row.reason}
    {row.value.name && ' · '+row.value.name}{row.value.association && ' · '+row.value.association.evidence}
  </li>)}</ol>}{!more && !rows.length && <p>טרם נרשמו שינויים.</p>}
  {more && <SecondaryButton type="button" disabled={loading} onClick={read}>{loading?'טוען…':rows.length?'שינויים קודמים':'הצגת היסטוריית שינויים'}</SecondaryButton>}
  {error && <Alert variant="error">{error}</Alert>}</div>;
}

function IncomeConfigurationDialog({ categoryId, receiptId, initialMonth, onClose, onSaved }) {
  const [month,setMonth] = useState(initialMonth || '');
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [version,setVersion] = useState(0);
  const [action,setAction] = useState(categoryId ? 'category' : receiptId ? 'exclusion' : 'source');
  const [selected,setSelected] = useState('');
  const [draft,setDraft] = useState(blank);
  const [included,setIncluded] = useState(false);
  const [status,setStatus] = useState('attested');
  const [confirmed,setConfirmed]=useState(false);
  const [reason,setReason] = useState('');
  const [notice,setNotice] = useState('');
  const lock=useRef(false);
  const newSource=useRef(null);
  const editing=useRef(null);
  const coverageMonth=action==='coverage' ? month || null : null;
  useEffect(() => {
    let live=true;
    setData(null); setError(''); setConfirmed(false);
    getBudgetIncomeConfiguration(receiptId ? [receiptId] : [],coverageMonth).then(({data:result}) => {
      if (!live) return;
      setData(result);
      if(editing.current) {
        const latest=result.sources.find(s=>s.id===editing.current);
        if(latest) setDraft(latest);
      }
      setIncluded(result.categories.find(c=>c.id===categoryId)?.included===true);
      const source=result.receipts[0]?.association?.id;
      if (receiptId) setSelected(source || '');
    }).catch(e=>{if(live) setError(e.response?.data?.error || 'טעינת הגדרות התחזית נכשלה.');});
    return ()=>{live=false;};
  },[receiptId,categoryId,coverageMonth,version]);
  const receipt=data?.receipts[0];
  const sources=data?.sources || [];
  const category=data?.categories.find(c=>c.id===categoryId);
  function selectSource(id) {
    newSource.current=null;
    editing.current=id;
    setSelected(id);
    setDraft(sources.find(s=>s.id===id) || blank);
    setReason(''); setNotice('');
  }
  function mode(next) {
    editing.current=null; newSource.current=null;
    setAction(next); setSelected(receipt?.association?.id || ''); setDraft(blank); setReason(''); setNotice(''); setError('');
  }
  function field(name) {return {value:draft[name] ?? '',onChange:e=>setDraft({...draft,[name]:e.target.value})};}
  async function save(e) {
    e.preventDefault();
    if(lock.current || !data) return;
    lock.current=true; setBusy(true); setError(''); setNotice('');
    try {
      let subject,value;
      if(action==='category') {subject=categoryId; value={included};}
      if(action==='source') {subject=selected || (newSource.current ||= crypto.randomUUID()); value=draft;}
      if(action==='coverage') {subject=month; value={status,confirmed};}
      if(action==='association') {subject=receiptId; value={source:selected || null};}
      if(action==='exclusion') {subject=receiptId; value={excluded:!receipt?.excluded};}
      await saveBudgetIncomeConfiguration(receiptId ? [receiptId] : [],coverageMonth,{kind:action,subject,value,reason,fingerprint:data.fingerprint});
      onSaved?.();
      if(action==='source') {editing.current=subject;setSelected(subject);}
      setReason(''); setNotice('ההגדרה נשמרה.'); setVersion(v=>v+1);
    } catch(err) {setError(err.response?.data?.error || 'השמירה לא אומתה. יש לטעון מחדש לפני ניסיון נוסף.');}
    finally {lock.current=false; setBusy(false);}
  }
  return <Dialog open onClose={()=>!busy && onClose()} closeDisabled={busy} title="הגדרות תחזית הכנסות" size="md">
    <section dir="rtl" className="settings-dialog__form">
      <p>ההגדרות משמשות לתחזיות עתידיות. ההכנסה המדווחת ויתרות החשבונות נשמרות כפי שהן.</p>
      {!categoryId && !receiptId && <div className="budget-add-panel__actions">
        <SecondaryButton disabled={busy} onClick={()=>mode('source')}>מקורות הכנסה</SecondaryButton>
        <SecondaryButton disabled={busy} onClick={()=>mode('coverage')}>כיסוי היסטורי</SecondaryButton>
      </div>}
      {action==='coverage' && <TextField label="חודש לדיווח" type="month" value={month} disabled={busy} onChange={e=>{setMonth(e.target.value); setReason('');setNotice('');}} />}
      {notice && <p role="status">{notice}</p>}
      {error && <Alert variant="error" urgent>{error} <SecondaryButton disabled={busy} onClick={()=>{setReason('');setVersion(v=>v+1);}}>טעינה מחדש</SecondaryButton></Alert>}
      {!data && !error && <p role="status">טוען הגדרות…</p>}
      {data && <form onSubmit={save}><fieldset disabled={busy} className="income-configuration-fields">
        {categoryId && <><h3>{category?.name}</h3><p>{category?.included == null ? 'הקטגוריה טרם נבדקה.' : category.included ? 'הקטגוריה כלולה בתחזית.' : 'הקטגוריה מוחרגת מהתחזית.'}</p>
          <label><input type="checkbox" checked={included} onChange={e=>setIncluded(e.target.checked)} /> כלול בחישוב תחזית ההכנסות</label></>}
        {receiptId && <><h3>תנועה #{receiptId}</h3>
          <p>{receipt?.excluded ? 'מוחרגת מתחזית ההכנסות · '+receipt.exclusion_reason : 'ללא החרגה אישית'}</p>
          <p>{receipt?.association ? 'מקור משויך: '+(sources.find(s=>s.id===receipt.association.id)?.name || '')+' · '+receipt.association.evidence : 'טרם זוהה מקור הכנסה.'}</p>
          {receipt?.association_needs_review && <Alert>פרטי התנועה השתנו. יש לבדוק את השיוך מחדש.</Alert>}
          <div className="budget-add-panel__actions"><SecondaryButton type="button" onClick={()=>mode('exclusion')}>{receipt?.excluded ? 'שחזור הכללה' : 'החרג מתחזית ההכנסות'}</SecondaryButton>
          <SecondaryButton type="button" onClick={()=>mode('association')}>שיוך למקור הכנסה</SecondaryButton></div>
          {action==='association' && <Select label="מקור מאומת לתנועה" value={selected} onChange={e=>setSelected(e.target.value)}>
            <option value="">ללא שיוך</option>{sources.filter(s=>s.category===receipt?.category || s.id===receipt?.association?.id).map(s=><option key={s.id} value={s.id}>{s.name}{s.active?'':' (לא פעיל)'}</option>)}</Select>}
        </>}
        {action==='source' && <>
          <Select label="מקור לעריכה" value={selected} onChange={e=>selectSource(e.target.value)}>
            <option value="">מקור חדש</option>{sources.map(s=><option key={s.id} value={s.id}>{s.name}{s.active?'':' (לא פעיל)'}</option>)}
          </Select>
          <TextField label="שם מקור ההכנסה" required maxLength={160} {...field('name')}/>
          <Select label="קטגוריית הכנסה" required {...field('category')}><option value="">בחירת קטגוריה</option>{data.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <label><input type="checkbox" checked={draft.active} onChange={e=>setDraft({...draft,active:e.target.checked})}/> מקור פעיל</label>
          <Select label="דפוס תשלום" {...field('pattern')}><option value="">לא הוגדר</option>{Object.entries(patterns).map(([key,name])=><option key={key} value={key}>{name}</option>)}</Select>
          <TextField type="date" label="פעיל מתאריך" {...field('start')}/><TextField type="date" label="פעיל עד תאריך" {...field('end')}/>
          <TextField type="date" label="מועד קבלה צפוי" {...field('expected')}/>
          {(draft.additional_dates || []).map((day,index)=><div key={index}>
            <TextField type="date" required label={'מועד קבלה נוסף '+(index+1)} value={day} onChange={e=>setDraft({...draft,additional_dates:draft.additional_dates.map((d,i)=>i===index?e.target.value:d)})}/>
            <SecondaryButton type="button" onClick={()=>setDraft({...draft,additional_dates:draft.additional_dates.filter((_,i)=>i!==index)})}>הסרת מועד {index+1}</SecondaryButton>
          </div>)}
          <SecondaryButton type="button" onClick={()=>setDraft({...draft,additional_dates:[...(draft.additional_dates || []),'']})}>הוספת מועד קבלה</SecondaryButton>
          <TextField label="תדירות או מועדי תשלום נוספים" {...field('schedule')}/>
          <TextField label="הגוף המנפיק את מזהה המשלם (רשות)" {...field('identifier_issuer')}/>
          <TextField label="מזהה משלם יציב (רשות)" {...field('identifier_reference')}/>
          <label><input type="checkbox" checked={Boolean(draft.single_payment_complete)} onChange={e=>setDraft({...draft,single_payment_complete:e.target.checked})}/> תקבול מזוהה אחד משלים את התשלום החודשי לפי הראיה המאומתת</label>
          <TextField label="ראיה מאומתת לזיהוי המקור" {...field('evidence')}/>
        </>}
        {action==='coverage' && data.coverage && <><p>{coverageLabels[data.coverage.status]}{data.coverage.evidence && ' · '+data.coverage.evidence}</p>
          {data.coverage.zero_income===true && <p>הכיסוי מלא ולא נרשמה הכנסה בחודש.</p>}
          {status==='attested' && <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> בדקתי את כל החשבונות ומקורות ההכנסה של משק הבית לחודש זה</label>}
          <Select label="עדכון כיסוי החודש" value={status} onChange={e=>{setStatus(e.target.value);setConfirmed(false);}}>{['attested','incomplete','unknown'].map(k=><option key={k} value={k}>{coverageLabels[k]}</option>)}</Select></>}
        <TextField required maxLength={1000} label={action==='coverage' ? 'מקורות וחשבונות שנבדקו והבסיס לאישור' : action==='association' ? 'ראיה לשיוך או סיבה להסרתו' : 'סיבה לשינוי'} value={reason} onChange={e=>setReason(e.target.value)}/>
        <PrimaryButton type="submit" disabled={!reason.trim() || (action==='coverage' && (!month || (status==='attested' && !confirmed))) || (receiptId && !receipt)}>
          {busy?'שומר…':action==='exclusion' ? receipt?.excluded?'אישור שחזור':'אישור החרגה':'אישור ושמירה'}
        </PrimaryButton>
      </fieldset></form>}
      {data && (categoryId || receiptId || (action==='coverage' ? month : selected)) &&
        <History key={[action,categoryId,receiptId,month,selected,data.version].join('/')} kind={receiptId?'receipt':action} subject={categoryId || receiptId || (action==='coverage'?month:selected)}/>}

    </section>
  </Dialog>;
}

export default IncomeConfigurationDialog;
