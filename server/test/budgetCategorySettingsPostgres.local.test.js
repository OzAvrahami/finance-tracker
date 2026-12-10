// Portless disposable PostgreSQL. The production client and dotenv are never loaded.
const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeSql } = require('./helpers/sqlFixtures');
const { setUnusedBalancePolicy } = require('../modules/budget/categories/settings');
const { addManualFunding } = require('../modules/budget/funding/commands');

const container = `finance-policy-${process.pid}-${randomUUID().slice(0, 8)}`;
const schema = normalizeSql(fs.readFileSync(path.join(__dirname, '../full_schema.sql'), 'utf8')).split('-- Migration 068:')[0].trimEnd() + '\n';
const upgrade = normalizeSql(fs.readFileSync(path.join(__dirname, '../migrations/067_budget_domain_foundations.sql'), 'utf8'));
const previous = schema.slice(0, schema.lastIndexOf('-- Migration 067:'));
let started = false;
function docker(args, input) {
  return spawnSync('docker', args, { input, encoding: 'utf8', maxBuffer: 32e6, timeout: 120000 });
}
function checked(result) {
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout.trim();
}
const query = (db, sql) => docker(['exec', '-i', container, 'psql', '-X', '-U', 'postgres', '-d', db,
  '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-Atq'], sql);
const sql = (db, statement) => checked(query(db, statement));
const literal = value => value == null ? 'NULL' : "'" + String(typeof value === 'object' ? JSON.stringify(value) : value).replaceAll("'", "''") + "'";
function rpc(db, name, args) {
  const inputs = Array.isArray(args) ? args.map(literal) : Object.entries(args).map(([key,value]) => {
    assert.match(key, /^p_[a-z_]+$/);
    return key + ' => ' + literal(value);
  });
  const result = query(db, `SET ROLE service_role; SELECT public.${name}(${inputs.join(',')});`);
  if (result.status === 0) return { data: result.stdout.trim() ? JSON.parse(result.stdout.trim()) : null };
  return { error: { code: result.stderr.match(/ERROR:\s+([A-Z0-9]{5}):/)?.[1], message: result.stderr } };
}
function issuedKey(db,actor,scope,writer,hash,nonce=randomUUID()) {
  const reg=rpc(db,'register_budget_intent',[actor,scope,nonce,writer,hash,'{'+writer+'}']);
  assert.ifError(reg.error);
  assert.match(reg.data.request_key,/^bi1\./);
  return reg.data.request_key.slice(4);
}
const client = db => ({ rpc: (name, args) => rpc(db, name, args) });

before(() => {
  assert.ok(schema.endsWith(upgrade));
  checked(docker(['run', '--detach', '--rm', '--name', container, '-e', 'POSTGRES_PASSWORD=synthetic', 'postgres:16-alpine']));
  started = true;
  // The image's initialization server accepts socket connections and then stops.
  // Wait for the final TCP listener inside this portless container.
  const ready = () => docker(['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']).status === 0;
  for (let i = 0; i < 120 && !ready(); i++) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  }
  assert.ok(ready(), 'disposable PostgreSQL TCP listener did not become ready');
  sql('postgres', 'CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE DATABASE old_policy; CREATE DATABASE fresh_policy;');
  sql('old_policy', previous);
  sql('postgres', 'CREATE DATABASE upgraded_policy TEMPLATE old_policy;');
  sql('upgraded_policy', upgrade);
  sql('fresh_policy', schema);
  for (const db of ['old_policy', 'upgraded_policy', 'fresh_policy']) {
    sql(db, "INSERT INTO categories (id,name,type,is_active) VALUES (7801,'Synthetic active','expense',true),(7802,'Synthetic inactive','expense',false),(7803,'Synthetic income','income',true);");
  }
  sql('postgres','CREATE DATABASE clean_067 TEMPLATE upgraded_policy;');
});
after(() => { if (started) checked(docker(['stop', container])); });

test('legacy and JavaScript decisions agree on fresh and upgraded category settings', async () => {
  for (const [id, body] of [
    ['7801', { policy: 'carry_forward' }], ['7801', { policy: 'savings' }],
    ['7801', { policy: 'return_to_unallocated' }], ['7801', { policy: null }],
    ['7802', { policy: 'carry_forward' }], ['7803', { policy: null }], ['9999', { policy: 'savings' }],
    ['7801', { policy: 'savings_account', savings_account_id: '9999' }],
    ['7801', { policy: 'savings_account' }], ['7801', { policy: null, savings_account_id: '9999' }],
  ]) {
    const args = [id, body.policy];
    if (Object.hasOwn(body, 'savings_account_id')) args.push(body.savings_account_id);
    const expected = rpc('old_policy', 'set_budget_unused_balance_policy', args);
    for (const db of ['fresh_policy', 'upgraded_policy']) {
      if (expected.error) {
        await assert.rejects(setUnusedBalancePolicy(client(db), id, body), { code: expected.error.code });
      } else {
        assert.deepEqual(await setUnusedBalancePolicy(client(db), id, body), expected.data);
      }
      const rows = 'SELECT category_id,policy,savings_account_id FROM budget_unused_balance_policies ORDER BY category_id;';
      assert.equal(sql(db, rows), sql('old_policy', rows));
    }
  }
});

test('stale expected facts reject a second writer and protect the saved setting', async () => {
  const db = 'fresh_policy';
  const read = () => rpc(db, 'budget_policy_facts', ['7801', null]).data;
  const expected = read();
  await setUnusedBalancePolicy(client(db), '7801', { policy: 'carry_forward' });
  assert.equal(rpc(db, 'persist_budget_policy', ['7801', 'savings', null, expected]).error.code, '40001');
  assert.equal(read().current_policy, 'carry_forward');
  assert.equal(sql(db, "SELECT to_regprocedure('public.set_budget_unused_balance_policy(bigint,text)') IS NULL AND to_regprocedure('public.set_budget_unused_balance_policy(bigint,text,bigint)') IS NULL;"), 't');
  for (const role of ['anon', 'authenticated']) {
    assert.equal(sql(db, `SELECT has_function_privilege('${role}','public.persist_budget_policy(bigint,text,bigint,jsonb)','execute') OR has_function_privilege('${role}','public.budget_policy_facts(bigint,bigint)','execute');`), 'f');
  }
});

test('an ambiguous manual funding response replays safely only with the original operation identity', async () => {
  const db = 'upgraded_policy';
  const amount = '10.00';
  const tally = () => sql(db, "SELECT count(*) || '/' || sum(amount_delta)::text FROM budget_funding_entries WHERE source_label='Synthetic recovery';");
  const options = { month: '2026-12', amount, sourceLabel: 'Synthetic recovery', requestKey: randomUUID() };
  const dropAfterCommit = { async rpc(name, args) {
    const result = rpc(db, name, args);
    if (result.error) throw result.error;
    throw new Error('synthetic response lost after commit');
  } };
  await assert.rejects(addManualFunding(dropAfterCommit, options), /response lost/);
  await addManualFunding(client(db), options);
  assert.equal(tally(), '1/10.00');
  const keyless = { ...options, requestKey: undefined };
  assert.throws(() => addManualFunding(dropAfterCommit, keyless), { code: 'BUDGET_REQUEST_KEY_INVALID' });
  assert.throws(() => addManualFunding(client(db), keyless), { code: 'BUDGET_REQUEST_KEY_INVALID' });
  assert.equal(tally(), '1/10.00');
});

test('monthly reports match the old PostgreSQL grouping on signed sub-cent facts on both schema paths', async () => {
  const { monthlyCategoryBreakdown } = require('../modules/budget/reporting/monthlyBreakdown');
  const seed = `
    INSERT INTO categories(id,name,type) VALUES (9007199254740993,'Synthetic bigint category','expense');
    INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id)
      VALUES (7001,'2025-01-01','expense',0.004,7801),(7002,'2025-01-03','expense',0.004,7801),
        (7003,'2025-01-04','expense',-0.005,9007199254740993),(7004,'2025-01-04','expense',12.34,NULL),
        (7005,'2025-01-05','income',100,7801);
    INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id)
      SELECT 10000+i,'2025-02-04','expense',0.01,7801 FROM generate_series(1,1010) i;`;
  for (const db of ['old_policy','fresh_policy','upgraded_policy']) sql(db, seed);
  const expected = JSON.parse(sql('old_policy', "SELECT jsonb_agg(jsonb_build_array(month,category_id::text,actual_spent_text) ORDER BY month,category_id) FROM budget_month_category_actuals WHERE month LIKE '2025-%';"));
  for (const db of ['fresh_policy', 'upgraded_policy']) {
    const report = await monthlyCategoryBreakdown(client(db), '2025');
    for (const [month, id, actual] of expected) {
      const row = report.rows.find(r => id === null ? r.category_id === null : String(r.category_id) === id);
      assert.equal(row.months[month].actual, actual);
    }
    assert.equal(report.totals.yearly.actual, '22.44');
    assert.equal(sql(db, "SELECT to_regclass('public.budget_month_category_actuals') IS NULL;"), 't');
    assert.equal(sql(db, "SELECT has_function_privilege('anon','public.budget_report_facts(integer,boolean)','execute');"), 'f');
  }
});

test('named Savings destination needs explicit removal and invalidates a captured settings snapshot', async () => {
  const openArgs = [randomUUID(), { name: 'Synthetic savings', opened_on: '2020-01-01', tracking_start_date: '2020-01-01' }, '0', '0', null];
  for (const db of ['old_policy', 'fresh_policy', 'upgraded_policy']) {
    const created = rpc(db, 'create_savings_account', openArgs);
    assert.ifError(created.error);
    const id = sql(db, "SELECT id FROM savings_accounts WHERE name='Synthetic savings';");
    if (db === 'old_policy') {
      assert.ifError(rpc(db, 'set_budget_unused_balance_policy', ['7801', 'savings_account', id]).error);
      assert.equal(rpc(db, 'set_budget_unused_balance_policy', ['7801', null]).error.code, '22023');
      assert.ifError(rpc(db, 'set_budget_unused_balance_policy', ['7801', null, null]).error);
      continue;
    }
    await setUnusedBalancePolicy(client(db), '7801', { policy: 'savings_account', savings_account_id: id });
    await assert.rejects(setUnusedBalancePolicy(client(db), '7801', { policy: null }), { code: '22023' });
    const { getCategoriesWithBudgetSettings } = require('../modules/budget/categories/settings');
    const rows = await getCategoriesWithBudgetSettings(client(db));
    assert.equal(rows.find(r => r.id === 7801).savings_account_id, id);
    await setUnusedBalancePolicy(client(db), '7801', { policy: null, savings_account_id: null });
    assert.equal(sql(db, 'SELECT count(*) FROM budget_unused_balance_policies WHERE category_id=7801;'), '0');
  }
});

test('two concurrent commits of distinct settings against the same facts have one winner; rollback preserves it', async () => {
  const db = 'fresh_policy';
  const expected = rpc(db, 'budget_policy_facts', ['7801', null]).data;
  const statement = policy => `SET ROLE service_role; SELECT persist_budget_policy(7801,${literal(policy)},NULL,${literal(expected)});`;
  const submit = policy => new Promise((resolve, reject) => {
    const child = spawn('docker', ['exec', '-i', container, 'psql', '-X', '-U', 'postgres', '-d', db, '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-Atq']);
    let err = '';
    child.stderr.on('data', chunk => { err += chunk; });
    child.stdout.resume();
    child.on('error', reject);
    child.on('close', status => resolve({ status, err }));
    child.stdin.end(statement(policy));
  });
  const results = await Promise.all(['savings', 'return_to_unallocated'].map(submit));
  assert.equal(results.filter(r => r.status === 0).length, 1);
  assert.match(results.find(r => r.status !== 0).err, /40001/);
  const current = rpc(db, 'budget_policy_facts', ['7801', null]).data;
  const failure = query(db, `BEGIN; SET ROLE service_role; SELECT persist_budget_policy(7801,'carry_forward',NULL,${literal(current)}); SELECT 1/0; COMMIT;`);
  assert.notEqual(failure.status, 0);
  assert.match(failure.stderr, /22012/);
  assert.deepEqual(rpc(db, 'budget_policy_facts', ['7801', null]).data, current);
});

