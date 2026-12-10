'use strict';

const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createClient}=require('@supabase/supabase-js');
const {start}=require('./refundEnvironment');
const {processMonth}=require('../../modules/budget/income/processing');

module.exports=async function verifyHistoricalMove(allocated) {
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,incomeFunding:true});
  try {
    const db=createClient(env.url,env.service,{auth:{persistSession:false}});
    const principal={p_scope:randomUUID(),p_actor:env.session.user.id};
    env.sql("INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('"+principal.p_scope+"','"+principal.p_actor+"');");
    const [source,destination]=JSON.parse(env.sql("SELECT jsonb_build_array(to_char(current_date-interval '1 month','YYYY-MM'),to_char(current_date,'YYYY-MM'));"));
    const forecast=m=>'/budgets/forecasts/'+m;
    const ok=async p=>{const r=await p;assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
    const register=async(path,b)=>({...b,request_key:(await ok(env.api(path+'?budget_intent=register',{...b,registration_nonce:'reg1.'+randomUUID()}))).request_key});
    const submit=async(path,b)=>ok(env.api(path,await register(path,b)));
    const run=m=>processMonth(db,principal,m,{allowFunding:true});
    for(const month of [source,destination]) {
      const path=forecast(month);
      let f=await ok(env.api(path));
      await ok(env.api(path+'/draft',{fingerprint:f.fingerprint,lines:[],coverage_confirmed:true,note:'Explicit empty forecast'},'PUT'));
      f=await ok(env.api(path)); const input={fingerprint:f.fingerprint,independent_reviewed:true};
      const p=await ok(env.api(path+'/preview',input));
      await submit(path+'/approve',{...input,receipt_fingerprint:p.receipt_fingerprint,confirmed:true});
    }
    env.sql("INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(9701,'"+source+"-04','income',100.005,101);");
    const receipt=forecast(source)+'/receipts',rev=await ok(env.api(receipt));
    const choice={kind:'receipt',subject:'9701',action:'include',reason:'Verified receipt',fingerprint:rev.fingerprint,confirmed:true};
    const decision=await ok(env.api(receipt+'/preview',choice));
    await submit(receipt+'/review',{...choice,impact_fingerprint:decision.impact_fingerprint});
    if(allocated==='80.00') {
      await run(source);
      await submit('/budgets/funded/categories',{month:source,category_id:100,starting_amount:allocated});
      env.sql("INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES('"+source+"-10','expense',80,100);");
    }
    await run(source);await run(destination);
    const close='/budgets/funded/month-close',getClose=()=>ok(env.api(close+'/preview?month='+source));
    const ordinary=await getClose();assert.equal(ordinary.zero_transfer,true);assert.equal(ordinary.can_apply,true);
    const original=await submit(close+'/apply',{source_month:source,preview_fingerprint:ordinary.fingerprint});
    env.sql("UPDATE transactions SET transaction_date='"+destination+"-04' WHERE id=9701;");
    assert.equal((await run(source)).status,'historical_review');
    const endpoint=close+'/historical/income';
    const input={source_month:source,choices:[{month:destination,kind:'receipt',subject:'9701',action:'include'}],reason:'Preserve the corrected reporting date'};
    const p=await ok(env.api(endpoint+'/preview',input));assert.equal(p.can_apply,true,JSON.stringify(p.blockers));
    assert.deepEqual(p.months.map(m=>[m.month,m.projection.delta]),[[source,'-100.00'],[destination,'100.00']]);
    const signed=await register(endpoint,{...input,confirmed:true,preview_fingerprint:p.fingerprint});
    const ledger=()=>env.sql("SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY id),'[]') FROM budget_funding_entries f;");
    const before=ledger();
    const unauthorized=await db.rpc('owned_budget_receipt',{p_actor:randomUUID(),p_scope:principal.p_scope,p_key:signed.request_key.slice(4)});
    assert.ok(unauthorized.error || !unauthorized.data);
    assert.equal((await env.api(endpoint,{...signed,reason:'Conflicting historical correction'})).status,409);
    assert.equal(ledger(),before);
    env.sql("CREATE FUNCTION fail_historical_peer() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.month_start='"+destination+"-01' THEN RAISE EXCEPTION 'injected peer persistence failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_historical_peer BEFORE INSERT ON budget_income_results FOR EACH ROW EXECUTE FUNCTION fail_historical_peer();");
    assert.ok((await env.api(endpoint,signed)).status>=400);assert.equal(ledger(),before);
    env.sql('DROP TRIGGER fail_historical_peer ON budget_income_results;');
    const [a,b]=await Promise.all([ok(env.api(endpoint,signed)),ok(env.api(endpoint,signed))]);assert.deepEqual(a,b);
    assert.deepEqual([a.historical_income[source].effect.after,a.historical_income[destination].effect.after],[allocated,'100.00']);
    const current=await ok(env.api('/budgets/funded/funding?month='+source));
    assert.deepEqual([current.allocated,current.outstanding,current.spendable],[allocated,allocated,'0.00']);
    assert.equal((await run(source)).status,'reconciled');assert.equal((await run(destination)).status,'reconciled');
    assert.deepEqual((await getClose()).close_history[0].finalization,original.income_finalization);
    assert.equal((await getClose()).can_apply,false);
    assert.equal(env.sql("SELECT transaction_date||'|'||total_amount::text FROM transactions WHERE id=9701;"),destination+'-04|100.005');
  } finally {await env.stop();}
};
