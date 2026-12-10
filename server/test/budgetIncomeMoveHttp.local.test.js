'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {createClient} = require('@supabase/supabase-js');
const {start} = require('./helpers/refundEnvironment');
const processing = {
  processMonth: require('../modules/budget/income/processing').processMonth,
  review: require('../modules/budget/income/review').review,
};

test('disposable HTTP activation fences old claims, atomically processes moved receipts and protects closed history',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,incomeFunding:true});
  try {
    const actor=env.session.user.id,scope=randomUUID(),principal={p_actor:actor,p_scope:scope};
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
    const db=createClient(env.url,env.service,{auth:{persistSession:false}});
    const url=m=>'/budgets/forecasts/'+m;
    const ok=async p=>{const r=await p;assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
    const register=async(path,input)=>{const v=await ok(env.api(path+'?budget_intent=register',{...input,registration_nonce:'reg1.'+randomUUID()}));return {...input,request_key:v.request_key};};
    const submit=async(path,input)=>ok(env.api(path,await register(path,input)));
    const src='2026-11',dst='2026-12';
    for(const month of [src,dst]) {
      let state=await ok(env.api(url(month)));
      await ok(env.api(url(month)+'/draft',{fingerprint:state.fingerprint,lines:[],note:'Reviewed empty month',coverage_confirmed:true},'PUT'));
      state=await ok(env.api(url(month)));
      const input={fingerprint:state.fingerprint,independent_reviewed:true};
      const preview=await ok(env.api(url(month)+'/preview',input));assert.equal(preview.can_publish,true);
      await submit(url(month)+'/approve',{...input,receipt_fingerprint:preview.receipt_fingerprint,confirmed:true});
    }
    async function include(month,id) {
      const view=await ok(env.api(url(month)+'/receipts'));
      const input={kind:'receipt',subject:String(id),action:'include',reason:'Reviewed genuine income',confirmed:true,fingerprint:view.fingerprint};
      const preview=await ok(env.api(url(month)+'/receipts/preview',input));
      return submit(url(month)+'/receipts/review',{...input,impact_fingerprint:preview.impact_fingerprint});
    }
    env.sql("INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(8124,'2026-11-20','income',100,101);");
    await include(src,8124);
    const count=()=>env.sql("SELECT coalesce(sum(amount_delta),0)::text FROM budget_funding_entries;");
    assert.equal(count(),'100.00');
    const run=month=>processing.processMonth(db,principal,month,{allowFunding:true});
    await run(src);await run(dst);
    env.sql("UPDATE transactions SET transaction_date='2026-12-01' WHERE id=8124;");
    const allocation='/budgets/funded/categories';
    const pendingDebit=await register(allocation,{month:src,category_id:100,starting_amount:'10.00'});
    const blocked=await env.api(allocation,pendingDebit);assert.equal(blocked.status,409,JSON.stringify(blocked.body));
    assert.equal(count(),'100.00');
    const moved=await processing.review(db,principal,dst);assert.deepEqual(moved.work.pending_peers,[src]);
    let old=await processing.review(db,principal,src);
    const claim=await db.rpc('claim_budget_income_job',{...principal,p_month:src,p_generation:old.work.generation});
    assert.ok(claim.data);
    env.sql("UPDATE transactions SET description='Synthetic evidence correction' WHERE id=8124; UPDATE budget_income_generations SET lease_until=clock_timestamp()-interval '1 second' WHERE token='"+claim.data+"';");
    const stale=await db.rpc('finish_budget_income_job',{...principal,p_month:src,p_generation:old.work.generation,p_token:claim.data,
      p_key:randomUUID(),p_digest:'a'.repeat(64),p_evidence:{},p_expected:old.inputs.funding,p_effect:null});
    assert.equal(stale.error?.code,'PT409');
    env.sql("CREATE FUNCTION fail_second_month() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.month_start='2026-12-01' THEN RAISE EXCEPTION 'second month rollback'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_peer BEFORE INSERT ON budget_income_results FOR EACH ROW EXECUTE FUNCTION fail_second_month();");
    await assert.rejects(run(src),e=>e.message.includes('second month rollback'));assert.equal(count(),'100.00');
    env.sql("DROP TRIGGER fail_peer ON budget_income_results; UPDATE budget_income_generations SET retry_after=NULL;");
    await run(dst);assert.equal(count(),'0.00');
    await include(dst,8124);assert.equal(count(),'100.00');
    await run(dst);
    env.sql("INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason) SELECT id,gen_random_uuid(),'synthetic-historical-close','month_close','2026-12-01','Recorded before correction' FROM budget_months WHERE month_start='2026-12-01';");
    env.sql("UPDATE transactions SET total_amount=90 WHERE id=8124;");
    const historical=await run(dst);
    assert.equal(historical.status,'historical_review');assert.equal(count(),'100.00');
    assert.equal(historical.corrections.at(-1).after.amount,'90');
    assert.equal(env.sql("SELECT count(*) FROM budget_operations WHERE request_fingerprint='synthetic-historical-close';"),'1');

    // Closing the destination later cannot invalidate an already settled move.
    assert.deepEqual((await processing.review(db,principal,src)).work.related_closed_months,[]);
    env.sql("UPDATE transactions SET transaction_date='2026-11-25' WHERE id=8124;");
    const frozen=await run(src);
    assert.deepEqual(frozen.affected_closed_months,[dst]);
    assert.equal(frozen.status,'historical_review');assert.equal(count(),'100.00');
    const repaired=await processing.processMonth(db,principal,src,{repair:true,allowFunding:true});
    assert.equal(repaired.status,'historical_review');assert.equal(count(),'100.00');

    const march='2027-03',future=url(march);
    env.sql("INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(8125,'2027-03-01','income',60,101);");
    const line={id:'salary',source:null,label:'Synthetic monthly salary',category:'101',kind:'manual',amount:'100.00',dates:[]};
    const save=async lines=>{const view=await ok(env.api(future));await ok(env.api(future+'/draft',{fingerprint:view.fingerprint,lines,note:'Source review',coverage_confirmed:true},'PUT'));};
    const review=async choice=>{
      const state=await ok(env.api(future+'/receipts'));
      const input={...choice,reason:'Verified source evidence',confirmed:true,fingerprint:state.fingerprint};
      const p=await ok(env.api(future+'/receipts/preview',input));
      return submit(future+'/receipts/review',{...input,impact_fingerprint:p.impact_fingerprint});
    };
    const approve=async()=>{
      const view=await ok(env.api(future));
      const input={fingerprint:view.fingerprint,independent_reviewed:true};
      const p=await ok(env.api(future+'/preview',input)); assert.equal(p.can_publish,true,JSON.stringify(p));
      await submit(future+'/approve',{...input,receipt_fingerprint:p.receipt_fingerprint,confirmed:true});
    };
    await save([line]);await review({kind:'receipt',subject:'8125',action:'match',line_id:line.id});
    await approve();assert.equal(count(),'200.00');
    await review({kind:'line',subject:line.id,action:'complete'});assert.equal(count(),'160.00');
    await save([{...line,amount:'120.00'},{...line,id:'extra',kind:'once',amount:'20.00'}]);
    await approve();assert.equal(count(),'180.00');
    const history=await ok(env.api(future+'/history'));
    assert.deepEqual(history.filter(row=>row.state==='approved').map(row=>row.snapshot.total),['140.00','100.00']);
    assert.equal(env.sql('SELECT count(*) FROM transactions WHERE id=8125;'),'1');
  } finally {await env.stop();}
});
