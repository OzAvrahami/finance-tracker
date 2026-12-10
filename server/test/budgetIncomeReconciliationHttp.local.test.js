'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {createClient} = require('@supabase/supabase-js');
const {start} = require('./helpers/refundEnvironment');
const identity = {
  signature: require('../modules/budget/commands/fingerprint').signature,
  commandClient: require('../modules/budget/commands/registry').commandClient,
};
const processing = {
  approvalEvidence: require('../modules/budget/income/approvalEvidence').approvalEvidence,
  processMonth: require('../modules/budget/income/processing').processMonth,
};
const forecast = require('../modules/budget/forecast/review');

test('fresh or upgraded Budget resolves registered reviews, exact receipts, claims and recovery on real PostgreSQL',async()=>{
  const upgrade=process.env.BUDGET_INCOME_VERIFY_UPGRADE==='1';
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,...(upgrade && {schemaBoundary:'-- Migration 072:'})});
  try {
    if(upgrade) {
      const migration=readFileSync(path.resolve(__dirname,'../migrations/072_budget_income_reconciliation.sql'),'utf8');
      assert.match(env.sqlFailure(migration.replace('COMMIT;','SELECT 1/0; COMMIT;')).stderr,/division by zero/);
      assert.equal(env.sql("SELECT to_regclass('public.budget_income_generations') IS NULL;"),'t');
      env.sql(migration);env.sql("NOTIFY pgrst,'reload schema';");
    }
    const db=createClient(env.url,env.service,{auth:{persistSession:false}});
    const month='2026-12',scope=randomUUID(),actor=env.session.user.id;
    const route='/budgets/forecasts/'+month,principal={p_actor:actor,p_scope:scope};
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
    const captured=env.sql("SELECT c.relname FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE t.tgname='budget_income_change' ORDER BY c.relname;");
    assert.deepEqual(captured.split(/\r?\n/),['budget_forecast_reviews','budget_funding_entries','budget_income_reviews','budget_income_revisions',
      'categories','savings_entries','transaction_source_observations','transactions']);
    assert.equal(env.sql("SELECT has_table_privilege('authenticated','public.budget_income_results','SELECT') OR has_table_privilege('service_role','public.budget_income_reviews','INSERT') OR has_function_privilege('anon','public.claim_budget_income_job(uuid,uuid,text,bigint)','EXECUTE');"),'f');
    const ok=async promise=>{const res=await promise;assert.equal(res.status,200,JSON.stringify(res.body));return res.body;};
    async function submit(url,input) {
      const registered=await ok(env.api(url+'?budget_intent=register',{...input,registration_nonce:'reg1.'+randomUUID()}));
      return ok(env.api(url,{...input,request_key:registered.request_key}));
    }
    let state=await ok(env.api(route));
    const source=randomUUID();
    const config='/budgets/income-configuration';
    async function configure(kind,subject,value,ids=[]) {
      const view=await ok(env.api(config+'?month='+month+(ids.length?'&ids='+ids.join(','):'')));
      await ok(env.api(config,{month,ids,command:{kind,subject,value,reason:'Synthetic identity evidence',fingerprint:view.fingerprint}},'PUT'));
    }
    await configure('source',source,{name:'Synthetic salary',category:'101',active:true});
    const associate=id=>configure('association',String(id),{source},[String(id)]);
    state=await ok(env.api(route));
    const lines=[{id:'line',category:'101',source,dates:[],kind:'once',label:'Synthetic income',amount:'0.00'}];
    await ok(env.api(route+'/draft',{fingerprint:state.fingerprint,lines,note:'Verified manual expectation',coverage_confirmed:true},'PUT'));
    const get=()=>ok(env.api(route+'/receipts'));
    const decide=async(input)=>{const v=await get();
      const body={...input,reason:'Synthetic owner evidence',confirmed:true,fingerprint:v.fingerprint};
      const preview=await ok(env.api(route+'/receipts/preview',body));
      return submit(route+'/receipts/review',{...body,impact_fingerprint:preview.impact_fingerprint});};
    await decide({kind:'line',subject:'line',action:'complete'});
    let v=await get();
    assert.equal(v.sources[0].status,'complete');
    const f=await forecast.review(db,principal,month);
    const reviewed=await processing.approvalEvidence(db,principal,f);
    const body={fingerprint:f.view.fingerprint,receipt_fingerprint:reviewed.token,independent_reviewed:true,confirmed:true};
    const registered=await ok(env.api(route+'/approve?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()}));
    assert.equal((await env.api(route+'/approve',{...body,request_key:registered.request_key})).status,409);
    const ctx={...principal,p_key:registered.request_key.slice(4),p_hash:identity.signature('POST','/api'+route+'/approve',body)};
    const posted=await identity.commandClient(db,ctx,{forecastReceiptBoundary:processing.approvalEvidence}).rpc('approve_budget_forecast',
      {p_request_key:ctx.p_key,p_month:month,input:body});
    assert.ifError(posted.error);
    const total=()=>env.sql("SELECT coalesce(sum(amount_delta),0)::text FROM budget_funding_entries;");
    const process=()=>processing.processMonth(db,principal,month,{allowFunding:true});
    for(const id of [7901,7902]) {
      env.sql(`INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id)
        VALUES(${id},'2026-12-02','income',10.005,101);`);
      v=await get();assert.equal(v.receipts.at(-1).state,'unexpected');
      await associate(id);
      if(id===7902) {
        env.sql("CREATE FUNCTION synthetic_rollback() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic failure'; END $$; CREATE TRIGGER synthetic_fail BEFORE INSERT ON budget_income_results FOR EACH ROW EXECUTE FUNCTION synthetic_rollback();");
        const before=total(),count=env.sql("SELECT count(*) FROM budget_command_receipts WHERE command_type='system_income_reconciliation';");
        await assert.rejects(process(),e=>e.message.includes('synthetic failure'));
        assert.equal(total(),before);assert.equal(env.sql("SELECT count(*) FROM budget_command_receipts WHERE command_type='system_income_reconciliation';"),count);
        env.sql("DROP TRIGGER synthetic_fail ON budget_income_results; UPDATE budget_income_generations SET retry_after=NULL;");
      }
      if(id===7901) {
        let responseLost=false;
        const dropped={rpc:async(name,args)=>{
          const result=await db.rpc(name,args);
          if(name==='finish_budget_income_group' && !result.error && !responseLost) {
            responseLost=true;return {error:{code:'synthetic_lost_response',message:'response lost after commit'}};
          }
          return result;
        }};
        await assert.rejects(processing.processMonth(dropped,principal,month,{allowFunding:true}),e=>e.code==='synthetic_lost_response');
        assert.equal(responseLost,true);
        assert.equal(total(),'10.00');
      }
      await Promise.all([process(),process()]);
      const expected=id===7901?'10.00':'20.01';
      assert.equal(total(),expected);assert.equal((await process()).status,'reconciled');assert.equal(total(),expected);
      assert.equal(env.sql("SELECT public.budget_close_facts('2026-12')#>>'{income_review,result,ready}';"),'true');
      if(id===7901) assert.equal((await get()).remainder,'0.005');
    }
    assert.deepEqual(env.sql("SELECT amount_delta::text FROM budget_funding_entries ORDER BY id;").split(/\r?\n/),['10.00','10.01']);
    assert.equal(env.sql("SELECT count(*) FROM budget_command_receipts WHERE command_type='system_income_reconciliation' AND actor_id<>'"+actor+"' AND operation_id IS NOT NULL;"),'2');
    const foreign=await db.rpc('budget_income_work_facts',{...principal,p_actor:randomUUID(),p_month:month});assert.equal(foreign.data,null);
    env.sql("UPDATE transactions SET transaction_date='2027-01-01' WHERE id=7902;");
    assert.equal(env.sql("SELECT count(*) FROM budget_income_changes WHERE receipt_ids=ARRAY[7902] AND cardinality(affected_months)=2;"),'2');
    await process();assert.equal(total(),'10.00');
    env.sql("DELETE FROM transactions WHERE id=7901;");await process();assert.equal(total(),'0.00');
    assert.equal(env.sql("SELECT total_amount::text FROM transactions WHERE id=7902;"),'10.005');

    // The owner explicitly identifies this manual addition as an advance after receiving the income.
    await submit('/budgets/funded/funding',{month,amount:'80.00',source_label:'Synthetic advance'});
    env.sql("INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(7903,'2026-12-03','income',100,101);");
    await associate(7903);
    v=await get();
    const entry=v.manual.find(e=>e.amount==='80.00');
    const link={kind:'advance',subject:entry.id,action:'link',receipt_id:'7903',amount:'80.00',fingerprint:v.fingerprint,reason:'Reviewed advance',confirmed:true};
    const previewLink=await ok(env.api(route+'/receipts/preview',link));
    link.impact_fingerprint=previewLink.impact_fingerprint;
    const linkIntent=await ok(env.api(route+'/receipts/review?budget_intent=register',{...link,registration_nonce:'reg1.'+randomUUID()}));
    const linkCtx={...principal,p_key:linkIntent.request_key.slice(4),p_hash:identity.signature('POST','/api'+route+'/receipts/review',link)};
    assert.equal((await env.api(route+'/receipts/review',{...link,request_key:linkIntent.request_key})).status,409);
    const linked=await identity.commandClient(db,linkCtx,{allowIncomeFunding:true}).rpc('review_budget_income',{p_request_key:linkCtx.p_key,p_month:month,input:link});
    assert.ifError(linked.error);
    await process();
    assert.equal(total(),'100.00');
    env.sql("DELETE FROM transactions WHERE id=7903;");
    v=await get();
    assert.equal(v.actual,'0.00');
    assert.equal(v.remaining,'0.00');
    assert.equal(v.manual.find(e=>e.id===entry.id).amount,'80.00');
    assert.equal(v.advances.find(a=>a.entry===entry.id).applied,false);
    assert.equal(v.component_target,'-80.00');
    assert.equal(v.delta,'-100.00');
    assert.equal(v.advances[0].unsupported,'80.00');
    assert.equal((await process()).status,'reconciled');
    assert.equal(total(),'0.00');
    const initialEntry=env.sql("SELECT to_jsonb(e)::text FROM budget_funding_entries e WHERE id="+entry.id+";");
    // Register an independent source for part of the unsupported advance. Only the disposable
    // command client is given the local funding capability. Its receipt and delta commit together.
    const reviewedAdvance=await get();
    const independent={kind:'advance',action:'independent',subject:entry.id,amount:'30.00',
      independent_source:'Synthetic independently verified reserve',reason:'Synthetic proof',confirmed:true,fingerprint:reviewedAdvance.fingerprint};
    const impact=await ok(env.api(route+'/receipts/preview',independent));
    const payload={...independent,impact_fingerprint:impact.impact_fingerprint};
    assert.equal(impact.effect.spendable,'30.00');
    const registration=await ok(env.api(route+'/receipts/review?budget_intent=register',{...payload,registration_nonce:'reg1.'+randomUUID()}));
    const ownerKey=registration.request_key.slice(4);
    const owner={...principal,p_key:ownerKey,p_hash:identity.signature('POST','/api'+route+'/receipts/review',payload)};
    const reclass=()=>identity.commandClient(db,owner,{allowIncomeFunding:true}).rpc('review_budget_income',{p_request_key:ownerKey,p_month:month,input:payload});
    assert.ifError((await reclass()).error);assert.ifError((await reclass()).error);
    assert.equal(total(),'30.00');
    env.sql("INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(7904,'2026-12-03','income',100,101);");
    await associate(7904);
    await process();assert.equal(total(),'130.00');
    assert.equal(env.sql("SELECT to_jsonb(e)::text FROM budget_funding_entries e WHERE id="+entry.id+";"),initialEntry);
    await process();
    await submit('/budgets/funded/categories',{month,category_id:100,starting_amount:'95.00'});
    env.sql("DELETE FROM transactions WHERE id=7904;");
    await process();
    let after=await get();assert.equal(after.posted,'95.00');assert.equal(after.outstanding,'65.00');assert.equal(after.spendable,'0.00');
    await submit('/budgets/funded/funding',{month,amount:'50.00',source_label:'Independent restoration'});
    after=await get();assert.equal(after.outstanding,'15.00');assert.equal(after.spendable,'0.00');
    await submit('/budgets/funded/funding',{month,amount:'20.00',source_label:'Independent restoration'});
    after=await get();assert.equal(after.outstanding,'0.00');assert.equal(after.spendable,'5.00');
    assert.equal(env.sql("SELECT count(*) FROM transactions WHERE id IN (7901,7902,7903,7904);"),'1');
    env.sql("UPDATE budget_command_authority SET actor_id=gen_random_uuid() WHERE scope_id='"+scope+"';");
    assert.equal((await env.api(route+'/receipts')).status,403);
    assert.equal((await env.api(route+'/receipts/review',{...payload,request_key:registration.request_key})).status,403);
    assert.equal((await env.api('/budgets/funded/receipts/'+registration.request_key)).status,403);
    assert.equal(total(),'100.00');
  } finally {await env.stop();}
});