test('068 preserves legacy provenance, requires verified assignment, and binds every new funding receipt atomically', async () => {
  const { commandClient } = require('../modules/budget/commands/registry');
  const { signature } = require('../modules/budget/commands/fingerprint');
  const { manualFundingEffect } = require('../modules/budget/funding/adjustment');
  const db = 'budget_identity';
  sql('postgres', 'CREATE DATABASE budget_identity TEMPLATE upgraded_policy;');
  const scope = randomUUID(), owner = randomUUID(), other = randomUUID();
  const historical = randomUUID(), unknown = randomUUID();
  const addLegacy = key => rpc(db, 'add_manual_budget_funding', ['2026-11', '10.00', 'Synthetic legacy', key, null]);
  const original = addLegacy(historical);
  assert.ifError(original.error);
  assert.equal(original.data.funding.available,'10.00');
  assert.ifError(addLegacy(unknown).error);
  // The old keyed replay is a current month read, and cannot prove the original response body.
  const legacyReplay = addLegacy(historical);
  assert.ifError(legacyReplay.error);
  assert.equal(legacyReplay.data.funding.available,'20.00');
  const historicalRows = () => sql(db, `SELECT to_jsonb(o),to_jsonb(f) FROM budget_operations o JOIN budget_funding_entries f ON f.operation_id=o.id WHERE request_key IN ('${historical}','${unknown}') ORDER BY o.id,f.id;`);
  const initial = historicalRows();
  const migration = normalizeSql(fs.readFileSync(path.join(__dirname, '../migrations/068_budget_command_identity.sql'), 'utf8'));
  sql(db, migration);
  assert.equal(historicalRows(), initial);
  assert.equal(sql(db, "SELECT count(*) FROM budget_command_authority;"), '0');
  sql(db, `INSERT INTO budget_command_authority(scope_id,actor_id) VALUES ('${scope}','${owner}');`);
  const read = (actor, key) => rpc(db, 'owned_budget_receipt', [actor, scope, key]);
  const options = key => ({ month: '2026-11', amount: '10.00', sourceLabel: 'Synthetic legacy', requestKey: key });
  const context = (key, actor = owner, amount = '10.00') => ({ p_actor: actor, p_scope: scope, p_key: key,
    p_hash: signature('POST', '/api/budgets/funded/funding', { month: '2026-11', amount, source_label: 'Synthetic legacy' }) });
  const send = (key, actor = owner, amount = '10.00') => addManualFunding(commandClient(client(db), context(key,actor,amount)), { ...options(key), amount });
  // SQL NULL is emitted as an empty psql field in this fixture.
  const invisible = (actor, key) => sql(db,`SET ROLE service_role; SELECT owned_budget_receipt('${actor}','${scope}','${key}') IS NULL;`);
  assert.equal(invisible(owner,historical),'t');
  await assert.rejects(send(historical), { code: '42501' });
  assert.equal(sql(db, `SELECT has_function_privilege('service_role','assign_verified_legacy_budget_owner(uuid,uuid,uuid[],text)','EXECUTE');`),'f');
  const mixed = query(db,`SELECT assign_verified_legacy_budget_owner('${scope}','${owner}',ARRAY['${historical}'::uuid,'${randomUUID()}'::uuid],'mixed synthetic evidence');`);
  assert.match(mixed.stderr,/23514/);
  assert.equal(invisible(owner,historical),'t');
  sql(db, `SELECT assign_verified_legacy_budget_owner('${scope}','${owner}',ARRAY['${historical}'::uuid],'disposable-verification-1');`);
  // Simulate conflicting evidence in a rollback-only DBA transaction. The existing assignment
  // prevents a second designated owner from assigning the remaining historical operation.
  const conflicting = query(db,`BEGIN; UPDATE budget_command_authority SET actor_id='${other}';
    SELECT assign_verified_legacy_budget_owner('${scope}','${other}',ARRAY['${unknown}'::uuid],'contradictory synthetic evidence'); ROLLBACK;`);
  assert.match(conflicting.stderr,/23514/);
  assert.equal(sql(db,`SELECT actor_id::text FROM budget_command_authority;`),owner);
  assert.equal(invisible(other,historical),'t');
  assert.equal(read(owner,historical).data.state,'historical');
  const unrelatedOpening = {p_request_key:historical,p_account:{name:'Unrelated',opened_on:'2020-01-01',tracking_start_date:'2020-01-01'},
    p_opening_amount:'0',p_legacy_overlap_amount:'0',p_overlap_reason:null};
  assert.equal(rpc(db,'commit_owned_budget_command',[owner,scope,historical,context(historical).p_hash,'create_savings_account',unrelatedOpening]).error.code,'23505');
  assert.equal(sql(db,"SELECT count(*) FROM savings_accounts WHERE name='Unrelated';"),'0');
  assert.equal(invisible(other,historical),'t');
  await assert.rejects(send(historical,other), { code:'42501' });
  await assert.rejects(send(unknown), { code:'42501' });
  const {recover}=require('../modules/budget/commands/legacyRecovery');
  const historic=await recover(client(db),{p_actor:owner,p_scope:scope},historical,'manual_funding','manual_funding|2026-11|10.00|Synthetic legacy');
  assert.equal(historic.recorded_operation.funding_entries[0].amount_delta,'10.00');
  assert.equal(historic.original_response_recorded,false);
  assert.equal((await require('../modules/budget/reporting/fundedMonth').getFundedBudgetMonth(client(db),'2026-11')).funding.available,'20.00');
  const legacyEvidence = read(owner,historical).data;
  assert.equal(legacyEvidence.state,'historical');
  assert.equal(legacyEvidence.result,null);
  assert.equal(historicalRows(),initial);
  const key = issuedKey(db,owner,scope,'add_manual_budget_funding',context(historical).p_hash);
  const grant = context(key);
  const args = manualFundingEffect({p_month:'2026-11',p_amount:'10.00',p_source_label:'Synthetic legacy',p_request_key:key,p_reason:null});
  const statement = `SET ROLE service_role; SELECT commit_owned_budget_command(${[...Object.values(grant),'add_manual_budget_funding',args].map(literal).join(',')});`;
  const execute = () => new Promise((resolve,reject) => {
    const child=spawn('docker',['exec','-i',container,'psql','-X','-U','postgres','-d',db,'-v','ON_ERROR_STOP=1','-Atq']);
    let out='',err=''; child.stdout.on('data',b=>{out+=b;}); child.stderr.on('data',b=>{err+=b;});
    child.on('error',reject); child.on('close',code=>code ? reject(new Error(err)) : resolve(JSON.parse(out.trim()))); child.stdin.end(statement);
  });
  const failure=query(db,'BEGIN; '+statement+' SELECT 1/0; COMMIT;');
  assert.notEqual(failure.status,0);
  assert.equal(read(owner,key).data.state,'registered');
  assert.equal(read(owner,key).data.result,null);
  assert.equal(sql(db,`SELECT count(*) FROM budget_operations WHERE request_key='${key}';`),'0');
  const [first,retry]=await Promise.all([execute(),execute()]);
  assert.deepEqual(first,retry);
  assert.deepEqual((await send(key)),require('../modules/budget/reporting/monthState').composeBudgetResult(first));
  assert.deepEqual(read(owner,key).data.result,first);
  assert.equal(invisible(other,key),'t');
  await assert.rejects(send(key,other),{code:'42501'});
  await assert.rejects(send(key,owner,'11.00'),{code:'23505'});
  assert.equal(sql(db,`SELECT count(*)||'/'||sum(f.amount_delta) FROM budget_operations o JOIN budget_funding_entries f ON f.operation_id=o.id WHERE o.request_key='${key}';`),'1/10.00');
  // Savings previously issued its own UUIDs. A raw, unrelated funding identity alone
  // cannot turn an ordinary Savings retry into a reserve adjustment.
  assert.equal(sql(db,`SELECT budget_savings_reserve_link('${key}',NULL);`),'f');
  const cancelled=issuedKey(db,owner,scope,'add_manual_budget_funding',grant.p_hash);
  assert.equal(rpc(db,'fence_unconfirmed_budget_command',[owner,scope,cancelled]).data.state,'cancelled');
  await assert.rejects(send(cancelled),{code:'23505'});
  assert.equal(rpc(db,'fence_unconfirmed_budget_command',[owner,scope,key]).data.state,'committed');
  assert.deepEqual(read(owner,key).data.result,first);
});

test('original and extracted lifecycle produce the same funded snapshots, retained spending, movements and fingerprints', async () => {
  const { commandClient } = require('../modules/budget/commands/registry');
  const { signature } = require('../modules/budget/commands/fingerprint');
  const service = require('./helpers/budgetOperations');
  const db='category_decisions', oracle='category_oracle';
  for (const name of [db,oracle]) sql('postgres',`CREATE DATABASE ${name} TEMPLATE upgraded_policy;`);
  const scope=randomUUID(), actor=randomUUID(), month='2028-11';
  const migration=normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8'));
  sql(db,migration);
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  async function compare(serviceName, input) {
    const writer={addManualFunding:'add_manual_budget_funding',establishBudget:'establish_funded_budget',setBudgetAmount:'set_funded_budget_amount',removeBudget:'remove_funded_budget',reactivateBudget:'reactivate_funded_budget'}[serviceName];
    const key=issuedKey(db,actor,scope,writer,signature('POST',serviceName,input)), params={ ...input, requestKey:key };
    const bound=commandClient(client(db),{p_actor:actor,p_scope:scope,p_key:key,p_hash:signature('POST',serviceName,input)});
    const old=await service[serviceName](client(oracle),params);
    const result=await service[serviceName](bound,params);
    assert.deepEqual(result.funding,old.funding);
    assert.deepEqual(result.categories,old.categories);
    assert.deepEqual(await service[serviceName](bound,params),result);
    const facts=`SELECT operation_type,request_key,request_fingerprint FROM budget_operations WHERE request_key='${key}';`;
    assert.equal(sql(db,facts),sql(oracle,facts));
    return result;
  }
  await compare('addManualFunding',{month,amount:'100.00',sourceLabel:'Lifecycle fixture'});
  const state=await compare('establishBudget',{month,categoryId:'7801',startingAmount:'40.00'});
  const budgetId=String(state.categories.find(c=>String(c.category_id)==='7801').budget_id);
  for(const database of [db,oracle]) sql(database,`INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(780011,'2028-11-05','expense',12.34,7801);`);
  await compare('setBudgetAmount',{budgetId,targetAmount:'50.00'});
  await compare('setBudgetAmount',{budgetId,targetAmount:'50.00'});
  await compare('setBudgetAmount',{budgetId,targetAmount:'39.00'});
  const removed=await compare('removeBudget',{budgetId});
  assert.equal(removed.funding.inactive_retained_funding,'12.34');
  await compare('reactivateBudget',{budgetId,additionalAmount:'5.00'});
  const hash=signature('PATCH','category',{target:'20.00'}), key=issuedKey(db,actor,scope,'set_funded_budget_amount',hash);
  const identity={p_actor:actor,p_scope:scope,p_key:key,p_hash:hash};
  const params={p_request_key:key,p_budget_id:budgetId,p_target_amount:'20.00',p_reason:null};
  const {prepareCategory}=require('../modules/budget/categories/lifecycle');
  const plan=await prepareCategory(client(db),identity,'set_funded_budget_amount',params);
  await compare('addManualFunding',{month,amount:'1.00',sourceLabel:'Independent funding while preview was open'});
  const stale=rpc(db,'commit_owned_budget_command',{...identity,p_name:'set_funded_budget_amount',p_args:plan.args});
  assert.equal(stale.error.code,'40001');
  assert.equal(sql(db,`SELECT count(*) FROM budget_operations WHERE request_key='${key}';`),'0');
  assert.equal(sql(db,`SELECT count(*) FROM budget_command_receipts WHERE request_key='${key}' AND result IS NOT NULL;`),'0');
});

test('recurring preview and initialization preserve funded openings, override provenance, and authorized no-op receipts', async () => {
  const { commandClient } = require('../modules/budget/commands/registry');
  const { signature } = require('../modules/budget/commands/fingerprint');
  const service = require('./helpers/budgetOperations');
  const db = 'recurring_decisions', oracle = 'recurring_oracle', month = '2080-04';
  const actor = randomUUID(), scope = randomUUID();
  for (const name of [db, oracle]) {
    sql('postgres', 'CREATE DATABASE ' + name + ' TEMPLATE upgraded_policy;');
    assert.ifError(rpc(name,'set_budget_recurring_default',[7801,'48.62']).error);
    assert.ifError(rpc(name,'set_budget_month_override',[month,7801,'13.67',randomUUID(),null]).error);
  }
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const bound = key => commandClient(client(db),{ p_actor: actor, p_scope: scope, p_key: key, p_hash: signature('POST','initialize',{month}) });
  const issue=writer=>issuedKey(db,actor,scope,writer,signature('POST','initialize',{month}));
  const initialKey=issue('initialize_budget_recurring_defaults'),repeatKey=issue('initialize_budget_recurring_defaults');
  let state = await service.getFundedBudgetMonth(client(db),month);
  assert.equal(state.recurring.shortfall,'13.67');
  await assert.rejects(service.initializeRecurringBudgets(bound(initialKey),{month,requestKey:initialKey}),{code:'23514'});
  const funding = issue('add_manual_budget_funding');
  const fundingArgs = { month, requestKey: funding, amount:'20.00', sourceLabel:'Synthetic recurring' };
  await service.addManualFunding(bound(funding),fundingArgs);
  await service.addManualFunding(client(oracle),fundingArgs);
  for (const key of [initialKey,repeatKey]) {
    const expected = await service.initializeRecurringBudgets(client(oracle),{month,requestKey:key});
    state = await service.initializeRecurringBudgets(bound(key),{month,requestKey:key});
    for (const field of ['categories','funding','recurring','month_overrides']) assert.deepEqual(state[field],expected[field]);
    assert.equal(state.recurring.initialized,true);
    assert.deepEqual(await service.initializeRecurringBudgets(bound(key),{month,requestKey:key}),state);
  }
  assert.equal(sql(db,`SELECT count(*) FROM budget_operations WHERE request_key='${repeatKey}';`),'0');
  assert.equal(sql(db,`SELECT count(*) FROM budget_command_receipts WHERE request_key='${repeatKey}' AND result IS NOT NULL;`),'1');
  const toMonth = '2080-05', nextKey = issue('add_manual_budget_funding'), copyKey = issue('copy_funded_budget_month');
  const nextFunding = { month:toMonth, requestKey:nextKey, amount:'13.67', sourceLabel:'Destination funding' };
  await service.addManualFunding(bound(nextKey),nextFunding);
  await service.addManualFunding(client(oracle),nextFunding);
  const input = { fromMonth:month,toMonth,requestKey:copyKey };
  const copy = await service.copyBudgetMonth(bound(copyKey),input);
  const expectedCopy = await service.copyBudgetMonth(client(oracle),input);
  for (const field of ['funding','categories','recurring','copy_preserved_overrides']) assert.deepEqual(copy[field],expectedCopy[field]);
  assert.deepEqual(await service.copyBudgetMonth(bound(copyKey),input),copy);
});

