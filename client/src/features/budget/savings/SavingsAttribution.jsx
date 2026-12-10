import BudgetMoneyAmount from '../presentation/BudgetMoneyAmount';
import { useEffect, useState } from 'react';
import { Alert, PrimaryButton, SecondaryButton, TextField } from '../../../components/ui/index';
import { applySavingsAttribution, previewSavingsAttribution } from '../services/budgetApi';

const amount = value => value == null ? 'דורש בירור' : <BudgetMoneyAmount value={value}/>;

function BudgetSavingsAttribution({month,legs,onRefresh}) {
  const [leg,setLeg]=useState(legs.length===1?legs[0].item:'');
  const [source,setSource]=useState('');
  const [reason,setReason]=useState('');
  const [sources,setSources]=useState([]);
  const [view,setView]=useState(null);
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [receipt,setReceipt]=useState(null);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let current=true;
    if(leg) previewSavingsAttribution({month,leg}).then(({data})=>{
      if(current){setSources(data.sources);setView(data);}
    }).catch(e=>{if(current)setError(e.response?.data?.error || e.message);});
    return ()=>{current=false;};
  },[month,leg,revision]);
  function invalidate(){setView(null);setConfirmed(false);setError('');}
  const input={month,leg,balancing_source:source || null,reason};
  async function submit(apply) {
    setBusy(true);setError('');
    try {
      if(apply){
        const {data}=await applySavingsAttribution({...input,confirmed:true,preview_fingerprint:view.fingerprint});
        setReceipt(data.operation);setReason('');setSource('');invalidate();setRevision(n=>n+1);await onRefresh?.();
      } else {
        const {data}=await previewSavingsAttribution(input);
        setView(data);setConfirmed(false);
      }
    } catch(e){invalidate();setError(e.response?.data?.error || e.message);}
    finally{setBusy(false);}
  }
  return <section dir="rtl" aria-label="תיקון שיוך תקציבי של הפקדה לחיסכון">
    <h3>תיקון שיוך תקציבי של הפקדה לחיסכון</h3>
    <p>הפעולה מעבירה את האחריות למימון בתוך תקציב החודש. ההפקדה והתנועה הכספית נשמרות במלואן.</p>
    <label>הפקדה מתוך הסגירה <select disabled={busy} value={leg} onChange={e=>{
      setLeg(e.target.value);setSource('');setSources([]);setReceipt(null);invalidate();
    }}><option value="">בחרו הפקדה</option>{legs.map(l=><option key={l.item} value={l.item}>{l.account?.name} · #{l.entry} · {l.original} ₪</option>)}</select></label>
    <label>מקור איזון <select value={source} disabled={busy || !leg} onChange={e=>{setSource(e.target.value);invalidate();}}>
      <option value="">בחרו מקור מתוך החודש</option>{sources.map(s=><option key={s.id} value={s.id}>{s.name} · זמין {s.available ?? 'דורש בירור'} ₪</option>)}
    </select></label>
    <TextField label="סיבה לתיקון השיוך" value={reason} maxLength={1000} disabled={busy} onChange={e=>{setReason(e.target.value);invalidate();}}/>
    <SecondaryButton disabled={!leg || busy} onClick={()=>submit(false)}>סקירת השפעת השיוך</SecondaryButton>
    {error && <Alert role="alert">{error}</Alert>}{receipt && <p role="status">התיקון נרשם בפעולה #{receipt}.</p>}
    {view && <>
      <p>סגירה #{view.close} · שורת העברה #{view.leg} · {view.account} (#{view.account_id}) · הפקדה #{view.entry} · תנועה #{view.transaction}</p>
      <p>סכום ההפקדה בפועל {amount(view.deposited)} · תאריך {view.cash_date} · אמצעי תשלום #{view.payment_source}</p>
      <p>{view.category_name} · שיוך קודם {amount(view.category_before)} · שיוך מוצע {amount(view.category_after)} · פער בין ההפקדה ליתרה הנתמכת {amount(view.variance)}</p>
      <details><summary>אסמכתאות לחישוב השיוך</summary>
        <p>הקצאה בעת הסגירה {amount(view.funded_at_close)} · הוצאה עדכנית בקטגוריה {amount(view.reviewed_spending)}</p>
        {view.transaction_evidence?.map(e=><p key={e.generation}>תנועות שנבדקו <bdi>{e.records.join(', ')}</bdi></p>)}
      </details>
      <p>שינוי השיוך הנדרש כעת {amount(view.attribution_delta)}</p>
      {view.source_name && <p>{view.source_name} · שיוך קודם {amount(view.source_before)} · שיוך מוצע {amount(view.source_after)}</p>}
      {view.undeposited && view.undeposited!=='0.00' && <p>סכום מיועד שטרם הופקד {amount(view.undeposited)}</p>}
      <p>חודשים בסקירה <bdi>{view.affected_months.join(' / ')}</bdi>{view.downstream.map(d=><span key={d.month}> · {d.month} סגירות ביעד {d.closes}</span>)}</p>
      {!view.funding_after && <p>עד להסדרת החסימה, המימון הנתמך נשאר {amount(view.funding_before.supported)} והסכום הפנוי להקצאה נשאר {amount(view.funding_before.spendable)}.</p>}
      {view.funding_after && <>
        <p>הקצאת {view.category_name} {amount(view.category_allocation_before)} ← {amount(view.category_allocation_after)} · {view.source_name} {amount(view.balancing_allocation_before)} ← {amount(view.balancing_allocation_after)}</p>
        <p>מימון נתמך {amount(view.funding_before.supported)} ← {amount(view.funding_after.supported)} · פנוי להקצאה {amount(view.funding_before.spendable)} ← {amount(view.funding_after.spendable)}</p>
      </>}
      <p>שינוי בכסף בפועל {amount(view.cash_change)} · שינוי ביתרת החיסכון {amount(view.savings_change)} · יתרת החשבון {amount(view.account_balance)}</p>
      {view.chain.map(c=><p key={c.operation}>תיקון #{c.operation} · {c.reason} · שיוך לקטגוריה {amount(c.category_after)} · {c.source_name} {amount(c.source_after)}</p>)}
      {view.blockers.map(b=><p key={b}>{b}</p>)}
      {view.can_apply && <>
        <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> בדקתי את ההפקדה ומקור האיזון ואני מאשר את שינוי השיוך התקציבי בלבד</label>
        <PrimaryButton disabled={!confirmed || busy || !reason.trim()} onClick={()=>submit(true)}>אישור תיקון השיוך</PrimaryButton>
      </>}
    </>}
  </section>;
}

export default BudgetSavingsAttribution;
