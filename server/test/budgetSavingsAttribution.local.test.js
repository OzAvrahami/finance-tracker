'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createClient}=require('@supabase/supabase-js');
const {start}=require('./helpers/refundEnvironment');
const {seed}=require('./helpers/budgetSavingsAttributionHousehold');
const {projection}=require('../modules/budget/savings/attribution');

test('protected Savings close supports only a balanced, registered historical attribution',async t=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,incomeFunding:true});
  try {
    const actor=env.session.user.id,scope=randomUUID();
    env.sql("INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('"+scope+"','"+actor+"');");
    const db=createClient(env.url,env.service,{auth:{persistSession:false}});
    const month=env.sql("SELECT to_char(timezone('Asia/Jerusalem',now())-interval '1 month','YYYY-MM');");
    const {input,route,leg,preview,batch}=await seed(env,db,month);
    const ok=async request=>{const r=await request;assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
    const read=(changes={})=>ok(env.api(route+'/preview',{...input,...changes}));
    const register=async(path,body)=>({...body,request_key:(await ok(env.api(path+'?budget_intent=register',{
      ...body,registration_nonce:'reg1.'+randomUUID()}))).request_key});
    const command=(p,changes)=>register(route,{...input,confirmed:true,preview_fingerprint:p.fingerprint,...changes});
    const savingsReport=()=>ok(env.api('/savings/report?from='+month+'-01&to='+leg.destination_month+'-28'));
    const protectedTables=['transactions','transaction_items','savings_entries','savings_accounts','budget_funding_entries','budget_unused_balance_policies','budgets'];
    const originalLast=env.sql('SELECT max(id) FROM budget_operations;');
    const snapshot=()=>env.sql('SELECT jsonb_build_array('+[
      ...protectedTables.map(table=>'(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY to_jsonb(r)::text),\'[]\') FROM '+table+' r)'),
      ...['budget_operations','budget_operation_items','budget_movements'].map(table=>'(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM '+table+' r WHERE '+(table==='budget_operations'?'id':'operation_id')+'<='+originalLast+')')
    ].join(',')+');');
    const count=()=>env.sql('SELECT jsonb_build_array((SELECT count(*) FROM budget_operations),(SELECT count(*) FROM budget_movements),(SELECT count(*) FROM budget_savings_attribution_links));');
    const state=()=>ok(env.api('/budgets/funded?dashboard=1&month='+month));
    const assertions=async()=>{
      const raw=await db.rpc('budget_savings_attribution_facts',{p_scope:scope,p_actor:actor,p_month:month,p_leg:leg.item});
      assert.ifError(raw.error);
      const facts=raw.data;
      for(const [name,mutate] of [
        ['funding obligation',f=>{f.history.months.find(m=>m.month===month).funding.obligation_events=[{change:'1.00'}];}],
        ['destination finalized',f=>{f.history.months.find(m=>m.month!==month).history.push({operation:'123'});}],
        ['unverified source',f=>{f.owned_budgets=[];}],
        ['income work pending',f=>{f.work.approval={};f.work.failure='pending';}],
        ['unverified legacy funding',f=>{f.unverified_legacy=true;}],
        ['broken cash link',f=>{f.leg.cash_amount='100.001';}]
      ]){
        const copy=structuredClone(facts);mutate(copy);
        assert.equal(projection(copy,input,true).view.can_apply,false,name);
      }
      assert.equal((await db.rpc('budget_savings_attribution_facts',{p_scope:scope,p_actor:randomUUID(),p_month:month,p_leg:leg.item})).data,null);
      assert.equal(env.sql("SELECT has_function_privilege('service_role','persist_budget_savings_attribution(uuid,uuid,uuid,jsonb)','execute') OR has_table_privilege('service_role','budget_savings_attribution_links','insert');"),'f');
    };
    await t.test('ownership, funding, downstream history, cash-month and privilege boundaries',async()=>{
      assert.equal(preview.affected_months.length,2);
      assert.deepEqual([preview.funding_before.spendable,preview.funding_after.spendable],['0.00','0.00']);
      await assertions();
      const login=await fetch(env.url+'/auth/v1/signup',{method:'POST',headers:{apikey:env.anon,'Content-Type':'application/json'},
        body:JSON.stringify({email:'unrelated-owner@example.test',password:'Synthetic-other-123!'})});
      const other=await login.json();assert.ok(other.access_token);
      const denied=await fetch(env.apiUrl+route+'/preview',{method:'POST',headers:{Authorization:'Bearer '+other.access_token,
        'Content-Type':'application/json'},body:JSON.stringify(input)});
      assert.equal(denied.status,403);
      assert.equal((await env.api(route+'/preview',{...input,balancing_month:leg.destination_month})).status,400);
      assert.equal((await read({balancing_source:null})).can_apply,false);
      assert.equal((await read({balancing_source:'unallocated'})).can_apply,false);
      assert.equal((await env.api(route,await command(preview,{confirmed:false}))).status,409);
      assert.equal((await env.api(route,await command(preview,{reason:'  '}))).status,409);
    });
    await t.test('consumed funding, precision and stale review reject without partial effects',async()=>{
      const key=await command(preview);
      const before=count();
      env.sql("UPDATE transactions SET total_amount=50 WHERE id=9703;");
      assert.equal((await read()).can_apply,false);
      assert.equal((await env.api(route,key)).status,409);
      env.sql("UPDATE transactions SET total_amount=20.005 WHERE id=9703;");
      assert.equal((await read()).can_apply,false);
      env.sql("UPDATE transactions SET total_amount=20 WHERE id=9703;");
      assert.equal(count(),before);
    });
    let applied;
    await t.test('rollback, concurrent commands, recovery and conservation of 100 / 70 / 30',async()=>{
      const current=await read();
      const [one,two]=await Promise.all([command(current),command(current)]);
      const before=count(),original=snapshot(),report=await savingsReport(),dashboard=(await state()).dashboard;
      env.sql("CREATE FUNCTION ac28_injected_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected receipt failure'; END $$; CREATE TRIGGER ac28_fail BEFORE UPDATE ON budget_command_receipts FOR EACH ROW WHEN (NEW.result ? 'attribution') EXECUTE FUNCTION ac28_injected_failure();");
      assert.ok((await env.api(route,one)).status>=400);
      assert.equal(before,count());assert.equal(original,snapshot());
      env.sql('DROP TRIGGER ac28_fail ON budget_command_receipts;');
      const results=await Promise.all([env.api(route,one),env.api(route,two)]);
      assert.deepEqual(results.map(r=>r.status).sort(),[200,409],JSON.stringify(results.map(r=>r.body.error)));
      const winner=results[0].status===200?one:two;
      // Discard the HTTP success payload. Resolve an unknown client outcome by its owned receipt.
      const receipt=await ok(env.api('/budgets/funded/receipts/'+winner.request_key));
      assert.equal(receipt.state,'committed');
      applied=receipt.result;
      assert.deepEqual(await ok(env.api(route,winner)),applied);
      assert.deepEqual([applied.attribution.deposited,applied.attribution.category_after,applied.attribution.source_after,
        applied.attribution.funding_change,applied.attribution.cash_change],['100.00','70.00','30.00','0.00','0.00']);
      assert.deepEqual(JSON.parse(count()).map((n,i)=>n-JSON.parse(before)[i]),[1,1,1]);
      assert.equal(original,snapshot());assert.deepEqual(await savingsReport(),report);
      const after=(await state()).dashboard;
      assert.deepEqual(after.planning,dashboard.planning);
      for(const field of ['posted','allocated','capacity','outstanding','supported'])assert.equal(after.funding[field],dashboard.funding[field]);
      const next=await read();
      assert.equal(next.can_apply,false);assert.equal(next.category_allocation_before,'50.00');assert.equal(next.balancing_allocation_before,'20.00');
      const reverse='/budgets/funded/month-close/batches/'+batch+'/reverse';
      assert.equal((await env.api(reverse,await register(reverse,{reason:'בדיקת הגנת הפקדה'}))).status,409);
    });
    await t.test('opposite direction restores a reviewed share once and shows an unexecuted additional disposition',async()=>{
      env.sql("UPDATE transactions SET total_amount=10 WHERE id=9702;");
      const reverse=await read();
      assert.deepEqual([reverse.category_before,reverse.category_after,reverse.source_after,reverse.can_apply],['70.00','90.00','10.00',true]);
      const history=snapshot(),report=await savingsReport();
      const authorized=await command(reverse);
      // Drop the successful response after the real API commits it, before the client receives a byte.
      const proxy=require('node:http').createServer(async(req,res)=>{
        try {
          const response=await env.api(route,authorized);
          if(response.status===200) res.destroy();
          else res.writeHead(response.status).end();
        } catch {res.writeHead(502).end();}
      });
      await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
      try {
        await assert.rejects(fetch('http://127.0.0.1:'+proxy.address().port,{method:'POST'}),/fetch failed/);
      } finally { await new Promise(resolve=>proxy.close(resolve)); }
      const recovered=await ok(env.api('/budgets/funded/receipts/'+authorized.request_key));
      assert.equal(recovered.state,'committed');
      const second=recovered.result;
      assert.deepEqual(await ok(env.api(route,authorized)),second);
      assert.equal(second.attribution.predecessor,applied.operation);
      assert.equal(snapshot(),history);assert.deepEqual(await savingsReport(),report);
      const remaining=await read();assert.deepEqual(remaining.chain.map(c=>c.operation),[applied.operation,second.operation]);
      env.sql('UPDATE transactions SET total_amount=5 WHERE id=9701;');
      const unexecuted=await read();
      assert.deepEqual([unexecuted.supported_attribution,unexecuted.undeposited,unexecuted.deposited,unexecuted.can_apply],['105.00','5.00','100.00',false]);
      const before=count();
      assert.equal((await env.api(route,await command(unexecuted))).status,409);assert.equal(count(),before);
    });
    await t.test('a recorded funding obligation keeps the attribution unresolved until legitimate settlement',async()=>{
      env.sql('UPDATE transactions SET total_amount=30 WHERE id=9702;');
      const setFunding=async target=>{
        const facts=await db.rpc('budget_funding_management_facts',{p_month:month});assert.ifError(facts.error);
        const effect=require('../modules/budget/funding/adjustment').historicalIncomeChange(facts.data,{component_target:target},'Synthetic obligation fixture');
        const args=JSON.stringify({p_month:month,fingerprint:'synthetic funding fixture',expected:facts.data,effect}).replaceAll("'","''");
        env.sql("SELECT persist_budget_funding_change(gen_random_uuid(),'"+args+"'::jsonb);");
      };
      await setFunding('-1.00');
      const held=await read();assert.equal(held.funding_before.outstanding,'1.00');
      assert.equal(held.funding_before.spendable,'0.00');assert.equal(held.can_apply,false);
      const before=count();assert.equal((await env.api(route,await command(held))).status,409);
      assert.equal(before,count());await setFunding('0.00');
      assert.equal((await read()).funding_before.outstanding,'0.00');
    });
    await t.test('persisted downstream close blocks the entire correction',async()=>{
      env.sql('UPDATE transactions SET total_amount=30 WHERE id=9702;');
      const pre=await read();assert.equal(pre.can_apply,true);
      env.sql(`WITH dst AS (INSERT INTO budget_months(month_start) VALUES(('${leg.destination_month}-01'::date+interval '1 month')::date) RETURNING id),
        root AS (INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
        SELECT id,gen_random_uuid(),'ac28-downstream','month_close',month_start,'Synthetic downstream close' FROM budget_months
        WHERE month_start='${leg.destination_month}-01' RETURNING id,budget_month_id)
        INSERT INTO budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,destination_budget_month_id)
        SELECT root.id,'month_close','apply',root.budget_month_id,dst.id FROM root,dst;`);
      const stale=await command(pre);
      assert.equal((await env.api(route,stale)).status,409);
      const blocked=await read();assert.equal(blocked.affected_months.length,3);
      assert.equal(blocked.can_apply,false);assert.ok(blocked.blockers.some(b=>b.includes('חודש יעד')));
      const before=count();
      assert.equal((await env.api(route,await command(blocked))).status,409);assert.equal(count(),before);
    });
  } finally {await env.stop();}
});