test('a successful historical initialization retry can leave no request identity for cutover ownership assignment', async () => {
  const db = 'legacy_noop', first = randomUUID(), unseen = randomUUID(), month = '2081-05';
  sql('postgres','CREATE DATABASE legacy_noop TEMPLATE upgraded_policy;');
  const snapshot = () => sql(db,"SELECT jsonb_agg(to_jsonb(o) ORDER BY id)::text FROM budget_operations o;");
  const firstResult = rpc(db,'initialize_budget_recurring_defaults',[month,first,null]);
  assert.ifError(firstResult.error);
  const before = snapshot();
  const repeat = rpc(db,'initialize_budget_recurring_defaults',[month,unseen,null]);
  assert.ifError(repeat.error);
  assert.deepEqual(repeat.data,firstResult.data);
  assert.equal(snapshot(),before);
  assert.equal(sql(db,`SELECT count(*) FROM budget_operations WHERE request_key='${unseen}';`),'0');
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  assert.equal(sql(db,`SELECT count(*) FROM budget_command_receipts WHERE request_key='${unseen}';`),'0');
  assert.equal(sql(db,`SELECT count(*) FROM budget_command_receipts WHERE request_key='${first}' AND is_legacy AND actor_id IS NULL;`),'1');
  const actor=randomUUID(),scope=randomUUID(),fresh=randomUUID();
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const assignment=query(db,`SELECT assign_verified_legacy_budget_owner('${scope}','${actor}',ARRAY['${unseen}'::uuid],'synthetic historical replay');`);
  assert.match(assignment.stderr,/23514/);
  for (const key of [unseen,fresh]) {
    assert.equal(sql(db,`SET ROLE service_role; SELECT owned_budget_receipt('${actor}','${scope}','${key}') IS NULL;`),'t');
    const { commandClient }=require('../modules/budget/commands/registry');
    const bound=commandClient(client(db),{p_actor:actor,p_scope:scope,p_key:key,p_hash:'a'.repeat(64)});
    await assert.rejects(addManualFunding(bound,{month,requestKey:key,sourceLabel:'Unproven',amount:'10.00'}),
      {code:'42501'});
    assert.equal(sql(db,`SELECT count(*) FROM budget_operations WHERE request_key='${key}';`),'0');
    assert.equal(rpc(db,'fence_unconfirmed_budget_command',[actor,scope,key]).data,null);
    const write = rpc(db,'commit_owned_budget_command',[actor,scope,key,'a'.repeat(64),'add_manual_budget_funding',
      {p_request_key:key,p_month:month,p_amount:'10.00',p_source_label:'Unproven',p_fingerprint:'unproven'}]);
    assert.equal(write.error.code,'42501');
  }
});

test('verified legacy Savings opening maps the caller key to the derived reserve operation and a new owned opening posts once', async () => {
  const db='reserve_ownership', scope=randomUUID(), owner=randomUUID(), other=randomUUID();
  sql('postgres','CREATE DATABASE reserve_ownership TEMPLATE upgraded_policy;');
  const month=sql(db,"SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())) - interval '1 month','YYYY-MM');");
  const id=8791;
  sql(db,`INSERT INTO categories(id,name,type) VALUES(${id},'Synthetic reserve','expense');`);
  assert.ifError(rpc(db,'add_manual_budget_funding',[month,'500.00','Reserve fixture',randomUUID(),null]).error);
  assert.ifError(rpc(db,'establish_funded_budget',[month,id,'500.00','manual',randomUUID(),null]).error);
  await setUnusedBalancePolicy(client(db),String(id),{policy:'savings'});
  const preview=rpc(db,'get_budget_month_disposition_preview',[month]);
  assert.ifError(preview.error);
  assert.ifError(rpc(db,'apply_budget_month_disposition',[month,randomUUID(),preview.data.fingerprint,null,[]]).error);
  const key=randomUUID(), account={name:'Legacy reserve opening',opened_on:'2020-01-01',tracking_start_date:'2020-01-01'};
  const opening=k=>({p_request_key:k,p_account:account,p_opening_amount:'120.00',p_legacy_overlap_amount:'50.00',p_overlap_reason:'Synthetic confirmed reserve'});
  assert.ifError(rpc(db,'create_savings_account',opening(key)).error);
  const original=sql(db,'SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM budget_savings_entries e;');
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${owner}');`);
  const {commandClient}=require('../modules/budget/commands/registry');
  const send=(actor,key,params)=>commandClient(client(db),{p_actor:actor,p_scope:scope,p_key:key,p_hash:'1'.repeat(64)}).rpc('create_savings_account',params);
  assert.equal((await send(owner,key,opening(key))).error.code,'42501');
  sql(db,`SELECT assign_verified_legacy_budget_owner('${scope}','${owner}',ARRAY['${key}'::uuid],'verified synthetic account and reserve root');`);
  assert.equal((await send(other,key,opening(key))).error.code,'42501');
  const oldFingerprint=sql(db,`SELECT command_fingerprint FROM savings_entries WHERE command_id='${key}' AND command_index=0;`);
  const recovered=await require('../modules/budget/commands/legacyRecovery').recover(client(db),{p_actor:owner,p_scope:scope},key,'create_savings_account',oldFingerprint);
  assert.equal(recovered.recorded_operation.reserve_entries[0].amount_delta,'-50.00');
  assert.equal(sql(db,'SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM budget_savings_entries e;'),original);
  const newKey=issuedKey(db,owner,scope,'create_savings_account','1'.repeat(64)), input={...opening(newKey),p_account:{...account,name:'New reserve opening'}};
  assert.equal(rpc(db,'create_savings_account',input).error.code,'42501');
  const first=await send(owner,newKey,input);
  assert.ifError(first.error);
  assert.deepEqual((await send(owner,newKey,input)).data,first.data);
  assert.equal(sql(db,'SELECT balance_text FROM budget_savings_state;'),'400.00');
  assert.equal(sql(db,`SELECT count(*) FROM budget_command_receipts WHERE request_key='${newKey}' AND actor_id='${owner}' AND operation_id IS NOT NULL;`),'1');
  const entry = sql(db,`SELECT id FROM savings_entries WHERE command_id='${newKey}' AND command_index=0;`);
  const accountId = first.data.account.id;
  const reserveFacts = rpc(db,'budget_opening_reserve_facts',[entry]).data;
  const correctionKey = issuedKey(db,owner,scope,'correct_savings_event','2'.repeat(64));
  const correction = {p_request_key:correctionKey,p_entry_id:entry,p_expected_revision:'1',p_reason:'Synthetic reconciliation',
    p_replacement:{action:'noncash',account_id:String(accountId),event_kind:'opening',amount:'110.00',effective_date:'2020-01-01',
      legacy_overlap_amount:'20.00',overlap_reason:'Synthetic verified overlap',expected_reserve_fingerprint:reserveFacts.fingerprint}};
  const correct = () => commandClient(client(db),{p_actor:owner,p_scope:scope,p_key:correctionKey,p_hash:'2'.repeat(64)})
    .rpc('correct_savings_event',correction);
  const corrected = await correct();
  assert.ifError(corrected.error);
  assert.deepEqual((await correct()).data,corrected.data);
  assert.equal(sql(db,'SELECT balance_text FROM budget_savings_state;'),'430.00');
  const effects = sql(db,`SELECT jsonb_agg(b.amount_delta::text ORDER BY b.id) FROM budget_savings_entries b
    JOIN budget_operations o ON o.id=b.operation_id WHERE o.request_key IN (
      budget_derived_request_key('${correctionKey}','opening-reserve-retirement'),
      budget_derived_request_key('${correctionKey}','opening-reserve-reversal'));`);
  const receipt = rpc(db,'owned_budget_receipt',[owner,scope,correctionKey]).data;
  assert.equal(receipt.operation_id,null);
  assert.deepEqual(receipt.operation_ids,JSON.parse(sql(db,`SELECT jsonb_agg(o.id::text ORDER BY o.id) FROM budget_operations o
    WHERE o.request_key IN (budget_derived_request_key('${correctionKey}','opening-reserve-retirement'),
      budget_derived_request_key('${correctionKey}','opening-reserve-reversal'));`)));
  assert.equal(receipt.operation_ids.length,2);
  assert.deepEqual(JSON.parse(effects),['50.00','-20.00']);
  assert.equal(sql(db,`SELECT count(*) FROM savings_entries WHERE command_id='${correctionKey}';`),'2');
  assert.equal(sql(db,`SELECT count(*) FROM budget_command_receipts WHERE request_key='${correctionKey}' AND result IS NOT NULL;`),'1');

});

test('reallocation and generic reversal preserve legacy fingerprints, signed effects, spending guards and replay',async()=>{
  const { commandClient } = require('../modules/budget/commands/registry');
  const { signature } = require('../modules/budget/commands/fingerprint');
  const service=require('./helpers/budgetOperations');
  const db='funding_actions_js',oracle='funding_actions_old';
  const scope=randomUUID(),actor=randomUUID();
  const month=sql('postgres',"SELECT to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM');");
  const seedKeys=Array.from({length:3},()=>randomUUID());
  for (const name of [db,oracle]) {
    sql('postgres','CREATE DATABASE '+name+' TEMPLATE upgraded_policy;');
    assert.ifError(rpc(name,'add_manual_budget_funding',[month,'80.00','Base',seedKeys[0],null]).error);
    assert.ifError(rpc(name,'establish_funded_budget',[month,7801,'40.00','manual',seedKeys[1],null]).error);
    assert.ifError(rpc(name,'add_manual_budget_funding',[month,'10.00','Extra',seedKeys[2],null]).error);
  }
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const original=sql(db,`SELECT id FROM budget_operations WHERE request_key='${seedKeys[2]}';`);
  const view={month,sourceKind:'category',sourceCategoryId:7801,destinationKind:'unallocated',destinationCategoryId:null,amount:'5.00'};
  const raw=[month,'category',7801,'unallocated',null,'5.00'];
  const preview=await service.getBudgetReallocationPreview(client(db),view);
  const expected=rpc(oracle,'get_budget_reallocation_preview',raw);
  assert.ifError(expected.error);assert.deepEqual(preview,expected.data);assert.equal(preview.can_apply,true);
  const fingerprint=preview.fingerprint;
  async function compare(fn,writer,body) {
    const hash=signature('POST',writer,body),key=issuedKey(db,actor,scope,writer,hash);
    const bound=commandClient(client(db),{p_actor:actor,p_scope:scope,p_key:key,p_hash:hash});
    const old=await service[fn](client(oracle),{...body,requestKey:key});
    const result=await service[fn](bound,{...body,requestKey:key});
    assert.deepEqual((result.state||result).funding,(old.state||old).funding);
    assert.deepEqual((result.state||result).categories,(old.state||old).categories);
    assert.deepEqual(await service[fn](bound,{...body,requestKey:key}),result);
  }
  await compare('applyBudgetReallocation','apply_budget_reallocation',{...view,previewFingerprint:fingerprint});
  await compare('reverseOperation','reverse_funded_budget_operation',{operationId:original});
  assert.equal(sql(db,'SELECT sum(amount_delta) FROM budget_funding_entries;'),sql(oracle,'SELECT sum(amount_delta) FROM budget_funding_entries;'));
  const stale=issuedKey(db,actor,scope,'apply_budget_reallocation','c'.repeat(64));
  await assert.rejects(service.applyBudgetReallocation(commandClient(client(db),{p_actor:actor,p_scope:scope,p_key:stale,p_hash:'c'.repeat(64)}),
    {...view,requestKey:stale,previewFingerprint:fingerprint}),{code:'40001'});
  assert.equal(sql(db,`SELECT count(*) FROM budget_operations WHERE request_key='${stale}';`),'0');
});

