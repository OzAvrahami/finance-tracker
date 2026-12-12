'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { start } = require('./helpers/refundEnvironment');

test('070 upgrade preserves cash and funding through owner-scoped concurrent income configuration',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,schemaBoundary:'-- Migration 070:'});
  const route='/budgets/income-configuration';
  try {
    env.sql(`INSERT INTO categories(id,name,type) VALUES(7901,'Synthetic salary','income');
      INSERT INTO transactions(id,transaction_date,charge_date,movement_type,category_id,total_amount)
        VALUES(7901,'2024-05-31','2024-06-01','income',7901,40000.00);
      INSERT INTO budget_command_authority(scope_id,actor_id) VALUES(gen_random_uuid(),'${env.session.user.id}');`);
    env.sql(`INSERT INTO loans(id,name,original_amount,current_balance,total_installments,remaining_installments,calculation_mode)
      VALUES(7999,'Synthetic loan',1500,1400,15,14,'loan_payments');
      INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id,payment_source_id,loan_id)
        VALUES(7999,'2024-05-10','expense',100,100,14,7999);
      INSERT INTO loan_payments(loan_id,transaction_id,installment_number,payment_date,payment_amount,principal_amount,interest_amount,source_kind)
        VALUES(7999,7999,1,'2024-05-10',100,100,0,'existing_transaction');
      SELECT create_savings_account(gen_random_uuid(),'{"name":"Independent savings","opened_on":"2024-01-01","tracking_start_date":"2024-01-01"}',
        '75.00','0',NULL);`);
    const reported=async()=>{
      const response=await env.api('/transactions?from=2024-05-01&to=2024-05-31&includeTotals=true');
      assert.equal(response.status,200,JSON.stringify(response.body));
      assert.equal(response.body.totals.income,40000);
      return response.body.totals;
    };
    const totals=await reported();
    const snapshot=()=>env.sql(`SELECT jsonb_build_array(
      (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM transactions t),
      (SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM categories c),
      (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM payment_sources p),
      (SELECT count(*) FROM budget_operations),(SELECT count(*) FROM budget_funding_entries),
      (SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM savings_accounts a),(SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM savings_entries e),
      (SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM loans l),(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM loan_payments p));`);
    const prior=snapshot();
    const migration=fs.readFileSync(path.join(__dirname,'../migrations/070_budget_income_configuration.sql'),'utf8').replaceAll('\r\n','\n');
    assert.match(env.sqlFailure(migration.replace('COMMIT;', 'SELECT 1/0; COMMIT;')).stderr,/division by zero/);
    assert.equal(env.sql("SELECT to_regclass('public.budget_income_revisions') IS NULL;"),'t');
    env.sql(migration+"\nNOTIFY pgrst,'reload schema';");
    const rpcUrl=env.url+'/rest/v1/rpc/budget_income_facts';
    const principal={p_actor:env.session.user.id,p_scope:env.sql('SELECT scope_id FROM budget_command_authority;')};
    for (let i=0;i<50;i++) {
      const probe=await fetch(rpcUrl,{method:'POST',headers:{apikey:env.service,Authorization:'Bearer '+env.service,'Content-Type':'application/json'},
        body:JSON.stringify({...principal,p_ids:[7901],p_month:'2024-05-01'})});
      if (probe.ok) break;
      const error=await probe.json();
      assert.ok(i<49 && error.code==='PGRST202',JSON.stringify(error));
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    const ids=['7901'],month='2024-05';
    const read=async()=>{const r=await env.api(route+'?ids=7901&month='+month);assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
    const write=(command,fp)=>env.api(route,{ids,month,command:{...command,fingerprint:fp,reason:command.reason||'Synthetic evidence'}},'PUT');
    async function save(kind,subject,value,reason) {
      const r=await write({kind,subject,value,reason},(await read()).fingerprint);
      assert.equal(r.status,200,JSON.stringify(r.body));
    }
    let data=await read();
    assert.equal(data.receipts[0].historically_eligible,false);
    assert.equal(data.categories.find(c=>c.id==='7901').included,null);
    const category={kind:'category',subject:'7901',value:{included:true}};
    const race=await Promise.all([write(category,data.fingerprint),write(category,data.fingerprint)]);
    assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
    assert.equal((await read()).receipts[0].historically_eligible,true);
    await save('exclusion','7901',{excluded:true},'Exceptional salary');
    assert.equal((await read()).receipts[0].historically_eligible,false);
    await save('exclusion','7901',{excluded:false});
    const sourceA=randomUUID(),sourceB=randomUUID();
    const source={name:'A',category:'7901',active:true,pattern:'temporary',start:'2024-05-01',end:'2024-06-30',expected:'2024-05-31',schedule:'Two receipts',evidence:'Owner checked payer reference'};
    await save('source',sourceA,source);
    await save('source',sourceB,{...source,name:'B'});
    assert.equal((await read()).receipts[0].association,null);
    await save('association','7901',{source:sourceA},'Confirmed payer A');
    await save('association','7901',{source:sourceB},'Corrected after reviewing statement');
    await save('source',sourceB,{...source,name:'Renamed',active:false});
    assert.equal((await read()).receipts[0].association.id,sourceB);
    const history=await env.api(route+'?history=receipt&subject=7901');
    assert.equal(history.status,200);
    assert.deepEqual(history.body.slice(0,2).map(r=>r.value.association.id),[sourceB,sourceA]);
    assert.equal(history.body[0].actor_id,env.session.user.id);
    assert.equal((await read()).coverage.status,'unknown');
    assert.equal((await write({kind:'coverage',subject:month,value:{status:'verified'}},(await read()).fingerprint)).status,400);
    await save('coverage',month,{status:'incomplete'});
    await save('coverage',month,{status:'attested',confirmed:true},'All household accounts and sources reviewed');
    data=await read();
    assert.equal(data.coverage.zero_income,false);
    assert.equal(data.coverage.actor,env.session.user.id);
    const count=()=>env.sql('SELECT count(*) FROM budget_income_revisions;');
    const before=count();
    env.sql("ALTER TABLE budget_income_revisions ADD CONSTRAINT reject_fixture CHECK(reason<>'Abort fixture') NOT VALID;");
    assert.ok((await write({...category,reason:'Abort fixture'},data.fingerprint)).status>=400);
    assert.equal(count(),before);
    assert.equal(snapshot(),prior);
    assert.deepEqual(await reported(),totals);
    // No import connector currently proves whole-household coverage. Exercise the trusted future adapter boundary explicitly.
    const domain=require('../modules/budget/income/configuration');
    async function serviceRpc(name,args) {
      const r=await fetch(env.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:env.service,Authorization:'Bearer '+env.service,'Content-Type':'application/json'},body:JSON.stringify(args)});
      assert.equal(r.status,200,await r.clone().text());
      return r.json();
    }
    const selection={...principal,p_ids:[],p_month:'2024-04-01'};
    const f=await serviceRpc('budget_income_facts',selection);
    const verifiedInput={kind:'coverage',subject:'2024-04',value:{status:'verified'},reason:'Complete synthetic manifest',fingerprint:domain.fingerprint(f)};
    const evidence=domain.plan(f,verifiedInput,'2024-04',{scope:principal.p_scope,month:'2024-04',wholeScope:true,reference:'fixture:all-accounts:2024-04'});
    await serviceRpc('append_budget_income_revision',{...selection,p_expected:f,...evidence});
    const stale = await fetch(env.url+'/rest/v1/rpc/append_budget_income_revision',{method:'POST',signal:AbortSignal.timeout(5000),
      headers:{apikey:env.service,Authorization:'Bearer '+env.service,'Content-Type':'application/json'},body:JSON.stringify({...selection,p_expected:f,...evidence})});
    assert.equal(stale.status,409);assert.equal((await stale.json()).code,'PT409');
    assert.equal(env.sql("SELECT count(*) FROM budget_income_revisions WHERE subject='2024-04';"),'1');
    const zero=(await env.api(route+'?month=2024-04')).body.coverage;
    assert.equal(zero.status,'verified');assert.equal(zero.zero_income,true);
    assert.equal(snapshot(),prior);
    for(const role of ['anon','authenticated','service_role']) assert.equal(env.sql(`SELECT has_table_privilege('${role}','budget_income_revisions','INSERT');`),'f');
    const other=await (await fetch(env.url+'/auth/v1/signup',{method:'POST',headers:{'Content-Type':'application/json',apikey:env.anon},body:JSON.stringify({email:'other-phase4@example.test',password:'Synthetic-other-123!'})})).json();
    for(const [method,query] of [['GET','?ids=7901'],['GET','?history=receipt&subject=7901'],['PUT','']]) {
      const r=await fetch(env.apiUrl+route+query,{method,headers:{Authorization:'Bearer '+other.access_token,'Content-Type':'application/json'},...(method==='PUT'?{body:JSON.stringify({ids,month,command:category})}:{})});
      assert.equal(r.status,403);
    }
  } finally {await env.stop();}
});
