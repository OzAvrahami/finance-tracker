'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('./helpers/refundEnvironment');

test('Budget and Settings use the forward schema through real HTTP, Auth and PostgREST', async () => {
  const env = await start({ postgresImage: 'postgres:17-alpine', retainSchemaPrivileges: true, schemaBoundary: '-- Migration 068:' });
  try {
    const historicalKey = 'eefa5303-ab54-498c-a1aa-73edbb6ac79b';
    env.sql(`SELECT add_manual_budget_funding('2024-01','10.00','Historical HTTP fixture','${historicalKey}',NULL);`);
    const historical = JSON.parse(env.sql(`SELECT jsonb_build_object('id',id::text,'fingerprint',request_fingerprint)
      FROM budget_operations WHERE request_key='${historicalKey}';`));
    const migration = fs.readFileSync(path.join(__dirname, '../migrations/068_budget_command_identity.sql'), 'utf8').replaceAll('\r\n','\n');
    env.sql(migration);
    env.sql(fs.readFileSync(path.join(__dirname, '../migrations/069_budget_funding_management.sql'), 'utf8').replaceAll('\r\n', '\n'));
    env.sql("NOTIFY pgrst, 'reload schema';");
    for (const role of ['anon','authenticated']) {
      assert.equal(env.sql(`SELECT bool_and(NOT has_function_privilege('${role}',routine,'EXECUTE')) FROM unnest(ARRAY[
        'public.budget_legacy_receipt_facts(uuid,uuid,uuid,text,text)','public.assign_verified_legacy_budget_binding(uuid,uuid,uuid,text,text,text)',
        'public.register_budget_intent(uuid,uuid,uuid,text,text,text[])','public.budget_registration_status(uuid,uuid,uuid,boolean)','public.owned_budget_receipt(uuid,uuid,uuid)',
        'public.commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb)',
        'public.fence_unconfirmed_budget_command(uuid,uuid,uuid)','public.assign_verified_legacy_budget_owner(uuid,uuid,uuid[],text)'
      ]) AS f(routine);`),'t');
    }
    assert.equal(env.sql(`SELECT bool_and(c.relrowsecurity AND NOT has_table_privilege(r.role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE'))
      FROM pg_class c CROSS JOIN (VALUES ('anon'),('authenticated'),('service_role')) r(role_name)
      WHERE c.oid IN ('budget_command_authority'::regclass,'budget_command_receipts'::regclass,'budget_legacy_command_bindings'::regclass);`),'t');
    env.sql("INSERT INTO categories(id,name,type) VALUES (7801,'Synthetic settings','expense'); INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) SELECT 7000+i,'2025-02-01','expense',0.01,7801 FROM generate_series(1,1010) i;");
    const settings = await env.api('/settings/categories/7801/unused-balance-policy', { policy: 'carry_forward' }, 'PUT');
    assert.equal(settings.status, 200, JSON.stringify(settings.body));
    assert.deepEqual(settings.body, { category_id: '7801', policy: 'carry_forward', savings_account_id: null });
    const categories = await env.api('/settings/categories');
    assert.equal(categories.status, 200);
    assert.equal(categories.body.find(row => row.id === 7801).unused_balance_policy, 'carry_forward');
    const annual = await env.api('/budgets/annual-summary?year=2025');
    assert.equal(annual.status, 200, JSON.stringify(annual.body));
    assert.equal(annual.body.summary.yearly_actual, '10.10');
    assert.equal(annual.body.summary.cash_bridge.cash_expenses, '10.10');
    const matrix = await env.api('/budgets/monthly-category-breakdown?year=2025');
    assert.equal(matrix.status, 200);
    assert.equal(matrix.body.rows.find(row => row.category_id === 7801).months['2025-02'].actual, '10.10');

    const scope = '1d57f531-eb4b-43c4-91b5-1b13f78ea8bb';
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${env.session.user.id}');`);
    const recordedPath = '/budgets/funded/receipts/' + historicalKey + '/recover';
    const lookup = {command_type:'manual_funding',request_fingerprint:historical.fingerprint};
    assert.equal((await env.api(recordedPath,lookup)).status,409);
    env.sql(`SELECT assign_verified_legacy_budget_binding('${scope}','${env.session.user.id}','${historicalKey}',
      'manual_funding','${historical.fingerprint}','synthetic operator verified source');`);
    const recoveredLegacy = await env.api(recordedPath,lookup);
    assert.equal(recoveredLegacy.status,200,JSON.stringify(recoveredLegacy.body));
    assert.equal(recoveredLegacy.body.original_response_recorded,false);
    assert.deepEqual(recoveredLegacy.body.recorded_operation.operation_ids,[historical.id]);
    assert.equal(recoveredLegacy.body.recorded_operation.funding_entries[0].amount_delta,'10.00');
    assert.deepEqual((await env.api(recordedPath,lookup)).body,recoveredLegacy.body);
    const oldKey='c00f0000-0000-4000-b000-000000000001';
    const historicPath='/budgets/funded/receipts/'+oldKey+'/recover';
    assert.equal((await env.api(historicPath,{command_type:'manual_funding',request_fingerprint:'nonexistent'})).status,409);
    assert.equal((await env.api('/budgets/funded/receipts/'+oldKey)).status,409);
    const add = body => env.api('/budgets/funded/funding', body);
    const funding = { month: '2025-02', amount: '10.00', source_label: 'Synthetic HTTP replay' };
    const nonce='reg1.1c9f3c92-f347-4de1-9410-21ba87453904';
    const register=(registration_nonce, body=funding)=>env.api('/budgets/funded/funding?budget_intent=register',{...body,registration_nonce});
    const cancelledNonce = 'reg1.51dcc775-337e-413d-ac61-a8e7cc48b7bc';
    const cancellation = nonce => env.api('/budgets/funded/intents/' + nonce + '/cancel', {});
    assert.equal((await env.api('/budgets/funded/intents/' + cancelledNonce)).status, 202);
    assert.equal((await cancellation(cancelledNonce)).body.state, 'cancelled');
    assert.equal((await register(cancelledNonce)).status, 409);
    const racingNonce = 'reg1.a3af85b7-9252-48d3-9075-d37ec76e43f2';
    const [registration, fence] = await Promise.all([register(racingNonce), cancellation(racingNonce)]);
    assert.ok([200, 409].includes(registration.status));
    assert.equal(fence.body.state, 'cancelled');
    assert.equal((await register(racingNonce)).status, 409);
    if (registration.status === 200) {
      assert.equal((await add({ ...funding, request_key: registration.body.request_key })).status, 409);
    }
    assert.equal(env.sql('SELECT count(*) FROM budget_funding_entries;'), '1');
    const [a,b]=await Promise.all([register(nonce),register(nonce)]);
    assert.equal(a.status,200,JSON.stringify(a.body));
    assert.deepEqual(a.body,b.body);
    assert.equal(a.body.state,'registered');
    assert.equal(env.sql('SELECT count(*) FROM budget_operations;'),'1');
    const recovered=await env.api('/budgets/funded/intents/'+nonce);
    assert.equal(recovered.body.request_key,a.body.request_key);
    assert.equal((await register(nonce,{...funding,amount:'11.00'})).status,409);
    assert.equal((await add({...funding,request_key:a.body.request_key.slice(4)})).status,409);
    const otherIntent=await register('reg1.299dded9-927b-40a1-af6a-720373b256af');
    const keyed={...funding,request_key:a.body.request_key};
    for (const command of [keyed,keyed,{...funding,request_key:otherIntent.body.request_key}]) {
      const result = await add(command);
      assert.equal(result.status, 200, JSON.stringify(result.body));
    }
    for (const invalid of [funding, { ...funding, request_key: 'invalid' }]) assert.equal((await add(invalid)).status, 400);
    const receipt = await env.api('/budgets/funded/receipts/' + keyed.request_key);
    assert.equal(receipt.body.state, 'committed');
    assert.equal(receipt.body.result.funding.available, '10.00');
    const breakdown = await env.api('/budgets/funded/funding?month=2025-02');
    assert.equal(breakdown.status, 200, JSON.stringify(breakdown.body));
    assert.equal(breakdown.body.posted, '20.00');
    assert.deepEqual(breakdown.body.entries.map(row => row.amount), ['10.00', '10.00']);
    assert.equal(new Set(breakdown.body.entries.map(row => row.operation_id)).size, 2);
    assert.equal((await env.api('/budgets/funded/funding?month=2025-13')).status, 400);
    const adjust='/budgets/funded/funding/adjust';
    const input={ month:'2025-02',kind:'deduct',amount:'5.01',reason:'Synthetic cash-neutral reduction' };
    const review=await env.api('/budgets/funded/funding/preview',input);
    assert.equal(review.status,200,JSON.stringify(review.body));
    assert.equal(review.body.delta,'-5.01');
    const frozen={...input,fingerprint:review.body.fingerprint};
    const enrollment=await env.api(adjust+'?budget_intent=register',{...frozen,registration_nonce:'reg1.'+require('node:crypto').randomUUID()});
    const confirmed={...frozen,request_key:enrollment.body.request_key};
    for (let i=0;i<2;i++) assert.equal((await env.api(adjust,confirmed)).status,200);
    const updated=await env.api('/budgets/funded/funding?month=2025-02');
    assert.equal(updated.body.posted,'14.99');
    assert.equal(updated.body.entries.filter(e=>e.source_kind==='manual_reduction').length,1);
    assert.equal(updated.body.obligation_events[0].posted_before,'20.00');
    const illegal={...frozen,kind:'source'};
    const bad=await env.api(adjust+'?budget_intent=register',{...illegal,registration_nonce:'reg1.'+require('node:crypto').randomUUID()});
    assert.equal((await env.api(adjust,{...illegal,request_key:bad.body.request_key})).status,400);
    const signup = await fetch(env.url + '/auth/v1/signup', {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: env.anon },
      body: JSON.stringify({ email: 'second-budget-owner@example.test', password: 'Synthetic-other-123!' }),
    });
    const other = await signup.json();
    assert.ok(other.access_token);
    for (const [route, method, body] of [
      [recordedPath,'POST',lookup],
      ['/budgets/funded/funding?budget_intent=register','POST',{...funding,registration_nonce:nonce}],
      ['/budgets/funded/intents/'+nonce,'GET'],
      ['/budgets/funded/receipts/' + keyed.request_key, 'GET'],
      ['/budgets/funded/receipts/' + keyed.request_key + '/cancel', 'POST'],
      ['/budgets/funded/funding', 'POST', keyed],
      ['/budgets/funded/history?month=2025-02', 'GET'],
      ['/budgets/funded/funding?month=2025-02', 'GET'],
      ['/budgets/funded/funding/preview', 'POST', {month:'2025-02',kind:'deduct',amount:'1',reason:'Unauthorized'}],
      ['/budgets/funded/funding/adjust', 'POST', {...keyed,kind:'deduct'}],
    ]) {
      const response = await fetch(env.apiUrl + route, { method, headers: {
        'Content-Type': 'application/json', Authorization: 'Bearer ' + other.access_token,
      }, ...(body && { body: JSON.stringify(body) }) });
      assert.equal(response.status, 403, route);
      assert.equal((await response.json()).code, 'BUDGET_AUTHORITY_REQUIRED');
    }
    const conflict = await add({ ...keyed, amount: '11.00' });
    assert.ok(conflict.status >= 400);
    assert.equal(env.sql("SELECT count(*) || '/' || sum(amount_delta)::text FROM budget_funding_entries WHERE source_label='Synthetic HTTP replay';"), '2/20.00');
  } finally {
    await env.stop();
  }
});
