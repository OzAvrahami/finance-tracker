'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {createClient}=require('@supabase/supabase-js');
const {start}=require('./helpers/refundEnvironment');
const {processMonth}=require('../modules/budget/income/processing');
const {capture}=require('../modules/budget/savings/transfer');

test('073 upgrade preserves history and binds all four disposition legs and Savings confirmation to one close',async t=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,incomeFunding:true,schemaBoundary:'-- Migration 074:'});
  const ok=async promise=>{const r=await promise;assert.ok(r.status===200 || r.status===201,JSON.stringify(r.body));return r.body;};
  async function register(route,body){const i=await ok(env.api(route+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()}));return {...body,request_key:i.request_key};}
  const submit=async(route,body)=>ok(env.api(route,await register(route,body)));
  try {
    const actor=env.session.user.id,scope=randomUUID(),db=createClient(env.url,env.service,{auth:{persistSession:false}});
    const today=env.sql("SELECT timezone('Asia/Jerusalem',now())::date;");
    const month=env.sql("SELECT to_char(timezone('Asia/Jerusalem',now())-interval '1 month','YYYY-MM');");
    const url='/budgets/forecasts/'+month,close='/budgets/funded/month-close/apply';
    const preview=()=>ok(env.api('/budgets/funded/month-close/preview?month='+month));
    const run=()=>processMonth(db,{p_actor:actor,p_scope:scope},month,{allowFunding:true});
    env.sql("INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('"+scope+"','"+actor+"'); INSERT INTO categories(id,name,type) SELECT 7100+i,'Close '||i,'expense' FROM generate_series(1,4)i; INSERT INTO payment_sources(id,name,slug,method) VALUES(7210,'Synthetic','close-synthetic','bank_transfer');");
    const account=await ok(env.api('/savings',{request_key:randomUUID(),account:{name:'Synthetic destination',opened_on:'2020-01-01',tracking_start_date:'2020-01-01'},opening_amount:'0.00',legacy_overlap_amount:'0.00'}));
    const accountId=String(account.account.id);
    let v=await ok(env.api(url));await ok(env.api(url+'/draft',{fingerprint:v.fingerprint,lines:[],coverage_confirmed:true,note:'Synthetic reviewed zero income'},'PUT'));
    v=await ok(env.api(url));const body={fingerprint:v.fingerprint,independent_reviewed:true};const approval=await ok(env.api(url+'/preview',body));
    await submit(url+'/approve',{...body,confirmed:true,receipt_fingerprint:approval.receipt_fingerprint});
    await run();
    await submit('/budgets/funded/funding',{month,source_label:'Independent',amount:'100.00'});
    const policies=['carry_forward','return_to_unallocated','savings','savings_account'];
    for(const [i,policy] of policies.entries()){
      await run();await submit('/budgets/funded/categories',{month,category_id:7101+i,starting_amount:(i+1)+'0.00'});
      await ok(env.api('/settings/categories/'+(7101+i)+'/unused-balance-policy',{policy,...(i===3 && {savings_account_id:accountId})},'PUT'));
    }
    await run();
    const rows=()=>env.sql("SELECT jsonb_build_array((SELECT count(*) FROM budget_operations),(SELECT count(*) FROM budget_operation_items),(SELECT count(*) FROM transactions),(SELECT count(*) FROM budget_funding_entries),(SELECT count(*) FROM budget_movements),(SELECT count(*) FROM savings_entries));");
    const original=rows();
    const migration=fs.readFileSync(path.join(__dirname,'../migrations/074_budget_final_close_review.sql'),'utf8').replaceAll('\r\n','\n');
    assert.ok(fs.readFileSync(path.join(__dirname,'../full_schema.sql'),'utf8').replaceAll('\r\n','\n').split('-- Migration 075:')[0].trimEnd().endsWith(migration.trimEnd()));
    env.sql(migration.replace('COMMIT;','ROLLBACK;'));
    assert.equal(env.sql("SELECT to_regprocedure('budget_final_close_facts(uuid,uuid,text)') IS NULL;"),'t');
    assert.equal(rows(),original);env.sql(migration);
    assert.equal(env.sql("SELECT has_function_privilege('anon','budget_final_close_facts(uuid,uuid,text)','EXECUTE') OR has_function_privilege('authenticated','budget_final_close_facts(uuid,uuid,text)','EXECUTE');"),'f');
    assert.equal(env.sql("SELECT budget_final_close_facts('"+randomUUID()+"','"+scope+"','"+month+"') IS NULL;"),'t');
    // The DDL reload can overlap the first read. Establish a fresh gateway connection and
    // require the new owner-scoped projection before exercising any financial writes.
    const deadline=Date.now()+10000;
    for (;;) {
      let response;
      try {
        response=await fetch(env.url+'/rest/v1/rpc/budget_final_close_facts',{method:'POST',
          headers:{apikey:env.service,Authorization:'Bearer '+env.service,'Content-Type':'application/json',Connection:'close'},
          body:JSON.stringify({p_actor:actor,p_scope:scope,p_month:month})});
      } catch (error) {
        t.diagnostic('Read-only schema readiness transport error: '+(error.cause?.code || error.message));
        if(Date.now()>=deadline) throw error;
      }
      if(response) {
        const value=await response.json();
        if(response.ok) {assert.equal(value.work.approval.total,'0.00');break;}
        t.diagnostic('Read-only schema readiness HTTP '+response.status+' '+value.code);
        assert.equal(value.code,'PGRST202',JSON.stringify(value));
        assert.ok(Date.now()<deadline,'PostgREST did not expose migration 074');
      }
      await new Promise(resolve=>setTimeout(resolve,200));
    }
    let p=await preview();
    assert.deepEqual([p.carry_forward_total,p.return_to_unallocated_total,p.savings_total,p.can_apply],['10.00','20.00','30.00',true]);
    assert.equal(rows(),original);
    const missing=await register(close,{source_month:month,preview_fingerprint:p.fingerprint});
    assert.ok((await env.api(close,missing)).status>=400);assert.equal(rows(),original);
    const cash={category_id:'7104',amount:'40.00',account_id:accountId,payment_source_id:'7210',cash_date:today};
    const savings=await capture(db,{source_month:month,...cash});
    const commands=[{source_month:month,...cash},{source_month:month,...cash,category_id:'7102',amount:'20.00'}];
    const balances=await ok(env.api('/savings/surplus/preview',{transfers:commands}));
    assert.equal(balances[0].fingerprint,savings.preview.fingerprint);
    assert.equal(balances[1].savings_before,balances[0].savings_after);
    assert.equal(balances[1].savings_after,require('../utils/money').add(balances[0].savings_before,'60.00'));
    assert.equal(rows(),original);
    const confirmed={source_month:month,preview_fingerprint:p.fingerprint,cash_confirmations:[{...cash,preview_fingerprint:savings.preview.fingerprint}]};
    const first=await register(close,confirmed),second=await register(close,confirmed);
    env.sql("CREATE FUNCTION fail_close_deposit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic deposit interrupted'; END $$; CREATE TRIGGER fail_close_deposit BEFORE INSERT ON savings_entries FOR EACH ROW EXECUTE FUNCTION fail_close_deposit();");
    assert.ok((await env.api(close,first)).status>=400);assert.equal(rows(),original);
    env.sql('DROP TRIGGER fail_close_deposit ON savings_entries;');
    const results=await Promise.all([env.api(close,first),env.api(close,second)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409],JSON.stringify(results.map(r=>r.body.error)));
    const applied=results.find(r=>r.status===200).body;
    assert.equal(applied.destination.funding.available,'30.00');assert.equal(applied.destination.funding.unallocated,'20.00');
    assert.equal(applied.savings.balance,'30.00');
    assert.equal(env.sql("SELECT count(*) FROM savings_entries s JOIN transactions t ON t.id=s.transaction_id WHERE s.source_kind='budget_surplus' AND s.amount=40 AND t.total_amount=40;"),'1');
    assert.equal((await run()).status,'reconciled');
    const history=await preview();assert.equal(history.close_history[0].finalization.zero_transfer,false);
    assert.equal(history.close_history[0].finalization.income.funding.manual,'100.00');
    const undo='/budgets/funded/month-close/batches/'+applied.batch_id+'/reverse',before=rows();
    assert.ok((await env.api(undo,await register(undo,{reason:'Synthetic protected deposit'}))).status>=400);assert.equal(rows(),before);
    for(const name of ['075_budget_historical_funding_facts.sql','076_budget_historical_close_evidence.sql']) {
      const ddl=fs.readFileSync(path.join(__dirname,'../migrations',name),'utf8');
      if(name.startsWith('076')) {
        env.sql(ddl.replace('COMMIT;','ROLLBACK;'));
        assert.equal(env.sql("SELECT to_regprocedure('public.budget_historical_close_facts(uuid,uuid,text)') IS NULL;"),'t');
        assert.equal(rows(),before);
        assert.ok(fs.readFileSync(path.join(__dirname,'../full_schema.sql'),'utf8').replaceAll('\r\n','\n').split('-- Migration 077:')[0].trimEnd().endsWith(ddl.replaceAll('\r\n','\n').trimEnd()));
      }
      env.sql(ddl);
    }
    assert.equal(env.sql("SELECT has_function_privilege('authenticated','budget_historical_close_facts(uuid,uuid,text)','execute') OR has_function_privilege('service_role','persist_historical_income_review(uuid,uuid,uuid,jsonb)','execute');"),'f');
    assert.equal(env.sql("SELECT budget_historical_close_facts('"+randomUUID()+"','"+scope+"','"+month+"') IS NULL;"),'t');
    assert.equal(env.sql("SELECT position('IF p_name=''correct_budget_historical_income'' OR' in pg_get_functiondef('commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb)'::regprocedure))>0;"),'t');
    await ok(env.api('/settings/categories/7104/unused-balance-policy',{policy:'return_to_unallocated',savings_account_id:null},'PUT'));
    const pathHistory='/budgets/funded/month-close/historical';
    const historyReview=await ok(env.api(pathHistory+'?month='+month));
    const recorded=historyReview.original_legs.find(l=>l.category==='7104');
    assert.equal(recorded.account.id,accountId);
    assert.equal(historyReview.plan.categories.find(c=>String(c.category_id)==='7104').policy,'savings_account');
    assert.equal(historyReview.can_apply,false);
    assert.ok(historyReview.blockers.some(b=>b.code==='savings'));
    const unsafe=await register(pathHistory,{source_month:month,reason:'Protected cash',confirmed:true,preview_fingerprint:historyReview.fingerprint});
    assert.equal((await env.api(pathHistory,unsafe)).status,409);assert.equal(rows(),before);
  } finally {await env.stop();}
});
