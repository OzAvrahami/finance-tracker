'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createClient}=require('@supabase/supabase-js');
const {start}=require('./helpers/refundEnvironment');
const {processMonth}=require('../modules/budget/income/processing');

test('final close reviews 30,000 against exact receipts and atomically records a zero-transfer close',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,incomeFunding:true});
  const ok=async promise=>{const r=await promise;assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
  const register=async(route,input)=>{const i=await ok(env.api(route+'?budget_intent=register',{...input,registration_nonce:'reg1.'+randomUUID()}));return {...input,request_key:i.request_key};};
  const submit=async(route,input)=>ok(env.api(route,await register(route,input)));
  try {
    const month=env.sql("SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');");
    const scope=randomUUID(),actor=env.session.user.id,db=createClient(env.url,env.service,{auth:{persistSession:false}});
    env.sql("INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('"+scope+"','"+actor+"');");
    const url='/budgets/forecasts/'+month,close='/budgets/funded/month-close/apply';
    const preview=()=>ok(env.api('/budgets/funded/month-close/preview?month='+month));
    const run=()=>processMonth(db,{p_actor:actor,p_scope:scope},month,{allowFunding:true});
    const decide=async input=>{
      const v=await ok(env.api(url+'/receipts'));
      const body={...input,reason:'Synthetic final review',confirmed:true,fingerprint:v.fingerprint};
      const impact=await ok(env.api(url+'/receipts/preview',body));
      return submit(url+'/receipts/review',{...body,impact_fingerprint:impact.impact_fingerprint});
    };
    let state=await ok(env.api(url));
    await ok(env.api(url+'/draft',{fingerprint:state.fingerprint,lines:[{id:'salary',source:null,category:'101',label:'משכורת',amount:'30000.00',kind:'manual',dates:[month+'-04']}],
      note:'Synthetic complete monthly expectation',coverage_confirmed:true},'PUT'));
    state=await ok(env.api(url));const input={fingerprint:state.fingerprint,independent_reviewed:true};
    const forecast=await ok(env.api(url+'/preview',input));
    await submit(url+'/approve',{...input,confirmed:true,receipt_fingerprint:forecast.receipt_fingerprint});
    await run();
    await submit('/budgets/funded/funding',{month,amount:'40.00',source_label:'Independent synthetic funding'});
    env.sql("INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(7901,'"+month+"-04','income',27500.005,101),(7902,'"+month+"-05','income',50,101);");
    assert.equal((await preview()).can_apply,false);
    await decide({kind:'receipt',subject:'7901',action:'match',line_id:'salary'});
    await decide({kind:'receipt',subject:'7902',action:'exclude'});
    await run();
    assert.ok((await preview()).blockers.some(b=>b.code==='INCOME_REMAINING'));
    await decide({kind:'line',subject:'salary',action:'no_more'});await run();
    let p=await preview();
    assert.equal(p.can_apply,true,JSON.stringify(p.blockers));
    assert.equal(p.zero_transfer,true);
    const s=p.final_income.snapshot;
    assert.deepEqual([s.original_approved,s.included,s.excluded,s.remaining,s.supported,s.remainder,s.funding.manual],
      ['30000.00','27500.005','50.00','0.00','27500.00','0.005','40.00']);
    const stale=await register(close,{source_month:month,preview_fingerprint:p.fingerprint});
    env.sql("UPDATE transactions SET total_amount=27500.009 WHERE id=7901;");
    assert.equal((await env.api(close,stale)).status,409);
    assert.equal(env.sql("SELECT count(*) FROM budget_operations WHERE operation_type='month_close';"),'0');
    await decide({kind:'receipt',subject:'7901',action:'match',line_id:'salary'});await run();p=await preview();
    assert.equal(p.final_income.snapshot.remainder,'0.009');
    const confirmed=await register(close,{source_month:month,preview_fingerprint:p.fingerprint});
    const counts=()=>env.sql("SELECT jsonb_build_array((SELECT count(*) FROM transactions),(SELECT count(*) FROM budget_movements),(SELECT count(*) FROM budget_funding_entries),(SELECT count(*) FROM savings_entries));");
    const before=counts();
    env.sql("CREATE FUNCTION synthetic_close_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic close failure'; END $$; CREATE TRIGGER synthetic_close_fail BEFORE UPDATE ON budget_command_receipts FOR EACH ROW WHEN (NEW.command_type='POST /api/budgets/funded/month-close/apply' AND NEW.result IS NOT NULL) EXECUTE FUNCTION synthetic_close_fail();");
    const failed=await env.api(close,confirmed);
    assert.ok(failed.status>=400,JSON.stringify(failed.body));
    assert.equal(env.sql("SELECT count(*) FROM budget_operations WHERE operation_type='month_close';"),'0');
    assert.equal(counts(),before);
    env.sql('DROP TRIGGER synthetic_close_fail ON budget_command_receipts;');
    const [a,b]=await Promise.all([ok(env.api(close,confirmed)),ok(env.api(close,confirmed))]);
    assert.equal(a.batch_id,b.batch_id);assert.equal(counts(),before);
    assert.equal(a.income_finalization.income.remainder,'0.009');
    p=await preview();assert.equal(p.close_lifecycle,'closed');assert.equal(p.can_apply,false);
    assert.equal(p.close_history[0].finalization.zero_transfer,true);
    assert.equal((await ok(env.api(close,confirmed))).batch_id,a.batch_id);
    assert.equal((await env.api(close,await register(close,{source_month:month,preview_fingerprint:p.fingerprint}))).status,409);
    await submit('/budgets/funded/month-close/batches/'+a.batch_id+'/reverse',{reason:'Synthetic full reversal'});
    assert.equal((await preview()).close_lifecycle,'fully_reversed');
    assert.equal(counts(),before);
    await run();
    const historical='/budgets/funded/month-close/historical';
    const review=await ok(env.api(historical+'?month='+month));
    assert.equal(review.can_apply,true,JSON.stringify(review.blockers));
    assert.equal(review.zero_transfer,true);
    const corrected=await submit(historical,{source_month:month,preview_fingerprint:review.fingerprint,confirmed:true,reason:'Reviewed zero-transfer correction'});
    assert.equal(corrected.income_finalization.income.remainder,'0.009');
    assert.equal(counts(),before);
    assert.equal((await preview()).close_lifecycle,'reclosed');
    assert.equal((await run()).status,'reconciled');
  } finally {await env.stop();}
});
