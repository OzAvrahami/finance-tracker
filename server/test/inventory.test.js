'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createInventoryService } = require('../modules/inventory/inventoryService');
const { catalogView } = require('../modules/shopping/shared/repository');
const { requireRule } = require('../modules/shopping/shared/errors');
const { confirmedPurchase, purchaseLines, purchasePlan } = createInventoryService({ catalogView, requireRule });

const facts = {
  categories: [
    { id: '-1', name: 'Neutral', parent_id: null, is_neutral: true, is_active: true },
    { id: '1', name: 'Drinks', parent_id: null, is_active: true },
  ],
  listTypes: [{ id: '1', is_active: true, manage_inventory: true }],
  links: [{ category_id: '1', list_type_id: '1' }],
  products: [
    {
      id: '1',
      name: 'Water',
      category_id: '1',
      is_active: true,
      default_unit: 'bottle',
      stock_unit: 'bottle',
      stock_quantity: '4',
      stock_revision: 2,
      last_manual_count_at: '2026-12-01T08:00:00.000002Z',
    },
  ],
  confirmed: [],
  receipts: [{ image_hash: 'a'.repeat(64) }],
  db_time: '2026-12-02T10:00:00.000000Z',
};
const water = { name: 'Water', quantity: '1', unit: 'pack', catalog_item_id: '1' };

test('inventory requires a confirmed product and an exact conversion', () => {
  const mapping = { personal_item_id: '1', planning_unit: 'bottle', receipt_unit: 'pack', factor: '6' };
  const lines = purchaseLines(
    facts,
    [
      { ...water, package_quantity: '6', package_unit: 'unit' },
      { ...water, mapping_snapshot: mapping },
      { ...water, match_requires_review: true, _commercial_effect: { mapping } },
      { ...water, unit: 'crate' },
    ],
    'receipt',
  );
  assert.deepEqual(
    lines.map((l) => [l.product_id, l.amount]),
    [
      ['1', '6'],
      ['1', '6'],
      [null, null],
      ['1', null],
    ],
  );
});

test('manual packs use current mappings only when the verified sizes agree', () => {
  const mapping = {
    personal_item_id: '1',
    planning_unit: 'bottle',
    receipt_unit: 'pack',
    factor: '6',
    revision: 1,
  };
  const catalog = {
    ...facts,
    commercial: [
      { id: 'a', mapping_revision: 1 },
      { id: 'b', mapping_revision: 2 },
    ],
    mappings: [
      { ...mapping, commercial_product_id: 'a' },
      { ...mapping, commercial_product_id: 'b', factor: '8' },
    ],
  };
  assert.equal(purchaseLines(catalog, [water], 'checkout')[0].amount, '6');
  catalog.mappings.push({ ...mapping, commercial_product_id: 'b', revision: 2, factor: '4' });
  assert.equal(purchaseLines(catalog, [water], 'checkout')[0].amount, null);
});

test('earlier receipt dates and sub-millisecond count ordering protect the absolute count', () => {
  const decision = { data: { items: [{ ...water, unit: 'bottle' }], purchase_date: '2026-11-30' } };
  const plan = confirmedPurchase(facts, 'receipt.confirm', decision);
  assert.deepEqual(plan.changes, []);
  assert.deepEqual(plan.record.applied, { 1: '1' });
  for (const [fraction, expected] of [
    ['000001', 0],
    ['000002', 0],
    ['000003', 1],
  ]) {
    const revised = purchasePlan(facts, plan.record.lines, {}, '2026-12-01T08:00:00.' + fraction + 'Z');
    assert.equal(revised.changes.length, expected);
  }
});

test('a partially identified late receipt retains a possible manual contribution until resolution', () => {
  const pending = { line: 1, source: 'late', name: 'Unreadable', product_id: null, amount: null };
  const identified = { line: 0, source: 'late', name: 'Water', product_id: '1', amount: '1' };
  const previous = { applied: { 1: '3' } };
  const partial = purchasePlan(facts, [identified, pending], previous);
  assert.deepEqual(partial.changes, []);
  const corrected = purchasePlan(
    facts,
    [identified, { ...pending, product_id: '1', amount: '1' }],
    partial.record,
  );
  assert.deepEqual(corrected.changes, [{ id: '1', revision: 2, quantity: '3', unit: 'bottle' }]);
  assert.deepEqual(corrected.record.applied, { 1: '2' });
});

