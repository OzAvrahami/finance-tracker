import { lazy, createContext, Suspense, useEffect, useState, useContext } from 'react';

const IncomeConfigurationDialog = lazy(() => import('./IncomeConfigurationDialog'));

const IncomeReceipts = createContext(null);

function IncomeReceiptProvider({rows,children}) {
  const [selected,setSelected]=useState(null);
  const [states,setStates]=useState({});
  const [status,setStatus]=useState('loading');
  const [version,setVersion]=useState(0);
  const ids=rows.filter(row=>row.movement_type==='income').map(row=>String(row.id)).join(',');
  useEffect(()=>{
    let live=true;
    setStates({}); setStatus('loading');
    async function load() {
      const keys=ids ? ids.split(',') : [];
      const result={};
      if(!keys.length) {setStatus('ready');return;}
      const {getBudgetIncomeConfiguration}=await import('../services/budgetApi');
      for(let i=0;i<keys.length;i+=200) {
        const {data}=await getBudgetIncomeConfiguration(keys.slice(i,i+200));
        for(const receipt of data.receipts) result[receipt.id]=receipt;
      }
      if(live) {setStates(result);setStatus('ready');}
    }
    load().catch(()=>{if(live) setStatus('error');});
    return ()=>{live=false;};
  },[ids,version]);
  return <IncomeReceipts.Provider value={{states,status,open:setSelected}}>{children}
    {selected && <Suspense fallback={<p role="status">טוען הגדרות…</p>}><IncomeConfigurationDialog receiptId={selected} onClose={()=>setSelected(null)} onSaved={()=>setVersion(v=>v+1)}/></Suspense>}
  </IncomeReceipts.Provider>;
}

function IncomeReceiptAction({transaction}) {
  const context=useContext(IncomeReceipts);
  if(!context || transaction.movement_type!=='income') return null;
  const saved=context.states[transaction.id];
  if(saved && saved.classification!=='income' && !saved.association && !saved.excluded) return null;
  return <button type="button" className="transactions-action" aria-label={'הגדרות תחזית לתנועה '+transaction.id}
    onClick={()=>context.open(String(transaction.id))}>{saved?.excluded?'מוחרגת מהתחזית':context.status==='error'?'בדיקת מצב התחזית':context.status==='loading'?'טוען תחזית…':'תחזית'}</button>;
}

export { IncomeReceiptProvider, IncomeReceiptAction };