test('pre-cutover recurring propagation and standalone overrides disagree on sub-cent spending', () => {
  const db = 'legacy_recurring_precision';
  sql('postgres', 'CREATE DATABASE legacy_recurring_precision TEMPLATE upgraded_policy;');
  const [current, future] = sql(db, `SELECT
    to_char(timezone('Asia/Jerusalem', now()), 'YYYY-MM') || '|' ||
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) + interval '2 months', 'YYYY-MM');`).split('|');
  assert.ifError(rpc(db, 'set_budget_recurring_default', [7801, '10.00']).error);
  for (const month of [current, future]) {
    assert.ifError(rpc(db, 'add_manual_budget_funding', [month, '10.00', 'Synthetic precision fixture', randomUUID(), null]).error);
    assert.ifError(rpc(db, 'initialize_budget_recurring_defaults', [month, randomUUID(), null]).error);
  }
  sql(db, `INSERT INTO transactions(transaction_date, movement_type, total_amount, category_id)
    VALUES ('${future}-03', 'expense', 0.004, 7801);`);
  const standalone = rpc(db, 'set_budget_month_override', [future, 7801, '0.00', randomUUID(), null]);
  assert.equal(standalone.error.code, '22003');
  const preview = rpc(db, 'get_budget_month_and_recurring_default_preview', [current, 7801, '0.00']);
  assert.ifError(preview.error);
  assert.equal(preview.data.can_apply, true);
  assert.equal(preview.data.future_months_to_change[0].raw_actual, '0.00');
  const key = randomUUID();
  const combined = rpc(db, 'set_budget_month_and_recurring_default', [current, 7801, '0.00', key, preview.data.fingerprint, null]);
  assert.ifError(combined.error);
  assert.equal(sql(db, `SELECT c.final_funded || '|' || s.unallocated || '|' ||
    (SELECT sum(total_amount) FROM budget_actual_transactions(NULL,NULL) WHERE category_id=7801 AND transaction_date='${future}-03')
    FROM budget_category_composition c JOIN budget_month_funding_state s USING(budget_month_id)
    WHERE c.month='${future}' AND c.category_id=7801;`), '0.00|10.00|0.004');
});

test('recurring preview, standalone override and propagation use exact signed net expense and commit all months together', async () => {
  const db = 'recurring_precision_js', old = 'recurring_precision_sql';
  const service = require('./helpers/budgetOperations');
  const { commandClient } = require('../modules/budget/commands/registry');
  sql('postgres', `CREATE DATABASE ${old} TEMPLATE upgraded_policy;`);
  const [current, future] = sql(old, `SELECT to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM')||'|'||
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))+interval '2 months','YYYY-MM');`).split('|');
  assert.ifError(rpc(old,'set_budget_recurring_default',[7801,'10.00']).error);
  for (const month of [current,future]) {
    assert.ifError(rpc(old,'add_manual_budget_funding',[month,'10.00','Synthetic precise spending',randomUUID(),null]).error);
    assert.ifError(rpc(old,'initialize_budget_recurring_defaults',[month,randomUUID(),null]).error);
  }
  sql('postgres', `CREATE DATABASE ${db} TEMPLATE ${old};`);
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  const actor=randomUUID(),scope=randomUUID(),hash='c'.repeat(64);
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const base={month:current,categoryId:7801,amount:'0.00'};
  const preview=()=>service.getMonthAndRecurringDefaultPreview(client(db),base);
  const zero=await preview();
  assert.deepEqual(zero,rpc(old,'get_budget_month_and_recurring_default_preview',[current,7801,'0.00']).data);
  const post=(name,body)=>{
    const fn={setMonthAndRecurringDefault:'set_budget_month_and_recurring_default',setMonthOverride:'set_budget_month_override'}[name];
    const key=issuedKey(db,actor,scope,fn,hash);
    return service[name](commandClient(client(db),{p_actor:actor,p_scope:scope,p_hash:hash,p_key:key}),{...body,requestKey:key});
  };
  const spent=(id,value)=>sql(db,`INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id)
    VALUES(${id},'${future}-03','expense',${value},7801);`);
  const ledger=()=>sql(db,`SELECT jsonb_build_array((SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM budget_operations o),
    (SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM budget_movements m),
    (SELECT jsonb_agg(to_jsonb(d) ORDER BY category_id) FROM budget_recurring_defaults d),
    (SELECT jsonb_agg(to_jsonb(v) ORDER BY v.budget_month_id,v.category_id) FROM budget_month_overrides v));`);
  const before=ledger();
  spent(75001,'0.004');
  for(const run of [preview,()=>post('setMonthAndRecurringDefault',{...base,previewFingerprint:zero.fingerprint}),
    ()=>post('setMonthOverride',{...base,month:future})]) {
    await assert.rejects(run(),e=>e.code==='BUDGET_REDUCTION_PRECISION' && e.message.includes(future) && e.message.includes('Synthetic active'));
  }
  assert.equal(ledger(),before);
  spent(75002,'0.001');
  await assert.rejects(preview(),{code:'BUDGET_REDUCTION_PRECISION'});
  spent(75003,'-0.005');
  assert.deepEqual(await preview(),zero);
  spent(75004,'0.01');
  const blocked=await preview();
  assert.equal(blocked.can_apply,false);
  await assert.rejects(post('setMonthAndRecurringDefault',{...base,previewFingerprint:zero.fingerprint}),{code:'40001'});
  assert.equal(ledger(),before);
  const target={...base,amount:'1.00'};
  const approve=await service.getMonthAndRecurringDefaultPreview(client(db),target);
  assert.equal(approve.can_apply,true);
  await post('setMonthAndRecurringDefault',{...target,previewFingerprint:approve.fingerprint});
  assert.equal(sql(db,`SELECT string_agg(final_funded::text,'|' ORDER BY month) FROM budget_category_composition WHERE category_id=7801;`),'1.00|1.00');
  assert.equal(sql(db,`SELECT string_agg(total_amount::text,'|' ORDER BY id) FROM transactions WHERE id BETWEEN 75001 AND 75004;`),'0.004|0.001|-0.005|0.01');
});

test('old and new deficit and unbudgeted decisions produce matching source legs, fingerprints and ledger effects', async () => {
  const {commandClient} = require('../modules/budget/commands/registry');
  const service=require('./helpers/budgetOperations');
  const oracle='resolution_reference', db='resolution_javascript', actor=randomUUID(),scope=randomUUID();
  sql('postgres',`CREATE DATABASE ${oracle} TEMPLATE upgraded_policy;`);
  const month=sql(oracle,"SELECT to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM');");
  sql(oracle,"INSERT INTO categories(id,name,type) VALUES(7871,'Source','expense'),(7872,'Unbudgeted','expense');");
  assert.ifError(rpc(oracle,'add_manual_budget_funding',[month,'80.00','Synthetic resolution',randomUUID(),null]).error);
  for(const [category,amount] of [[7801,'2.00'],[7871,'50.00']]) {
    assert.ifError(rpc(oracle,'establish_funded_budget',[month,category,amount,'manual',randomUUID(),null]).error);
  }
  sql(oracle,`INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
    ('${month}-01','expense',20,7801),('${month}-01','expense',8,7872);`);
  sql('postgres',`CREATE DATABASE ${db} TEMPLATE ${oracle};`);
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  for(const [mode,category,amount] of [['deficit',7801,'5.00'],['unbudgeted',7872,'12.00']]) {
    const deficit=mode==='deficit', legs=[{source_kind:'category',category_id:7871,amount},{source_kind:'unallocated',amount:'2.00'}];
    const parameters=deficit?[month,category,legs]:[month,category,'14.00',legs];
    const args=deficit?{month,categoryId:category,destinationCategoryId:category,legs}:{month,categoryId:category,requestedAmount:'14.00',legs};
    const preview=await service[deficit?'getDeficitResolutionPreview':'getUnbudgetedResolutionPreview'](client(db),args);
    const expected=rpc(oracle,'get_budget_'+mode+'_resolution_preview',parameters);
    assert.ifError(expected.error);assert.deepEqual(preview,expected.data);assert.equal(preview.can_apply,true);
    const name='apply_budget_'+mode+'_resolution',hash='a'.repeat(64),key=issuedKey(db,actor,scope,name,hash);
    const bound=commandClient(client(db),{p_actor:actor,p_scope:scope,p_key:key,p_hash:hash});
    const post=()=>service[deficit?'applyDeficitResolution':'applyUnbudgetedResolution'](bound,{...args,requestKey:key,previewFingerprint:preview.fingerprint});
    const legacy=rpc(oracle,name,[...parameters,key,preview.fingerprint,null]);assert.ifError(legacy.error);
    const result=await post();assert.deepEqual(result.state.categories,legacy.data.state.categories);
    assert.deepEqual(result.state.funding,legacy.data.state.funding);
    assert.equal(result.remaining_deficit,legacy.data.remaining_deficit);assert.equal(result.action_id,legacy.data.action_id);
    assert.deepEqual(await post(),result);
    const backName=deficit?'reverse_budget_funding_action':'reverse_budget_unbudgeted_resolution';
    const reverseKey=issuedKey(db,actor,scope,backName,hash);
    const backBound=commandClient(client(db),{p_actor:actor,p_scope:scope,p_key:reverseKey,p_hash:hash});
    const reversalId=deficit?result.action_id:result.event_id;
    const backArgs={actionId:reversalId,eventId:reversalId,requestKey:reverseKey};
    const backExpected=rpc(oracle,backName,[reversalId,reverseKey,null]);assert.ifError(backExpected.error);
    const back=await service[deficit?'reverseBudgetFundingAction':'reverseUnbudgetedResolution'](backBound,backArgs);
    assert.deepEqual(back.state.funding,backExpected.data.state.funding);
    assert.deepEqual(back.state.categories,backExpected.data.state.categories);

    assert.equal(sql(db,"SELECT string_agg(amount::text,'|' ORDER BY id) FROM budget_movements;"),sql(oracle,"SELECT string_agg(amount::text,'|' ORDER BY id) FROM budget_movements;"));
  }
});

test('standalone Settings and month override decisions preserve pending, initialized and removal behavior', async () => {
  const repo=require('./helpers/budgetOperations');
  const {setRecurringDefault}=require('../modules/budget/categories/settings');
  const {commandClient}=require('../modules/budget/commands/registry');
  const old='override_old',db='override_new',actor=randomUUID(),scope=randomUUID();
  sql('postgres',`CREATE DATABASE ${old} TEMPLATE upgraded_policy;`);
  const [month,future]=sql(old,`SELECT to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM')||'|'||
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))+interval '1 month','YYYY-MM');`).split('|');
  assert.ifError(rpc(old,'add_manual_budget_funding',[month,'50.00','Synthetic allocation',randomUUID(),null]).error);
  assert.ifError(rpc(old,'initialize_budget_recurring_defaults',[month,randomUUID(),null]).error);
  sql('postgres',`CREATE DATABASE ${db} TEMPLATE ${old};`);
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  for (const value of ['0','4.00',null]) {
    assert.deepEqual(await setRecurringDefault(client(db),7801,value),rpc(old,'set_budget_recurring_default',[7801,value]).data);
  }
  for (const [period,value] of [[future,'7.00'],[future,null],[future,null],[month,'10.00'],[month,'12.00'],[month,'8.00'],[month,null]]) {
    const name=value===null?'remove_budget_month_override':'set_budget_month_override', key=issuedKey(db,actor,scope,name,'f'.repeat(64));
    const original=rpc(old,name,[period,7801,...(value===null?[]:[value]),key,null]);assert.ifError(original.error);
    const next=await repo[value===null?'removeMonthOverride':'setMonthOverride'](
      commandClient(client(db),{p_actor:actor,p_scope:scope,p_key:key,p_hash:'f'.repeat(64)}),
      {month:period,categoryId:7801,amount:value,requestKey:key});
    for(const field of ['categories','funding','recurring','month_overrides']) assert.deepEqual(next[field],original.data[field]);
  }
});