async function inventoryHttp(t, rpc) {
  const express = require('express');
  const { once } = require('node:events');
  const { createWorkflowRouter } = require('../modules/shopping/http/workflowRouter');
  const owner = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';
  const checks = [];
  const supabase = {
    auth: { getUser: async token => ({ data: { user: { id: token === 'owner' ? owner : other } } }) },
    rpc,
  };
  const app = express();
  app.use(createWorkflowRouter({
    supabase,
    environment: { NODE_ENV: 'test' },
    isolation: { identity: 'shopping102-inventory', endpoint: 'http://127.0.0.1:1', assert() {} },
    authorize: async check => { checks.push(check); return check.actor === owner; },
  }));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/inventory';
  return { url, owner, other, checks };
}

test('Shopping supplies Inventory catalog, verified actor, owner policy and error mapping', async t => {
  const calls = [];
  const { url, owner, other, checks } = await inventoryHttp(t, async (name, args) => {
    calls.push([name, args]);
    if (name === 'shopping_inventory_state') return { data: { ...facts, token: 'snapshot' } };
    return { error: { code: 'P0001', message: 'shopping_revision_stale' } };
  });
  assert.equal((await fetch(url)).status, 401);
  const denied = await fetch(url, { headers: { authorization: 'Bearer other' } });
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, 'shopping_forbidden');
  assert.deepEqual(calls, []);

  const headers = { authorization: 'Bearer owner', 'content-type': 'application/json' };
  const response = await fetch(url, { headers });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).rows.map(row => row.id), ['1']);
  const count = { method: 'PUT', headers, body: JSON.stringify({ quantity: '3', stock_unit: 'bottle', revision: 2 }) };
  const invalid = await fetch(url + '/products/0', count);
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).code, 'shopping_id_invalid');
  const stale = await fetch(url + '/products/1', count);
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, 'shopping_revision_stale');
  assert.deepEqual(checks, [
    { actor: other, operation: 'inventory.read' },
    { actor: owner, operation: 'inventory.read' },
    { actor: owner, operation: 'inventory.write' },
    { actor: owner, operation: 'inventory.write' },
  ]);
  assert.deepEqual(calls.map(([name]) => name), [
    'shopping_inventory_state', 'shopping_inventory_state', 'shopping_inventory_commit',
  ]);
  assert.equal(calls[2][1].p_token, 'snapshot');
});

test('Shopping confirms a planned purchase with the original command in one RPC', async () => {
  const { createShoppingInventory } = require('../modules/shopping/shared/inventory');
  const calls = [];
  const supabase = { rpc: async (name, args) => { calls.push([name, args]); return { data: 'confirmed' }; } };
  const inventory = createShoppingInventory({ supabase, authorize: async () => true });
  assert.deepEqual([...inventory.eligibleProducts(facts).keys()], ['1']);
  const decision = { history_items: [{ ...water, unit: 'bottle' }] };
  const plan = inventory.confirmedPurchase(facts, 'checkout', decision);
  assert.equal(plan.changes[0].quantity, '5');
  const command = { p_decision: decision, p_expected: { token: 'snapshot' } };
  assert.deepEqual(await inventory.confirm(command, plan), { data: 'confirmed' });
  assert.deepEqual(calls, [['shopping_inventory_confirm', { ...command, p_inventory: plan }]]);
});

const lateWater = { ...water, quantity: '3', unit: 'bottle' };
const unmatched = { name: 'Unknown', catalog_item_id: null, quantity: '1', unit: 'unit' };
const lateReview = {
  merchant: 'Inventory Shop', receipt_number: '109', reviewed: true, purchase_date: '2026-12-01',
  lines: [lateWater],
};

