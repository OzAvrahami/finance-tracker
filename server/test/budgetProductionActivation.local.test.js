'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID, randomBytes } = require('node:crypto');
const { start } = require('./helpers/refundEnvironment');

// Independent Node processes use the real production entry points and production
// policy. Resolve the synthetic project ONLY through this test's disposable gateway.
async function serve() {
  const origin = process.env.SUPABASE_URL;
  const gateway = process.env.ISOLATED_GATEWAY;
  assert.match(gateway, /^http:\/\/127\.0\.0\.1:\d+$/);
  const transport = global.fetch;
  let lose = false;
  global.fetch = async (url, options) => {
    const target = new URL(url);
    assert.equal(target.origin,origin);
    const response = await transport(gateway + target.pathname + target.search, {...options,redirect:'error'});
    if (lose && target.pathname.endsWith('/finish_budget_income_group') && response.ok) {
      lose = false;
      await response.text();
      throw Error('Synthetic lost commit acknowledgement');
    }
    return response;
  };
  const app = require('../index');
  const db = require('../config/supabase');
  assert.equal(process.env.NODE_ENV,'production');
  assert.ok(!app.locals.budgetIncomeRehearsal);
  const worker = require('../modules/budget').startWorker(db);
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  process.on('message', async op => {
    if (op === 'stop') {
      await worker?.stop();
      server.close();
      process.disconnect();
      return;
    }
    if (op === 'lose') lose = true;
    process.send(await worker.tick());
  });
  process.send({url:'http://127.0.0.1:'+server.address().port+'/api',ready:!!await worker?.ready});
}

