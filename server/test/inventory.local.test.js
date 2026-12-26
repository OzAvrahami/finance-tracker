'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createWorkflowFixture } = require('./helpers/shoppingWorkflowFixture');
let f, receiptRows;

async function http(method, path, body, { user = 0, headers = {} } = {}) {
  const response = await fetch(f.legacyEndpoint + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(user === null ? {} : { Authorization: 'Bearer ' + f.users[user].token }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: response.status,
    data: response.status === 204 ? null : await response.json(),
    etag: response.headers.get('etag'),
  };
}
async function ok(method, path, body, options) {
  const response = await http(method, path, body, options);
  assert.ok(response.status < 300, JSON.stringify(response));
  return response.data;
}
const inventory = (query) => ok('GET', '/inventory' + (query ? '?' + query : ''));
async function product(id) {
  return (await inventory('status=all')).rows.find((p) => p.id === id);
}
async function count(id, quantity) {
  const row = await product(id);
  return ok('PUT', '/inventory/products/' + id, {
    quantity,
    revision: row.revision,
    stock_unit: row.stock_unit,
  });
}
async function createList(title) {
  return String(
    (
      await ok(
        'POST',
        '/lists',
        { title, list_type_id: 1, store: 'Inventory shop' },
        { headers: { 'Idempotency-Key': randomUUID() } },
      )
    ).id,
  );
}
async function revision(list, operation, item) {
  return (await http('GET', '/lists/' + list + '?operation=' + operation + (item ? '&item_id=' + item : '')))
    .etag;
}
async function append(list, id, amount, checked) {
  const item = await ok('POST', '/lists/' + list + '/items', {
    catalog_item_id: id,
    quantity: amount,
    unit: 'unit',
    price: '1',
  });
  if (checked)
    await ok(
      'PATCH',
      '/lists/' + list + '/items/' + item.id + '/toggle',
      {},
      {
        headers: {
          'If-Match': await revision(list, 'item.toggle', item.id),
          'Idempotency-Key': randomUUID(),
        },
      },
    );
}
const israelDay = (instant = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(instant);

function late(list, quantity, key, date) {
  return http('PUT', '/inventory/purchases/' + list + '/receipt', {
    reviewed: true,
    merchant: 'Inventory Shop',
    purchase_date: date,
    receipt_number: key,
    lines: [{ name: 'Water', catalog_item_id: '300001', unit: 'unit', quantity }],
  });
}
async function checkout(list, body = { mode: 'unlinked' }) {
  return http('POST', '/lists/' + list + '/checkout', body, {
    headers: { 'If-Match': await revision(list, 'checkout') },
  });
}

before(async () => {
  f = await createWorkflowFixture({
    extract: async () => ({
      items: receiptRows,
      identity: {
        merchant: 'Inventory shop',
        purchase_date: israelDay(),
        receipt_number: 'inventory109',
      },
    }),
  });
  assert.equal(
    f.sql(
      "SELECT has_function_privilege('authenticated','public.shopping_inventory_commit(text,bigint,text,jsonb)','EXECUTE') OR has_function_privilege('anon','public.shopping_inventory_state(bigint)','EXECUTE')",
    ),
    'f',
  );
  f.sql(`INSERT INTO shopping_catalog_categories(id,name,parent_id) VALUES
    (40001,'Inventory test',NULL),(40002,'Inventory child',40001),(40003,'Outside inventory',NULL);
    INSERT INTO shopping_catalog_category_list_types(category_id,list_type_id) VALUES (40001,1),(40001,2);
    INSERT INTO shopping_catalog_items(id,name,category_id,default_unit) VALUES
    (300001,'Inventory water',40002,'unit'),(300002,'Inventory flour',40002,'kg'),(300003,'Outside inventory',40003,'unit');`);
});
after(async () => {
  if (f) await f.close();
});

test('mapped descendants, future products, shared absolute counts, filters and household access', async () => {
  for (const id of ['1', '2']) {
    const type = (await ok('GET', '/list-types')).find((t) => String(t.id) === id);
    await ok('PUT', '/inventory/list-types/' + id, { enabled: true, revision: String(type.revision) });
  }
  f.sql(
    "INSERT INTO shopping_catalog_items(id,name,category_id,default_unit) VALUES(300004,'Inventory newcomer',40002,'unit')",
  );
  assert.equal((await inventory()).rows.length, 0);
  const rows = (await inventory('q=Inventory&category=40001&type=2')).rows;
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.find((p) => p.id === '300001').types, ['1', '2']);
  assert.equal(rows[0].quantity, null);
  assert.equal(await product('300003'), undefined);
  const url = '/inventory/products/300001',
    command = { quantity: 0, revision: 0, stock_unit: 'unit' };
  for (const [user, status] of [
    [null, 401],
    [2, 403],
  ]) {
    assert.equal((await http('GET', '/inventory', undefined, { user })).status, status);
    assert.equal((await http('PUT', url, command, { user })).status, status);
  }
  await ok('PUT', url, command);
  assert.equal((await inventory()).rows[0].quantity, '0');
  assert.equal((await inventory('status=zero&type=1')).rows.length, 1);
  assert.equal((await http('PUT', url, { ...command, quantity: 5 })).status, 409);
});

test('checkout rollback, replay, late receipt difference, expense preservation and newer counts', async () => {
  const list = await createList('Inventory manual');
  await append(list, '300001', 2, true);
  await append(list, '300004', 1, false);
  f.sql(`CREATE FUNCTION reject_inventory_record() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    RAISE EXCEPTION 'injected-after-balance'; END $$;
    CREATE TRIGGER fail_inventory BEFORE UPDATE OF inventory_record ON shopping_confirmed_purchases
    FOR EACH ROW EXECUTE FUNCTION reject_inventory_record();`);
  try {
    assert.equal((await checkout(list)).status, 503);
    assert.equal((await product('300001')).quantity, '0');
    assert.equal(f.sql('SELECT count(*) FROM shopping_confirmed_purchases WHERE list_id=' + list), '0');
    assert.equal(f.sql('SELECT count(*) FROM shopping_checkouts WHERE list_id=' + list), '0');
  } finally {
    f.sql(
      'DROP TRIGGER fail_inventory ON shopping_confirmed_purchases; DROP FUNCTION reject_inventory_record()',
    );
  }
  const done = await checkout(list);
  assert.equal(done.status, 200, JSON.stringify(done));
  assert.equal((await checkout(list)).status, 200);
  assert.equal((await product('300001')).quantity, '2');
  assert.equal((await product('300004')).quantity, null);
  const receipt = randomUUID();
  const currentDay = (await ok('GET', '/inventory/purchases/' + list)).purchase_date;
  const approvals = await Promise.all([late(list, '3', receipt, currentDay), late(list, '3', receipt, currentDay)]);
  assert(
    approvals.some((r) => r.status === 204),
    JSON.stringify(approvals),
  );
  assert(approvals.every((r) => [204, 409].includes(r.status)));
  assert.equal((await late(list, '3', receipt, currentDay)).status, 204);
  assert.equal((await product('300001')).quantity, '3');
  assert.equal(
    f.sql(
      "SELECT inventory_record#>>'{applied,300001}' FROM shopping_confirmed_purchases WHERE list_id=" + list,
    ),
    '3',
  );
  assert.equal(
    f.sql('SELECT count(*) FROM shopping_checkouts WHERE transaction_id IS NULL AND list_id=' + list),
    '1',
  );

  const second = await createList('Inventory linked');
  await append(second, '300001', 1, true);
  const expense = f.sql(
    "INSERT INTO transactions(description,transaction_date,total_amount,movement_type) VALUES('Inventory expense',current_date,1,'expense') RETURNING id",
  );
  const fingerprint = f.sql('SELECT fingerprint FROM shopping_checkout_expenses WHERE id=' + expense);
  const linked = await checkout(second, { mode: 'linked', transaction_id: expense, fingerprint });
  assert.equal(linked.status, 200, JSON.stringify(linked));
  assert.equal((await product('300001')).quantity, '4');
  assert.equal((await late(second, '3', receipt, currentDay)).status, 409);
  assert.equal((await product('300001')).quantity, '4');
  const { repositoryError } = require('../modules/shopping/shared/persistenceErrors');
  const repo = require('../modules/inventory/inventoryRepository').createInventoryRepository(f.client, repositoryError);
  const snapshot = await repo.state(second);
  await count('300001', '2');
  await assert.rejects(
    repo.commit('purchase', second, snapshot.token, {
      changes: [
        { id: '300001', revision: (await product('300001')).revision - 1, unit: 'unit', quantity: '7' },
      ],
      record: snapshot.purchase.record,
    }),
    { code: 'shopping_revision_stale' },
  );
  assert.equal((await ok('GET', '/inventory/purchases/' + second)).applied['300001'], '1');
  assert.equal((await late(second, '4', randomUUID(), currentDay)).status, 204);
  assert.equal((await product('300001')).quantity, '2');
  assert.equal(f.sql('SELECT transaction_id FROM shopping_checkouts WHERE list_id=' + second), expense);
  assert.equal(
    f.sql(
      "SELECT inventory_record#>>'{applied,300001}' FROM shopping_confirmed_purchases WHERE list_id=" +
        second,
    ),
    '4',
  );
  const third = await createList('Inventory subsequent');
  await append(third, '300001', 1, true);
  assert.equal((await checkout(third)).status, 200);
  assert.equal((await product('300001')).quantity, '3');
});

test('reviewed off-list lines, package and metric conversion, pending lines and concurrent resolution', async () => {
  const list = await createList('Inventory receipt');
  await append(list, '300004', 1, false);
  const before = (await product('300001')).quantity;
  const date = israelDay();
  receiptRows = [
    {
      name: 'Water six-pack',
      catalog_item_id: '300001',
      quantity: '1',
      unit: 'pack',
      package_quantity: '6',
      package_unit: 'unit',
    },
    { name: 'Flour', catalog_item_id: '300002', quantity: '750', unit: 'g' },
    { name: 'Unknown', catalog_item_id: null, quantity: '1', unit: 'unit' },
    { name: 'Flour bag', catalog_item_id: '300002', quantity: '1', unit: 'sack' },
  ].map((row) => ({ ...row, price: '1' }));
  const png = await require('sharp')({ create: { width: 8, height: 8, channels: 3, background: '#987654' } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append('receipt', new Blob([png], { type: 'image/png' }), 'receipt.png');
  const upload = await fetch(f.legacyEndpoint + '/lists/' + list + '/receipt', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + f.users[0].token },
    body: form,
  });
  assert.equal(upload.status, 200);
  const receipt = await upload.json();
  const path = '/lists/' + list + '/receipt';
  const draft = { items: receiptRows, identity: receipt.extracted.identity, purchase_date: date };
  const saved = await ok('PUT', path + '/draft', { attempt: 1, revision: 0, draft });
  assert.equal((await product('300001')).quantity, before);
  const facts = await ok('GET', '/lists/' + list + '/intelligence');
  const confirmation = {
    ...draft,
    reviewed: true,
    extraction_attempt: 1,
    draft_revision: saved.revision,
    context_token: facts.context_token,
  };
  const approvals = await Promise.all([
    http('POST', path + '/confirm', confirmation),
    http('POST', path + '/confirm', confirmation),
  ]);
  assert(
    approvals.some((r) => r.status === 200),
    JSON.stringify(approvals),
  );
  await ok('POST', path + '/confirm', confirmation);
  assert.equal(Number((await product('300001')).quantity), Number(before) + 6);
  assert.equal((await product('300002')).quantity, '0.75');
  assert.equal((await inventory()).purchases.find((p) => p.list_id === list).pending.length, 2);
  for (const [line, id, quantity, unit] of [
    [2, '300004', '1', 'unit'],
    [3, '300002', '0.25', 'kg'],
  ]) {
    const url = '/inventory/purchases/' + list + '/lines/' + line,
      body = { source: 'receipt', product_id: id, stock_quantity: quantity, stock_unit: unit };
    const results = await Promise.all([http('PUT', url, body), http('PUT', url, body)]);
    assert(
      results.some((r) => r.status === 204),
      JSON.stringify(results),
    );
    await ok('PUT', url, body);
  }
  assert.equal((await product('300004')).quantity, '1');
  assert.equal((await product('300002')).quantity, '1');
  assert.equal(
    f.sql("SELECT inventory_record->'pending' FROM shopping_confirmed_purchases WHERE list_id=" + list),
    '[]',
  );
  assert.equal(
    f.sql(
      "SELECT inventory_record#>>'{applied,300002}' FROM shopping_confirmed_purchases WHERE list_id=" + list,
    ),
    '1',
  );
});

test(
  'normal Hebrew Shopping navigation, filters and absolute editing on desktop and mobile',
  { skip: !process.env.SHOPPING_PLAYWRIGHT_MODULE },
  async () => {
    const { startIntegrationFrontend } = require('./helpers/shoppingIntegrationFrontend');
    const frontend = await startIntegrationFrontend({ ...f, endpoint: f.workflowOrigin });
    const { chromium } = require(process.env.SHOPPING_PLAYWRIGHT_MODULE);
    let browser;
    try {
      browser = await chromium.launch({ headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.route('**/*', (route) =>
        new URL(route.request().url()).origin === frontend.origin ? route.continue() : route.abort(),
      );
      await page.goto(frontend.origin + '/shopping');
      await page.getByLabel(/אימייל/).fill(f.users[0].email);
      await page.getByLabel(/סיסמה/).fill(f.users[0].password);
      await page.getByRole('button', { name: 'התחברות', exact: true }).click();
      await page.waitForURL(frontend.origin + '/');
      await page.goto(frontend.origin + '/settings');
      await page.getByRole('tab', { name: 'הגדרות קניות' }).click();
      const toggle = page.getByRole('article', { name: 'סופר', exact: true }).getByRole('checkbox', { name: 'ניהול מלאי' });
      for (const enabled of [false, true]) {
        const [response] = await Promise.all([
          page.waitForResponse(r => r.url().endsWith('/inventory/list-types/1') && r.request().method() === 'PUT'),
          toggle.setChecked(enabled),
        ]);
        assert.equal(response.status(), 204);
        assert.equal(f.sql('SELECT manage_inventory FROM shopping_list_types WHERE id=1'), enabled ? 't' : 'f');
      }
      f.sql(`INSERT INTO shopping_catalog_categories(id,name,parent_id) VALUES
        (40005,'Type one only',NULL),(40006,'Other branch',NULL);
        INSERT INTO shopping_catalog_category_list_types(category_id,list_type_id) VALUES (40005,1),(40006,2);
        INSERT INTO shopping_catalog_items(id,name,category_id,default_unit) VALUES
        (300005,'Inventory browser',40002,'unit'),(300007,'Inventory browser other type',40005,'unit'),
        (300008,'Inventory browser other branch',40006,'unit'),(300009,'Inventory browser zero',40002,'unit');`);
      await count('300009', '0');
      for (const [width, quantity] of [
        [1440, '5'],
        [320, '999999999999.999'],
        [390, '0'],
      ]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(frontend.origin + '/shopping');
        await page.getByRole('link', { name: 'מלאי ביתי' }).click();
        const main = page.getByRole('region', { name: 'מלאי ביתי' });
        assert.equal(await main.getAttribute('dir'), 'rtl');
        await main.getByLabel('חיפוש מוצר').fill('Inventory browser');
        const result = name => main.locator('tbody').getByText(name, { exact: true });
        const otherType = result('Inventory browser other type');
        const otherBranch = result('Inventory browser other branch');
        const zero = result('Inventory browser zero');
        await Promise.all([otherType.waitFor(), otherBranch.waitFor(), zero.waitFor()]);
        assert.equal(await result('Inventory water').count(), 0);
        const row = main.locator('tbody tr').filter({ has: page.getByText('Inventory browser', { exact: true }) });
        if (width === 1440) await row.getByText('לא הוגדרה כמות').waitFor();
        await main.getByLabel('סוג רשימה').selectOption('2');
        await otherType.waitFor({ state: 'detached' });
        assert.equal(await otherBranch.count(), 1);
        await main.getByLabel('קטגוריה', { exact: true }).selectOption('40001');
        await otherBranch.waitFor({ state: 'detached' });
        assert.equal(await zero.count(), 1);
        await main.getByLabel('מצב מלאי').selectOption(width === 1440 ? 'unset' : 'available');
        await zero.waitFor({ state: 'detached' });
        await row.waitFor();
        assert.deepEqual(await main.locator('tbody th').allTextContents(), ['Inventory browser']);
        await main.getByLabel('מצב מלאי').selectOption('all');
        await zero.waitFor();
        await row.getByRole('button', { name: 'עדכון כמות' }).click();
        await row.getByLabel(/כמות שנספרה/).fill(quantity);
        await row.getByRole('button', { name: 'שמירה', exact: true }).click();
        await row.getByRole('button', { name: 'עדכון כמות' }).waitFor();
        await page.reload();
        await row.waitFor();
        assert.equal((await product('300005')).quantity, quantity);
        const stepper = row.locator('.inventory-stepper');
        await stepper.waitFor();
        assert.equal(await stepper.locator('bdi').textContent(), quantity);
        const [minus, number, plus, name, edit] = await Promise.all([
          stepper.getByRole('button', { name: /הפחתת יחידה אחת/ }).boundingBox(),
          stepper.locator('bdi').boundingBox(),
          stepper.getByRole('button', { name: /הוספת יחידה אחת/ }).boundingBox(),
          row.locator('th').boundingBox(),
          row.getByRole('button', { name: 'עדכון כמות' }).boundingBox(),
        ]);
        assert(minus.x + minus.width <= number.x && number.x + number.width <= plus.x);
        assert(minus.x >= 0 && plus.x + plus.width <= width);
        assert(edit.x + edit.width <= minus.x || edit.y >= minus.y + minus.height);
        assert(await stepper.locator('bdi').evaluate(el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getClientRects().length === 1 && el.scrollWidth <= el.clientWidth;
        }));
        if (width <= 390) {
          assert(name.y + name.height <= minus.y);
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        }
        if (width === 390) {
          await row.getByText(/אזל מהמלאי/).waitFor();
          assert.equal(await row.evaluate((el) => getComputedStyle(el).display), 'grid');
        }
      }
    } finally {
      await browser?.close();
      await frontend.close();
    }
  },
);

test('late approval waits for actual product coverage and never consumes rejected evidence', async () => {
  async function coverage(id, enabled) {
    const type = (await ok('GET', '/list-types')).find(t => String(t.id) === id);
    if (type.manage_inventory !== enabled) {
      await ok('PUT', '/inventory/list-types/' + id, { enabled, revision: String(type.revision) });
    }
  }
  // Only type 1 covers this product. Type 2 still covers the other household products.
  f.sql(`INSERT INTO shopping_catalog_categories(id,name,parent_id) VALUES (40004,'Limited scope',NULL);
    INSERT INTO shopping_catalog_category_list_types(category_id,list_type_id) VALUES (40004,1);
    INSERT INTO shopping_catalog_items(id,name,category_id,default_unit) VALUES (300006,'Limited item',40004,'unit');`);
  const id = '300006';
  await coverage('1', true);
  await coverage('2', true);
  const list = await createList('Inventory coverage');
  await append(list, id, 2, true);
  assert.equal((await checkout(list)).status, 200);
  await count(id, '7');
  const counted = await product(id);
  const path = '/inventory/purchases/' + list;
  const before = await ok('GET', path);
  assert.equal(before.applied[id], '2');
  const body = {
    reviewed: true, merchant: 'Inventory Shop', purchase_date: before.purchase_date, receipt_number: randomUUID(),
    lines: [
      { name: 'Limited item', catalog_item_id: id, unit: 'unit', quantity: '3' },
      { name: 'Unknown', catalog_item_id: null, unit: 'unit', quantity: '1' },
    ],
  };
  const submit = () => http('PUT', path + '/receipt', body);
  try {
    await coverage('1', false);
    assert.equal(await product(id), undefined);
    assert.ok(await product('300001'));
    for (const enabled of [true, false]) {
      await coverage('2', enabled);
      const start = f.rpcCalls.length;
      const rejected = await submit();
      assert.equal(rejected.status, 409);
      assert.equal(rejected.data.code, 'shopping_revision_stale');
      assert.deepEqual(f.rpcCalls.slice(start), ['shopping_inventory_state']);
      assert.deepEqual(await ok('GET', path), before);
    }
    await coverage('1', true);
    assert.deepEqual(await product(id), counted);
    assert.equal((await submit()).status, 204);
    const approved = await ok('GET', path);
    assert.equal(approved.applied[id], '3');
    assert.ok(approved.receipt_key);
    assert.deepEqual(approved.pending.map(line => [line.line, line.product_id]), [[1, null]]);
    assert.deepEqual(await product(id), counted);
    await coverage('1', false);
    assert.equal((await submit()).status, 204);
    assert.deepEqual(await ok('GET', path), approved);

    // An unmatched late line holds A's manual contribution until it is resolved to B.
    await coverage('1', true);
    await coverage('2', true);
    const second = await createList('Inventory pending coverage');
    await append(second, id, 2, true);
    assert.equal((await checkout(second)).status, 200);
    const secondPath = '/inventory/purchases/' + second;
    await ok('PUT', secondPath + '/receipt', {
      ...body, receipt_number: randomUUID(), lines: [body.lines[1]],
    });
    const held = await ok('GET', secondPath);
    assert.equal(held.applied[id], '2');
    assert.equal(held.pending.length, 1);
    const a = await product(id);
    const b = await product('300001');
    const resolve = () => http('PUT', secondPath + '/lines/0', {
      source: 'late', product_id: b.id, stock_unit: b.stock_unit, stock_quantity: '1',
    });
    await coverage('1', false);
    assert.equal(await product(id), undefined);
    assert.ok(await product(b.id));
    const start = f.rpcCalls.length;
    const stale = await resolve();
    assert.equal(stale.status, 409);
    assert.equal(stale.data.code, 'shopping_revision_stale');
    assert.deepEqual(f.rpcCalls.slice(start), ['shopping_inventory_state']);
    assert.deepEqual(await ok('GET', secondPath), held);
    await coverage('1', true);
    assert.deepEqual(await product(id), a);
    assert.deepEqual(await product(b.id), b);
    assert.equal((await resolve()).status, 204);
    assert.equal((await resolve()).status, 204);
    assert.equal((await product(id)).quantity, counted.quantity);
    assert.equal(Number((await product(b.id)).quantity), Number(b.quantity) + 1);
    assert.deepEqual((await ok('GET', secondPath)).pending, []);
  } finally {
    await coverage('1', true);
    await coverage('2', true);
  }
});

test('an older Israeli receipt reverses the checkout once and pending resolutions cannot add counted stock', async () => {
  const id = '300001', other = '300004';
  await count(id, '5');
  await count(other, '8');
  const otherBefore = await product(other);
  const list = await createList('Inventory backdated purchase');
  await append(list, id, 2, true);
  assert.equal((await checkout(list)).status, 200);
  const added = await product(id);
  assert.equal(added.quantity, '7');
  const path = '/inventory/purchases/' + list;
  const checkoutDay = (await ok('GET', path)).purchase_date;
  // Use calendar days, including across Israeli daylight saving changes.
  const oldDay = new Date(checkoutDay + 'T12:00:00Z');
  oldDay.setUTCDate(oldDay.getUTCDate() - 2);
  const receipt = {
    reviewed: true, merchant: 'Inventory Shop', purchase_date: israelDay(oldDay), receipt_number: randomUUID(),
    lines: [
      { name: 'Water', catalog_item_id: id, unit: 'unit', quantity: '3' },
      { name: 'Unknown', catalog_item_id: null, unit: 'unit', quantity: '1' },
      { name: 'Unclear', catalog_item_id: null, unit: 'unit', quantity: '1' },
    ],
  };
  await ok('PUT', path + '/receipt', receipt);
  const reversed = await product(id);
  assert.equal(reversed.quantity, '5');
  assert.equal(reversed.revision, added.revision + 1);
  const saved = await ok('GET', path);
  assert.equal(israelDay(new Date(saved.started_at)), receipt.purchase_date);
  assert.equal(saved.pending.length, 2);
  await ok('PUT', path + '/receipt', receipt);
  for (const [index, productId] of [[1, id], [2, other]]) {
    const body = { source: 'late', product_id: productId, stock_unit: 'unit', stock_quantity: '1' };
    await ok('PUT', path + '/lines/' + index, body);
    await ok('PUT', path + '/lines/' + index, body);
    assert.deepEqual(await product(id), reversed);
    assert.deepEqual(await product(other), otherBefore);
  }
  const resolved = await ok('GET', path);
  assert.deepEqual(resolved.applied, { [id]: '4', [other]: '1' });
  assert.deepEqual(resolved.pending, []);
  assert.equal(resolved.started_at, saved.started_at);
});

function addStock(id, body, key, user = 0) {
  return http('POST', '/inventory/products/' + id + '/additions', body, {
    user, headers: { 'Idempotency-Key': key },
  });
}

test('manual additions require a known balance, serialize races and replay the original result per actor', async () => {
  const id = '300010';
  f.sql("INSERT INTO shopping_catalog_items(id,name,category_id,default_unit) VALUES(300010,'Stock addition',40002,'unit')");
  for (const role of ['anon', 'authenticated']) {
    for (const fn of ['shopping_inventory_addition_state(uuid,uuid)', 'shopping_inventory_add(uuid,uuid,jsonb,text)']) {
      assert.equal(f.sql("SELECT has_function_privilege('" + role + "','public." + fn + "','EXECUTE')"), 'f');
    }
  }
  const key = randomUUID();
  const body = { quantity: '0.125', stock_unit: 'unit', revision: 0 };
  const submit = (fields = {}, user = 0) => addStock(id, { ...body, ...fields }, key, user);
  assert.equal((await submit({}, null)).status, 401);
  assert.equal((await submit({}, 2)).status, 403);
  const unset = await submit();
  assert.equal(unset.status, 400);
  assert.equal(unset.data.code, 'inventory_count_required');
  assert.equal((await product(id)).quantity, null);
  await count(id, '0');
  const counted = await product(id);
  body.revision = counted.revision;
  assert.equal((await submit({ stock_unit: 'kg' })).status, 409);
  assert.equal((await submit({ revision: 0 })).status, 409);
  const copies = await Promise.all([submit(), submit()]);
  for (const copy of copies) {
    assert.equal(copy.status, 200, JSON.stringify(copy));
    assert.deepEqual(copy.data, { id, stock_unit: 'unit', quantity: '0.125', revision: counted.revision + 1 });
  }
  const added = await product(id);
  assert.equal(added.quantity, '0.125');
  assert.equal(added.last_manual_count_at, counted.last_manual_count_at);
  assert.equal((await submit({ quantity: '1' })).data.code, 'shopping_key_conflict');
  assert.equal((await submit({}, 1)).data.code, 'shopping_revision_stale');
  const next = { ...body, revision: added.revision };
  const distinct = await Promise.all([addStock(id, next, randomUUID()), addStock(id, next, randomUUID())]);
  assert.deepEqual(distinct.map(r => r.status).sort(), [200, 409]);
  assert.equal((await product(id)).quantity, '0.25');
  await count(id, '9');
  const corrected = await product(id);
  assert.deepEqual((await submit()).data, copies[0].data);
  assert.deepEqual(await product(id), corrected);
  assert.equal(f.sql("SELECT count(*) FROM shopping_private.inventory_additions WHERE request_key='" + key + "'"), '1');
});

test('two authorized users can reuse one addition key at successive revisions without moving the count cutoff', async () => {
  const id = '300013', key = randomUUID();
  const type = (await ok('GET', '/list-types')).find(t => String(t.id) === '1');
  if (!type.manage_inventory) {
    await ok('PUT', '/inventory/list-types/1', { enabled: true, revision: String(type.revision) });
  }
  f.sql("INSERT INTO shopping_catalog_items(id,name,category_id,default_unit) VALUES(300013,'Shared addition key',40002,'unit')");
  await count(id, '5');
  const counted = await product(id);
  assert.ok(counted.last_manual_count_at);

  const entries = [
    {
      user: 0,
      body: { quantity: '3', stock_unit: 'unit', revision: counted.revision },
      result: { id, quantity: '8', stock_unit: 'unit', revision: counted.revision + 1 },
    },
    {
      user: 1,
      body: { quantity: '2', stock_unit: 'unit', revision: counted.revision + 1 },
      result: { id, quantity: '10', stock_unit: 'unit', revision: counted.revision + 2 },
    },
  ];
  for (const { user, body, result } of entries) {
    const response = await addStock(id, body, key, user);
    assert.equal(response.status, 200, JSON.stringify(response));
    assert.deepEqual(response.data, result);
    const current = await product(id);
    assert.equal(current.quantity, result.quantity);
    assert.equal(current.revision, result.revision);
    assert.equal(current.last_manual_count_at, counted.last_manual_count_at);
  }

  // Each replay returns its own historical balance without changing the shared row.
  const finalStock = await product(id);
  for (const { user, body, result } of entries) {
    const replay = await addStock(id, body, key, user);
    assert.equal(replay.status, 200, JSON.stringify(replay));
    assert.deepEqual(replay.data, result);
    assert.deepEqual(await product(id), finalStock);
  }
  assert.equal(
    f.sql("SELECT count(DISTINCT actor) FROM shopping_private.inventory_additions WHERE request_key='" + key + "'"),
    '2',
  );
});

test('stock change and replay record roll back together and an identical retry can succeed', async () => {
  const id = '300011', key = randomUUID();
  f.sql("INSERT INTO shopping_catalog_items(id,name,category_id,default_unit) VALUES(300011,'Stock rollback',40002,'unit')");
  await count(id, '5');
  const before = await product(id);
  const submit = () => addStock(id, { quantity: '3', stock_unit: 'unit', revision: before.revision }, key);
  f.sql(`CREATE FUNCTION fail_inventory_addition() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'injected-after-stock-update'; END $$;
    CREATE TRIGGER fail_addition BEFORE INSERT ON shopping_private.inventory_additions
    FOR EACH ROW EXECUTE FUNCTION fail_inventory_addition();`);
  try {
    assert.equal((await submit()).status, 503);
    assert.deepEqual(await product(id), before);
    assert.equal(f.sql("SELECT count(*) FROM shopping_private.inventory_additions WHERE request_key='" + key + "'"), '0');
  } finally {
    f.sql('DROP TRIGGER fail_addition ON shopping_private.inventory_additions; DROP FUNCTION fail_inventory_addition()');
  }
  assert.equal((await submit()).data.quantity, '8');
  assert.equal((await product(id)).last_manual_count_at, before.last_manual_count_at);
});

test('an addition leaves the count cutoff intact for later receipt reconciliation', async () => {
  const id = '300001';
  await count(id, '5');
  const counted = await product(id);
  const list = await createList('Stock addition and receipt');
  await append(list, id, 2, true);
  assert.equal((await checkout(list)).status, 200);
  const path = '/inventory/purchases/' + list;
  const day = (await ok('GET', path)).purchase_date;
  const checkoutStock = await product(id);
  const body = { quantity: '3', stock_unit: 'unit', revision: checkoutStock.revision };
  const key = randomUUID();
  const added = await addStock(id, body, key);
  assert.equal(added.data.quantity, '10');
  assert.equal((await product(id)).last_manual_count_at, counted.last_manual_count_at);
  assert.equal((await late(list, '4', randomUUID(), day)).status, 204);
  const reconciled = await product(id);
  assert.equal(reconciled.quantity, '12');
  assert.equal(reconciled.last_manual_count_at, counted.last_manual_count_at);
  assert.deepEqual((await addStock(id, body, key)).data, added.data);
  assert.deepEqual(await product(id), reconciled);
});

test('addition RPC rejects stale snapshots and independently checks the current stock revision and unit', async () => {
  const id = '300012';
  f.sql("INSERT INTO shopping_catalog_items(id,name,category_id,default_unit) VALUES(300012,'Stock race',40002,'unit')");
  await count(id, '5');
  const actorKey = { p_actor: f.users[0].id, p_key: randomUUID() };
  const read = async () => {
    const { data, error } = await f.client.rpc('shopping_inventory_addition_state', actorKey);
    assert.ifError(error);
    return data;
  };
  const snapshot = await read();
  const before = await product(id);
  const intent = { product_id: id, quantity: '3', stock_unit: 'unit', revision: before.revision };
  const write = (state, fields = {}) => f.client.rpc('shopping_inventory_add', {
    ...actorKey, p_intent: { ...intent, ...fields }, p_token: state.token,
  });
  // A different count changes the snapshot but leaves this product's revision alone.
  await count('300001', '2');
  assert.equal((await write(snapshot)).error.message, 'shopping_revision_stale');
  const current = await read();
  for (const change of [{ revision: before.revision - 1 }, { stock_unit: 'kg' }]) {
    assert.equal((await write(current, change)).error.message, 'shopping_revision_stale');
  }
  assert.deepEqual(await product(id), before);
  const saved = await write(current);
  assert.ifError(saved.error);
  assert.equal(saved.data.quantity, '8');
  // Recheck under the lock even when a second writer has already read the old snapshot.
  assert.deepEqual((await write(current)).data, saved.data);
  assert.equal((await write(current, { quantity: '4' })).error.message, 'shopping_key_conflict');
  assert.equal((await product(id)).quantity, '8');
});

test('one-unit adjustments serialize, reject underflow, replay and preserve the count cutoff', async () => {
  const id = '300014', path = '/inventory/products/' + id + '/adjustments';
  const type = (await ok('GET', '/list-types')).find(t => String(t.id) === '1');
  if (!type.manage_inventory) {
    await ok('PUT', '/inventory/list-types/1', { enabled: true, revision: String(type.revision) });
  }
  f.sql("INSERT INTO shopping_catalog_items(id,name,category_id,default_unit) VALUES(300014,'Stock step',40002,'kg')");
  const adjust = (row, delta, key) => http('POST', path, {
    delta, stock_unit: row.stock_unit, revision: row.revision,
  }, { headers: { 'Idempotency-Key': key } });
  assert.equal((await adjust(await product(id), 1, randomUUID())).data.code, 'inventory_count_required');
  await count(id, '1');
  const counted = await product(id);
  assert.ok(counted.last_manual_count_at);
  const key = randomUUID();
  const replies = await Promise.all([adjust(counted, -1, key), adjust(counted, -1, key)]);
  for (const reply of replies) {
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.data, { id, stock_unit: 'kg', quantity: '0', revision: counted.revision + 1 });
  }
  const empty = await product(id);
  assert.deepEqual(empty, { ...counted, ...replies[0].data });
  assert.equal((await adjust(empty, -1, randomUUID())).data.code, 'inventory_quantity_range');
  assert.equal((await adjust(counted, 1, key)).data.code, 'shopping_key_conflict');
  assert.equal((await adjust(counted, 1, randomUUID())).data.code, 'shopping_revision_stale');
  assert.deepEqual(await product(id), empty);

  const plusKey = randomUUID();
  const plus = await adjust(empty, 1, plusKey);
  assert.equal(plus.status, 200);
  assert.deepEqual(plus.data, { id, stock_unit: 'kg', quantity: '1', revision: counted.revision + 2 });
  const restored = await product(id);
  assert.deepEqual(restored, { ...counted, ...plus.data });
  assert.deepEqual((await adjust(counted, -1, key)).data, replies[0].data);
  assert.deepEqual((await adjust(empty, 1, plusKey)).data, plus.data);
  assert.deepEqual(await product(id), restored);

  await count(id, '0.999');
  const fractional = await product(id);
  assert.equal((await adjust(fractional, -1, randomUUID())).data.code, 'inventory_quantity_range');
  // The RPC must also reject invalid deltas and underflow when called without the HTTP service.
  const actorKey = { p_actor: f.users[0].id, p_key: randomUUID() };
  const snapshot = await f.client.rpc('shopping_inventory_addition_state', actorKey);
  assert.ifError(snapshot.error);
  for (const quantity of ['-1', '-0.1', '-2', '0']) {
    const result = await f.client.rpc('shopping_inventory_add', {
      ...actorKey, p_token: snapshot.data.token,
      p_intent: { product_id: id, stock_unit: 'kg', revision: fractional.revision, quantity },
    });
    assert.equal(result.error?.message, quantity === '-1' ? 'shopping_revision_stale' : 'shopping_invalid_effect');
  }
  assert.equal(f.sql("SELECT count(*) FROM shopping_private.inventory_additions WHERE request_key='" + actorKey.p_key + "'"), '0');
  assert.deepEqual(await product(id), fractional);
});