function lateFixture(record = null) {
  const snapshot = structuredClone({
    ...facts, token: 'current',
    purchase: { closed: true, basis: 'checkout', confirmed_at: '2026-12-01T08:00:00.000001Z', record },
  });
  const commits = [];
  const repo = {
    state: async () => snapshot,
    commit: async (operation, target, token, plan) => {
      assert.deepEqual([operation, target, token], ['purchase', '75', 'current']);
      commits.push(plan);
      snapshot.purchase.record = plan.record;
    },
  };
  const service = createInventoryService({ repo, catalogView, requireRule });
  return { snapshot, commits, service };
}

test('late approval rejects disabled or stale coverage without consuming the receipt', async () => {
  for (const disable of [
    s => { s.listTypes[0].manage_inventory = false; },
    s => { s.listTypes[0].is_active = false; },
    s => { s.products[0].is_active = false; },
    s => { s.links = []; },
    s => { s.products = []; },
  ]) {
    const { snapshot, commits, service } = lateFixture();
    disable(snapshot);
    await assert.rejects(service.lateReceipt('75', lateReview), { code: 'shopping_revision_stale' });
    await assert.rejects(service.lateReceipt('75', { ...lateReview, lines: [unmatched] }),
      { code: 'shopping_revision_stale' });
    assert.deepEqual(commits, []);
    assert.equal(snapshot.purchase.record, null);
  }
});

test('another enabled branch cannot cover a stale selection or a hidden prior contribution', async () => {
  const other = { ...lateWater, catalog_item_id: '2', name: 'Other' };
  for (const [record, lines] of [
    [null, [other, lateWater, unmatched]],
    [{ applied: { 1: '2' } }, [lateWater]],
    [{ applied: { 1: '2' } }, [other]],
    [{ applied: {}, pending: [{ product_id: '1', amount: null }] }, [unmatched]],
  ]) {
    const { snapshot, commits, service } = lateFixture(record);
    snapshot.listTypes[0].manage_inventory = false;
    snapshot.listTypes.push({ id: '2', is_active: true, manage_inventory: true });
    snapshot.categories.push({ id: '2', name: 'Other', parent_id: null, is_active: true });
    snapshot.links.push({ category_id: '2', list_type_id: '2' });
    snapshot.products.push({ ...snapshot.products[0], id: '2', category_id: '2' });
    await assert.rejects(service.lateReceipt('75', { ...lateReview, lines }), { code: 'shopping_revision_stale' });
    assert.deepEqual(commits, []);
    assert.deepEqual(snapshot.purchase.record, record);
  }
});

test('late retry after restored shared coverage keeps pending lines and respects a newer count', async () => {
  const { snapshot, commits, service } = lateFixture({ applied: { 1: '2' } });
  const receipt = { ...lateReview, lines: [lateWater, unmatched, { ...lateWater, unit: 'crate' }] };
  snapshot.listTypes[0].manage_inventory = false;
  await assert.rejects(service.lateReceipt('75', receipt), { code: 'shopping_revision_stale' });
  snapshot.listTypes.push({ id: '2', is_active: true, manage_inventory: true });
  snapshot.links.push({ category_id: '1', list_type_id: '2' });
  await service.lateReceipt('75', receipt);
  assert.equal(commits.length, 1);
  assert.deepEqual(commits[0].changes, []);
  assert.deepEqual(commits[0].record.applied, { 1: '3' });
  assert.deepEqual(commits[0].record.pending.map(l => [l.line, l.product_id]), [[1, null], [2, '1']]);
  snapshot.products = [];
  await service.lateReceipt('75', receipt);
  await assert.rejects(service.lateReceipt('75', lateReview), { code: 'receipt_confirmation_conflict' });
  assert.equal(commits.length, 1);
});