if (process.argv[2] === 'isolated-worker') {
  serve().catch(() => process.exit(1));
} else for (const scenario of ['publication, concurrent workers, lease recovery, close and protected replacement',
  'replacement with incoming transfers and settlement', 'separately authorized historical re-close', 'separately authorized Savings attribution']) {
test('production authority for '+scenario, async t => {
  const env = await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true});
  const actor = env.session.user.id, scope = randomUUID();
  const children = new Set();
  const [month,legacy] = env.sql("SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM')||'|'||to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM')").split('|');
  const url = '/budgets/forecasts/'+month;
  const project = 'https://' + randomBytes(20).reduce((s,n)=>s+String.fromCharCode(97+n%26),'')+'.supabase.co';
  const config = {
    NODE_ENV:'production',SUPABASE_URL:project,SUPABASE_KEY:env.service,ISOLATED_GATEWAY:env.url,
    EXTERNAL_API_KEY:randomUUID(),LOAN_JOB_SECRET:randomUUID(),
    RAILWAY_ENVIRONMENT_NAME:'production',RAILWAY_GIT_BRANCH:'main',
    RAILWAY_DEPLOYMENT_ID:randomUUID(),RAILWAY_GIT_COMMIT_SHA:randomBytes(20).toString('hex'),
    BUDGET_PRODUCTION_OWNER_ID:actor,BUDGET_PRODUCTION_SCOPE_ID:scope,
    BUDGET_FORECAST_PUBLICATION_ENABLED:'true',BUDGET_INCOME_RECONCILIATION_ENABLED:'true',
    BUDGET_INCOME_WORKER_ENABLED:'true',
  };
  async function launch(overrides={}) {
    const child = fork(__filename,['isolated-worker'],{env:{...config,...overrides},silent:true});
    children.add(child);
    child.stdout.resume();child.stderr.resume();
    const message = () => new Promise((resolve,reject)=>{
      const exit = () => reject(Error('Isolated server exited'));
      child.once('exit',exit);
      child.once('message',v=>{child.off('exit',exit);resolve(v);});
    });
    const info = await message();
    return {...info,async tick(op='tick'){const result=message();child.send(op);return result;},
      async stop(){const done=once(child,'exit');child.send('stop');await done;children.delete(child);}};
  }
  let server;
  const api = async (path,body,method=body?'POST':'GET') => {
    const response = await fetch(server.url+path,{method,headers:{
      authorization:'Bearer '+env.session.access_token,'content-type':'application/json'},
      body:body?JSON.stringify(body):undefined});
    return {status:response.status,body:await response.json()};
  };
  const ok=async promise=>{const r=await promise;assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
  const registered=async(path,body)=>{
    const i=await ok(api(path+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()}));
    return {...body,request_key:i.request_key};
  };
  const submit=async(path,body)=>ok(api(path,await registered(path,body)));
  const draft=async(path,amount,source=null)=>{
    const state=await ok(api(path));
    await ok(api(path+'/draft',{fingerprint:state.fingerprint,lines:[
      {label:'Synthetic income',category:'101',id:'line',kind:'manual',source,amount,dates:[]}],
      note:'Synthetic owner review',coverage_confirmed:true},'PUT'));
  };
  const decision=async input=>{
    const state=await ok(api(url+'/receipts'));
    const body={...input,confirmed:true,reason:'Synthetic evidence',fingerprint:state.fingerprint};
    const preview=await ok(api(url+'/receipts/preview',body));
    return submit(url+'/receipts/review',{...body,impact_fingerprint:preview.impact_fingerprint});
  };
  const total=()=>env.sql('SELECT coalesce(sum(amount_delta),0)::text FROM budget_funding_entries');
  try {
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
    const history='/budgets/funded/month-close/historical';
    if (scenario.endsWith('settlement')) {
      server=await launch({BUDGET_LEGACY_REPLACEMENT_ENABLED:'true',BUDGET_LEGACY_REPLACEMENT_MONTH:legacy});
      await verifyReplacement({env,scope,actor,month:legacy,prev:month,submit,ok,api,draft,registered});
      await server.stop();
      return;
    }
    if (scenario.endsWith('attribution')) {
      server=await launch({BUDGET_SAVINGS_ATTRIBUTION_MONTH:month});
      const db=require('@supabase/supabase-js').createClient(env.url,env.service,{auth:{persistSession:false}});
      const {input,route,preview}=await require('./helpers/budgetSavingsAttributionHousehold').seed({...env,api},db,month);
      const cmd=await registered(route,{...input,confirmed:true,preview_fingerprint:preview.fingerprint});
      await server.stop();
      server=await launch();
      assert.equal((await ok(api(route+'/preview',input))).can_apply,false);
      assert.equal((await api(route,cmd)).status,409);
      await server.stop();
      server=await launch({BUDGET_SAVINGS_ATTRIBUTION_MONTH:month});
      const result=await ok(api(route,cmd));
      assert.deepEqual([result.attribution.funding_change,result.attribution.cash_change],['0.00','0.00']);
      assert.deepEqual(await ok(api(route,cmd)),result);
      await server.stop();
      return;
    }
    if (scenario.endsWith('re-close')) {
      server=await launch();
      const close='/budgets/funded/month-close';
      env.sql("INSERT INTO categories(id,name,type) VALUES(7971,'Synthetic','expense')");
      await submit('/budgets/funded/funding',{month,amount:'100.00',source_label:'Independent support'});
      await submit('/budgets/funded/categories',{month,category_id:7971,starting_amount:'100.00'});
      await ok(api('/settings/categories/7971/unused-balance-policy',{policy:'return_to_unallocated'},'PUT'));
      const p=await ok(api(close+'/preview?month='+month));
      const applied=await submit(close+'/apply',{source_month:month,preview_fingerprint:p.fingerprint});
      await submit(close+'/batches/'+applied.batch_id+'/reverse',{reason:'Synthetic full reversal'});
      env.sql("INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES('"+month+"-14','expense',30,7971)");
      const read=()=>ok(api(history+'?month='+month));
      assert.equal((await read()).can_apply,false);
      await server.stop();
      server=await launch({BUDGET_HISTORICAL_RECLOSE_MONTH:month});
      const h=await read();
      assert.equal(h.can_apply,true,JSON.stringify(h.blockers));
      assert.equal(h.plan.return_to_unallocated_total,'70.00');
      await submit(history,{source_month:month,preview_fingerprint:h.fingerprint,reason:'Synthetic correction',confirmed:true});
      assert.equal((await read()).lifecycle,'reclosed');
      await server.stop();
      return;
    }
    server=await launch({BUDGET_PRODUCTION_SCOPE_ID:randomUUID()});
    assert.equal(server.ready,false);
    await server.stop();
    server=await launch();
    assert.ok(server.ready);
    const source=randomUUID();
    async function configure(kind,subject,value,ids=[]) {
      const path='/budgets/income-configuration';
      const view=await ok(api(path+'?month='+month+(ids.length?'&ids='+ids.join(','):'')));
      await ok(api(path,{month,ids,command:{kind,subject,value,reason:'Synthetic receipt identity',fingerprint:view.fingerprint}},'PUT'));
    }
    await configure('source',source,{name:'Synthetic source',category:'101',active:true});
    const insert=(id,amount)=>env.sql(`INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id)
      VALUES(${id},'${month}-02','income',${amount},101)`);
    const associate=id=>configure('association',String(id),{source},[String(id)]);
    insert(7901,40);
    await associate(7901);
    await draft(url,'100.00',source);
    await server.tick();
    assert.equal(total(),'0');
    let input={fingerprint:(await ok(api(url))).fingerprint,independent_reviewed:true};
    let preview=await ok(api(url+'/preview',input));
    assert.equal(preview.can_publish,true,JSON.stringify(preview.blockers));
    const approve=url+'/approve';
    const forged=await registered(approve,{...input,confirmed:true,receipt_fingerprint:randomUUID(),evidence:{}});
    assert.equal((await api(approve,forged)).status,409);
    const stale=await registered(approve,{...input,confirmed:true,receipt_fingerprint:preview.receipt_fingerprint});
    insert(7903,5);
    env.sql('DELETE FROM transactions WHERE id=7903');
    assert.equal((await api(approve,stale)).status,409);
    assert.equal(total(),'0');
    input={...input,fingerprint:(await ok(api(url))).fingerprint};
    preview=await ok(api(url+'/preview',input));
    const request=await registered(approve,{...input,confirmed:true,receipt_fingerprint:preview.receipt_fingerprint});
    const response=await ok(api(approve,request));
    assert.deepEqual(await ok(api(approve,request)),response);
    assert.equal(total(),'100.00');
    await server.tick();
    const close='/budgets/funded/month-close';
    const closing=()=>ok(api(close+'/preview?month='+month));
    assert.equal((await closing()).can_apply,false);
    await decision({kind:'line',subject:'line',action:'no_more'});
    await server.tick();
    assert.equal(total(),'40.00');
    await server.stop();
    insert(7902,90);
    server=await launch({BUDGET_INCOME_WORKER_ENABLED:'false'});
    assert.equal(server.ready,false);
    assert.equal((await api(url+'/receipts/repair',{})).status,409);
    assert.equal(total(),'40.00');
    await server.stop();
    server=await launch();
    assert.equal(total(),'40.00');
    await server.tick();
    assert.equal(total(),'40.00'); // an unexpected receipt cannot increase support
    await associate(7902);
    const peer=await launch();
    const claim=env.sql(`SELECT claim_budget_income_job('${actor}','${scope}','${month}',generation)
      FROM budget_income_generations WHERE month_start='${month}-01'`);
    assert.match(claim,/^[a-f0-9-]{36}$/);
    await Promise.all([server.tick(),peer.tick()]);
    assert.equal(total(),'40.00');
    env.sql(`UPDATE budget_income_generations SET lease_until=now()-interval '1 second' WHERE token='${claim}'`);
    await Promise.all([server.tick(),peer.tick()]);
    assert.equal(total(),'130.00');
    await peer.stop();
    assert.equal(env.sql(`SELECT count(*) FROM budget_command_receipts WHERE actor_id<>'${actor}'
      AND command_type='system_income_reconciliation' AND operation_id IS NOT NULL`),'1');
    await server.stop();
    server=await launch({BUDGET_FORECAST_PUBLICATION_ENABLED:'false'});
    assert.ok(server.ready);
    env.sql('UPDATE transactions SET total_amount=92 WHERE id=7902');
    await server.tick();
    assert.equal(total(),'40.00'); // The changed amount invalidates the prior association.
    assert.ok((await ok(api(url+'/receipts'))).needs_review.includes('7902'));
    await associate(7902);
    await server.tick();
    assert.equal(total(),'132.00');
    const dashboard=await ok(api('/budgets/funded?dashboard=1&month='+month));
    assert.equal(dashboard.dashboard.can_publish,false);
    assert.equal(dashboard.dashboard.reconciliation_enabled,true);
    env.sql('DELETE FROM transactions WHERE id=7902');
    assert.equal(await server.tick('lose'),false);
    assert.equal(total(),'40.00');
    await server.stop();
    server=await launch();
    await server.tick();
    assert.equal(total(),'40.00');
    const final=await closing();
    assert.equal(final.can_apply,true,JSON.stringify(final.blockers));
    await submit(close+'/apply',{source_month:month,preview_fingerprint:final.fingerprint});
    const frozen=total();
    env.sql("UPDATE transactions SET total_amount=32 WHERE id=7901");
    await server.tick();
    assert.equal(total(),frozen);
    assert.equal((await ok(api(url+'/receipts'))).closed,true);
    await server.stop();

    const correction={source_month:month,choices:[{month,kind:'receipt',subject:'7901',action:'match',line_id:'line'}],
      reason:'Synthetic verified source'};
    const path=history+'/income';
    const check=()=>ok(api(path+'/preview',correction));
    server=await launch({BUDGET_HISTORICAL_RECLOSE_MONTH:month});
    assert.equal((await check()).can_apply,false);
    await server.stop();
    server=await launch({BUDGET_HISTORICAL_INCOME_MONTH:month});
    const historical=await check();
    assert.equal(historical.can_apply,true,JSON.stringify(historical.blockers));
    await submit(path,{...correction,preview_fingerprint:historical.fingerprint,confirmed:true});
    assert.equal(total(),'32.00');
    await server.stop();
    const key=randomUUID(), legacyUrl='/budgets/forecasts/'+legacy;
    env.sql(`INSERT INTO categories(id,type,name) VALUES(7904,'expense','Synthetic category');
      INSERT INTO budget_months(month_start) VALUES('${legacy}-01') ON CONFLICT DO NOTHING;
      INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
        SELECT id,'${key}','legacy_import|${legacy}','legacy_import',month_start,'Synthetic' FROM budget_months WHERE month_start='${legacy}-01';
      INSERT INTO budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
        SELECT id,200,'legacy_import','Synthetic' FROM budget_operations WHERE request_key='${key}';
      INSERT INTO budget_command_receipts(request_key,is_legacy) VALUES('${key}',true);
      INSERT INTO budget_legacy_command_bindings(request_key,operation_id,command_type,fingerprint)
        SELECT request_key,id,operation_type,request_fingerprint FROM budget_operations WHERE request_key='${key}';
      SELECT assign_verified_legacy_budget_owner('${scope}','${actor}',ARRAY['${key}'::uuid],'Synthetic evidence');`);
    server=await launch();
    await submit('/budgets/funded/categories',{month:legacy,category_id:7904,starting_amount:'150.00'});
    await draft(legacyUrl,'100.00');
    const state=await ok(api(legacyUrl));
    const replacement={entries:[state.legacy_sources[0].id],reason:'Synthetic replacement'};
    const replace={fingerprint:state.fingerprint,independent_reviewed:true,legacy_replacement:replacement};
    const impact=()=>ok(api(legacyUrl+'/preview',replace));
    const blocked=await impact();
    assert.equal(blocked.can_publish,false);
    const denied=await registered(legacyUrl+'/approve',{...replace,confirmed:true,receipt_fingerprint:blocked.receipt_fingerprint});
    assert.equal((await api(legacyUrl+'/approve',denied)).status,409);
    await server.stop();
    server=await launch({BUDGET_LEGACY_REPLACEMENT_ENABLED:'true',BUDGET_LEGACY_REPLACEMENT_MONTH:month});
    assert.equal((await impact()).can_publish,false);
    await server.stop();
    server=await launch({BUDGET_LEGACY_REPLACEMENT_ENABLED:'true',BUDGET_LEGACY_REPLACEMENT_MONTH:legacy});
    const review=await impact();
    assert.equal(review.can_publish,true,JSON.stringify(review.blockers));
    const body={...replace,confirmed:true,receipt_fingerprint:review.receipt_fingerprint};
    const modified=await registered(legacyUrl+'/approve',{...body,legacy_replacement:{...replacement,reason:'Changed'}});
    assert.equal((await api(legacyUrl+'/approve',modified)).status,409);
    await submit(legacyUrl+'/approve',body);
    await server.tick();
    const after=await ok(api(legacyUrl));
    assert.deepEqual([after.funding.allocated,after.funding.supported,after.funding.outstanding,after.funding.spendable],
      ['150.00','100.00','50.00','0.00']);
    assert.equal(after.baseline_replacements.length,1);
    await server.stop();
  } finally {
    for (const child of children) if (child.exitCode===null) child.kill();
    await env.stop();
  }
});
}