test('pre-cutover whole-batch reversal leaves the month closed while an ordinary re-close posts a new transfer', () => {
  const db='legacy_close_status';
  sql('postgres',`CREATE DATABASE ${db} TEMPLATE old_policy;`);
  const month=sql(db,"SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');");
  function invoke(name,args) {
    const result=rpc(db,name,args);
    assert.ifError(result.error);
    return result.data;
  }
  invoke('add_manual_budget_funding',[month,'10.00','Synthetic close',randomUUID(),null]);
  invoke('establish_funded_budget',[month,7801,'10.00','manual',randomUUID(),null]);
  invoke('set_budget_unused_balance_policy',[7801,'return_to_unallocated']);
  const preview=()=>invoke('get_budget_month_disposition_preview',[month]);
  const close=fingerprint=>invoke('apply_budget_month_disposition',[month,randomUUID(),fingerprint,null,[]]);
  const first=close(preview().fingerprint);
  const reversal=invoke('reverse_budget_month_disposition',[first.batch_id,randomUUID(),null]);
  assert.notEqual(first.batch_id,reversal.batch_id);
  assert.equal(sql(db,`SELECT budget_action_month_lifecycle('${month}');`),'closed');
  const next=preview();
  assert.equal(next.can_apply,true);
  assert.equal(next.return_to_unallocated_total,'10.00');
  const second=close(next.fingerprint);
  assert.notEqual(second.batch_id,first.batch_id);
  assert.equal(sql(db,"SELECT count(*) FROM budget_operations WHERE parent_operation_id IS NULL AND operation_type='month_close';"),'2');
  assert.equal(sql(db,`SELECT count(*) || '|' || sum(amount_delta) FROM budget_funding_entries WHERE source_kind='unused_disposition_transfer';`),'6|0.00');
});

test('registered ordinary close cannot repeat after execution or full reversal; the original receipt remains recoverable', async () => {
  const service = require('./helpers/budgetOperations');
  const { commandClient } = require('../modules/budget/commands/registry');
  const db = 'protected_close', oracle = 'protected_close_reference', actor = randomUUID(), scope = randomUUID();
  sql('postgres', `CREATE DATABASE ${oracle} TEMPLATE clean_067;`);
  const month = sql(oracle, "SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');");
  const call = (name, args) => {const r=rpc(oracle,name,args); assert.ifError(r.error); return r.data;};
  call('add_manual_budget_funding', [month,'10.00','Synthetic historical protection',randomUUID(),null]);
  call('establish_funded_budget', [month,7801,'10.00','manual',randomUUID(),null]);
  sql(oracle,"INSERT INTO budget_unused_balance_policies(category_id,policy) VALUES (7801,'return_to_unallocated') ON CONFLICT(category_id) DO UPDATE SET policy=EXCLUDED.policy;");
  const original = call('get_budget_month_disposition_preview',[month]);
  sql('postgres',`CREATE DATABASE ${db} TEMPLATE ${oracle};`);
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const preview = () => service.getMonthDispositionPreview(client(db),month);
  const { close_lifecycle, close_guidance, ...firstPreview } = await preview();
  assert.equal(close_lifecycle,'open');
  assert.deepEqual(firstPreview,original);
  function registered(writer) {
    const hash = 'a'.repeat(64), key=issuedKey(db,actor,scope,writer,hash);
    return {key,bound:commandClient(client(db),{p_actor:actor,p_scope:scope,p_key:key,p_hash:hash})};
  }
  const firstIntent = registered('apply_budget_month_disposition');
  const close = (intent, fingerprint) => service.applyMonthDisposition(intent.bound,{sourceMonth:month,previewFingerprint:fingerprint,requestKey:intent.key});
  const first = await close(firstIntent,firstPreview.fingerprint);
  const historical = call('apply_budget_month_disposition',[month,firstIntent.key,original.fingerprint,null,[]]);
  assert.equal(first.batch_id,historical.batch_id);
  assert.deepEqual(first.destination.funding,historical.destination.funding);
  assert.equal(first.destination.funding.unallocated,'10.00');
  const already=await preview();
  assert.equal(already.close_lifecycle,'closed');
  assert.equal(already.can_apply,false);
  await assert.rejects(close(registered('apply_budget_month_disposition'),already.fingerprint),e=>e.code==='HISTORICAL_CLOSE_PROTECTED');
  const undo=registered('reverse_budget_month_disposition');
  const reverse=()=>service.reverseMonthDisposition(undo.bound,{batchId:first.batch_id,requestKey:undo.key});
  const reversed=await reverse();
  assert.equal(reversed.destination.funding.unallocated,'0.00');
  assert.equal(reversed.source.funding.available,'10.00');
  const after=await preview();
  assert.equal(after.close_lifecycle,'fully_reversed');
  assert.equal(after.can_apply,false);
  assert.equal(after.eligible,false);
  assert.match(after.close_guidance,/סקירה ותיקון/);
  const before=sql(db,'SELECT count(*) FROM budget_operations; SELECT count(*) FROM budget_funding_entries;');
  await assert.rejects(close(registered('apply_budget_month_disposition'),after.fingerprint),e=>e.code==='HISTORICAL_CLOSE_PROTECTED');
  assert.deepEqual(await close(firstIntent,firstPreview.fingerprint),first);
  assert.deepEqual(await reverse(),reversed);
  assert.equal(sql(db,'SELECT count(*) FROM budget_operations; SELECT count(*) FROM budget_funding_entries;'),before);
});