test('late receipt HTTP rejects a mixed stale selection before any write and permits a corrected retry', async t => {
  const { snapshot } = lateFixture();
  snapshot.products.push({ ...snapshot.products[0], id: '2', is_active: false });
  const commits = [];
  const { url } = await inventoryHttp(t, async (name, args) => {
    if (name === 'shopping_inventory_state') return { data: snapshot };
    assert.equal(name, 'shopping_inventory_commit');
    commits.push(args);
    snapshot.purchase.record = args.p_plan.record;
    return { data: null };
  });
  const submit = () => fetch(url + '/purchases/75/receipt', {
    method: 'PUT', headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
    body: JSON.stringify({ ...lateReview, lines: [lateWater, { ...lateWater, catalog_item_id: '2' }, unmatched] }),
  });
  const stale = await submit();
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, 'shopping_revision_stale');
  assert.deepEqual(commits, []);
  snapshot.products[1].is_active = true;
  assert.equal((await submit()).status, 204);
  assert.equal((await submit()).status, 204);
  assert.equal(commits.length, 1);
  assert.deepEqual(commits[0].p_plan.record.applied, { 1: '3', 2: '3' });
  assert.equal(commits[0].p_plan.record.pending[0].line, 2);
});

const resolveB = { source: 'late', product_id: '2', stock_quantity: '1', stock_unit: 'bottle' };
const unresolved = { source: 'late', line: 0, name: 'Unknown', product_id: null, amount: null };

function pendingFixture(lines, applied = {}) {
  const fixture = lateFixture({ lines, pending: lines.filter(l => l.amount === null), applied });
  const { snapshot } = fixture;
  snapshot.purchase.started_at = snapshot.db_time;
  snapshot.listTypes.push({ id: '2', is_active: true, manage_inventory: true });
  snapshot.categories.push({ id: '2', name: 'Other', parent_id: null, is_active: true });
  snapshot.links.push({ category_id: '2', list_type_id: '2' });
  snapshot.products.push({ ...snapshot.products[0], id: '2', category_id: '2' });
  snapshot.listTypes[0].manage_inventory = false;
  return fixture;
}

test('resolving B rechecks the old match, other pending products and the new target before writing', async () => {
  for (const lines of [
    [{ ...unresolved, product_id: '1' }],
    [unresolved, { ...unresolved, line: 1, product_id: '1' }],
  ]) {
    const { snapshot, service, commits } = pendingFixture(lines);
    const before = structuredClone(snapshot.purchase.record);
    await assert.rejects(service.resolve('75', 0, resolveB), { code: 'shopping_revision_stale' });
    assert.deepEqual(commits, []);
    assert.deepEqual(snapshot.purchase.record, before);
    snapshot.listTypes[0].manage_inventory = true;
    snapshot.listTypes[1].manage_inventory = false;
    await assert.rejects(service.resolve('75', 0, resolveB), { code: 'shopping_revision_stale' });
    assert.deepEqual(commits, []);
    snapshot.listTypes[1].manage_inventory = true;
    await service.resolve('75', 0, resolveB);
    assert.deepEqual(commits[0].record.pending, lines.slice(1));
    assert.deepEqual(commits[0].record.applied, { 2: '1' });
    assert.equal(commits.length, 1);
  }
});

test('resolving B cannot reverse hidden A over HTTP and retry applies the difference exactly once', async t => {
  const { snapshot } = pendingFixture([unresolved], { 1: '2' });
  const before = structuredClone(snapshot.purchase.record);
  const writes = [];
  const { url } = await inventoryHttp(t, async (name, args) => {
    if (name === 'shopping_inventory_state') return { data: snapshot };
    assert.equal(name, 'shopping_inventory_commit');
    writes.push(args.p_plan);
    snapshot.purchase.record = args.p_plan.record;
    return { data: null };
  });
  const resolve = () => fetch(url + '/purchases/75/lines/0', {
    method: 'PUT', headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
    body: JSON.stringify(resolveB),
  });
  const stale = await resolve();
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, 'shopping_revision_stale');
  assert.deepEqual(writes, []);
  assert.deepEqual(snapshot.purchase.record, before);
  snapshot.listTypes[0].manage_inventory = true;
  assert.equal((await resolve()).status, 204);
  assert.deepEqual(writes[0].changes.map(c => [c.id, c.quantity]).sort(), [['1', '2'], ['2', '5']]);
  assert.deepEqual(writes[0].record.applied, { 1: '0', 2: '1' });
  assert.deepEqual(writes[0].record.pending, []);
  snapshot.listTypes[0].manage_inventory = false;
  assert.equal((await resolve()).status, 204);
  assert.equal(writes.length, 1);
});

