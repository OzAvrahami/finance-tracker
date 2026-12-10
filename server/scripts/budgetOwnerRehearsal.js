'use strict';

// Owner acceptance only. Every start creates its own loopback database, GoTrue, PostgREST and normal application.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');
const { start } = require('../test/helpers/refundEnvironment');
const { processMonth,scan } = require('../modules/budget/integrations/rehearsal');
const { periods,currentMonth } = require('../modules/budget/integrations/rehearsal');

const root=path.resolve(__dirname,'../..');
const cache=path.join(root,'server/node_modules/.cache/budget-owner-rehearsal');
const scenario=process.argv[2] || 'december';
const stage=process.argv[3] || 'review';
const scratch=path.join(cache,'temp');
fs.mkdirSync(scratch,{recursive:true});
process.env.TEMP=scratch;
process.env.TMP=scratch;

async function run() {
  if (scenario==='stop') {
    if(!/^[1-9]\d{0,4}$/.test(stage)) throw new Error('Supply the frontend port printed by this rehearsal.');
    const manifest=JSON.parse(fs.readFileSync(path.join(cache,stage+'.json'),'utf8'));
    assert.equal(manifest.frontend,'http://127.0.0.1:'+stage);
    fs.writeFileSync(path.join(cache,stage+'.stop'),manifest.instance);
    return;
  }
  assert.ok(['december','historical','close','finalization','attribution'].includes(scenario),'Use december, historical, close, finalization or attribution.');
  assert.ok(['review','before','verify'].includes(stage),'Use review, before or verify.');
  const env=await start({postgresImage:'postgres:17-alpine',browser:true,incomeFunding:true,retainSchemaPrivileges:true,localRoleLifetimeSeconds:7*24*3600});
  const principal={p_scope:randomUUID(),p_actor:env.session.user.id};
  const db=createClient(env.url,env.service,{auth:{persistSession:false,autoRefreshToken:false}});
  const month=currentMonth(), [,,prev]=periods(month);
  const close='/budgets/funded/month-close';
  let control;
  async function api(route,body,method) {
    const response=await env.api(route,body,method);
    assert.ok([200,201].includes(response.status),route+' '+response.status+' '+JSON.stringify(response.body));
    return response.body;
  }
  async function command(route,body,method='POST') {
    const intent=await api(route+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()},method);
    return api(route,{...body,request_key:intent.request_key},method);
  }
  const add=(m,amount)=>command('/budgets/funded/funding',{month:m,amount,source_label:'מימון עצמאי לדוגמה'});
  const allocate=(m,id,amount)=>command('/budgets/funded/categories',{month:m,category_id:id,starting_amount:amount});
  const policy=(id,p)=>api('/settings/categories/'+id+'/unused-balance-policy',{policy:p},'PUT');
  const dashboard=async m=>(await api('/budgets/funded?dashboard=1&month='+m)).dashboard;
  async function config(m,ids,kind,subject,value) {
    const selected=await api('/budgets/income-configuration?month='+m+'&ids='+ids.join(','));
    return api('/budgets/income-configuration',{month:m,ids,command:{kind,subject,value,reason:'בדיקת מסמכי משק הבית המדומה',fingerprint:selected.fingerprint}},'PUT');
  }
  try {
    process.env.FLOWLINK_OWNER_USER_IDS=JSON.stringify([principal.p_actor]);
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${principal.p_scope}','${principal.p_actor}');
      GRANT SELECT ON categories,payment_sources,loan_payments,transactions,transaction_items TO service_role;
      GRANT INSERT,UPDATE,DELETE ON transactions,transaction_items TO service_role;
      GRANT USAGE ON SEQUENCE transactions_id_seq,transaction_items_id_seq TO service_role;`);
    await api('/transactions/payment-sources');
    await api('/transactions?limit=5');
    await api('/reconciliation/summary?ids=9591');
    if(scenario==='december') {
      const key=randomUUID(),first=randomUUID(),second=randomUUID();
      // Only the pre-cutover import is seeded directly. The two transferred balances originate from an actual close.
      env.sql(`INSERT INTO categories(id,type,name) VALUES(7901,'expense','יתרות מועברות'),(7902,'expense','החזרת יתרה'),(7903,'expense','הוצאות קבועות'),(7904,'expense','מחיה');
        INSERT INTO budget_months(month_start) VALUES('${month}-01');
        INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
          SELECT id,'${key}','legacy_import|${month}','legacy_import',month_start,'בדיקת מקור היסטורי' FROM budget_months WHERE month_start='${month}-01';
        INSERT INTO budget_funding_entries(operation_id,amount_delta,source_kind,source_label) SELECT id,40172,'legacy_import','מימון היסטורי לבדיקה' FROM budget_operations WHERE request_key='${key}';
        INSERT INTO budget_command_receipts(request_key,is_legacy) VALUES('${key}',true);
        INSERT INTO budget_legacy_command_bindings(request_key,operation_id,command_type,fingerprint) SELECT request_key,id,operation_type,request_fingerprint FROM budget_operations WHERE request_key='${key}';
        SELECT assign_verified_legacy_budget_owner('${principal.p_scope}','${principal.p_actor}',ARRAY['${key}'::uuid],'Explicit synthetic-only designation');`);
      const prior=periods(month).slice(0,3);
      await config(prior[0],[],'category','101',{included:true});
      for(const [id,name] of [[first,'משכורת א'],[second,'משכורת ב']])
        await config(prior[0],[],'source',id,{name,category:'101',active:true,pattern:'regular',evidence:'אסמכתת מעסיק שנבדקה'});
      let next=9510;
      for(const m of prior) {
        const ids=[String(next),String(next+1)];
        env.sql(`INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id,description) VALUES(${next},'${m}-04','income',13163,101,'שכר א'),(${next+1},'${m}-05','income',15134,101,'שכר ב');`);
        await config(m,ids,'association',ids[0],{source:first});
        await config(m,ids,'association',ids[1],{source:second});
        await config(m,ids,'coverage',m,{status:'attested',confirmed:true});
        next+=2;
      }
      env.sql(`INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id,description) VALUES(9590,'${prior[1]}-14','income',40000,101,'תשלום חריג חד פעמי');`);
      await config(prior[1],['9590'],'exclusion','9590',{excluded:true});
      await add(prev,'27763.17');
      for(const [id,amount,p] of [[7901,'25802.12','carry_forward'],[7902,'1961.05','return_to_unallocated']]){
        await allocate(prev,id,amount);await policy(id,p);
      }
      const priorClose=await api(close+'/preview?month='+prev);
      await command(close+'/apply',{source_month:prev,preview_fingerprint:priorClose.fingerprint});
      await allocate(month,7903,'24103.58');await allocate(month,7904,'6000.00');
      const budget=await api('/budgets/funded?month='+month);
      const living=budget.categories.find(row=>String(row.category_id)==='7904');
      await command('/budgets/funded/categories/'+living.budget_id,{target_amount:'15568.42',reason:'הקצאה נפרדת מתכנון ההוצאות'},'PATCH');
      const url='/budgets/forecasts/'+month;
      let f=await api(url);
      assert.equal(f.calculation.suggested_total,'28297.00');
      assert.deepEqual(f.calculation.months.map(m=>m.month),prior);
      assert.deepEqual([f.funding.posted,f.funding.allocated,f.funding.spendable],['67935.17','65474.12','2461.05']);
      await api(url+'/draft',{lines:f.lines,coverage_confirmed:true,note:'בדיקת בעלים',fingerprint:f.fingerprint},'PUT');
      f=await api(url);
      if(stage!=='before') {
        const body={fingerprint:f.fingerprint,independent_reviewed:true,legacy_replacement:{entries:[f.legacy_sources[0].id],reason:'החלפת המימון ההיסטורי המזוהה'}};
        const impact=await api(url+'/preview',body);
        assert.deepEqual([impact.effect.independent,impact.effect.principal,impact.effect.outstanding],['-11875.00','-2461.05','9413.95']);
        await command(url+'/approve',{...body,confirmed:true,receipt_fingerprint:impact.receipt_fingerprint});
        await processMonth(db,principal,month,{allowFunding:true});
        const before=await dashboard(month);
        console.log('December before receipt',JSON.stringify({planning:before.planning,funding:before.funding.supported}));
        assert.deepEqual([before.planning.effective,before.planning.planned,before.planning.expected_result,before.funding.supported,before.funding.posted,before.funding.capacity,before.funding.incoming],['28297.00','30103.58','-1806.58','56060.17','65474.12','0.00','27763.17']);
        env.sql(`INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id,description) VALUES(9591,'${month}-04','income',14000,101,'שכר א בפועל');`);
        await config(month,['9591'],'association','9591',{source:first});
        const line=f.lines.find(row=>row.source===first);
        let receipts=await api(url+'/receipts');
        const choice={kind:'line',subject:line.id,action:'complete',reason:'אישור מפורש שהשכר התקבל במלואו',confirmed:true,fingerprint:receipts.fingerprint};
        const preview=await api(url+'/receipts/preview',choice);
        await command(url+'/receipts/review',{...choice,impact_fingerprint:preview.impact_fingerprint});
        await processMonth(db,principal,month,{allowFunding:true});
        const after=await dashboard(month);
        console.log('December after receipt',JSON.stringify({planning:after.planning,supported:after.funding.supported,outstanding:after.funding.outstanding}));
        assert.deepEqual([after.planning.effective,after.planning.planned,after.planning.expected_result,after.funding.supported,after.funding.posted,after.funding.allocated,after.funding.outstanding,after.funding.capacity],['29134.00','30103.58','-969.58','56897.17','65474.12','65474.12','8576.95','0.00']);
        if(stage==='verify') {
          await add(month,'8576.95');
          await processMonth(db,principal,month,{allowFunding:true});
          const settled=await dashboard(month);
          assert.deepEqual([settled.funding.outstanding,settled.funding.capacity,settled.planning.planned],['0.00','0.00','30103.58']);
          const target=new Date(month+'-01T12:00:00Z');
          target.setUTCMonth(target.getUTCMonth()+1);
          const nextMonth=target.toISOString().slice(0,7);
          await add(nextMonth,'70000.00');
          await command('/budgets/copy',{fromMonth:month,toMonth:nextMonth});
          const copied=await dashboard(nextMonth);
          assert.equal(copied.planning.planned,settled.planning.planned);
          assert.equal(copied.funding.incoming,'0.00');
          console.log('Funding settlement, plan copy and carryover provenance verified',nextMonth,copied.planning.planned);
          const current=await api(url);
          const updated=current.lines.map(line=>line.source===second ? {...line,amount:'15234.00'} : line);
          await api(url+'/draft',{fingerprint:current.fingerprint,lines:updated,note:'עדכון התחזית של מקור השכר השני',coverage_confirmed:true},'PUT');
          const draft=await api(url);
          const revise={fingerprint:draft.fingerprint,independent_reviewed:true};
          const revisionPreview=await api(url+'/preview',revise);
          await command(url+'/approve',{...revise,confirmed:true,receipt_fingerprint:revisionPreview.receipt_fingerprint});
          await processMonth(db,principal,month,{allowFunding:true});
          const revisions=(await api(url+'/history')).filter(row=>row.state==='approved');
          assert.deepEqual(revisions.map(row=>row.snapshot.total),['28397.00','28297.00']);
          const revised=await dashboard(month);
          assert.equal(revised.planning.effective,'29234.00');
          assert.equal(revised.funding.supported,'65574.12');
          await add(month,'80.00');
          await processMonth(db,principal,month,{allowFunding:true});
          const income=await api(url+'/receipts');
          const advance=income.manual.find(entry=>entry.amount==='80.00');
          const link={kind:'advance',subject:advance.id,action:'link',receipt_id:'9591',amount:'80.00',
            fingerprint:income.fingerprint,reason:'בדיקת קיזוז מקדמה מול שכר שכבר התקבל',confirmed:true};
          const impact=await api(url+'/receipts/preview',link);
          await command(url+'/receipts/review',{...link,impact_fingerprint:impact.impact_fingerprint});
          await processMonth(db,principal,month,{allowFunding:true});
          assert.equal((await dashboard(month)).funding.supported,revised.funding.supported);
          assert.equal((await api(url+'/receipts')).manual.find(entry=>entry.id===advance.id).amount,'80.00');
          console.log('Original approval, subsequent revision, matched actual and manual advance verified together');
        }
      }
    } else if(scenario==='attribution') {
      await require('../test/helpers/budgetSavingsAttributionHousehold').seed(env,db,prev);
    } else if(scenario==='finalization') {
      const url='/budgets/forecasts/'+prev;
      let f=await api(url);
      const lines=[{id:'salary',source:null,category:'101',label:'שכר חודשי',amount:'30000.00',kind:'manual',dates:[prev+'-04']}];
      await api(url+'/draft',{fingerprint:f.fingerprint,lines,note:'סקירה לפני סיום החודש',coverage_confirmed:true},'PUT');
      f=await api(url);
      const projection={fingerprint:f.fingerprint,independent_reviewed:true};
      const reviewed=await api(url+'/preview',projection);
      await command(url+'/approve',{...projection,receipt_fingerprint:reviewed.receipt_fingerprint,confirmed:true});
      await processMonth(db,principal,prev,{allowFunding:true});
      await add(prev,'80.00');
      for(const [kind,amount] of [['deduct','10.00'],['set_total','30080.00']]) {
        await processMonth(db,principal,prev,{allowFunding:true});
        const entry={month:prev,kind,amount,reason:'תיקון מסגרת מתועד בחודש הבדיקה'};
        const imp=await api('/budgets/funded/funding/preview',entry);
        await command('/budgets/funded/funding/adjust',{...entry,fingerprint:imp.fingerprint});
      }
      env.sql(`INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id,description) VALUES(9592,'${prev}-04','income',27500.005,101,'הכנסה שהתקבלה'),(9593,'${prev}-05','income',50,101,'הכנסה בלתי צפויה');`);
      const ingest=await fetch(env.apiUrl+'/v1/transactions',{method:'POST',headers:{Authorization:'Bearer synthetic-refund-external','Content-Type':'application/json'},body:JSON.stringify({
        type:'income',amount:50,date:prev+'-12',description:'זיכוי כרטיס לבדיקה',payment_source_id:6,external_id:'owner-review-credit'})});
      assert.equal((await ingest.json()).disposition,'pending');
      async function decide(item) {
        const r=await api(url+'/receipts');
        const choice={...item,reason:'בדיקה מפורשת של ההכנסה והאסמכתה',confirmed:true,fingerprint:r.fingerprint};
        const p=await api(url+'/receipts/preview',choice);
        return command(url+'/receipts/review',{...choice,impact_fingerprint:p.impact_fingerprint});
      }
      await decide({kind:'receipt',subject:'9592',action:'match',line_id:'salary'});
      await processMonth(db,principal,prev,{allowFunding:true});
      if(stage==='verify') {
        await decide({kind:'receipt',subject:'9593',action:'exclude'});
        await decide({kind:'line',subject:'salary',action:'no_more'});
        const receiptView=await api(url+'/receipts');
        await decide({kind:'observation',subject:receiptView.pending[0].id,action:'acknowledge'});
        await processMonth(db,principal,prev,{allowFunding:true});
        const p=await api(close+'/preview?month='+prev);
        assert.equal(p.can_apply,true,JSON.stringify(p.blockers));
        assert.deepEqual([p.zero_transfer,p.final_income.snapshot.supported,p.final_income.snapshot.remainder],[true,'27500.00','0.005']);
        await command(close+'/apply',{source_month:prev,preview_fingerprint:p.fingerprint});
        const n=env.sql("SELECT count(*) FROM transactions;");
        assert.equal(n,'2');
        assert.equal(env.sql("SELECT count(*) FROM transaction_source_observations WHERE transaction_id IS NULL AND review_required;"),'1');
      }
    } else {
      await add(prev,'100.00');await allocate(prev,100,'100.00');
      if(scenario==='historical'){
        await policy(100,'return_to_unallocated');
        const p=await api(close+'/preview?month='+prev);
        const applied=await command(close+'/apply',{source_month:prev,preview_fingerprint:p.fingerprint});
        await command(close+'/batches/'+applied.batch_id+'/reverse',{reason:'ביטול מלא לצורך בדיקה היסטורית'});
        const account=await api('/savings',{request_key:randomUUID(),account:{name:'חיסכון משפחתי לדוגמה',opened_on:'2020-01-01',tracking_start_date:'2020-01-01'},opening_amount:'0.00',legacy_overlap_amount:'0.00'});
        await api('/settings/categories/100/unused-balance-policy',{policy:'savings_account',savings_account_id:String(account.account.id)},'PUT');
        env.sql(`INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES('${prev}-15','expense',30,100);`);
        const h=await api(close+'/historical?month='+prev);
        assert.equal(h.plan.return_to_unallocated_total,'70.00');
        if(stage==='verify') {
          const records=()=>env.sql("SELECT jsonb_build_array((SELECT count(*) FROM savings_entries WHERE transaction_id IS NOT NULL),(SELECT count(*) FROM transactions));");
          const before=records();
          await command(close+'/historical',{source_month:prev,preview_fingerprint:h.fingerprint,reason:'תיקון בעקבות ההוצאה המאוחרת',confirmed:true});
          const end=await api(close+'/preview?month='+prev);
          assert.equal(end.close_lifecycle,'reclosed');
          assert.equal(end.can_apply,false);
          assert.equal(records(),before);
          console.log('Original return destination received 70.00; zero new Savings deposits or transactions');
        }
      }
    }
    // A real password grant verifies the same login path available to the owner.
    const login=await fetch(env.url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:env.anon,'Content-Type':'application/json'},body:JSON.stringify({email:'refund@example.test',password:'Synthetic-refund-123!'})});
    assert.equal(login.status,200); assert.equal((await login.json()).user.id,principal.p_actor);
    const page=await fetch(env.frontend);assert.equal(page.status,200);
    if(stage==='verify') return;
    const port=new URL(env.frontend).port, instance=randomUUID();
    control={file:path.join(cache,port+'.json'),stop:path.join(cache,port+'.stop')};
    const manifest={instance,frontend:env.frontend,backend:env.apiUrl,month:scenario==='december'?month:prev,scenario,stage};
    fs.writeFileSync(control.file,JSON.stringify(manifest,null,2));
    console.log('OWNER_READY '+JSON.stringify(manifest));
    let activeScan=null;
    const worker=setInterval(()=>{
      if(activeScan) return;
      activeScan=scan(db,{allowFunding:true}).then(failures=>{if(failures.length)console.error('Synthetic reconciliation requires review',failures);})
        .catch(error=>console.error('Synthetic scan failed',error.message)).finally(()=>{activeScan=null;});
    },20000);
    await new Promise(resolve=>{
      const timer=setInterval(()=>{if(fs.existsSync(control.stop)&&fs.readFileSync(control.stop,'utf8')===instance) finish();},1200);
      function finish(){clearInterval(timer);process.removeListener('SIGINT',finish);process.removeListener('SIGTERM',finish);resolve();}
      process.once('SIGINT',finish);process.once('SIGTERM',finish);
    });
    clearInterval(worker);
    if(activeScan) await activeScan;
  } finally {
    await env.stop();
    if(control) for(const file of [control.file,control.stop]) if(fs.existsSync(file))fs.unlinkSync(file);
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