// Aggregate synthetic fixture only. No source transactions or production identifiers.
async function verifyReplacement({env,scope,actor,month,prev,submit,ok,api,draft,registered}) {
    const key=randomUUID();
    env.sql(`      INSERT INTO categories(id,type,name) VALUES(7901,'expense','Synthetic A'),(7902,'expense','Synthetic B'),(7903,'expense','Synthetic C');
      INSERT INTO budget_months(month_start) VALUES('${month}-01');
      INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
        SELECT id,'${key}','legacy_import|${month}','legacy_import',month_start,'Synthetic 017 import' FROM budget_months WHERE month_start='${month}-01';
      INSERT INTO budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
        SELECT id,40172,'legacy_import','Unverified historical funding source' FROM budget_operations WHERE request_key='${key}';
      INSERT INTO budget_command_receipts(request_key,is_legacy) VALUES('${key}',true);
      INSERT INTO budget_legacy_command_bindings(request_key,operation_id,command_type,fingerprint)
        SELECT request_key,id,operation_type,request_fingerprint FROM budget_operations WHERE request_key='${key}';`);
    await submit('/budgets/funded/funding',{month:prev,amount:'27763.17',source_label:'Synthetic prior-month funding'});
    for (const [category_id,amount,policy] of [[7901,'25802.12','carry_forward'],[7902,'1961.05','return_to_unallocated']]) {
      await submit('/budgets/funded/categories',{month:prev,category_id,starting_amount:amount});
      await ok(api('/settings/categories/'+category_id+'/unused-balance-policy',{policy},'PUT'));
    }
    const close='/budgets/funded/month-close';
    const p=await ok(api(close+'/preview?month='+prev));
    assert.equal(p.can_apply,true,JSON.stringify(p.blockers));
    await submit(close+'/apply',{source_month:prev,preview_fingerprint:p.fingerprint});
    await submit('/budgets/funded/categories',{month,category_id:7903,starting_amount:'39672.00'});

    env.sql(`SELECT assign_verified_legacy_budget_owner('${scope}','${actor}',ARRAY['${key}'::uuid],'Synthetic verification');`);
    const url='/budgets/forecasts/'+month;
    await draft(url,'28297.00');
    let state=await ok(api(url));
    assert.deepEqual([state.funding.posted,state.funding.allocated],['67935.17','65474.12']);
    const id=state.legacy_sources[0].id;
    const input={fingerprint:state.fingerprint,independent_reviewed:true,
      legacy_replacement:{entries:[id],reason:'Synthetic baseline replacement'}};
    const impact=await ok(api(url+'/preview',input));
    assert.equal(impact.can_publish,true,JSON.stringify(impact.blockers));
    const command=await registered(url+'/approve',{...input,confirmed:true,receipt_fingerprint:impact.receipt_fingerprint});
    const snapshot=()=>env.sql("SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM budget_funding_entries e");
    const before=snapshot();
    env.sql("CREATE FUNCTION reject_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic interruption'; END $$; CREATE TRIGGER reject_receipt BEFORE UPDATE ON budget_command_receipts FOR EACH ROW WHEN (NEW.command_type LIKE '%/approve' AND NEW.result IS NOT NULL) EXECUTE FUNCTION reject_receipt()");
    assert.ok((await api(url+'/approve',command)).status>=400);
    assert.equal(snapshot(),before);
    assert.equal((await ok(api(url))).last_state,'draft');
    env.sql('DROP TRIGGER reject_receipt ON budget_command_receipts');
    const result=await ok(api(url+'/approve',command));
    assert.deepEqual(await ok(api(url+'/approve',command)),result);
    state=await ok(api(url));
    assert.deepEqual([state.funding.posted,state.funding.allocated,state.funding.supported,state.funding.outstanding,state.funding.spendable],
      ['65474.12','65474.12','56060.17','9413.95','0.00']);
    assert.equal(state.baseline_replacements.length,1);assert.equal(state.legacy_sources[0].replaced,true);
    assert.equal(state.funding.entries.find(e=>e.id===id).amount,'40172.00');
    assert.deepEqual(state.funding.entries.filter(e=>['carryover_in','unused_return_in'].includes(e.operation_type)).map(e=>e.amount).sort(),['1961.05','25802.12']);
    assert.ok((await api(url+'/preview',{...input,fingerprint:state.fingerprint})).status>=400);

    const link=state.funding.obligation_events.find(e=>e.legacy_replacement);
    assert.equal(link.legacy_replacement.entries[0].id,id);
    assert.equal(link.source_target,'28297.00');
    await submit('/budgets/funded/funding',{month,amount:'9000.00',source_label:'Legitimate independent funding'});
    const partial=(await ok(api(url))).funding;
    assert.deepEqual([partial.outstanding,partial.spendable],['413.95','0.00']);
    await submit('/budgets/funded/funding',{month,amount:'500.00',source_label:'Additional independent funding'});
    const settled=(await ok(api(url))).funding;
    assert.deepEqual([settled.outstanding,settled.spendable,settled.allocated],['0.00','86.05','65474.12']);
}