test('Israeli receipt day separates current checkout adjustments from backdated reversals', async () => {
  for (const [day, priorDay, midnight, offset] of [
    ['2026-12-02', '2026-12-01', '2026-12-01T22:00:00Z', '+02:00'],
    ['2026-07-02', '2026-07-01', '2026-07-01T21:00:00Z', '+03:00'],
  ]) {
    for (const [date, expected] of [[day, '5'], [priorDay, '2']]) {
      const { snapshot, commits, service } = lateFixture({ applied: { 1: '2' } });
      snapshot.products[0].last_manual_count_at = midnight;
      snapshot.purchase.started_at = day + 'T00:05:00' + offset;
      const receipt = { ...lateReview, purchase_date: date };
      await service.lateReceipt('75', receipt);
      await service.lateReceipt('75', receipt);
      assert.equal(commits.length, 1);
      assert.equal(commits[0].changes[0].quantity, expected, date);
      assert.deepEqual(commits[0].record.applied, { 1: '3' });
      const effective = date === day ? snapshot.purchase.started_at : priorDay + 'T23:59:59.999999' + offset;
      assert.equal(commits[0].effective_at, effective);
      assert.equal((await service.purchase('75')).started_at, effective);
    }
  }
});

test('a backdated pending receipt removes only the checkout addition and never adds stock on resolution', async () => {
  const { snapshot, commits, service } = lateFixture({ applied: { 1: '2' } });
  snapshot.purchase.started_at = snapshot.db_time;
  snapshot.products.push({ ...snapshot.products[0], id: '2', stock_quantity: '7' });
  const receipt = { ...lateReview, purchase_date: '2026-11-30', lines: [unmatched, unmatched] };
  await service.lateReceipt('75', receipt);
  assert.deepEqual(commits[0].changes, [{ id: '1', quantity: '2', revision: 2, unit: 'bottle' }]);
  assert.equal(commits[0].record.pending.length, 2);
  snapshot.products[0].stock_quantity = '2';
  const resolveA = { ...resolveB, product_id: '1', stock_quantity: '6' };
  await service.resolve('75', 0, resolveA);
  await service.resolve('75', 0, resolveA);
  await service.resolve('75', 1, resolveB);
  await service.lateReceipt('75', receipt);
  assert.equal(commits.length, 3);
  for (const plan of commits.slice(1)) {
    assert.deepEqual(plan.changes, []);
    assert.equal(plan.effective_at, commits[0].effective_at);
  }
  assert.deepEqual(commits[2].record.applied, { 1: '6', 2: '1' });
  assert.deepEqual(commits[2].record.pending, []);
});

test('backdating compares each product with its own count and preserves post-checkout counts', async () => {
  const { snapshot, commits, service } = lateFixture({ applied: { 1: '3', 2: '2', 3: '2' } });
  snapshot.purchase.started_at = snapshot.db_time;
  snapshot.products.push(
    { ...snapshot.products[0], id: '2', last_manual_count_at: snapshot.db_time },
    { ...snapshot.products[0], id: '3', last_manual_count_at: null },
  );
  await service.lateReceipt('75', {
    ...lateReview, purchase_date: '2026-11-30',
    lines: ['1', '2', '3'].map(catalog_item_id => ({ ...lateWater, catalog_item_id })),
  });
  assert.deepEqual(commits[0].changes.map(change => [change.id, change.quantity]), [['1', '1'], ['3', '5']]);
});

const additionKey = 'aaaaaaaa-1111-4111-8111-111111111111';
const addition = { quantity: '0.250', stock_unit: 'bottle', revision: 2 };
const additionResult = { id: '1', quantity: '4.25', stock_unit: 'bottle', revision: 3 };

