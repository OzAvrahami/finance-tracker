'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {createClient}=require('@supabase/supabase-js');
const {start}=require('./helpers/refundEnvironment');
const identity={
  signature: require('../modules/budget/commands/fingerprint').signature,
  commandClient: require('../modules/budget/commands/registry').commandClient,
};

test('forecast upgrade, scoped drafts, immutable approval and signed revisions share the financial receipt transaction',async()=>{
  const fresh=process.env.BUDGET_FORECAST_VERIFY_FRESH==='1';
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,...(!fresh && {schemaBoundary:'-- Migration 071:'})});
  const month='2026-01';
  const route='/budgets/forecasts/'+month;
  try {
    const migration=readFileSync(path.join(__dirname,'../migrations/071_budget_forecast_reviews.sql'),'utf8');
    if (!fresh) {
      assert.match(env.sqlFailure(migration.replace('COMMIT;','SELECT 1/0; COMMIT;')).stderr,/division by zero/);
      assert.equal(env.sql("SELECT to_regclass('public.budget_forecast_reviews') IS NULL;"),'t');
      env.sql(migration);
    }
    for (const role of ['anon','authenticated','service_role']) {
      assert.equal(env.sql(`SELECT has_table_privilege('${role}','budget_forecast_reviews','UPDATE') OR has_table_privilege('${role}','budget_forecast_reviews','INSERT') OR has_table_privilege('${role}','budget_forecast_reviews','DELETE');`),'f');
    }
    env.sql("NOTIFY pgrst,'reload schema';");
    const actor=env.session.user.id,scope=randomUUID();
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');
      INSERT INTO budget_income_revisions(scope_id,sequence,kind,subject,actor_id,value,reason)
      VALUES ('${scope}',1,'category','101','${actor}','{"included":true}','salary eligible'),
      ('${scope}',2,'coverage','2025-10','${actor}','{"status":"attested"}','all accounts checked'),
      ('${scope}',3,'coverage','2025-11','${actor}','{"status":"verified"}','independent synthetic import'),
      ('${scope}',4,'coverage','2025-12','${actor}','{"status":"attested"}','all accounts checked');
      INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
      SELECT '2025-10-31','income',0.03,101 FROM generate_series(1,1100);
      INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id)
      VALUES(8100,'2025-11-01','income',40000,101),(8101,'2026-01-01','income',5,101);
      INSERT INTO budget_income_revisions(scope_id,sequence,kind,subject,actor_id,value,reason)
      SELECT '${scope}',5,'receipt','8100','${actor}',jsonb_build_object('created',created_at,'excluded',true,'exclusion_reason','exceptional salary'),'review' FROM transactions WHERE id=8100;`);
    const db=createClient(env.url,env.service,{auth:{persistSession:false}});
    const query=async()=>{const r=await env.api(route);assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
    let ready;
    for(let i=0;i<50;i++){
      ready=await db.rpc('budget_forecast_history',{p_actor:actor,p_scope:scope,p_month:month,p_before:null});
      if(!ready.error)break;
      assert.equal(ready.error.code,'PGRST202',JSON.stringify(ready.error));
      await new Promise(r=>setTimeout(r,100));
    }
    assert.ifError(ready.error);
    const counts=()=>env.sql("SELECT (SELECT count(*) FROM budget_funding_entries)||'|'||(SELECT count(*) FROM transactions)||'|'||(SELECT sum(total_amount) FROM transactions);");
    const baseline=counts(),financialCash=()=>env.sql(`SELECT md5(jsonb_build_array(
      (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM transactions t),
      (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM payment_sources p),
      (SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM savings_accounts a),
      (SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM loans l))::text);`);
    let v=await query();
    assert.equal(v.calculation.months[0].eligible_count,1100);
    assert.equal(v.calculation.months[1].receipts[0].exclusion_reason,'exceptional salary');
    assert.equal(v.calculation.months[2].zero_income,true);assert.equal(v.calculation.suggested_total,'11.00');
    assert.deepEqual(v.actual.map(r=>r.id),['8101']);
    const write=(state,lines,note='explicit synthetic review')=>env.api(route+'/draft',{fingerprint:state.fingerprint,lines,note,coverage_confirmed:true},'PUT');
    let lines=[...v.lines,{id:'extra',label:'One-time allowance',kind:'once',source:null,category:'101',dates:['2026-01-31'],amount:'9.00'}];
    const races=await Promise.all([write(v,lines),write(v,lines)]);
    assert.deepEqual(races.map(r=>r.status).sort(),[200,409],JSON.stringify(races));
    assert.equal(counts(),baseline);
    env.sql("INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES('2025-10-01','income',3,101);");
    v=await query();
    assert.equal(v.origin.suggested_total,'11.00');assert.equal(v.calculation.suggested_total,'12.00');
    assert.equal(v.lines[0].amount,'11.00');assert.equal(v.lines[1].kind,'once');
    const cashBefore=financialCash();
    const manual={month,amount:'7.00',source_label:'Independent manual funding'};
    const manualRoute='/budgets/funded/funding';
    const registeredManual=await env.api(manualRoute+'?budget_intent=register',{...manual,registration_nonce:'reg1.'+randomUUID()});
    assert.equal(registeredManual.status,200);
    const add=await env.api(manualRoute,{...manual,request_key:registeredManual.body.request_key});
    assert.equal(add.status,200,JSON.stringify(add.body));
    assert.equal((await env.api(route+'/preview',{fingerprint:v.fingerprint})).status,409);
    v=await query();
    const unchecked=await env.api(route+'/preview',{fingerprint:v.fingerprint});
    assert.equal(unchecked.body.baseline.manual,'7.00');
    assert.ok(unchecked.body.blockers.some(s=>s.includes('מקדמה')));
    const originalManual=()=>env.sql("SELECT to_jsonb(e)::text FROM budget_funding_entries e WHERE source_kind='manual_available_funds';");
    const manualBefore=originalManual();
    const input=()=>({fingerprint:v.fingerprint,confirmed:true,independent_reviewed:true});
    const command=async()=>{
      const body=input();
      const nonce='reg1.'+randomUUID();
      const registered=await env.api(route+'/approve?budget_intent=register',{...body,registration_nonce:nonce});
      assert.equal(registered.status,200,JSON.stringify(registered.body));
      const wire=registered.body.request_key;
      const key=wire.slice(4);
      const hash=identity.signature('POST','/api'+route+'/approve',body);
      const ctx={p_actor:actor,p_scope:scope,p_key:key,p_hash:hash};
      // This double stands at the future durable-reconciliation boundary. It supplies an explicit reviewed partial receipt.
      const receiptBoundary=async(state,preview)=>({fingerprint:state.view.fingerprint,effective_target:preview.reviewed.total,
        remaining:state.view.lines.map((line,index)=>({line_id:line.id,amount:index===0 ?
          require('../utils/money').subtract(line.amount,'5.00') : line.amount})),
        decisions:preview.actual.map(r=>({id:r.id,disposition:'matched_partial',line_id:state.view.lines[0].id,amount:r.amount,evidence:'synthetic owner-confirmed receipt'}))});
      const run=(boundary=receiptBoundary)=>identity.commandClient(db,ctx,{forecastReceiptBoundary:boundary}).rpc('approve_budget_forecast',
        {p_request_key:key,p_month:month,input:body});
      return {body,key,wire,run,ctx,receiptBoundary};
    };
    const first=await command();
    const competing=await command();
    await assert.rejects(first.run(async state=>({fingerprint:state.view.fingerprint,decisions:[]})),e=>e.status===409);
    await assert.rejects(first.run(async(state,preview)=>({fingerprint:state.view.fingerprint,effective_target:preview.reviewed.total,
      decisions:preview.actual.map(r=>({id:r.id,amount:r.amount,line_id:state.view.lines[0].id,disposition:'matched_partial',evidence:'test'})),
      remaining:state.view.lines.map(line=>({line_id:line.id,amount:line.amount}))})),e=>e.status===409);
    assert.equal((await env.api(route+'/approve',{...first.body,confirmed:false,request_key:first.wire})).status,409);
    assert.equal((await env.api(route+'/approve',{...first.body,request_key:first.wire})).status,409);
    assert.equal(env.sql('SELECT count(*) FROM budget_funding_entries;'),'1');
    // Fail after the funding writer and review append, during receipt commit.
    env.sql("CREATE FUNCTION fail_forecast_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic rollback'; END $$; CREATE TRIGGER fail_forecast_test BEFORE UPDATE OF result ON budget_command_receipts FOR EACH ROW EXECUTE FUNCTION fail_forecast_test();");
    const rollback=await first.run();assert.ok(rollback.error,JSON.stringify(rollback));assert.match(rollback.error.message,/synthetic rollback/);
    assert.equal(env.sql("SELECT count(*) FROM budget_forecast_reviews WHERE state='approved';"),'0');
    assert.equal(env.sql('SELECT count(*) FROM budget_funding_entries;'),'1');
    env.sql('DROP TRIGGER fail_forecast_test ON budget_command_receipts;');
    const results=await Promise.all([first.run(),first.run()]);for(const r of results) assert.ifError(r.error);
    assert.deepEqual(results[0].data,results[1].data);
    await assert.rejects(competing.run(),e=>e.status===409);
    const recovery=await env.api('/budgets/funded/receipts/'+first.wire);
    assert.equal(recovery.body.state,'committed');assert.deepEqual(recovery.body.result,results[0].data);
    assert.equal(env.sql('SELECT sum(amount_delta) FROM budget_funding_entries;'),'27.00');
    v=await query();assert.equal(v.previous_approval.total,'20.00');
    assert.equal((await write(v,[{...v.lines[0],amount:'17.00'}])).status,200);
    v=await query();
    const second=await command();
    const otherRevision=await command();
    const revisionRace=await Promise.allSettled([second.run(),otherRevision.run()]);
    assert.equal(revisionRace.filter(r=>r.status==='fulfilled' && !r.value.error).length,1,JSON.stringify(revisionRace));
    assert.ok(revisionRace.some(r=>r.reason?.status===409 || r.value?.error?.code==='PT409'),JSON.stringify(revisionRace));
    assert.equal(env.sql('SELECT string_agg(amount_delta::text,\',\' ORDER BY id) FROM budget_funding_entries;'),'7.00,20.00,-3.00');
    const h=await env.api(route+'/history');assert.equal(h.status,200);
    assert.deepEqual(h.body.filter(r=>r.state==='approved').map(r=>r.snapshot.total),['17.00','20.00']);
    assert.equal(h.body.at(-1).snapshot.origin.suggested_total,'11.00');
    assert.equal(financialCash(),cashBefore);
    assert.equal(originalManual(),manualBefore);
    v=await query();
    assert.equal((await write(v,v.lines)).status,200);
    v=await query();
    const staleCommand=await command();
    const frozen=await require('../modules/budget/forecast/approval').prepareApproval(db,staleCommand.ctx,
      {p_month:month,input:staleCommand.body},staleCommand.receiptBoundary);
    env.sql("INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES('2026-01-15','income',1,101);");
    const staleCommit=await db.rpc('commit_owned_budget_command',{...staleCommand.ctx,p_name:'approve_budget_forecast',p_args:frozen.args});
    assert.equal(staleCommit.error?.code,'PT409',JSON.stringify(staleCommit));
    assert.equal(env.sql("SELECT count(*) FROM budget_forecast_reviews WHERE state='approved';"),'2');
    assert.equal(env.sql('SELECT sum(amount_delta) FROM budget_funding_entries;'),'24.00');
    env.sql(`UPDATE budget_command_authority SET actor_id=gen_random_uuid() WHERE scope_id='${scope}';`);
    assert.equal((await env.api(route+'/history')).status,403);
    assert.equal((await env.api('/budgets/funded/receipts/'+first.wire)).status,403);
  } finally { await env.stop(); }
});
