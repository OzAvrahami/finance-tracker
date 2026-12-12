'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {start} = require('./helpers/refundEnvironment');
const {currentMonth,periods} = require('../modules/budget/forecast/calculation');

test('copy preserves existing, zero and inherited plans across upgrades, retries and subsequent owner changes',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,schemaBoundary:'-- Migration 073:'});
  const ok=async promise=>{const response=await promise; assert.equal(response.status,200,JSON.stringify(response.body));return response.body;};
  const intent=async(route,body,method)=>ok(env.api(route+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()},method));
  const command=async(route,body,method='POST')=>{
    const registered=await intent(route,body,method);
    return ok(env.api(route,{...body,request_key:registered.request_key},method));
  };
  const month=currentMonth(),prev=periods(month)[2];
  const future=n=>new Date(Date.UTC(+month.slice(0,4),+month.slice(5)-1+n,1)).toISOString().slice(0,7);
  const add=(m,amount)=>command('/budgets/funded/funding',{month:m,amount,source_label:'Synthetic test funds'});
  const create=(m,amount,starting_kind='manual')=>command('/budgets/funded/categories',{month:m,category_id:100,starting_amount:amount,starting_kind});
  const copy=(fromMonth,toMonth)=>command('/budgets/copy',{fromMonth,toMonth});
  const details=m=>ok(env.api('/budgets/funded?dashboard=1&month='+m));
  const override=(m,value)=>command('/budgets/funded/months/'+m+'/categories/100/override',{amount:value},'PUT');
  const records=()=>env.sql(`SELECT jsonb_build_array(
    (SELECT jsonb_agg(to_jsonb(b) ORDER BY b.id) FROM budgets b),
    (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM budget_movements m),
    (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) FROM budget_operations o),
    (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM budget_funding_entries e),
    (SELECT count(*) FROM transactions))::text;`);
  try {
    const scope=randomUUID();
    env.sql("INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('"+scope+"','"+env.session.user.id+"')");
    await add(prev,'40.00');await create(prev,'40.00');
    await add(month,'100.00');await create(month,'100.00');
    await ok(env.api('/settings/categories/100/unused-balance-policy',{policy:'carry_forward'},'PUT'));
    const close=await ok(env.api('/budgets/funded/month-close/preview?month='+prev));
    await command('/budgets/funded/month-close/apply',{source_month:prev,preview_fingerprint:close.fingerprint,reason:'Synthetic carryover'});

    for(const offset of [1,2,3,4,5]) await add(future(offset),'200.00');
    await create(future(2),'60.00');
    await create(future(3),'0.00');
    await copy(month,future(1));await copy(month,future(2));await copy(month,future(3));
    await copy(future(1),future(4));
    await copy(month,future(2));
    // A historical copied opening created without a canonical source pointer is genuinely ambiguous.
    await create(future(5),'90.00','copied');

    const before=records();
    const migration=fs.readFileSync(path.join(__dirname,'../migrations/073_budget_spending_plan_facts.sql'),'utf8');
    const fresh=fs.readFileSync(path.join(__dirname,'../full_schema.sql'),'utf8').replaceAll('\r\n','\n');
    assert.ok(fresh.split('-- Migration 074:')[0].trimEnd().endsWith(migration.replaceAll('\r\n','\n').trimEnd()));
    env.sql(migration.replace('COMMIT;','ROLLBACK;'));
    assert.equal(env.sql("SELECT to_regprocedure('public.budget_spending_plan_facts(uuid,uuid,text)') IS NULL;"),'t');
    env.sql(migration);
    for (let attempt=0; attempt<30; attempt++) {
      const response=await env.api('/budgets/funded?dashboard=1&month='+month);
      if (response.status===200) break;
      assert.equal(response.body.code,'PGRST202',JSON.stringify(response.body));
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.equal(env.sql("BEGIN READ ONLY; SET LOCAL ROLE service_role; SELECT budget_spending_plan_facts('"+env.session.user.id+"','"+scope+"','"+month+"') IS NOT NULL; ROLLBACK;"),'t');
    assert.equal(env.sql("SELECT has_function_privilege('anon','budget_spending_plan_facts(uuid,uuid,text)','EXECUTE');"),'f');
    assert.equal(env.sql("SELECT has_function_privilege('authenticated','budget_spending_plan_facts(uuid,uuid,text)','EXECUTE');"),'f');
    assert.equal(env.sql("SELECT budget_spending_plan_facts('"+randomUUID()+"','"+scope+"','"+month+"') IS NULL;"),'t');

    for(const [key,plan,difference,carry] of [[month,'100.00','40.00','40.00'],[future(1),'100.00','40.00','0.00'],
      [future(2),'60.00','80.00','0.00'],[future(3),'0.00','140.00','0.00'],[future(4),'100.00','40.00','0.00']]) {
      const result=await details(key),row=result.categories.find(r=>r.category_id===100);
      assert.equal(result.dashboard.planning.planned,plan,key+': '+JSON.stringify(row.spending_plan));
      assert.deepEqual([row.final_funded,row.spending_plan.amount,row.spending_plan.allocation_difference,row.incoming_carryover],
        ['140.00',plan,difference,carry]);
      assert.equal(result.dashboard.funding.allocated,'140.00');
      assert.equal(row.composition_reconciled,true);
    }
    const uncertain=await details(future(5));
    assert.equal(uncertain.dashboard.planning.planned,null);
    assert.equal(uncertain.dashboard.planning.unresolved_categories[0].category,'100');
    assert.equal(records(),before);

    await override(future(5),'75.00');
    assert.equal((await details(future(5))).dashboard.planning.planned,'75.00');
    await override(future(1),'95.00');
    assert.equal((await details(future(1))).dashboard.planning.planned,'95.00');
    // Subsequent changes in either source do not rewrite an earlier copy.
    assert.equal((await details(future(4))).dashboard.planning.planned,'100.00');
    const destination=future(6);
    await add(destination,'200.00');
    const payload={fromMonth:future(1),toMonth:destination};
    const identity=await intent('/budgets/copy',payload,'POST');
    const send=()=>env.api('/budgets/copy',{...payload,request_key:identity.request_key});
    const results=await Promise.all([send(),send()]);
    assert.ok(results.some(r=>r.status===200),JSON.stringify(results.map(r=>r.status)));
    await ok(send());
    assert.equal((await details(destination)).dashboard.planning.planned,'95.00');
    const beforeRejection=records();
    const denied=await fetch(env.apiUrl+'/budgets/copy',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...payload,request_key:identity.request_key})});
    assert.equal(denied.status,401);
    const insufficient={fromMonth:month,toMonth:future(7)};
    const refused=await intent('/budgets/copy',insufficient,'POST');
    const response=await env.api('/budgets/copy',{...insufficient,request_key:refused.request_key});
    assert.ok([400,409,422].includes(response.status),JSON.stringify(response.body));
    assert.equal(records(),beforeRejection);
    assert.equal(env.sql("SELECT count(*) FROM budget_operations WHERE request_fingerprint='copy|"+future(1)+"|"+destination+"';"),'1');
  } finally {await env.stop();}
});