test('stock addition validates the current snapshot and sends a canonical positive delta', async () => {
  const state = structuredClone({ ...facts, token: 'snapshot' });
  const calls = [];
  const repo = {
    additionState: async () => state,
    add: async (...args) => { calls.push(args); return additionResult; },
  };
  const service = createInventoryService({ repo, catalogView, requireRule });
  const submit = (fields = {}) => service.add('1', { ...addition, ...fields }, 'actor', additionKey);
  for (const quantity of ['0', '0.000', -1, '0.0001', '1e3', 'x', '1000000000000', null]) {
    await assert.rejects(submit({ quantity }), { name: 'ZodError' });
  }
  await assert.rejects(submit({ actor: 'forged' }), { name: 'ZodError' });
  await assert.rejects(submit({ revision: 3 }), { code: 'shopping_revision_stale' });
  await assert.rejects(submit({ stock_unit: 'kg' }), { code: 'shopping_revision_stale' });
  state.listTypes[0].manage_inventory = false;
  await assert.rejects(submit(), { code: 'shopping_product_missing' });
  state.listTypes[0].manage_inventory = true;
  state.products[0].stock_quantity = null;
  await assert.rejects(submit(), { code: 'inventory_count_required' });
  state.products[0].stock_quantity = '999999999999.999';
  await assert.rejects(submit({ quantity: '0.001' }), { code: 'inventory_quantity_range' });
  assert.deepEqual(calls, []);
  state.products[0].stock_quantity = '4';
  assert.deepEqual(await submit(), additionResult);
  assert.deepEqual(calls, [['actor', additionKey, {
    product_id: '1', quantity: '0.25', stock_unit: 'bottle', revision: 2,
  }, 'snapshot']]);
  repo.add = async () => ({ ...additionResult, quantity: '0.25' });
  await assert.rejects(submit(), { code: 'shopping_commit_result_invalid' });
});

test('addition HTTP authenticates before replay and recovers an uncertain commit without a second write', async t => {
  const calls = [];
  let replay;
  const { url, owner } = await inventoryHttp(t, async (name, args) => {
    calls.push([name, args]);
    if (name === 'shopping_inventory_addition_state') {
      return { data: replay ? { replay } : { ...facts, token: 'snapshot' } };
    }
    replay = { intent: args.p_intent, result: additionResult };
    throw new Error('response lost after commit');
  });
  const submit = (body = addition, key = additionKey, actor = 'owner', id = '1') =>
    fetch(url + '/products/' + id + '/additions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(actor && { authorization: 'Bearer ' + actor }),
        ...(key && { 'Idempotency-Key': key }),
      },
      body: JSON.stringify(body),
    });
  assert.equal((await submit(addition, additionKey, null)).status, 401);
  assert.equal((await submit(addition, additionKey, 'other')).status, 403);
  assert.equal((await submit(addition, null)).status, 428);
  assert.equal((await submit(addition, 'bad-key')).status, 400);
  assert.equal((await submit({ ...addition, product_id: '2' })).status, 400);
  assert.deepEqual(calls, []);
  const uncertain = await submit();
  assert.equal(uncertain.status, 503);
  assert.equal((await uncertain.json()).code, 'shopping_commit_unknown');
  assert.deepEqual(calls[1], ['shopping_inventory_add', {
    p_actor: owner, p_key: additionKey, p_token: 'snapshot',
    p_intent: { product_id: '1', quantity: '0.25', stock_unit: 'bottle', revision: 2 },
  }]);
  const recovered = await submit({ ...addition, quantity: 0.25 }, additionKey.toUpperCase());
  assert.equal(recovered.status, 200);
  assert.deepEqual(await recovered.json(), additionResult);
  for (const changed of [{ quantity: '1' }, { revision: 3 }, { stock_unit: 'kg' }]) {
    const response = await submit({ ...addition, ...changed });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'shopping_key_conflict');
  }
  assert.equal((await submit(addition, additionKey, 'owner', '2')).status, 409);
  assert.equal((await submit(addition, additionKey, 'other')).status, 403);
  assert.equal(calls.filter(([name]) => name === 'shopping_inventory_add').length, 1);
  for (const [name, args] of calls) {
    if (name === 'shopping_inventory_addition_state') assert.deepEqual(args, { p_actor: owner, p_key: additionKey });
  }
});