test('named Savings transfer and compensating reversal preserve cash, receipts and exact legacy previews', async () => {
  const {capture} = require('../modules/budget/savings/transfer');
  const {commandClient} = require('../modules/budget/commands/registry');
  const {composeBudgetResult} = require('../modules/budget/reporting/monthState');
  const oracle='named_transfer_ref', db='named_transfer_forward', actor=randomUUID(),scope=randomUUID();
  sql('postgres',`CREATE DATABASE ${oracle} TEMPLATE clean_067;`);
  const invoke=(db,name,args)=>{const r=rpc(db,name,args);assert.ifError(r.error);return r.data;};
  const today=sql(oracle,"SELECT timezone('Asia/Jerusalem',now())::date;");
  const month=today.slice(0,7);
  sql(oracle,"INSERT INTO payment_sources(id,name,slug,method) VALUES(7873,'Synthetic','synthetic-budget','bank_transfer');");
  const account=invoke(oracle,'create_savings_account',[randomUUID(),{name:'Synthetic',opened_on:'2020-01-01',tracking_start_date:'2020-01-01'},'0','0',null]).account.id;
  invoke(oracle,'add_manual_budget_funding',[month,'40.00','Synthetic',randomUUID(),null]);
  invoke(oracle,'establish_funded_budget',[month,7801,'40.00','manual',randomUUID(),null]);
  sql('postgres',`CREATE DATABASE ${db} TEMPLATE ${oracle};`);
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const command={source_month:month,category_id:'7801',account_id:String(account),amount:'10.01',payment_source_id:'7873',cash_date:today};
  const reference=invoke(oracle,'get_savings_surplus_preview',[month,7801,account,'10.01',7873,today]);
  const {preview}=await capture(client(db),command);
  assert.deepEqual(preview,reference);
  const state = name => composeBudgetResult(invoke(name,'get_funded_budget_month',[month]));
  const execute=async(name,args,referenceArgs=args)=>{
    const hash='c'.repeat(64),key=issuedKey(db,actor,scope,name,hash);
    const bound=commandClient(client(db),{p_actor:actor,p_scope:scope,p_hash:hash,p_key:key});
    const full={p_request_key:key,...args};
    const baseline=invoke(oracle,name,[key,...Object.values(referenceArgs)]);
    const result=await bound.rpc(name,full);assert.ifError(result.error);assert.deepEqual(result.data,baseline);
    assert.deepEqual((await bound.rpc(name,full)).data,result.data);
    return result.data;
  };
  const posted=await execute('apply_savings_surplus',{p_preview_fingerprint:preview.fingerprint,p_command:command});
  const history=state(db).savings_transfer_history;
  const referenceHistory=state(oracle).savings_transfer_history;
  const {fingerprint:newDigest,...actual}=history[0], {fingerprint:oldDigest,...prior}=referenceHistory[0];
  // The two independent postings have distinct timestamps. Compare the digest below on cloned records.
  assert.deepEqual(actual,prior);
  sql('postgres','CREATE DATABASE named_reversal_identical TEMPLATE named_transfer_ref;');
  sql('named_reversal_identical',normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  assert.deepEqual(state('named_reversal_identical').savings_transfer_history,referenceHistory);
  assert.equal(history[0].reversible,true);
  const back={p_operation_id:posted.operation_id,p_preview_fingerprint:newDigest,p_reason:'Synthetic correction'};
  await execute('reverse_savings_surplus',back,{...back,p_preview_fingerprint:oldDigest});
  assert.equal(state(db).savings_transfer_history[0].reversible,false);
  assert.deepEqual(state(db).funding,state(oracle).funding);
  assert.equal(sql(db,'SELECT count(*) FROM transactions WHERE voided_at IS NOT NULL;'),'1');
});

test('a read-side carryover blocker must not leave a committed addition hidden behind a failed response', async () => {
  const { commandClient }=require('../modules/budget/commands/registry');
  const oracle='fraction_read_old', db='fraction_read_forward',scope=randomUUID(),actor=randomUUID();
  sql('postgres',`CREATE DATABASE ${oracle} TEMPLATE clean_067;`);
  const month=sql(oracle,"SELECT to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM');");
  sql(oracle,`INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES('${month}-01','expense',0.004,7801);`);
  sql('postgres',`CREATE DATABASE ${db} TEMPLATE ${oracle};`);
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const key=issuedKey(db,actor,scope,'add_manual_budget_funding','1'.repeat(64));
  const old=rpc(oracle,'add_manual_budget_funding',[month,'10.00','Independent',key,null]);
  const bound=commandClient(client(db),{p_actor:actor,p_scope:scope,p_key:key,p_hash:'1'.repeat(64)});
  let error;
  try {await addManualFunding(bound,{month,amount:'10.00',sourceLabel:'Independent',requestKey:key});} catch(e){error=e;}
  const outcome=name=>sql(name,"SELECT count(*)||'|'||coalesce(sum(amount_delta),0) FROM budget_funding_entries;");
  assert.equal(sql(db,`SELECT result IS NULL AND operation_id IS NULL FROM budget_command_receipts WHERE request_key='${key}';`),'t');
  assert.equal(old.error?.code,'22003');
  assert.deepEqual({error:error?.code,effects:outcome(db)}, {error:old.error?.code,effects:outcome(oracle)});
});

test('mixed carry and confirmed Savings close conserves both ledgers and protects the historical deposit', async () => {
  const service=require('./helpers/budgetOperations'), {commandClient}=require('../modules/budget/commands/registry');
  const {capture}=require('../modules/budget/savings/transfer');
  const oracle='mixed_ref', db='mixed_forward', scope=randomUUID(), actor=randomUUID();
  sql('postgres',`CREATE DATABASE ${oracle} TEMPLATE clean_067;`);
  const invoke=(db,name,args)=>{const r=rpc(db,name,args);assert.ifError(r.error);return r.data;};
  const [month,today]=sql(oracle,"SELECT to_char(timezone('Asia/Jerusalem',now())-interval '1 month','YYYY-MM')||'|'||timezone('Asia/Jerusalem',now())::date;").split('|');
  sql(oracle,"INSERT INTO categories(id,name,type) VALUES (7891,'Carry','expense'); INSERT INTO payment_sources(id,name,slug,method) VALUES(7892,'Checking','mixed-checking','bank_transfer');");
  const account=invoke(oracle,'create_savings_account',[randomUUID(),{name:'Mixed',opened_on:'2020-01-01',tracking_start_date:'2020-01-01'},'0','0',null]).account.id;
  invoke(oracle,'add_manual_budget_funding',[month,'20.00','Mixed close',randomUUID(),null]);
  for(const cat of [7801,7891]) invoke(oracle,'establish_funded_budget',[month,cat,'10.00','manual',randomUUID(),null]);
  await setUnusedBalancePolicy(client(oracle),'7801',{policy:'savings_account',savings_account_id:String(account)});
  await setUnusedBalancePolicy(client(oracle),'7891',{policy:'carry_forward'});
  sql('postgres',`CREATE DATABASE ${db} TEMPLATE ${oracle};`);
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const {close_lifecycle,close_guidance,...preview}=await service.getMonthDispositionPreview(client(db),month);
  assert.equal(close_lifecycle,'open');
  const original=invoke(oracle,'get_budget_month_disposition_preview',[month]);
  assert.deepEqual(preview,original);
  const command={source_month:month,category_id:'7801',account_id:account,amount:'10.00',payment_source_id:'7892',cash_date:today};
  const cash=(await capture(client(db),command)).preview;
  assert.deepEqual(cash,invoke(oracle,'get_savings_surplus_preview',[month,7801,account,'10.00',7892,today]));
  const {source_month,...input}=command;
  const confirmations=[{...input,preview_fingerprint:cash.fingerprint}];
  const registered=name=>{const hash='e'.repeat(64),requestKey=issuedKey(db,actor,scope,name,hash);
    return {requestKey,bound:commandClient(client(db),{p_actor:actor,p_scope:scope,p_hash:hash,p_key:requestKey})};};
  const missing=registered('apply_budget_month_disposition');
  await assert.rejects(service.applyMonthDisposition(missing.bound,{sourceMonth:month,requestKey:missing.requestKey,previewFingerprint:preview.fingerprint,cashConfirmations:[]}),e=>e.code==='22023');
  assert.equal(sql(db,"SELECT count(*) FROM budget_operations WHERE operation_type='month_close';"),'0');
  const close=registered('apply_budget_month_disposition');
  const posted=await service.applyMonthDisposition(close.bound,{sourceMonth:month,previewFingerprint:preview.fingerprint,requestKey:close.requestKey,cashConfirmations:confirmations});
  const expected=invoke(oracle,'apply_budget_month_disposition',[month,close.requestKey,original.fingerprint,null,confirmations]);
  for (const which of ['source','destination']) {
    assert.deepEqual(posted[which].funding,expected[which].funding);
    assert.deepEqual(posted[which].categories,expected[which].categories);
  }
  assert.equal(posted.source.close_lifecycle,'closed');
  assert.equal(posted.source.savings_transfer_history[0].reversible,false);
  assert.equal(posted.destination.funding.available,'10.00');
  const undo=registered('reverse_budget_month_disposition');
  await assert.rejects(service.reverseMonthDisposition(undo.bound,{batchId:posted.batch_id,requestKey:undo.requestKey}),e=>e.code==='23514');
  assert.equal(sql(db,"SELECT count(*) FROM transactions WHERE voided_at IS NOT NULL;"),'0');
});

test('one pre-cutover UUID recovers two independently owned historical commands only with exact recorded evidence', async () => {
  const db='legacy_key_namespaces';
  sql('postgres',`CREATE DATABASE ${db} TEMPLATE clean_067;`);
  const [month,previous]=sql(db,"SELECT to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM')||'|'||to_char(timezone('Asia/Jerusalem',now())-interval '1 month','YYYY-MM');").split('|');
  const invoke=(name,args)=>{const r=rpc(db,name,args);assert.ifError(r.error);return r.data;};
  invoke('add_manual_budget_funding',[previous,'100.00','Reserve source',randomUUID(),null]);
  invoke('establish_funded_budget',[previous,7801,'100.00','manual',randomUUID(),null]);
  await setUnusedBalancePolicy(client(db),'7801',{policy:'savings'});
  const preview=invoke('get_budget_month_disposition_preview',[previous]);
  invoke('apply_budget_month_disposition',[previous,randomUUID(),preview.fingerprint,null,[]]);
  const sharedKey=randomUUID();
  const funding=[month,'10.00','Independent Budget addition',sharedKey,null];
  const opening=[sharedKey,{name:'Independent Savings opening',opened_on:'2020-01-01',tracking_start_date:'2020-01-01'},
    '30.00','20.00','Documented reserve overlap'];
  invoke('add_manual_budget_funding',funding);
  const historicalAccount=invoke('create_savings_account',opening).account;
  const correctionKey=randomUUID();
  const oldOpening=sql(db,`SELECT id FROM savings_entries WHERE command_id='${sharedKey}' AND command_index=0;`);
  const reserveFingerprint=sql(db,"SELECT md5(jsonb_agg(to_jsonb(b) ORDER BY id)::text) FROM budget_savings_entries b;");
  invoke('correct_savings_event',[correctionKey,oldOpening,'1',{action:'noncash',account_id:String(historicalAccount.id),
    event_kind:'opening',amount:'30.00',effective_date:'2020-01-01',legacy_overlap_amount:'15.00',
    overlap_reason:'Verified corrected overlap',expected_reserve_fingerprint:reserveFingerprint},'Synthetic correction']);
  function snapshot() {
    return sql(db,"SELECT jsonb_build_array((SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM budget_operations o),"+
      "(SELECT jsonb_agg(to_jsonb(f) ORDER BY id) FROM budget_funding_entries f),(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM budget_savings_entries s),"+
      "(SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM savings_entries e),(SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM savings_accounts a),"+
      "(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM transactions t),(SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM budget_operation_items i),"+
      "(SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM budget_movements m));");
  }
  const before=snapshot();
  assert.equal(invoke('add_manual_budget_funding',funding).funding.available,'10.00');
  assert.equal(invoke('create_savings_account',opening).account.name,'Independent Savings opening');
  assert.equal(snapshot(),before);
  assert.equal(sql(db,`SELECT count(DISTINCT o.id) FROM budget_operations o WHERE o.request_key IN ('${sharedKey}',budget_derived_request_key('${sharedKey}','opening-reserve-retirement'));`),'2');
  const migration=normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8'));
  const rollback=migration.replace(/COMMIT;\s*$/, "SELECT 1/0; COMMIT;");
  const attempt=query(db,rollback);assert.notEqual(attempt.status,0);assert.match(attempt.stderr,/22012/);
  assert.equal(sql(db,"SELECT to_regclass('public.budget_command_receipts') IS NULL;"),'t');
  assert.equal(snapshot(),before);
  const missingLink = migration.replace('DO $$ BEGIN\n IF EXISTS(SELECT FROM public.budget_operations o WHERE',
    () => 'DELETE FROM budget_cutover_aliases;\nDO $$ BEGIN\n IF EXISTS(SELECT FROM public.budget_operations o WHERE');
  assert.notEqual(missingLink,migration);
  assert.match(query(db,missingLink).stderr,/23514: Unverified historical Budget reserve/);
  assert.equal(snapshot(),before);
  sql(db,migration);
  const actor=randomUUID(),scope=randomUUID(),principal={p_actor:actor,p_scope:scope};
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const fundingFp=sql(db,`SELECT request_fingerprint FROM budget_operations WHERE request_key='${sharedKey}';`);
  const savingsFp=sql(db,`SELECT command_fingerprint FROM savings_entries WHERE command_id='${sharedKey}' AND command_index=0;`);
  const correctionFp=sql(db,`SELECT command_fingerprint FROM savings_entries WHERE command_id='${correctionKey}' AND command_index=0;`);
  sql(db,`SELECT assign_verified_legacy_budget_binding('${scope}','${actor}','${correctionKey}','correct_savings_event',
    ${literal(correctionFp)},'verified synthetic correction lineage');`);
  const correction=await require('../modules/budget/commands/legacyRecovery').recover(client(db),principal,correctionKey,'correct_savings_event',correctionFp);
  assert.equal(correction.recorded_operation.operation_ids.length,2);
  assert.equal(correction.recorded_operation.savings_entry_ids.length,2);
  assert.deepEqual(correction.recorded_operation.reserve_entries.map(entry=>entry.amount_delta),['20.00','-15.00']);
  assert.equal(snapshot(),before);
  const read=(cmd,fp,user=actor)=>require('../modules/budget/commands/legacyRecovery').recover(client(db),{...principal,p_actor:user},sharedKey,cmd,fp);
  await assert.rejects(read('manual_funding',fundingFp),{code:'BUDGET_HISTORICAL_UNRESOLVED'});
  assert.match(query(db,`SELECT assign_verified_legacy_budget_owner('${scope}','${actor}',ARRAY['${sharedKey}'::uuid],'synthetic');`).stderr,/23514/);
  const bind=(type,fp)=>sql(db,`SELECT assign_verified_legacy_budget_binding('${scope}','${actor}','${sharedKey}',${literal(type)},${literal(fp)},'independent synthetic evidence');`);
  bind('manual_funding',fundingFp);
  await assert.rejects(read('create_savings_account',savingsFp),{code:'BUDGET_HISTORICAL_EVIDENCE_MISMATCH'});
  bind('create_savings_account',savingsFp);
  await assert.rejects(read(),{code:'BUDGET_HISTORICAL_AMBIGUOUS'});
  await assert.rejects(read('manual_funding',savingsFp),{code:'BUDGET_HISTORICAL_EVIDENCE_MISMATCH'});
  await assert.rejects(read('create_savings_account',fundingFp),{code:'BUDGET_HISTORICAL_EVIDENCE_MISMATCH'});
  await assert.rejects(read('manual_funding',fundingFp,randomUUID()),{code:'BUDGET_HISTORICAL_UNRESOLVED'});
  const a=await read('manual_funding',fundingFp),b=await read('create_savings_account',savingsFp);
  // An operator cannot choose among duplicate rows using matching evidence alone.
  const ambiguousFacts = {owned:true,candidate_count:2,matching_count:2,matches:[a.recorded_operation,a.recorded_operation]};
  const ambiguousDb = {rpc:async () => ({data:ambiguousFacts})};
  await assert.rejects(require('../modules/budget/commands/legacyRecovery').recover(ambiguousDb,principal,sharedKey,'manual_funding',fundingFp),
    {code:'BUDGET_HISTORICAL_AMBIGUOUS'});
  assert.notDeepEqual(a.recorded_operation.operation_ids,b.recorded_operation.operation_ids);
  assert.equal(a.recorded_operation.funding_entries[0].amount_delta,'10.00');
  assert.equal(b.recorded_operation.reserve_entries[0].amount_delta,'-20.00');
  assert.deepEqual(await read('manual_funding',fundingFp),a);
  assert.deepEqual(await read('create_savings_account',savingsFp),b);
  assert.equal(snapshot(),before);
  const registration=rpc(db,'register_budget_intent',[actor,scope,sharedKey,'add_manual_budget_funding','d'.repeat(64),'{add_manual_budget_funding}']);
  assert.equal(registration.error.code,'23505');
  assert.equal(sql(db,`SELECT count(*) FROM budget_command_receipts WHERE request_key='${sharedKey}' AND is_legacy;`),'1');

});

test('068 fresh and upgraded catalogs match and superseded Budget routines have no remaining qualified callers', () => {
  const full = normalizeSql(fs.readFileSync(path.join(__dirname, '../full_schema.sql'), 'utf8')).split('-- Migration 069:')[0];
  const forward = normalizeSql(fs.readFileSync(path.join(__dirname, '../migrations/068_budget_command_identity.sql'), 'utf8'));
  const fresh = 'catalog_fresh_068', upgraded = 'catalog_upgrade_068';
  sql('postgres', `CREATE DATABASE ${fresh}; CREATE DATABASE ${upgraded} TEMPLATE clean_067;`);
  sql(fresh, full);
  sql(upgraded, forward);

  const catalog = db => JSON.parse(sql(db, `SELECT jsonb_build_object(
    'routines',(SELECT jsonb_object_agg(oid::regprocedure::text,jsonb_build_array(
      md5(replace(pg_get_functiondef(oid),chr(13),'')),proacl::text,prosecdef,proconfig))
      FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f'),
    'constraints',(SELECT jsonb_object_agg(conrelid::regclass::text||'/'||conname,pg_get_constraintdef(oid))
      FROM pg_constraint WHERE connamespace='public'::regnamespace),
    'relations',(SELECT jsonb_object_agg(relname,jsonb_build_array(relkind,relrowsecurity,relacl::text))
      FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','v')),
    'views',(SELECT jsonb_object_agg(viewname,definition) FROM pg_views WHERE schemaname='public'),
    'indexes',(SELECT jsonb_object_agg(indexname,indexdef) FROM pg_indexes WHERE schemaname='public'));`));
  assert.deepEqual(catalog(upgraded), catalog(fresh));

  const retired = [...new Set(Array.from(forward.matchAll(/^DROP FUNCTION ([^;]+);/gm))
    .flatMap(statement => Array.from(statement[1].matchAll(/public\.(\w+)\(/g), match => match[1])))];
  assert.ok(retired.includes('add_manual_budget_funding'));
  const names = 'ARRAY[' + retired.map(literal).join(',') + ']::text[]';
  const dangling = sql(fresh, `SELECT count(*) FROM pg_proc p CROSS JOIN unnest(${names}) AS retired(name)
    WHERE p.pronamespace='public'::regnamespace AND (p.proname=retired.name OR
    p.prosrc ~ ('public[.]'||retired.name||'[[:space:]]*[(]'));`);
  assert.equal(dangling, '0');
  assert.equal(sql(fresh, `SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND
    tgname IN ('budget_operations_auto_group','budget_operation_items_combined_recurring_context');`), '0');
});

test('069 signed funding facts reconcile on upgraded and fresh schemas', async () => {
  const funding = {
  readFacts: require('../modules/budget/funding/facts').readFacts,
  breakdown: require('../modules/budget/funding/state').breakdown,
  fundingState: require('../modules/budget/funding/state').fundingState,
  adjustmentPreview: require('../modules/budget/funding/adjustment').adjustmentPreview,
  existingCommandSettlements: require('../modules/budget/funding/settlements').existingCommandSettlements,
};
  const full = normalizeSql(fs.readFileSync(path.join(__dirname, '../full_schema.sql'), 'utf8'));
  const migration = number => normalizeSql(fs.readFileSync(path.join(__dirname, '../migrations', number), 'utf8'));
  const fundingMigration = migration('069_budget_funding_management.sql');
  const through069 = full.split('-- Migration 070:')[0];
  assert.ok(through069.trimEnd().endsWith(fundingMigration.trimEnd()));
  sql('postgres', 'CREATE DATABASE fresh_069; CREATE DATABASE upgraded_069 TEMPLATE clean_067;');
  sql('fresh_069', full);
  sql('upgraded_069', migration('068_budget_command_identity.sql'));
  sql('upgraded_069', fundingMigration);
  for (const db of ['upgraded_069', 'fresh_069']) {
    const month = '2025-01';
    sql(db, `
      INSERT INTO budget_months(month_start) VALUES('2025-01-01');
      WITH op AS (
        INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
        SELECT id,gen_random_uuid(),'synthetic opening','legacy_import',month_start,'Unknown historical source' FROM budget_months WHERE month_start='2025-01-01' RETURNING id
      ) INSERT INTO budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
        SELECT id,35000,'legacy_import','Synthetic legacy opening' FROM op;
    `);
    const facts = await funding.readFacts(client(db), month);
    const result = funding.breakdown(facts);
    assert.equal(result.posted, '35000.00');
    assert.equal(result.entries.length, 1);
    assert.equal(result.entries[0].source_kind, 'legacy_import');
    assert.ok(result.entries[0].operation_id && result.entries[0].recorded_at);
    assert.equal(result.entries[0].effective_date, '2025-01-01');
    assert.equal(result.entries[0].reason, 'Unknown historical source');
    for (const role of ['anon', 'authenticated']) {
      assert.equal(sql(db, `SELECT has_function_privilege('${role}', 'budget_funding_management_facts(text)','EXECUTE');`), 'f');
    }
    assert.equal(funding.breakdown(await funding.readFacts(client(db), '2025-02')).posted, '0.00');
    sql(db, `
      WITH op AS (
        INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
        SELECT id,gen_random_uuid(),'synthetic addition','manual_funding',month_start,'Separate manual addition'
        FROM budget_months WHERE month_start='2025-01-01' RETURNING id
      ) INSERT INTO budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
        SELECT id,10,'manual_available_funds','Separate manual addition' FROM op;
    `);
    const added = funding.breakdown(await funding.readFacts(client(db), month));
    assert.equal(added.posted, '35010.00');
    const original = added.entries.find(entry => entry.source_kind === 'manual_available_funds');
    sql(db, `
      WITH undo AS (
        INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason,reverses_operation_id)
        SELECT budget_month_id,gen_random_uuid(),'synthetic reversal','reversal',effective_date,'Synthetic full reversal',id FROM budget_operations WHERE id=${original.operation_id} RETURNING id
      ) INSERT INTO budget_funding_entries(operation_id,amount_delta,source_kind,source_label,reverses_funding_entry_id)
        SELECT id,-10,'manual_available_funds','Synthetic compensating entry',${original.id} FROM undo;
    `);
    const after = funding.breakdown(await funding.readFacts(client(db), month));
    assert.equal(after.posted, '35000.00');
    assert.equal(after.entries.length, 3);
    const debit = after.entries.find(e => e.amount === '-10.00');
    assert.equal(debit.reverses_entry_id, original.id);
    assert.equal(debit.reverses_operation_id, original.operation_id);
    assert.equal(after.entries.find(e => e.id === original.id).reversed_by_entry_id, debit.id);
  }
});

test('069 ledger boundary after a discretionary deduction and a later loss of source support', async () => {
  const funding = {
  readFacts: require('../modules/budget/funding/facts').readFacts,
  breakdown: require('../modules/budget/funding/state').breakdown,
  fundingState: require('../modules/budget/funding/state').fundingState,
  adjustmentPreview: require('../modules/budget/funding/adjustment').adjustmentPreview,
  existingCommandSettlements: require('../modules/budget/funding/settlements').existingCommandSettlements,
};
  const db = 'funding_boundary';
  const month = '2025-03';
  const full = normalizeSql(fs.readFileSync(path.join(__dirname, '../full_schema.sql'), 'utf8'));
  sql('postgres', 'CREATE DATABASE funding_boundary;');
  sql(db, full);
  sql(db, "INSERT INTO budget_months(month_start) VALUES('2025-03-01');");
  // Direct fixture postings exercise the existing ledger invariant, independently of any future income writer.
  const postFixture = (amount, reason) => `
    WITH op AS (
      INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
      SELECT id,gen_random_uuid(),${literal(reason)},'manual_funding',month_start,${literal(reason)} FROM budget_months
      WHERE month_start='2025-03-01' RETURNING id
    ) INSERT INTO budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
      SELECT id,${amount},'manual_available_funds',${literal(reason)} FROM op;
    SELECT budget_assert_reconciled(id) FROM budget_months WHERE month_start='2025-03-01';`;
  sql(db, postFixture(100, 'Synthetic original support'));
  const request = { kind: 'deduct', amount: '80', reason: 'Independent discretionary deduction' };
  const preview = funding.adjustmentPreview(await funding.readFacts(client(db), month), request);
  assert.equal(preview.can_apply, true);
  assert.equal(preview.proposed_unallocated, '20.00');
  sql(db, postFixture(-80, request.reason));
  const failed = query(db, 'BEGIN;' + postFixture(-100, 'Synthetic full source loss') + 'COMMIT;');
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /23514/);
  assert.equal(funding.breakdown(await funding.readFacts(client(db), month)).posted, '20.00');
  sql(db, postFixture(-20, 'Synthetic safe portion of source loss'));
  const final = funding.breakdown(await funding.readFacts(client(db), month));
  assert.deepEqual(final.entries.map(entry => entry.amount), ['100.00', '-80.00', '-20.00']);
  assert.equal(final.posted, '0.00');
  assert.equal(final.allocated, '0.00');
  assert.equal(final.unallocated, '0.00');
});

test('069 registered commands preserve signed targets, settle losses atomically, and recover receipts', async () => {
  const funding = {
  readFacts: require('../modules/budget/funding/facts').readFacts,
  breakdown: require('../modules/budget/funding/state').breakdown,
  fundingState: require('../modules/budget/funding/state').fundingState,
  adjustmentPreview: require('../modules/budget/funding/adjustment').adjustmentPreview,
  existingCommandSettlements: require('../modules/budget/funding/settlements').existingCommandSettlements,
};
  const { commandClient } = require('../modules/budget/commands/registry');
  const { signature } = require('../modules/budget/commands/fingerprint');
  const { dispositionPreview } = require('../modules/budget/close/preview');
  const db = 'registered_069';
  sql('postgres', 'CREATE DATABASE registered_069;');
  sql(db, normalizeSql(fs.readFileSync(path.join(__dirname, '../full_schema.sql'), 'utf8')));
  const actor = randomUUID(), scope = randomUUID();
  sql(db, `INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const month = sql(db, "SELECT to_char(timezone('Asia/Jerusalem',now())-interval '1 month','YYYY-MM');");
  const facts = () => funding.readFacts(client(db), month);
  const state = async () => funding.fundingState(await facts());
  function command(writer, args) {
    const hash = signature('POST',writer,args);
    const key = issuedKey(db,actor,scope,writer,hash);
    const identity = { p_actor:actor,p_scope:scope,p_hash:hash,p_key:key };
    return () => commandClient(client(db),identity).rpc(writer,{ ...args, p_request_key:key });
  }
  async function apply(input) {
    const execute = command('adjust_budget_funding',{p_month:month,input});
    const result = await execute();
    assert.ifError(result.error);
    assert.deepEqual(await execute(),result);
  }
  await apply({kind:'source',source:'synthetic support',revision:'1',amount:'100',reason:'Synthetic original support'});
  const deduct = {kind:'deduct',amount:'80',reason:'Independent deduction'};
  const review = funding.adjustmentPreview(await facts(),deduct);
  await apply({...deduct,fingerprint:review.fingerprint});
  await assert.rejects(apply({...deduct,fingerprint:review.fingerprint}), { code:'40001' });
  const deductionId = (await facts()).entries.find(entry => entry.source_kind === 'manual_reduction').operation_id;
  await apply({kind:'source',source:'synthetic support',revision:'2',amount:'0',reason:'Verified synthetic source loss'});
  let s = await state();
  assert.deepEqual([s.net,s.posted,s.supported,s.allocated,s.spendable,s.outstanding],['-80.00','0.00','0.00','0.00','0.00','80.00']);
  await assert.rejects(apply({kind:'source',source:'synthetic support',revision:'1',amount:'100',reason:'Stale restoration'}),{code:'40001'});
  await assert.rejects(apply({kind:'source',source:'synthetic support',revision:'2',amount:'1',reason:'Conflicting source revision'}),{code:'40001'});
  const close = dispositionPreview(rpc(db,'budget_close_facts',[month]).data);
  assert.equal(close.reason,'FUNDING_OBLIGATION');
  assert.equal(close.can_apply,false);
  assert.match(close.close_guidance,/80\.00/);
  const closeCommand = fingerprint => command('apply_budget_month_disposition', {
    p_source_month: month, p_preview_fingerprint: fingerprint, p_cash_confirmations: []
  });
  await assert.rejects(closeCommand(close.fingerprint), {code:'40001'});
  const ownerReview = await require('../modules/budget/close/disposition').readDisposition(client(db),month,{p_actor:actor,p_scope:scope});
  const attemptClose = closeCommand(ownerReview.fingerprint);
  await assert.rejects(attemptClose, error => error.code === '23514' && /80\.00/.test(error.message));
  assert.equal(sql(db, "SELECT count(*) FROM budget_operations WHERE operation_type='month_close';"), '0');
  const visible = await facts();
  const remaining = funding.adjustmentPreview(visible,{kind:'set_total',amount:'20',reason:'Target'});
  assert.equal(remaining.independent,'100.00');
  assert.equal(remaining.settlement,'80.00');
  const branches = ['partial_069','exact_069','excess_069','restore_069','reverse_069','rollback_069','target_069'];
  for (const name of branches) sql('postgres','CREATE DATABASE '+name+' TEMPLATE '+db+';');
  for (const [name, amount, gap, free] of [
    ['partial_069','50','30.00','0.00'],['exact_069','80','0.00','0.00'],['excess_069','100','0.00','20.00'],
    ['restore_069','100','0.00','20.00'],['reverse_069','80','0.00','0.00'],['rollback_069','80','80.00','0.00'], ['target_069','20','0.00','20.00'],
  ]) {
    let writer='add_manual_budget_funding', args={p_month:month,p_amount:amount,p_source_label:'Independent addition',p_reason:null};
    if (name==='restore_069') {
      writer='adjust_budget_funding';
      args={p_month:month,input:{kind:'source',source:'synthetic support',revision:'3',amount,reason:'Source restored'}};
    }
    if (name==='target_069') {
      writer='adjust_budget_funding';
      args={p_month:month,input:{kind:'set_total',amount,reason:'Target',fingerprint:remaining.fingerprint}};
    }
    if (name==='reverse_069') { writer='reverse_funded_budget_operation'; args={p_operation_id:deductionId,p_reason:'Explicit reversal'}; }
    const hash=signature('POST',writer,args), key=issuedKey(name,actor,scope,writer,hash);
    if (name==='rollback_069') {
      sql(name,`ALTER TABLE budget_funding_entries ADD CONSTRAINT synthetic_settlement_failure CHECK(source_kind<>'obligation_settlement') NOT VALID;`);
    }
    const scoped=commandClient(client(name),{p_actor:actor,p_scope:scope,p_hash:hash,p_key:key});
    const execute=()=>scoped.rpc(writer,{...args,p_request_key:key});
    const result=await execute();
    if (name==='rollback_069') {
      assert.equal(result.error?.code,'23514',JSON.stringify(result.error));
      assert.equal(rpc(name,'owned_budget_receipt',[actor,scope,key]).data.state,'registered');
      assert.equal(sql(name,`SELECT count(*) FROM budget_operations WHERE request_key='${key}';`),'0');
    } else {
      assert.ifError(result.error);
      assert.deepEqual(await execute(),result);
      assert.equal(rpc(name,'owned_budget_receipt',[actor,scope,key]).data.state,'committed');
    }
    s=funding.fundingState(await funding.readFacts(client(name),month));
    assert.deepEqual([s.outstanding,s.spendable],[gap,free],name);
    const currentClose = dispositionPreview(rpc(name,'budget_close_facts',[month]).data);
    assert.equal(currentClose.reason === 'FUNDING_OBLIGATION', gap !== '0.00', name);
    if (name==='target_069') {
      const audit=await funding.readFacts(client(name),month);
      assert.equal(audit.entries.at(-2).amount,'100.00');
      assert.equal(audit.entries.at(-1).amount,'-80.00');
      assert.equal(audit.entries.at(-1).parent_id,audit.entries.at(-2).operation_id);
    }
    assert.equal(sql(name,'SELECT count(*) FROM transactions;'),'0');
    assert.equal(sql(name,'SELECT count(*) FROM savings_entries;'),'0');
    assert.equal(sql(name,'SELECT count(*) FROM loan_payments;'),'0');
  }
});

test('069 allocation releases and concurrent funding settle the obligation inside the original receipt transaction', async () => {
  const funding = {
  readFacts: require('../modules/budget/funding/facts').readFacts,
  breakdown: require('../modules/budget/funding/state').breakdown,
  fundingState: require('../modules/budget/funding/state').fundingState,
  adjustmentPreview: require('../modules/budget/funding/adjustment').adjustmentPreview,
  existingCommandSettlements: require('../modules/budget/funding/settlements').existingCommandSettlements,
};
  const { commandClient } = require('../modules/budget/commands/registry');
  const { signature } = require('../modules/budget/commands/fingerprint');
  const { manualFundingEffect } = require('../modules/budget/funding/adjustment');
  const db = 'allocation_release_069', month = '2028-10';
  sql('postgres', 'CREATE DATABASE allocation_release_069 TEMPLATE clean_067;');
  assert.ifError(rpc(db,'add_manual_budget_funding',[month,'100.00','Synthetic opening',randomUUID(),null]).error);
  assert.ifError(rpc(db,'establish_funded_budget',[month,7801,'90.00','manual',randomUUID(),null]).error);
  for (const file of ['068_budget_command_identity.sql','069_budget_funding_management.sql']) {
    sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations',file),'utf8')));
  }
  const actor=randomUUID(),scope=randomUUID();
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  function register(writer,args) {
    const hash=signature('POST',writer,args);
    return {p_actor:actor,p_scope:scope,p_key:issuedKey(db,actor,scope,writer,hash),p_hash:hash};
  }
  const facts=()=>funding.readFacts(client(db),month);
  const execute=async (writer,input) => {
    const ctx=register(writer,input);
    const res=await commandClient(client(db),ctx).rpc(writer,{ ...input,p_request_key:ctx.p_key });
    assert.ifError(res.error);
    return res.data;
  };
  // Associate a separate source, then apply a legitimate discretionary adjustment
  // before its loss so the remaining posted funds are needed for the allocation.
  const authority = amount => execute('adjust_budget_funding',{p_month:month,input:{kind:'source',source:'source-a',revision:amount==='0.00'?'2':'1',amount,reason:'Synthetic coverage'}});
  await authority('80.00');
  const deduction={kind:'deduct',amount:'80.00',reason:'Independent'};
  await execute('adjust_budget_funding',{p_month:month,input:{...deduction,fingerprint:funding.adjustmentPreview(await facts(),deduction).fingerprint}});
  await authority('0.00');
  const before=funding.fundingState(await facts());
  assert.deepEqual([before.posted,before.allocated,before.outstanding,before.spendable],['90.00','90.00','70.00','0.00']);
  const id=sql(db,"SELECT id FROM budgets WHERE category_id=7801 AND month='2028-10';");
  await execute('set_funded_budget_amount',{p_budget_id:id,p_target_amount:'60.00',p_reason:'Explicit release'});
  const released=funding.fundingState(await facts());
  assert.deepEqual([released.posted,released.allocated,released.outstanding,released.spendable],['60.00','60.00','40.00','0.00']);
  const writer='add_manual_budget_funding';
  const addition={p_month:month,p_amount:'25.00',p_source_label:'Concurrent receipt',p_reason:null};
  const pending=rpc(db,'budget_pending_funding_facts',[]).data;
  const ctx=register(writer,addition);
  const args=manualFundingEffect({...addition,p_request_key:ctx.p_key});
  Object.assign(args,{funding_expected:pending,funding_settlements:funding.existingCommandSettlements(pending,writer,args),
    carry_validation:{actuals:rpc(db,'budget_current_carry_actual_facts',[]).data,exact:true}});
  const statement=`SET ROLE service_role; SELECT commit_owned_budget_command(${[ctx.p_actor,ctx.p_scope,ctx.p_key,ctx.p_hash,writer,args].map(literal).join(',')});`;
  const concurrent = input => new Promise((resolve,reject)=>{
    const child=spawn('docker',['exec','-i',container,'psql','-X','-U','postgres','-d',db,'-v','ON_ERROR_STOP=1','-Atq']);
    let output='',err='';
    child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>err+=x);
    child.once('error',reject);child.once('close',status=>resolve({status,output,err}));child.stdin.end(input);
  });
  const first=concurrent('BEGIN; '+statement+' SELECT pg_sleep(2); COMMIT;');
  const retry=concurrent(statement);
  const during=funding.fundingState(await facts());
  assert.equal(during.spendable,'0.00');
  for(const result of await Promise.all([first,retry])) assert.equal(result.status,0,result.err);
  const final=funding.fundingState(await facts());
  assert.deepEqual([final.posted,final.allocated,final.outstanding,final.spendable],['60.00','60.00','15.00','0.00']);
  assert.equal(sql(db,"SELECT count(*) FROM budget_funding_entries WHERE source_label='Concurrent receipt';"),'1');
  const original=rpc(db,'owned_budget_receipt',[actor,scope,ctx.p_key]).data;
  assert.equal(original.state,'committed');
  assert.equal(require('../modules/budget/reporting/monthState').composeBudgetResult(original.result).funding.unallocated,'0.00');
  const stale={...args,p_request_key:issuedKey(db,actor,scope,writer,ctx.p_hash)};
  assert.equal(rpc(db,'commit_owned_budget_command',[actor,scope,stale.p_request_key,ctx.p_hash,writer,stale]).error.code,'40001');
});

test('069 forward migration rollback preserves existing transfer pairs and selected-month corrections preserve the counterpart', async () => {
  const funding={
  readFacts: require('../modules/budget/funding/facts').readFacts,
  breakdown: require('../modules/budget/funding/state').breakdown,
  fundingState: require('../modules/budget/funding/state').fundingState,
  adjustmentPreview: require('../modules/budget/funding/adjustment').adjustmentPreview,
  existingCommandSettlements: require('../modules/budget/funding/settlements').existingCommandSettlements,
};
  const { commandClient } = require('../modules/budget/commands/registry');
  const { signature } = require('../modules/budget/commands/fingerprint');
  const db='paired_069';
  sql('postgres','CREATE DATABASE paired_069 TEMPLATE old_policy;');
  const month=sql(db,"SELECT to_char(timezone('Asia/Jerusalem',now())-interval '1 month','YYYY-MM');");
  const destination=sql(db,"SELECT to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM');");
  const call=(name,args)=>{const result=rpc(db,name,args);assert.ifError(result.error);return result.data;};
  call('add_manual_budget_funding',[month,'10.00','Independent',randomUUID(),null]);
  call('establish_funded_budget',[month,7801,'10.00','manual',randomUUID(),null]);
  call('set_budget_unused_balance_policy',[7801,'return_to_unallocated']);
  const review=call('get_budget_month_disposition_preview',[month]);
  call('apply_budget_month_disposition',[month,randomUUID(),review.fingerprint,null,[]]);
  const history=()=>sql(db,"SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM budget_funding_entries e WHERE source_kind='unused_disposition_transfer';");
  const original=history();
  sql(db,upgrade);
  sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/068_budget_command_identity.sql'),'utf8')));
  const latest=normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations/069_budget_funding_management.sql'),'utf8'));
  const failure=query(db,latest.replace(/COMMIT;\s*$/, 'SELECT 1/0; COMMIT;'));
  assert.match(failure.stderr,/22012/);
  assert.equal(sql(db,"SELECT to_regclass('budget_funding_adjustment_evidence') IS NULL;"),'t');
  assert.equal(history(),original);
  sql(db,latest);
  const sourceBefore=await funding.readFacts(client(db),month);
  const before=await funding.readFacts(client(db),destination);
  assert.equal(funding.breakdown(sourceBefore).posted,'0.00');
  assert.equal(funding.breakdown(before).posted,'10.00');
  const incoming=before.entries.find(e=>e.source_kind==='unused_disposition_transfer');
  assert.ok(incoming.parent_id && incoming.links.some(link=>link.source_month===month && link.destination_month===destination));
  const scope=randomUUID(),actor=randomUUID();
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const input={kind:'set_total',amount:'5.00',reason:'Independent selected-month correction'};
  const fingerprint=funding.adjustmentPreview(before,input).fingerprint;
  const writer='adjust_budget_funding', hash=signature('POST',writer,{...input,fingerprint});
  const key=issuedKey(db,actor,scope,writer,hash);
  const result=await commandClient(client(db),{p_actor:actor,p_scope:scope,p_hash:hash,p_key:key})
    .rpc(writer,{p_month:destination,p_request_key:key,input:{...input,fingerprint}});
  assert.ifError(result.error);
  assert.equal(funding.breakdown(await funding.readFacts(client(db),destination)).posted,'5.00');
  assert.deepEqual(await funding.readFacts(client(db),month),sourceBefore);
  assert.equal(history(),original);
});

test('069 inactive spent allocations block a correction and only independent free capacity can be deducted', async () => {
  const funding={
  readFacts: require('../modules/budget/funding/facts').readFacts,
  breakdown: require('../modules/budget/funding/state').breakdown,
  fundingState: require('../modules/budget/funding/state').fundingState,
  adjustmentPreview: require('../modules/budget/funding/adjustment').adjustmentPreview,
  existingCommandSettlements: require('../modules/budget/funding/settlements').existingCommandSettlements,
};
  const { commandClient } = require('../modules/budget/commands/registry');
  const { signature } = require('../modules/budget/commands/fingerprint');
  const db='retained_069',month='2025-03';
  sql('postgres','CREATE DATABASE retained_069 TEMPLATE clean_067;');
  assert.ifError(rpc(db,'add_manual_budget_funding',[month,'40172.00','Original funding',randomUUID(),null]).error);
  assert.ifError(rpc(db,'establish_funded_budget',[month,7801,'39672.00','manual',randomUUID(),null]).error);
  sql(db,"INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES('2025-03-10','expense',39672,7801);");
  const id=sql(db,"SELECT id FROM budgets WHERE month='2025-03' AND category_id=7801;");
  assert.ifError(rpc(db,'remove_funded_budget',[id,randomUUID(),'Retain actual spending']).error);
  sql(db, `INSERT INTO payment_sources(id,name,slug,method) VALUES(7881,'Synthetic bank','synthetic-7881','bank_transfer');
    INSERT INTO loans(id,name,original_amount,current_balance,total_installments,remaining_installments,calculation_mode)
      VALUES(7881,'Synthetic loan',1000,900,10,9,'loan_payments');
    INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id,payment_source_id,loan_id)
      VALUES(7881,'2025-02-14','expense',100,7801,7881,7881),(7882,'2025-03-10','income',250,7803,7881,NULL);
    INSERT INTO loan_payments(loan_id,transaction_id,installment_number,payment_date,payment_amount,principal_amount,interest_amount,source_kind)
      VALUES(7881,7881,1,'2025-02-14',100,100,0,'existing_transaction');`);
  assert.ifError(rpc(db,'create_savings_account',[randomUUID(),{
    name:'Independent savings',opened_on:'2025-01-01',tracking_start_date:'2025-01-01'
  },'75.00','0',null]).error);
  for (const file of ['068_budget_command_identity.sql','069_budget_funding_management.sql']) {
    sql(db,normalizeSql(fs.readFileSync(path.join(__dirname,'../migrations',file),'utf8')));
  }
  const actor=randomUUID(),scope=randomUUID();
  sql(db,`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');`);
  const facts=()=>funding.readFacts(client(db),month);
  const original=await facts();
  const snapshot = () => sql(db, `SELECT jsonb_build_object(
    'transactions', (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM transactions t),
    'payment_sources', (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM payment_sources p),
    'loans', (SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM loans l),
    'loan_payments', (SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM loan_payments l),
    'savings_accounts', (SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM savings_accounts a),
    'savings_entries', (SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM savings_entries e));`);
  const cash = snapshot();
  for (const rows of Object.values(JSON.parse(cash))) assert.ok(rows?.length, 'financial reference data must be populated');
  const target={kind:'set_total',amount:'38000',reason:'Reviewed desired total'};
  const review=funding.adjustmentPreview(original,target);
  assert.equal(review.retained,'39672.00');assert.equal(review.unallocated,'500.00');
  assert.equal(review.release_required,'1672.00');assert.equal(review.can_apply,false);
  const command=async input=>{
    const writer='adjust_budget_funding',hash=signature('POST',writer,input);
    const key=issuedKey(db,actor,scope,writer,hash);
    return commandClient(client(db),{p_actor:actor,p_scope:scope,p_hash:hash,p_key:key})
      .rpc(writer,{p_month:month,p_request_key:key,input});
  };
  await assert.rejects(command({...target,fingerprint:review.fingerprint}),{code:'23514'});
  assert.deepEqual(await facts(),original);
  const deduct={kind:'deduct',amount:'500',reason:'All remaining free funding'};
  assert.ifError((await command({...deduct,fingerprint:funding.adjustmentPreview(original,deduct).fingerprint})).error);
  const after=await facts();
  assert.deepEqual(after.allocations,original.allocations);
  assert.equal(after.posted,'39672.00');
  assert.equal(funding.fundingState(after).spendable,'0.00');
  assert.equal(snapshot(),cash);
});
