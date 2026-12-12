'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { productionPolicy } = require('../modules/budget/activation/productionPolicy');
const { issue, permits } = require('../modules/budget/activation/executionAuthority');
const { startWorker } = require('../modules/budget/income/workerRuntime');
const { processMonth } = require('../modules/budget/income/processing');
const { prepareApproval } = require('../modules/budget/forecast/approval');

const actor = randomUUID(), scope = randomUUID();
const principal = {p_actor:actor,p_scope:scope};
const month = '2030-10';
const env = {
  NODE_ENV:'production', RAILWAY_ENVIRONMENT_NAME:'production', RAILWAY_GIT_BRANCH:'main',
  RAILWAY_DEPLOYMENT_ID:randomUUID(), RAILWAY_GIT_COMMIT_SHA:randomBytes(20).toString('hex'),
  SUPABASE_URL:'https://' + 't'.repeat(20) + '.supabase.co',
  BUDGET_PRODUCTION_OWNER_ID:actor, BUDGET_PRODUCTION_SCOPE_ID:scope,
  BUDGET_FORECAST_PUBLICATION_ENABLED:'true', BUDGET_INCOME_WORKER_ENABLED:'true',
  BUDGET_INCOME_RECONCILIATION_ENABLED:'true',
};
const auth = {admin:{getUserById:async id => ({data:{user:{id}}})}};
const db = {auth,supabaseUrl:env.SUPABASE_URL, rpc:async name => {
  if (name === 'budget_command_scope') return {data:scope};
  if (name === 'owned_budget_receipt') return {data:{state:'registered'}};
  assert.equal(name,'budget_income_jobs');
  return {data:[{...principal,p_actor:randomUUID(),month}]};
}};

test('production fails closed on defaults, malformed flags, nonproduction and mismatched projects', () => {
  assert.equal(productionPolicy({},db),null);
  assert.ok(productionPolicy(env,db));
  for (const [key,value] of Object.entries(env)) {
    if (key !== 'BUDGET_FORECAST_PUBLICATION_ENABLED') assert.equal(productionPolicy({...env,[key]:undefined},db),null,key);
    assert.equal(productionPolicy({...env,[key]:value+'!'},db),null,key);
  }
  assert.equal(productionPolicy(env,{supabaseUrl:'https://'+'z'.repeat(20)+'.supabase.co'}),null);
  for (const extra of [{BUDGET_LEGACY_REPLACEMENT_ENABLED:'true'}, {BUDGET_LEGACY_REPLACEMENT_MONTH:month},
    {BUDGET_LEGACY_REPLACEMENT_ENABLED:'true',BUDGET_LEGACY_REPLACEMENT_MONTH:'2030-13'},
    {BUDGET_INCOME_WORKER_ENABLED:'false'}, {BUDGET_INCOME_RECONCILIATION_ENABLED:'false'}]) {
    assert.equal(productionPolicy({...env,...extra},db),null);
  }
});

test('untrusted callers cannot use local evidence, fabricated grants or an arbitrary provider', async () => {
  const params = {p_month:month,input:{}};
  await assert.rejects(prepareApproval(db,principal,params,async()=>({})),{status:409});
  await assert.rejects(prepareApproval(db,principal,params,null,{publish:true}),{status:409});
  await assert.rejects(processMonth(db,principal,month,{grant:{}}),{status:409});
  await assert.rejects(processMonth(db,principal,month,{allowFunding:true}),{status:409});
});

test('readiness, owner, action, deployment, month and request binding survive neither forgery nor drain',async t=>{
  const saved = process.env;
  process.env = {...env};
  t.after(()=>{process.env=saved;});
  const wrong = {...db,rpc:async()=>({data:randomUUID()})};
  const denied = startWorker(wrong);
  assert.equal(await denied.ready,false);
  assert.equal(await issue(wrong,principal,month,'worker'),null);
  await denied.stop();
  const inactive = startWorker({...db,auth:{admin:{getUserById:async()=>({data:{user:{id:actor,banned_until:'2999-01-01'}}})}}});
  assert.equal(await inactive.ready,false);
  await inactive.stop();
  const worker = startWorker(db);
  t.after(()=>worker.stop());
  assert.equal(await worker.ready,true);
  assert.equal(await worker.tick(),true);
  for (const p of [{...principal,p_actor:randomUUID()},{...principal,p_scope:randomUUID()}])
    assert.equal(await issue(db,p,month,'publish'),null);
  for (const action of ['replace','historicalIncome','attribution','reclose'])
    assert.equal(await issue(db,principal,month,action),null);
  for (const [action,key] of [['historicalIncome','BUDGET_HISTORICAL_INCOME_MONTH'],
    ['reclose','BUDGET_HISTORICAL_RECLOSE_MONTH'],['attribution','BUDGET_SAVINGS_ATTRIBUTION_MONTH']]) {
    assert.equal(productionPolicy({...env,[key]:'2030-13'},db),null);
    process.env[key]=month;
    const isolated={...db};
    const active=startWorker(isolated);
    assert.equal(await active.ready,true);
    for (const other of ['historicalIncome','reclose','attribution']) {
      assert.equal(!!await issue(isolated,principal,month,other),other===action);
    }
    assert.equal(await issue(isolated,principal,'2030-11',action),null);
    await active.stop();
    delete process.env[key];
  }
  const ctx = {...principal,p_key:randomUUID(),p_hash:'test'};
  const token = await issue(db,ctx,month,'publish');
  assert.ok(permits(token,db,ctx,month,'publish'));
  assert.equal(permits({...token},db,ctx,month,'publish'),false);
  assert.equal(permits(token,db,ctx,month,'worker'),false);
  assert.equal(permits(token,db,ctx,'2030-11','publish'),false);
  assert.equal(permits(token,db,{...ctx,p_hash:'changed'},month,'publish'),false);
  process.env.BUDGET_FORECAST_PUBLICATION_ENABLED='false';
  assert.equal(permits(token,db,ctx,month,'publish'),false);
  process.env.BUDGET_FORECAST_PUBLICATION_ENABLED='true';
  const original = db.rpc;
  let release;
  const paused = new Promise(resolve => { release = resolve; });
  let signal;
  const entered = new Promise(resolve => { signal = resolve; });
  db.rpc = async name => {
    if (name !== 'budget_income_jobs') return original(name);
    signal();
    await paused;
    return {data:[{...principal,month}]};
  };
  t.after(()=>{db.rpc=original;});
  const active = worker.tick();
  await entered;
  const drain = worker.stop();
  assert.equal(permits(token,db,ctx,month,'publish'),false);
  release();
  assert.equal(await active,true);
  await drain;
  assert.equal(await worker.tick(),false);
  assert.equal(permits(token,db,ctx,month,'publish'),false);
});