test('one-unit adjustments reject invalid, uncounted, stale and out-of-range changes before writing', async () => {
  const state = structuredClone({ ...facts, token: 'snapshot' });
  const row = state.products[0];
  const writes = [];
  const repo = {
    additionState: async () => state,
    add: async (...args) => {
      writes.push(args);
      return { id: '1', stock_unit: 'bottle', quantity: '1.125', revision: 3 };
    },
  };
  const service = createInventoryService({ repo, catalogView, requireRule });
  const submit = (fields = {}) => service.adjust('1', {
    delta: -1, stock_unit: 'bottle', revision: 2, ...fields,
  }, 'actor', additionKey);
  for (const delta of [0, -2, 2, 0.5, -0.5, '1', null]) {
    await assert.rejects(submit({ delta }), { name: 'ZodError' });
  }
  await assert.rejects(submit({ quantity: '1' }), { name: 'ZodError' });
  await assert.rejects(submit({ revision: 1 }), { code: 'shopping_revision_stale' });
  await assert.rejects(submit({ stock_unit: 'kg' }), { code: 'shopping_revision_stale' });
  row.stock_quantity = null;
  for (const delta of [-1, 1]) await assert.rejects(submit({ delta }), { code: 'inventory_count_required' });
  for (const balance of ['0', '0.999']) {
    row.stock_quantity = balance;
    await assert.rejects(submit(), { code: 'inventory_quantity_range' });
  }
  row.stock_quantity = '999999999999';
  await assert.rejects(submit({ delta: 1 }), { code: 'inventory_quantity_range' });
  state.listTypes[0].manage_inventory = false;
  await assert.rejects(submit(), { code: 'shopping_product_missing' });
  assert.deepEqual(writes, []);

  state.listTypes[0].manage_inventory = true;
  row.stock_quantity = '0.125';
  assert.equal((await submit({ delta: 1 })).quantity, '1.125');
  assert.deepEqual(writes, [['actor', additionKey, {
    product_id: '1', stock_unit: 'bottle', revision: 2, quantity: '1',
  }, 'snapshot']]);
});

test('a decrement uses the authenticated replay ledger and cannot be retried in the opposite direction', async t => {
  const result = { id: '1', quantity: '3', stock_unit: 'bottle', revision: 3 };
  let replay;
  const writes = [];
  const { url, owner } = await inventoryHttp(t, async (name, args) => {
    if (name === 'shopping_inventory_addition_state') {
      return { data: replay ? { replay } : { ...facts, token: 'snapshot' } };
    }
    writes.push([name, args]);
    replay = { intent: args.p_intent, result };
    throw new Error('reply lost');
  });
  const submit = (delta, actor = 'owner', key = additionKey) => fetch(url + '/products/1/adjustments', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + actor, 'content-type': 'application/json',
      ...(key ? { 'Idempotency-Key': key } : {}) },
    body: JSON.stringify({ delta, stock_unit: 'bottle', revision: 2 }),
  });
  assert.equal((await submit(-1, 'owner', null)).status, 428);
  assert.equal((await submit(-2)).status, 400);
  assert.equal((await submit(-1)).status, 503);
  assert.equal((await submit(-1, 'other')).status, 403);
  const retry = await submit(-1);
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), result);
  const conflict = await submit(1);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).code, 'shopping_key_conflict');
  assert.deepEqual(writes, [['shopping_inventory_add', {
    p_actor: owner, p_key: additionKey, p_token: 'snapshot',
    p_intent: { product_id: '1', stock_unit: 'bottle', revision: 2, quantity: '-1' },
  }]]);
});
