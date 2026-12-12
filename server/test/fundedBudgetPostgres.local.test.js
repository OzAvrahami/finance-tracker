// Explicit disposable-PostgreSQL verification for migration 017.
// Run: node --test test/fundedBudgetPostgres.local.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { after, before, test } = require('node:test');

const container = `finance-budget-017-${process.pid}`;
const password = 'finance_test';
const migration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '017_funded_budget_foundation.sql'),
  'utf8',
);
const recurringMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '018_recurring_budget_defaults.sql'),
  'utf8',
);
const carryoverMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '019_budget_category_carryover.sql'),
  'utf8',
);
const overrideMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '020_month_budget_overrides.sql'),
  'utf8',
);
const dispositionMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '021_unused_budget_disposition.sql'),
  'utf8',
);
const reallocationMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '022_budget_reallocation_deficit_resolution.sql'),
  'utf8',
);
const unbudgetedResolutionMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '023_unbudgeted_expense_resolution.sql'),
  'utf8',
);
const consolidationMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '024_budget_schema_consolidation.sql'),
  'utf8',
);
const cleanupMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '025_budget_schema_cleanup.sql'),
  'utf8',
);
const combinedUpdateMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '026_budget_month_recurring_update.sql'),
  'utf8',
);
const futurePropagationMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '027_budget_recurring_future_propagation.sql'),
  'utf8',
);
const unbudgetedAllocationAmountMigration = fs.readFileSync(
  path.join(__dirname, '..', 'migrations', '028_unbudgeted_allocation_amount.sql'),
  'utf8',
);
const unbudgetedAllocationPreflight = fs.readFileSync(
  path.join(__dirname, '..', '..', 'docs', 'operations', 'sql', 'MIGRATION_028_PRODUCTION_PREFLIGHT.sql'),
  'utf8',
);
const unbudgetedAllocationPostflight = fs.readFileSync(
  path.join(__dirname, '..', '..', 'docs', 'operations', 'sql', 'MIGRATION_028_PRODUCTION_POSTFLIGHT.sql'),
  'utf8',
);
const fullSchema = fs.readFileSync(path.join(__dirname, '..', 'full_schema.sql'), 'utf8');

const docker = (args, input, allowFailure = false) => {
  const result = spawnSync('docker', args, { input, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (!allowFailure && result.status !== 0) {
    throw new Error(`docker ${args.join(' ')} failed:\n${result.stdout}\n${result.stderr}`);
  }
  return result;
};

const psql = (database, sql, allowFailure = false) => docker([
  'exec', '-i', container, 'psql', '-U', 'postgres', '-d', database,
  '-v', 'ON_ERROR_STOP=1', '-At',
], sql, allowFailure);

// Match the production guard's database clock and timezone; retain the source /
// current / copy-source relationship without turning valid operations historical.
const fixtureMonths = database => JSON.parse(psql(database, `
  SELECT json_build_object(
    'previousMonth', to_char(month_start - interval '1 month', 'YYYY-MM'),
    'currentMonth', to_char(month_start, 'YYYY-MM'),
    'nextMonth', to_char(month_start + interval '1 month', 'YYYY-MM'))
  FROM (SELECT date_trunc('month', timezone('Asia/Jerusalem', statement_timestamp())) AS month_start) clock;
`).stdout.trim());

const psqlAsync = (database, sql) => new Promise((resolve) => {
  const child = spawn('docker', [
    'exec', '-i', container, 'psql', '-U', 'postgres', '-d', database,
    '-v', 'ON_ERROR_STOP=1', '-At',
  ]);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.on('close', (status) => resolve({ status, stdout, stderr }));
  child.stdin.end(sql);
});

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const waitForGrantedTableLock = async (database, table, mode) => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const granted = psql(database, `SELECT EXISTS (
      SELECT 1 FROM pg_locks
      WHERE database = (SELECT oid FROM pg_database WHERE datname = current_database())
        AND relation = '${table}'::regclass
        AND mode = '${mode}'
        AND granted
    );`).stdout.trim();
    if (granted === 't') return;
    await delay(50);
  }
  assert.fail(`timed out waiting for ${mode} on ${table}`);
};

const createDatabase = (name) => {
  psql('postgres', `CREATE DATABASE ${name};`);
};

const fixture = ({ unique = true, categoryForeignKey = true } = {}) => `
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE public.categories (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'expense',
  icon TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.transactions (
  id SERIAL PRIMARY KEY,
  transaction_date DATE NOT NULL,
  movement_type VARCHAR NOT NULL,
  total_amount NUMERIC NOT NULL,
  category_id BIGINT REFERENCES public.categories(id)
);
CREATE TABLE public.budgets (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  category_id BIGINT${categoryForeignKey ? ' REFERENCES public.categories(id)' : ''},
  month TEXT NOT NULL,
  amount NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  ${unique ? ', UNIQUE(category_id, month)' : ''}
);
INSERT INTO public.categories(id,name,type) VALUES
  (1,'Food','expense'),(2,'Fuel','expense'),(3,'Other','expense');
`;

const expectMigrationFailure = (database, expected) => {
  const result = psql(database, migration, true);
  assert.notEqual(result.status, 0, `migration unexpectedly succeeded for ${database}`);
  assert.match(`${result.stdout}\n${result.stderr}`, expected);
  const rolledBack = psql(database, "SELECT to_regclass('public.budget_months') IS NULL;").stdout.trim();
  assert.equal(rolledBack, 't');
};

const applyRecurringFoundation = (database) => {
  psql(database, migration);
  psql(database, recurringMigration);
};

const applyCarryoverFoundation = (database) => {
  applyRecurringFoundation(database);
  psql(database, carryoverMigration);
};

const applyOverrideFoundation = (database) => {
  applyCarryoverFoundation(database);
  psql(database, overrideMigration);
};

const applyDispositionFoundation = (database) => {
  applyOverrideFoundation(database);
  psql(database, dispositionMigration);
};

const applyReallocationFoundation = (database) => {
  applyDispositionFoundation(database);
  psql(database, reallocationMigration);
};

const applyUnbudgetedResolutionFoundation = (database) => {
  applyReallocationFoundation(database);
  psql(database, unbudgetedResolutionMigration);
};

const applyConsolidatedFoundation = (database) => {
  applyUnbudgetedResolutionFoundation(database);
  psql(database, consolidationMigration);
};

const applyCleanBudgetFoundation = (database) => {
  applyConsolidatedFoundation(database);
  psql(database, cleanupMigration);
};

const applyCombinedUpdateFoundation = (database) => {
  applyCleanBudgetFoundation(database);
  psql(database, combinedUpdateMigration);
  psql(database, futurePropagationMigration);
};

const applyCurrentBudgetFoundation = (database) => {
  applyCombinedUpdateFoundation(database);
  psql(database, unbudgetedAllocationAmountMigration);
};

before(() => {
  docker(['run', '--detach', '--rm', '--name', container, '-e', `POSTGRES_PASSWORD=${password}`, 'postgres:16-alpine']);
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = docker(['exec', container, 'pg_isready', '-U', 'postgres'], undefined, true);
    if (result.status === 0) {
      ready = true;
      break;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  }
  assert.equal(ready, true, 'disposable PostgreSQL did not become ready');
  // public_probe has no explicit grants or memberships, so its effective
  // privileges are exactly those inherited from PostgreSQL PUBLIC. Supabase's
  // service_role bypasses RLS in production; model that property explicitly.
  psql('postgres', 'CREATE ROLE public_probe; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
});

after(() => {
  docker(['stop', container], undefined, true);
});

test('valid legacy rows backfill deterministically and reconcile exactly', () => {
  createDatabase('valid_backfill');
  psql('valid_backfill', `${fixture()}
    INSERT INTO budgets(id,category_id,month,amount,created_at,updated_at) VALUES
      (11,1,'2026-07',1000.00,'2026-07-01','2026-07-01'),
      (12,2,'2026-07',0.00,'2026-07-01','2026-07-01'),
      (13,1,'2026-08',500.00,'2026-08-01','2026-08-01');
  `);
  psql('valid_backfill', migration);
  const result = psql('valid_backfill', `
    SELECT
      (SELECT count(*) FROM budget_months),
      (SELECT count(*) FROM budget_funding_entries WHERE source_kind='legacy_import'),
      (SELECT count(*) FROM budget_lifecycle_events WHERE state='active'),
      (SELECT count(*) FROM budgets WHERE starting_amount=amount AND starting_kind='legacy_import'),
      (SELECT count(*) FROM budget_month_funding_state WHERE available=total_allocated AND unallocated=0),
      (SELECT nextval(pg_get_serial_sequence('budgets','id')));
  `).stdout.trim();
  assert.equal(result, '2|2|3|3|2|14');
  assert.equal(psql('valid_backfill', 'SELECT count(*) FROM transactions;').stdout.trim(), '0');
});

test('full_schema creates the funded foundation cleanly from an empty database', () => {
  createDatabase('full_schema_clean');
  psql('full_schema_clean', fullSchema);
  const objects = psql('full_schema_clean', `
    SELECT
      to_regclass('public.budget_months') IS NOT NULL,
      to_regclass('public.budget_operations') IS NOT NULL,
      to_regclass('public.budget_category_state') IS NOT NULL,
      to_regclass('public.budget_unused_balance_policies') IS NOT NULL,
      to_regclass('public.budget_savings_entries') IS NOT NULL,
      to_regclass('public.budget_operation_items') IS NOT NULL,
      to_regclass('public.budget_category_composition') IS NOT NULL,
      to_regclass('public.budget_funding_actions') IS NULL,
      to_regclass('public.budget_unbudgeted_resolution_events') IS NULL,
      to_regprocedure('public.get_funded_budget_month(text)') IS NOT NULL,
      (to_regprocedure('public.apply_budget_month_disposition(text,uuid,text,text)') IS NULL AND
        to_regprocedure('public.persist_budget_disposition(uuid,jsonb)') IS NOT NULL),
      to_regprocedure('public.apply_budget_deficit_resolution(text,bigint,jsonb,uuid,text,text)') IS NULL,
      to_regprocedure('public.apply_budget_unbudgeted_resolution(text,bigint,numeric,jsonb,uuid,text,text)') IS NULL,
      to_regprocedure('public.get_budget_month_and_recurring_default_preview(text,bigint,numeric)') IS NULL,
      to_regprocedure('public.set_budget_month_and_recurring_default(text,bigint,numeric,uuid,text,text)') IS NULL,
      to_regprocedure('public.persist_budget_override(text,uuid,jsonb)') IS NOT NULL,
      to_regprocedure('public.budget_recurring_change_facts(text,bigint,boolean)') IS NOT NULL,
      to_regprocedure('public.persist_budget_expense_resolution(text,uuid,jsonb)') IS NOT NULL,
      to_regprocedure('public.budget_resolution_facts(text,bigint)') IS NOT NULL,
      to_regprocedure('public.validate_budget_recurring_propagation_item()') IS NOT NULL,
      to_regprocedure('public.remove_funded_budget(bigint,uuid,text)') IS NULL,
      to_regprocedure('public.persist_budget_category_effect(text,uuid,jsonb)') IS NOT NULL,
      to_regprocedure('public.commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb)') IS NOT NULL,
      to_regprocedure('public.persist_budget_recurring_initialization(uuid,jsonb)') IS NOT NULL,
      to_regprocedure('public.initialize_budget_recurring_defaults(text,uuid,text)') IS NULL;
  `).stdout.trim();
  assert.equal(objects, Array(25).fill('t').join('|'));
});

test('preflight rejects invalid month and rolls the transaction back', () => {
  createDatabase('bad_month');
  psql('bad_month', `${fixture()} INSERT INTO budgets(category_id,month,amount) VALUES (1,'2026-13',10);`);
  expectMigrationFailure('bad_month', /invalid legacy budget month rows/i);
});

test('preflight rejects null categories and duplicate logical rows', () => {
  createDatabase('bad_shape_rows');
  psql('bad_shape_rows', `${fixture({ unique: false })}
    INSERT INTO budgets(category_id,month,amount) VALUES
      (1,'2026-07',10),(1,'2026-07',20),(NULL,'2026-08',5);
  `);
  expectMigrationFailure('bad_shape_rows', /null legacy budget categories/i);

  createDatabase('duplicate_rows');
  psql('duplicate_rows', `${fixture({ unique: false })}
    INSERT INTO budgets(category_id,month,amount) VALUES (1,'2026-07',10),(1,'2026-07',20);
  `);
  expectMigrationFailure('duplicate_rows', /duplicate logical budget rows/i);
});

test('preflight rejects negative, over-precision, and missing-category rows', () => {
  createDatabase('bad_amount');
  psql('bad_amount', `${fixture()} INSERT INTO budgets(category_id,month,amount) VALUES (1,'2026-07',-1);`);
  expectMigrationFailure('bad_amount', /invalid legacy budget amounts/i);

  createDatabase('bad_precision');
  psql('bad_precision', `${fixture()} INSERT INTO budgets(category_id,month,amount) VALUES (1,'2026-07',1.001);`);
  expectMigrationFailure('bad_precision', /invalid legacy budget amounts/i);

  createDatabase('missing_category');
  psql('missing_category', `${fixture({ categoryForeignKey: false })}
    INSERT INTO budgets(category_id,month,amount) VALUES (999,'2026-07',10);
  `);
  expectMigrationFailure('missing_category', /reference missing categories/i);
});

test('preflight rejects legacy non-finite amounts accepted by PostgreSQL NUMERIC', () => {
  for (const [database, value] of [
    ['legacy_nan', 'NaN'],
    ['legacy_infinity', 'Infinity'],
    ['legacy_negative_infinity', '-Infinity'],
  ]) {
    createDatabase(database);
    psql(database, `${fixture()} INSERT INTO budgets(category_id,month,amount) VALUES (1,'2026-07','${value}'::numeric);`);
    expectMigrationFailure(database, /invalid legacy budget amounts/i);
  }
});

test('sequence restart and all schema work roll back after a later migration failure', () => {
  createDatabase('sequence_rollback');
  psql('sequence_rollback', `${fixture()}
    INSERT INTO budgets(id,category_id,month,amount) VALUES (50,1,'2026-07',100);
    ALTER SEQUENCE public.budgets_id_seq RESTART WITH 77;
    CREATE TABLE public.budget_category_state(marker integer);
  `);
  const beforeState = psql('sequence_rollback', 'SELECT last_value,is_called FROM public.budgets_id_seq;').stdout.trim();
  assert.equal(beforeState, '77|f');

  const result = psql('sequence_rollback', migration, true);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /budget_category_state.*already exists/i);
  assert.equal(psql('sequence_rollback', 'SELECT last_value,is_called FROM public.budgets_id_seq;').stdout.trim(), beforeState);
  assert.equal(psql('sequence_rollback', "SELECT to_regclass('public.budget_months') IS NULL;").stdout.trim(), 't');
  assert.equal(psql('sequence_rollback', "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='budgets' AND column_name='starting_amount';").stdout.trim(), '0');
});

test('RPCs enforce funding, explicit zero, idempotency, removal, and reactivation', () => {
  createDatabase('rpc_domain');
  psql('rpc_domain', fixture());
  psql('rpc_domain', migration);
  psql('rpc_domain', `
    SELECT add_manual_budget_funding('2026-09',1000,'Confirmed opening cash','11111111-1111-4111-8111-111111111111');
    SELECT add_manual_budget_funding('2026-09',1000,'Confirmed opening cash','11111111-1111-4111-8111-111111111111');
    SELECT establish_funded_budget('2026-09',2,0,'manual','22222222-2222-4222-8222-222222222222');
    SELECT establish_funded_budget('2026-09',1,600,'manual','33333333-3333-4333-8333-333333333333');
    SELECT set_funded_budget_amount(
      (SELECT budget_id FROM budget_category_state WHERE month='2026-09' AND category_id=1),
      700,'44444444-4444-4444-8444-444444444444'
    );
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
      VALUES ('2026-09-10','expense',250,1),('2026-09-11','expense',50,3),('2026-09-12','expense',50,2);
    SELECT remove_funded_budget(
      (SELECT budget_id FROM budget_category_state WHERE month='2026-09' AND category_id=1),
      '55555555-5555-4555-8555-555555555555'
    );
    SELECT remove_funded_budget(
      (SELECT budget_id FROM budget_category_state WHERE month='2026-09' AND category_id=2),
      '66666666-6666-4666-8666-666666666666'
    );
    SELECT reactivate_funded_budget(
      (SELECT budget_id FROM budget_category_state WHERE month='2026-09' AND category_id=1),
      100,'77777777-7777-4777-8777-777777777777'
    );
  `);
  const state = JSON.parse(psql('rpc_domain', "SELECT get_funded_budget_month('2026-09');").stdout.trim());
  assert.equal(state.funding.available, '1000.00');
  assert.equal(state.funding.total_allocated, '350.00');
  assert.equal(state.funding.unallocated, '650.00');
  assert.equal(state.actuals.total, '350.00');
  assert.equal(state.actuals.budgeted, '250.00');
  assert.equal(state.actuals.unbudgeted, '100.00');
  assert.equal(state.history.filter((operation) => operation.operation_type === 'manual_funding').length, 1);
  const food = state.categories.find((category) => category.category_id === 1);
  const fuel = state.categories.find((category) => category.category_id === 2);
  assert.equal(food.starting_amount, '600.00');
  assert.equal(food.adjustment_total, '-250.00');
  assert.equal(food.final_funded, '350.00');
  assert.equal(food.lifecycle_state, 'active');
  assert.equal(fuel.final_funded, '0.00');
  assert.equal(fuel.lifecycle_state, 'inactive');
  assert.equal(fuel.actual_spent, '50.00');
  const fuelRemoval = state.history.flatMap((operation) => operation.lifecycle_events)
    .find((event) => event.budget_id === fuel.budget_id && event.state === 'inactive');
  assert.equal(fuelRemoval.actual_spent_snapshot, '50.00');
});

test('RPC failures are atomic and append-only protections reject rewrites', () => {
  const insufficient = psql('rpc_domain', `
    SELECT establish_funded_budget('2026-09',3,700,'manual','88888888-8888-4888-8888-888888888888');
  `, true);
  assert.notEqual(insufficient.status, 0);
  assert.match(insufficient.stderr, /Insufficient unallocated funds/i);
  assert.equal(psql('rpc_domain', "SELECT count(*) FROM budgets b JOIN budget_months bm ON bm.id=b.budget_month_id WHERE bm.month_start='2026-09-01' AND b.category_id=3;").stdout.trim(), '0');

  const nonFinite = psql('rpc_domain', "SELECT add_manual_budget_funding('2026-09','NaN'::numeric,'Invalid','12121212-1212-4212-8212-121212121212');", true);
  assert.notEqual(nonFinite.status, 0);
  assert.match(nonFinite.stderr, /positive two-decimal value/i);

  const budgetId = psql('rpc_domain', "SELECT budget_id FROM budget_category_state WHERE month='2026-09' AND category_id=1;").stdout.trim();
  const spentRelease = psql('rpc_domain', `SELECT set_funded_budget_amount(${budgetId},200,'99999999-9999-4999-8999-999999999999');`, true);
  assert.notEqual(spentRelease.status, 0);
  assert.match(spentRelease.stderr, /Cannot release spent funding/i);

  for (const sql of [
    `UPDATE budgets SET starting_amount=999 WHERE id=${budgetId};`,
    'UPDATE budget_operations SET reason=\'rewrite\' WHERE id=(SELECT min(id) FROM budget_operations);',
    'DELETE FROM budget_movements;',
    'DELETE FROM budgets WHERE id=' + budgetId + ';',
  ]) {
    const result = psql('rpc_domain', sql, true);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /immutable|append-only/i);
  }
});

test('funded tables reject non-finite money and non-finite actuals abort removal atomically', () => {
  createDatabase('finite_money');
  psql('finite_money', fixture());
  psql('finite_money', migration);
  psql('finite_money', `
    SELECT add_manual_budget_funding('2027-01',1000,'Finite funds','20202020-2020-4020-8020-202020202020');
    SELECT establish_funded_budget('2027-01',1,500,'manual','21212121-2121-4121-8121-212121212121');
  `);
  const budgetId = psql('finite_money', "SELECT budget_id FROM budget_category_state WHERE month='2027-01' AND category_id=1;").stdout.trim();
  const monthId = psql('finite_money', "SELECT id FROM budget_months WHERE month_start='2027-01-01';").stdout.trim();
  psql('finite_money', `
    INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date)
    VALUES
      (${monthId},'29292929-2929-4929-8929-292929292920','finite-funding','manual_funding','2027-01-01'),
      (${monthId},'29292929-2929-4929-8929-292929292921','finite-movement','adjustment','2027-01-01'),
      (${monthId},'29292929-2929-4929-8929-292929292922','finite-lifecycle','removal','2027-01-01'),
      (${monthId},'29292929-2929-4929-8929-292929292923','finite-budget','establish_budget','2027-01-01');
  `);

  for (const sql of [
    `INSERT INTO budget_funding_entries(operation_id,amount_delta,source_kind,source_label) VALUES ((SELECT id FROM budget_operations WHERE request_fingerprint='finite-funding'),'NaN','manual_available_funds','bad');`,
    `INSERT INTO budget_movements(operation_id,destination_budget_id,amount) VALUES ((SELECT id FROM budget_operations WHERE request_fingerprint='finite-movement'),${budgetId},'NaN');`,
    `INSERT INTO budget_lifecycle_events(operation_id,budget_id,state,actual_spent_snapshot) VALUES ((SELECT id FROM budget_operations WHERE request_fingerprint='finite-lifecycle'),${budgetId},'inactive','NaN');`,
    `INSERT INTO budgets(category_id,month,amount,budget_month_id,starting_amount,starting_kind,created_by_operation_id)
      VALUES (2,'2027-01','NaN',${monthId},'NaN','manual',(SELECT id FROM budget_operations WHERE request_fingerprint='finite-budget'));`,
  ]) {
    const result = psql('finite_money', sql, true);
    assert.notEqual(result.status, 0);
  }

  for (const value of ['Infinity', '-Infinity']) {
    const result = psql('finite_money', `SELECT add_manual_budget_funding('2027-01','${value}'::numeric,'bad','${value === 'Infinity' ? '22222222-2222-4222-8222-222222222220' : '22222222-2222-4222-8222-222222222221'}');`, true);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /positive two-decimal value/i);
  }

  const countsBefore = psql('finite_money', `SELECT
    (SELECT count(*) FROM budget_operations WHERE budget_month_id=${monthId}),
    (SELECT count(*) FROM budget_movements),
    (SELECT count(*) FROM budget_lifecycle_events);`).stdout.trim();
  psql('finite_money', "INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES ('2027-01-10','expense','NaN',1);");
  const removal = psql('finite_money', `SELECT remove_funded_budget(${budgetId},'23232323-2323-4323-8323-232323232323');`, true);
  assert.notEqual(removal.status, 0);
  assert.match(removal.stderr, /non-finite amount/i);
  const countsAfter = psql('finite_money', `SELECT
    (SELECT count(*) FROM budget_operations WHERE budget_month_id=${monthId}),
    (SELECT count(*) FROM budget_movements),
    (SELECT count(*) FROM budget_lifecycle_events);`).stdout.trim();
  assert.equal(countsAfter, countsBefore);
  assert.equal(psql('finite_money', `SELECT lifecycle_state FROM budget_category_state WHERE budget_id=${budgetId};`).stdout.trim(), 'active');
});

test('no-op adjustment reserves its request key and retry cannot mutate intervening state', () => {
  createDatabase('noop_idempotency');
  psql('noop_idempotency', fixture());
  psql('noop_idempotency', migration);
  psql('noop_idempotency', `
    SELECT add_manual_budget_funding('2027-02',1500,'No-op funds','24242424-2424-4424-8424-242424242424');
    SELECT establish_funded_budget('2027-02',1,1000,'manual','25252525-2525-4525-8525-252525252525');
  `);
  const budgetId = psql('noop_idempotency', "SELECT budget_id FROM budget_category_state WHERE month='2027-02' AND category_id=1;").stdout.trim();
  psql('noop_idempotency', `SELECT set_funded_budget_amount(${budgetId},1000,'26262626-2626-4626-8626-262626262626');`);
  assert.equal(psql('noop_idempotency', "SELECT count(*) FROM budget_operations WHERE request_key='26262626-2626-4626-8626-262626262626';").stdout.trim(), '1');
  assert.equal(psql('noop_idempotency', "SELECT count(*) FROM budget_movements m JOIN budget_operations o ON o.id=m.operation_id WHERE o.request_key='26262626-2626-4626-8626-262626262626';").stdout.trim(), '0');

  psql('noop_idempotency', `SELECT set_funded_budget_amount(${budgetId},1200,'27272727-2727-4727-8727-272727272727');`);
  psql('noop_idempotency', `SELECT set_funded_budget_amount(${budgetId},1000,'26262626-2626-4626-8626-262626262626');`);
  assert.equal(psql('noop_idempotency', `SELECT final_funded FROM budget_category_state WHERE budget_id=${budgetId};`).stdout.trim(), '1200.00');

  const mismatch = psql('noop_idempotency', `SELECT set_funded_budget_amount(${budgetId},900,'26262626-2626-4626-8626-262626262626');`, true);
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.stderr, /different budget operation/i);
  assert.equal(psql('noop_idempotency', `SELECT final_funded FROM budget_category_state WHERE budget_id=${budgetId};`).stdout.trim(), '1200.00');
});

test('runtime RPCs reject out-of-range and over-precision monetary inputs', () => {
  createDatabase('money_shape');
  psql('money_shape', fixture());
  psql('money_shape', migration);
  for (const [value, pattern] of [
    ['1.001', /two-decimal/i],
    ['10000000000000000.00', /two-decimal/i],
  ]) {
    const result = psql('money_shape', `SELECT add_manual_budget_funding('2027-03','${value}'::numeric,'shape','28282828-2828-4828-8828-${value === '1.001' ? '282828282820' : '282828282821'}');`, true);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, pattern);
  }
  assert.equal(psql('money_shape', 'SELECT count(*) FROM budget_operations;').stdout.trim(), '0');
});

test('canonical read preserves exact decimal strings above JavaScript safe integer range', () => {
  createDatabase('exact_transport');
  psql('exact_transport', fixture());
  psql('exact_transport', migration);
  psql('exact_transport', `
    SELECT add_manual_budget_funding('2027-03',9007199254740993.01,'Large exact funds','47474747-4747-4747-8747-474747474740');
    SELECT add_manual_budget_funding('2027-03',0.30,'Decimal funds','47474747-4747-4747-8747-474747474741');
    SELECT establish_funded_budget('2027-03',1,9007199254740993.01,'manual','47474747-4747-4747-8747-474747474742');
    SELECT establish_funded_budget('2027-03',2,0.30,'manual','47474747-4747-4747-8747-474747474743');
  `);
  const state = JSON.parse(psql('exact_transport', "SELECT get_funded_budget_month('2027-03');").stdout.trim());
  assert.equal(state.funding.available, '9007199254740993.31');
  assert.equal(state.funding.total_allocated, '9007199254740993.31');
  assert.equal(state.funding.unallocated, '0.00');
  assert.equal(state.categories.find((category) => category.category_id === 1).final_funded, '9007199254740993.01');
  assert.equal(state.categories.find((category) => category.category_id === 2).final_funded, '0.30');
  assert.equal(psql('exact_transport', "SELECT string_agg(final_funded_text,',' ORDER BY category_id) FROM budget_category_state WHERE month='2027-03';").stdout.trim(), '9007199254740993.01,0.30');
});

test('concurrent allocations serialize on the month and cannot oversubscribe funding', async () => {
  createDatabase('concurrent_allocations');
  psql('concurrent_allocations', fixture());
  psql('concurrent_allocations', migration);
  psql('concurrent_allocations', "SELECT add_manual_budget_funding('2026-12',1000,'Concurrent test funds','13131313-1313-4313-8313-131313131313');");
  const attempts = await Promise.all([
    psqlAsync('concurrent_allocations', "SELECT establish_funded_budget('2026-12',1,700,'manual','14141414-1414-4414-8414-141414141414');"),
    psqlAsync('concurrent_allocations', "SELECT establish_funded_budget('2026-12',2,700,'manual','15151515-1515-4515-8515-151515151515');"),
  ]);
  assert.equal(attempts.filter((attempt) => attempt.status === 0).length, 1);
  assert.equal(attempts.filter((attempt) => /Insufficient unallocated funds/i.test(attempt.stderr)).length, 1);
  const totals = psql('concurrent_allocations', "SELECT total_allocated,unallocated FROM budget_month_funding_state WHERE month='2026-12';").stdout.trim();
  assert.equal(totals, '700.00|300.00');
});

test('all funded history tables reject real UPDATE and DELETE operations', () => {
  createDatabase('immutable_history');
  psql('immutable_history', fixture());
  psql('immutable_history', migration);
  psql('immutable_history', `
    SELECT add_manual_budget_funding('2027-04',1000,'Immutable funds','30303030-3030-4030-8030-303030303030');
    SELECT establish_funded_budget('2027-04',1,500,'manual','31313131-3131-4131-8131-313131313131');
    SELECT set_funded_budget_amount(
      (SELECT budget_id FROM budget_category_state WHERE month='2027-04' AND category_id=1),
      600,'32323232-3232-4232-8232-323232323232'
    );
  `);
  const mutations = [
    "UPDATE budget_months SET currency_code='ILS' WHERE month_start='2027-04-01'",
    "DELETE FROM budget_months WHERE month_start='2027-04-01'",
    'UPDATE budgets SET starting_amount=starting_amount WHERE id=(SELECT min(id) FROM budgets)',
    'DELETE FROM budgets WHERE id=(SELECT min(id) FROM budgets)',
    "UPDATE budget_operations SET reason='rewrite' WHERE id=(SELECT min(id) FROM budget_operations)",
    'DELETE FROM budget_operations WHERE id=(SELECT min(id) FROM budget_operations)',
    'UPDATE budget_funding_entries SET amount_delta=amount_delta WHERE id=(SELECT min(id) FROM budget_funding_entries)',
    'DELETE FROM budget_funding_entries WHERE id=(SELECT min(id) FROM budget_funding_entries)',
    'UPDATE budget_movements SET amount=amount WHERE id=(SELECT min(id) FROM budget_movements)',
    'DELETE FROM budget_movements WHERE id=(SELECT min(id) FROM budget_movements)',
    'UPDATE budget_lifecycle_events SET state=state WHERE id=(SELECT min(id) FROM budget_lifecycle_events)',
    'DELETE FROM budget_lifecycle_events WHERE id=(SELECT min(id) FROM budget_lifecycle_events)',
  ];
  for (const sql of mutations) {
    const result = psql('immutable_history', `${sql};`, true);
    assert.notEqual(result.status, 0, `${sql} unexpectedly succeeded`);
    assert.match(result.stderr, /immutable|append-only/i);
  }
});

test('lifecycle rules distinguish active zero from inactive and reject repeated states', () => {
  createDatabase('lifecycle_rules');
  psql('lifecycle_rules', fixture());
  psql('lifecycle_rules', migration);
  psql('lifecycle_rules', `
    SELECT add_manual_budget_funding('2027-05',1000,'Lifecycle funds','33333333-3333-4333-8333-333333333330');
    SELECT establish_funded_budget('2027-05',1,0,'manual','33333333-3333-4333-8333-333333333331');
    SELECT establish_funded_budget('2027-05',2,500,'manual','33333333-3333-4333-8333-333333333332');
    SELECT remove_funded_budget(
      (SELECT budget_id FROM budget_category_state WHERE month='2027-05' AND category_id=2),
      '33333333-3333-4333-8333-333333333333'
    );
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
      VALUES ('2027-05-10','expense',200,1),('2027-05-11','expense',200,2);
  `);
  const state = JSON.parse(psql('lifecycle_rules', "SELECT get_funded_budget_month('2027-05');").stdout.trim());
  const activeZero = state.categories.find((category) => category.category_id === 1);
  const inactive = state.categories.find((category) => category.category_id === 2);
  assert.equal(activeZero.is_active_zero, true);
  assert.equal(activeZero.is_unbudgeted, false);
  assert.equal(activeZero.deficit, '200.00');
  assert.equal(inactive.lifecycle_state, 'inactive');
  assert.equal(inactive.is_unbudgeted, true);
  assert.equal(state.actuals.budgeted, '200.00');
  assert.equal(state.actuals.unbudgeted, '200.00');

  const activeId = activeZero.budget_id;
  const inactiveId = inactive.budget_id;
  const monthId = psql('lifecycle_rules', "SELECT id FROM budget_months WHERE month_start='2027-05-01';").stdout.trim();
  psql('lifecycle_rules', `
    INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date)
    VALUES
      (${monthId},'34343434-3434-4434-8434-343434343430','repeat-active','reactivation','2027-05-01'),
      (${monthId},'34343434-3434-4434-8434-343434343431','repeat-inactive','removal','2027-05-01');
  `);
  for (const sql of [
    `INSERT INTO budget_lifecycle_events(operation_id,budget_id,state) VALUES ((SELECT id FROM budget_operations WHERE request_fingerprint='repeat-active'),${activeId},'active');`,
    `INSERT INTO budget_lifecycle_events(operation_id,budget_id,state,actual_spent_snapshot) VALUES ((SELECT id FROM budget_operations WHERE request_fingerprint='repeat-inactive'),${inactiveId},'inactive',200);`,
    `SELECT remove_funded_budget(${inactiveId},'35353535-3535-4535-8535-353535353530');`,
    `SELECT reactivate_funded_budget(${activeId},0,'35353535-3535-4535-8535-353535353531');`,
  ]) {
    const result = psql('lifecycle_rules', sql, true);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /invalid|not active|not inactive/i);
  }
});

test('movement constraints and category-to-category accounting reconcile exactly', () => {
  createDatabase('movement_rules');
  psql('movement_rules', fixture());
  psql('movement_rules', migration);
  psql('movement_rules', `
    SELECT add_manual_budget_funding('2027-06',3000,'Movement funds','36363636-3636-4636-8636-363636363630');
    SELECT establish_funded_budget('2027-06',1,1000,'manual','36363636-3636-4636-8636-363636363631');
    SELECT establish_funded_budget('2027-06',2,1000,'manual','36363636-3636-4636-8636-363636363632');
    SELECT add_manual_budget_funding('2027-07',500,'Other month','36363636-3636-4636-8636-363636363633');
    SELECT establish_funded_budget('2027-07',3,500,'manual','36363636-3636-4636-8636-363636363634');
  `);
  const monthId = psql('movement_rules', "SELECT id FROM budget_months WHERE month_start='2027-06-01';").stdout.trim();
  const sourceId = psql('movement_rules', "SELECT budget_id FROM budget_category_state WHERE month='2027-06' AND category_id=1;").stdout.trim();
  const destinationId = psql('movement_rules', "SELECT budget_id FROM budget_category_state WHERE month='2027-06' AND category_id=2;").stdout.trim();
  const otherMonthId = psql('movement_rules', "SELECT budget_id FROM budget_category_state WHERE month='2027-07' AND category_id=3;").stdout.trim();
  psql('movement_rules', `
    INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date)
    VALUES
      (${monthId},'37373737-3737-4737-8737-373737373730','category-transfer','adjustment','2027-06-01'),
      (${monthId},'37373737-3737-4737-8737-373737373731','empty-endpoints','adjustment','2027-06-01'),
      (${monthId},'37373737-3737-4737-8737-373737373732','same-endpoints','adjustment','2027-06-01'),
      (${monthId},'37373737-3737-4737-8737-373737373733','cross-month','adjustment','2027-06-01');
    INSERT INTO budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
    VALUES ((SELECT id FROM budget_operations WHERE request_fingerprint='category-transfer'),${sourceId},${destinationId},300);
    SELECT budget_assert_reconciled(${monthId});
  `);
  assert.equal(psql('movement_rules', `SELECT string_agg(category_id || ':' || final_funded,',' ORDER BY category_id) FROM budget_category_state WHERE budget_month_id=${monthId};`).stdout.trim(), '1:700.00,2:1300.00');
  assert.equal(psql('movement_rules', `SELECT total_allocated,unallocated FROM budget_month_funding_state WHERE budget_month_id=${monthId};`).stdout.trim(), '2000.00|1000.00');

  for (const [fingerprint, source, destination, pattern] of [
    ['empty-endpoints', 'NULL', 'NULL', /endpoints/i],
    ['same-endpoints', sourceId, sourceId, /endpoints/i],
    ['cross-month', sourceId, otherMonthId, /outside the operation month/i],
  ]) {
    const result = psql('movement_rules', `INSERT INTO budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
      VALUES ((SELECT id FROM budget_operations WHERE request_fingerprint='${fingerprint}'),${source},${destination},10);`, true);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, pattern);
  }
});

test('adjustment reversal is compensating and unsafe reversal is atomic', () => {
  createDatabase('adjustment_reversal');
  psql('adjustment_reversal', fixture());
  psql('adjustment_reversal', migration);
  psql('adjustment_reversal', `
    SELECT add_manual_budget_funding('2027-08',2000,'Reversal funds','38383838-3838-4838-8838-383838383830');
    SELECT establish_funded_budget('2027-08',1,1000,'manual','38383838-3838-4838-8838-383838383831');
  `);
  const budgetId = psql('adjustment_reversal', "SELECT budget_id FROM budget_category_state WHERE month='2027-08' AND category_id=1;").stdout.trim();
  psql('adjustment_reversal', `
    SELECT set_funded_budget_amount(${budgetId},1200,'38383838-3838-4838-8838-383838383832');
    SELECT reverse_funded_budget_operation(
      (SELECT id FROM budget_operations WHERE request_key='38383838-3838-4838-8838-383838383832'),
      '38383838-3838-4838-8838-383838383833'
    );
  `);
  assert.equal(psql('adjustment_reversal', `SELECT final_funded FROM budget_category_state WHERE budget_id=${budgetId};`).stdout.trim(), '1000.00');
  psql('adjustment_reversal', `
    SELECT set_funded_budget_amount(${budgetId},1200,'38383838-3838-4838-8838-383838383834');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
      VALUES ('2027-08-10','expense',1150,1);
  `);
  const reversalsBefore = psql('adjustment_reversal', "SELECT count(*) FROM budget_operations WHERE operation_type='reversal';").stdout.trim();
  const unsafe = psql('adjustment_reversal', `SELECT reverse_funded_budget_operation(
    (SELECT id FROM budget_operations WHERE request_key='38383838-3838-4838-8838-383838383834'),
    '38383838-3838-4838-8838-383838383835'
  );`, true);
  assert.notEqual(unsafe.status, 0);
  assert.match(unsafe.stderr, /release spent funding/i);
  assert.equal(psql('adjustment_reversal', "SELECT count(*) FROM budget_operations WHERE operation_type='reversal';").stdout.trim(), reversalsBefore);
  assert.equal(psql('adjustment_reversal', `SELECT final_funded FROM budget_category_state WHERE budget_id=${budgetId};`).stdout.trim(), '1200.00');
});

test('effective ACL matrix restricts tables, views, bounded RPCs, and internal helpers', () => {
  createDatabase('budget_acl');
  psql('budget_acl', fixture());
  psql('budget_acl', migration);
  const roles = ['public_probe', 'anon', 'authenticated', 'service_role'];
  const protectedTables = [
    'budget_months', 'budgets', 'budget_operations', 'budget_funding_entries',
    'budget_movements', 'budget_lifecycle_events',
  ];
  const readSurfaces = [
    ...protectedTables,
    'budget_category_state', 'budget_month_funding_state', 'budget_month_category_actuals',
  ];
  const boundedFunctions = [
    'get_funded_budget_month(text)',
    'add_manual_budget_funding(text,numeric,text,uuid,text)',
    'establish_funded_budget(text,bigint,numeric,text,uuid,text)',
    'set_funded_budget_amount(bigint,numeric,uuid,text)',
    'remove_funded_budget(bigint,uuid,text)',
    'reactivate_funded_budget(bigint,numeric,uuid,text)',
    'reverse_funded_budget_operation(bigint,uuid,text)',
    'copy_funded_budget_month(text,text,uuid,text)',
  ];
  const internalFunctions = [
    'prevent_budget_history_mutation()',
    'validate_budget_snapshot_insert()',
    'validate_budget_operation_insert()',
    'validate_budget_movement_insert()',
    'validate_budget_lifecycle_insert()',
    'budget_month_start_from_key(text)',
    'budget_assert_reconciled(bigint)',
  ];
  const sqlArray = (values) => `ARRAY[${values.map((value) => `'${value}'`).join(',')}]::text[]`;

  const mutationRows = psql('budget_acl', `
    SELECT role_name, table_name,
      has_table_privilege(role_name, format('public.%I', table_name), 'INSERT'),
      has_table_privilege(role_name, format('public.%I', table_name), 'UPDATE'),
      has_table_privilege(role_name, format('public.%I', table_name), 'DELETE')
    FROM unnest(${sqlArray(roles)}) AS role_name
    CROSS JOIN unnest(${sqlArray(protectedTables)}) AS table_name
    ORDER BY role_name, table_name;
  `).stdout.trim().split('\n');
  assert.equal(mutationRows.length, roles.length * protectedTables.length);
  for (const row of mutationRows) {
    const [role, table, insert, update, remove] = row.split('|');
    assert.deepEqual([insert, update, remove], ['f', 'f', 'f'], `${role} can mutate ${table}`);
  }

  // Supplement the effective privilege matrix with representative operations
  // executed under each actual role, including the PUBLIC-only probe.
  for (const [role, statement] of [
    ['public_probe', "INSERT INTO budget_months(month_start) VALUES ('2027-09-01')"],
    ['anon', 'UPDATE budgets SET amount = amount'],
    ['authenticated', 'DELETE FROM budget_operations'],
    ['service_role', 'INSERT INTO budget_movements DEFAULT VALUES'],
  ]) {
    const result = psql('budget_acl', `SET ROLE ${role}; ${statement};`, true);
    assert.notEqual(result.status, 0, `${role} unexpectedly performed a direct mutation`);
    assert.match(result.stderr, /permission denied/i);
  }

  const readRows = psql('budget_acl', `
    SELECT role_name, surface,
      has_table_privilege(role_name, format('public.%I', surface), 'SELECT')
    FROM unnest(${sqlArray(roles)}) AS role_name
    CROSS JOIN unnest(${sqlArray(readSurfaces)}) AS surface
    ORDER BY role_name, surface;
  `).stdout.trim().split('\n');
  assert.equal(readRows.length, roles.length * readSurfaces.length);
  for (const row of readRows) {
    const [role, surface, canRead] = row.split('|');
    assert.equal(canRead, role === 'service_role' ? 't' : 'f', `${role} SELECT on ${surface}`);
  }

  const boundedRows = psql('budget_acl', `
    SELECT role_name, signature,
      has_function_privilege(role_name, 'public.' || signature, 'EXECUTE')
    FROM unnest(${sqlArray(roles)}) AS role_name
    CROSS JOIN unnest(${sqlArray(boundedFunctions)}) AS signature
    ORDER BY role_name, signature;
  `).stdout.trim().split('\n');
  assert.equal(boundedRows.length, roles.length * boundedFunctions.length);
  for (const row of boundedRows) {
    const [role, signature, canExecute] = row.split('|');
    assert.equal(canExecute, role === 'service_role' ? 't' : 'f', `${role} EXECUTE on ${signature}`);
  }

  const helperRows = psql('budget_acl', `
    SELECT role_name, signature,
      has_function_privilege(role_name, 'public.' || signature, 'EXECUTE')
    FROM unnest(${sqlArray(roles)}) AS role_name
    CROSS JOIN unnest(${sqlArray(internalFunctions)}) AS signature
    ORDER BY role_name, signature;
  `).stdout.trim().split('\n');
  assert.equal(helperRows.length, roles.length * internalFunctions.length);
  for (const row of helperRows) {
    const [role, signature, canExecute] = row.split('|');
    assert.equal(canExecute, 'f', `${role} can execute internal helper ${signature}`);
  }

  for (const [role, statement] of [
    ['public_probe', "SELECT get_funded_budget_month('2027-09')"],
    ['anon', "SELECT add_manual_budget_funding('2027-09',100,'Denied','39393939-3939-4939-8939-393939393930')"],
    ['authenticated', "SELECT copy_funded_budget_month('2027-08','2027-09','39393939-3939-4939-8939-393939393931')"],
    ['service_role', 'SELECT budget_assert_reconciled(1)'],
  ]) {
    const result = psql('budget_acl', `SET ROLE ${role}; ${statement};`, true);
    assert.notEqual(result.status, 0, `${role} unexpectedly executed ${statement}`);
    assert.match(result.stderr, /permission denied/i);
  }

  // The server role can execute a bounded write and read every intended table
  // or view. BYPASSRLS mirrors Supabase's production service_role attribute.
  psql('budget_acl', `SET ROLE service_role;
    SELECT add_manual_budget_funding('2027-09',100,'Service bounded call','39393939-3939-4939-8939-393939393939');
    SELECT get_funded_budget_month('2027-09');
    SELECT count(*) FROM budgets;
    SELECT count(*) FROM budget_months;
    SELECT count(*) FROM budget_operations;
    SELECT count(*) FROM budget_funding_entries;
    SELECT count(*) FROM budget_movements;
    SELECT count(*) FROM budget_lifecycle_events;
    SELECT count(*) FROM budget_category_state;
    SELECT count(*) FROM budget_month_funding_state;
    SELECT count(*) FROM budget_month_category_actuals;
    RESET ROLE;
  `);
});

test('copy and lifecycle mutation complete without deadlock under month-first locks', async () => {
  createDatabase('copy_lifecycle_concurrency');
  psql('copy_lifecycle_concurrency', fixture());
  psql('copy_lifecycle_concurrency', migration);
  psql('copy_lifecycle_concurrency', `
    SELECT add_manual_budget_funding('2027-10',1000,'Source','40404040-4040-4040-8040-404040404040');
    SELECT establish_funded_budget('2027-10',1,400,'manual','41414141-4141-4141-8141-414141414141');
    SELECT add_manual_budget_funding('2027-11',1000,'Target','42424242-4242-4242-8242-424242424242');
    SELECT establish_funded_budget('2027-11',1,300,'manual','43434343-4343-4343-8343-434343434343');
    SELECT remove_funded_budget(
      (SELECT budget_id FROM budget_category_state WHERE month='2027-11' AND category_id=1),
      '44444444-4444-4444-8444-444444444440'
    );
  `);
  const targetBudgetId = psql('copy_lifecycle_concurrency', "SELECT budget_id FROM budget_category_state WHERE month='2027-11' AND category_id=1;").stdout.trim();
  const copyPromise = psqlAsync('copy_lifecycle_concurrency', `BEGIN;
    SELECT id FROM budget_months WHERE month_start IN ('2027-10-01','2027-11-01') ORDER BY id FOR UPDATE;
    SELECT pg_sleep(0.5);
    SELECT copy_funded_budget_month('2027-10','2027-11','45454545-4545-4545-8545-454545454545');
    COMMIT;`);
  await delay(100);
  const reactivatePromise = psqlAsync('copy_lifecycle_concurrency', `SELECT reactivate_funded_budget(
    ${targetBudgetId},0,'46464646-4646-4646-8646-464646464646'
  );`);
  const [copyResult, reactivateResult] = await Promise.all([copyPromise, reactivatePromise]);
  assert.equal(copyResult.status, 0, copyResult.stderr);
  assert.notEqual(reactivateResult.status, 0);
  assert.doesNotMatch(reactivateResult.stderr, /deadlock|40P01/i);
  assert.match(reactivateResult.stderr, /not inactive/i);
  assert.equal(psql('copy_lifecycle_concurrency', `SELECT lifecycle_state,final_funded FROM budget_category_state WHERE budget_id=${targetBudgetId};`).stdout.trim(), 'active|400.00');
  psql('copy_lifecycle_concurrency', "SELECT budget_assert_reconciled(id) FROM budget_months WHERE month_start='2027-11-01';");
  assert.equal(psql('copy_lifecycle_concurrency', "SELECT total_allocated,unallocated FROM budget_month_funding_state WHERE month='2027-11';").stdout.trim(), '400.00|600.00');
});

test('manual funding correction is compensating and copy requires destination funds', () => {
  psql('rpc_domain', `
    SELECT add_manual_budget_funding('2026-10',100,'Correction test','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    SELECT reverse_funded_budget_operation(
      (SELECT id FROM budget_operations WHERE request_key='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Remove mistaken funding'
    );
  `);
  const october = JSON.parse(psql('rpc_domain', "SELECT get_funded_budget_month('2026-10');").stdout.trim());
  assert.equal(october.funding.available, '0.00');
  assert.equal(october.history.length, 2);
  assert.ok(october.history[1].reverses_operation_id);

  const copyFailure = psql('rpc_domain', "SELECT copy_funded_budget_month('2026-09','2026-11','cccccccc-cccc-4ccc-8ccc-cccccccccccc');", true);
  assert.notEqual(copyFailure.status, 0);
  assert.match(copyFailure.stderr, /Destination month needs/i);
  assert.equal(psql('rpc_domain', "SELECT count(*) FROM budgets b JOIN budget_months bm ON bm.id=b.budget_month_id WHERE bm.month_start='2026-11-01';").stdout.trim(), '0');

  psql('rpc_domain', `
    SELECT add_manual_budget_funding('2026-11',350,'Confirmed destination cash','dddddddd-dddd-4ddd-8ddd-dddddddddddd');
    SELECT copy_funded_budget_month('2026-09','2026-11','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
  `);
  const november = JSON.parse(psql('rpc_domain', "SELECT get_funded_budget_month('2026-11');").stdout.trim());
  assert.equal(november.funding.unallocated, '0.00');
  assert.equal(november.funding.active_allocated, '350.00');
  assert.equal(november.categories.filter((category) => category.lifecycle_state === 'active').length, 1);

  psql('rpc_domain', `
    SELECT add_manual_budget_funding('2026-12',450,'Confirmed reactivation cash','16161616-1616-4616-8616-161616161616');
    SELECT establish_funded_budget('2026-12',1,100,'manual','17171717-1717-4717-8717-171717171717');
    SELECT remove_funded_budget(
      (SELECT budget_id FROM budget_category_state WHERE month='2026-12' AND category_id=1),
      '18181818-1818-4818-8818-181818181818'
    );
    SELECT copy_funded_budget_month('2026-09','2026-12','19191919-1919-4919-8919-191919191919');
  `);
  const december = JSON.parse(psql('rpc_domain', "SELECT get_funded_budget_month('2026-12');").stdout.trim());
  const reactivated = december.categories.find((category) => category.category_id === 1);
  assert.equal(reactivated.lifecycle_state, 'active');
  assert.equal(reactivated.starting_amount, '100.00');
  assert.equal(reactivated.final_funded, '350.00');
  assert.equal(december.funding.unallocated, '100.00');
});

test('recurring defaults enforce exact money, explicit zero, expense categories, and disable semantics', () => {
  createDatabase('recurring_configuration');
  psql('recurring_configuration', `${fixture()}
    INSERT INTO categories(id,name,type) VALUES (4,'Salary','income');
  `);
  applyRecurringFoundation('recurring_configuration');

  assert.equal(
    JSON.parse(psql('recurring_configuration', 'SELECT set_budget_recurring_default(1,0);').stdout.trim()).amount,
    '0.00',
  );
  assert.equal(
    JSON.parse(psql('recurring_configuration', "SELECT set_budget_recurring_default(1,9007199254740993.01);").stdout.trim()).amount,
    '9007199254740993.01',
  );
  assert.equal(psql('recurring_configuration', 'SELECT amount_text FROM budget_recurring_defaults_read WHERE category_id=1;').stdout.trim(), '9007199254740993.01');

  for (const [sql, diagnostic] of [
    ["SELECT set_budget_recurring_default(4,100);", /expense categories/i],
    ["SELECT set_budget_recurring_default(2,'NaN'::numeric);", /finite nonnegative/i],
    ["SELECT set_budget_recurring_default(2,'Infinity'::numeric);", /finite nonnegative/i],
    ["SELECT set_budget_recurring_default(2,'-Infinity'::numeric);", /finite nonnegative/i],
    ['SELECT set_budget_recurring_default(2,-1);', /finite nonnegative/i],
    ['SELECT set_budget_recurring_default(2,1.001);', /two-decimal/i],
    ['SELECT set_budget_recurring_default(2,10000000000000000);', /two-decimal/i],
  ]) {
    const result = psql('recurring_configuration', sql, true);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, diagnostic);
  }

  const typeChange = psql('recurring_configuration', "UPDATE categories SET type='income' WHERE id=1;", true);
  assert.notEqual(typeChange.status, 0);
  assert.match(typeChange.stderr, /Disable the recurring budget/i);
  const disabled = JSON.parse(psql('recurring_configuration', 'SELECT set_budget_recurring_default(1,NULL);').stdout.trim());
  assert.equal(disabled.enabled, false);
  assert.equal(psql('recurring_configuration', 'SELECT count(*) FROM budget_recurring_defaults;').stdout.trim(), '0');
});

test('explicit recurring initialization is exact, all-or-nothing, and preserves zero and inactive-category exclusion', () => {
  createDatabase('recurring_initialization');
  psql('recurring_initialization', `${fixture()}
    UPDATE categories SET is_active=false WHERE id=3;
  `);
  applyRecurringFoundation('recurring_initialization');
  psql('recurring_initialization', `
    SELECT set_budget_recurring_default(1,100.00);
    SELECT set_budget_recurring_default(2,0.00);
    SELECT set_budget_recurring_default(3,50.00);
    SELECT add_manual_budget_funding('2099-01',100.00,'Recurring funds','50101010-1010-4010-8010-101010101010');
  `);

  const preview = JSON.parse(psql('recurring_initialization', "SELECT get_funded_budget_month('2099-01');").stdout.trim());
  assert.equal(preview.recurring.pending_count, 2);
  assert.equal(preview.recurring.required, '100.00');
  assert.equal(preview.recurring.unallocated, '100.00');
  assert.equal(preview.recurring.shortfall, '0.00');
  assert.equal(preview.recurring.can_apply, true);
  assert.equal(psql('recurring_initialization', "SELECT count(*) FROM budget_operations WHERE operation_type='month_initialization';").stdout.trim(), '0');

  const applied = JSON.parse(psql('recurring_initialization', "SELECT initialize_budget_recurring_defaults('2099-01','50101010-1010-4010-8010-101010101011');").stdout.trim());
  assert.equal(applied.recurring.initialized, true);
  assert.equal(applied.recurring.pending_count, 0);
  assert.equal(applied.funding.total_allocated, '100.00');
  assert.equal(applied.funding.unallocated, '0.00');
  assert.equal(psql('recurring_initialization', "SELECT count(*) FROM budgets WHERE month='2099-01' AND starting_kind='recurring_default';").stdout.trim(), '2');
  assert.equal(psql('recurring_initialization', "SELECT count(*) FROM budgets WHERE month='2099-01' AND category_id=2 AND starting_amount=0;").stdout.trim(), '1');
  assert.equal(psql('recurring_initialization', "SELECT count(*) FROM budgets WHERE month='2099-01' AND category_id=3;").stdout.trim(), '0');
  assert.equal(psql('recurring_initialization', "SELECT count(*) FROM budget_lifecycle_events le JOIN budgets b ON b.id=le.budget_id WHERE b.month='2099-01' AND le.state='active';").stdout.trim(), '2');

  psql('recurring_initialization', 'SELECT set_budget_recurring_default(1,200.00);');
  assert.equal(psql('recurring_initialization', "SELECT starting_amount FROM budgets WHERE month='2099-01' AND category_id=1;").stdout.trim(), '100.00');
});

test('insufficient recurring funding writes no initialization operation, snapshot, or lifecycle event', () => {
  createDatabase('recurring_insufficient');
  psql('recurring_insufficient', fixture());
  applyRecurringFoundation('recurring_insufficient');
  psql('recurring_insufficient', `
    SELECT set_budget_recurring_default(1,200);
    SELECT set_budget_recurring_default(2,100);
    SELECT add_manual_budget_funding('2099-02',250,'Insufficient','50202020-2020-4020-8020-202020202020');
  `);
  const before = psql('recurring_insufficient', `SELECT
    (SELECT count(*) FROM budget_operations),
    (SELECT count(*) FROM budgets),
    (SELECT count(*) FROM budget_lifecycle_events);`).stdout.trim();
  const result = psql('recurring_insufficient', "SELECT initialize_budget_recurring_defaults('2099-02','50202020-2020-4020-8020-202020202021');", true);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /required 300.00, available 250.00, shortfall 50.00/i);
  const afterState = psql('recurring_insufficient', `SELECT
    (SELECT count(*) FROM budget_operations),
    (SELECT count(*) FROM budgets),
    (SELECT count(*) FROM budget_lifecycle_events);`).stdout.trim();
  assert.equal(afterState, before);
  const preview = JSON.parse(psql('recurring_insufficient', "SELECT get_funded_budget_month('2099-02');").stdout.trim());
  assert.equal(preview.recurring.shortfall, '50.00');
  assert.equal(preview.recurring.can_apply, false);
});

test('existing active and inactive snapshots take precedence over recurring defaults', () => {
  createDatabase('recurring_precedence');
  psql('recurring_precedence', fixture());
  applyRecurringFoundation('recurring_precedence');
  psql('recurring_precedence', `
    SELECT set_budget_recurring_default(1,500);
    SELECT set_budget_recurring_default(2,400);
    SELECT set_budget_recurring_default(3,300);
    SELECT add_manual_budget_funding('2099-03',1000,'Precedence','50303030-3030-4030-8030-303030303030');
    SELECT establish_funded_budget('2099-03',1,100,'manual','50303030-3030-4030-8030-303030303031');
    SELECT establish_funded_budget('2099-03',2,200,'manual','50303030-3030-4030-8030-303030303032');
    SELECT remove_funded_budget(
      (SELECT budget_id FROM budget_category_state WHERE month='2099-03' AND category_id=2),
      '50303030-3030-4030-8030-303030303033'
    );
    SELECT initialize_budget_recurring_defaults('2099-03','50303030-3030-4030-8030-303030303034');
  `);
  assert.equal(psql('recurring_precedence', "SELECT string_agg(category_id || ':' || starting_amount || ':' || starting_kind,',' ORDER BY category_id) FROM budgets WHERE month='2099-03';").stdout.trim(), '1:100.00:manual,2:200.00:manual,3:300.00:recurring_default');
  assert.equal(psql('recurring_precedence', "SELECT lifecycle_state FROM budget_category_state WHERE month='2099-03' AND category_id=2;").stdout.trim(), 'inactive');
});

test('recurring initialization is idempotent, rejects conflicting keys, and never applies historically', () => {
  createDatabase('recurring_idempotency');
  psql('recurring_idempotency', fixture());
  applyRecurringFoundation('recurring_idempotency');
  psql('recurring_idempotency', `
    SELECT set_budget_recurring_default(1,100);
    SELECT add_manual_budget_funding('2099-04',100,'Idempotency','50404040-4040-4040-8040-404040404040');
    SELECT initialize_budget_recurring_defaults('2099-04','50404040-4040-4040-8040-404040404041');
    SELECT initialize_budget_recurring_defaults('2099-04','50404040-4040-4040-8040-404040404041');
  `);
  assert.equal(psql('recurring_idempotency', "SELECT count(*) FROM budget_operations WHERE operation_type='month_initialization';").stdout.trim(), '1');
  assert.equal(psql('recurring_idempotency', "SELECT count(*) FROM budget_movements WHERE operation_id=(SELECT id FROM budget_operations WHERE operation_type='month_initialization');").stdout.trim(), '0');

  const conflict = psql('recurring_idempotency', "SELECT initialize_budget_recurring_defaults('2099-05','50404040-4040-4040-8040-404040404041');", true);
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /different budget operation/i);
  const historical = psql('recurring_idempotency', "SELECT initialize_budget_recurring_defaults('2020-01','50404040-4040-4040-8040-404040404042');", true);
  assert.notEqual(historical.status, 0);
  assert.match(historical.stderr, /historical month/i);
  assert.equal(psql('recurring_idempotency', "SELECT count(*) FROM budget_months WHERE month_start='2020-01-01';").stdout.trim(), '0');
});

test('recurring exact values above 2^53 remain exact through preview and initialization', () => {
  createDatabase('recurring_exact');
  psql('recurring_exact', fixture());
  applyRecurringFoundation('recurring_exact');
  psql('recurring_exact', `
    SELECT set_budget_recurring_default(1,9007199254740993.01);
    SELECT set_budget_recurring_default(2,0.10);
    SELECT set_budget_recurring_default(3,0.20);
    SELECT add_manual_budget_funding('2099-06',9007199254740993.31,'Exact','50606060-6060-4060-8060-606060606060');
  `);
  const preview = JSON.parse(psql('recurring_exact', "SELECT get_funded_budget_month('2099-06');").stdout.trim());
  assert.equal(preview.recurring.required, '9007199254740993.31');
  psql('recurring_exact', "SELECT initialize_budget_recurring_defaults('2099-06','50606060-6060-4060-8060-606060606061');");
  assert.equal(psql('recurring_exact', "SELECT total_allocated || '|' || unallocated FROM budget_month_funding_state WHERE month='2099-06';").stdout.trim(), '9007199254740993.31|0.00');
  assert.equal(psql('recurring_exact', "SELECT string_agg(starting_amount::text,',' ORDER BY category_id) FROM budgets WHERE month='2099-06';").stdout.trim(), '9007199254740993.01,0.10,0.20');
});

test('recurring initialization serializes safely with copy and concurrent funding', async () => {
  createDatabase('recurring_concurrency');
  psql('recurring_concurrency', fixture());
  applyRecurringFoundation('recurring_concurrency');
  psql('recurring_concurrency', `
    SELECT set_budget_recurring_default(2,200);
    SELECT add_manual_budget_funding('2099-07',100,'Source','50707070-7070-4070-8070-707070707070');
    SELECT establish_funded_budget('2099-07',1,100,'manual','50707070-7070-4070-8070-707070707071');
    SELECT add_manual_budget_funding('2099-08',300,'Target','50808080-8080-4080-8080-808080808080');
  `);
  const [copyResult, initializeResult] = await Promise.all([
    psqlAsync('recurring_concurrency', "SELECT copy_funded_budget_month('2099-07','2099-08','50808080-8080-4080-8080-808080808081');"),
    psqlAsync('recurring_concurrency', "SELECT initialize_budget_recurring_defaults('2099-08','50808080-8080-4080-8080-808080808082');"),
  ]);
  assert.equal(copyResult.status, 0, copyResult.stderr);
  assert.equal(initializeResult.status, 0, initializeResult.stderr);
  assert.equal(psql('recurring_concurrency', "SELECT total_allocated || '|' || unallocated FROM budget_month_funding_state WHERE month='2099-08';").stdout.trim(), '300.00|0.00');

  psql('recurring_concurrency', `
    SELECT set_budget_recurring_default(2,NULL);
    SELECT set_budget_recurring_default(3,100);
    SELECT add_manual_budget_funding('2099-09',150,'Initial','50909090-9090-4090-8090-909090909090');
  `);
  const [fundingResult, secondInitialization] = await Promise.all([
    psqlAsync('recurring_concurrency', "SELECT add_manual_budget_funding('2099-09',50,'Concurrent','50909090-9090-4090-8090-909090909091');"),
    psqlAsync('recurring_concurrency', "SELECT initialize_budget_recurring_defaults('2099-09','50909090-9090-4090-8090-909090909092');"),
  ]);
  assert.equal(fundingResult.status, 0, fundingResult.stderr);
  assert.equal(secondInitialization.status, 0, secondInitialization.stderr);
  assert.equal(psql('recurring_concurrency', "SELECT available || '|' || total_allocated || '|' || unallocated FROM budget_month_funding_state WHERE month='2099-09';").stdout.trim(), '200.00|100.00|100.00');
});

test('recurring default ACLs expose only bounded service-role reads and commands', () => {
  createDatabase('recurring_acl');
  psql('recurring_acl', fixture());
  applyRecurringFoundation('recurring_acl');
  const roles = ['public_probe', 'anon', 'authenticated', 'service_role'];
  const sqlArray = (values) => `ARRAY[${values.map((value) => `'${value}'`).join(',')}]::text[]`;

  const tablePrivileges = psql('recurring_acl', `
    SELECT role_name,
      has_table_privilege(role_name,'public.budget_recurring_defaults','SELECT'),
      has_table_privilege(role_name,'public.budget_recurring_defaults','INSERT'),
      has_table_privilege(role_name,'public.budget_recurring_defaults','UPDATE'),
      has_table_privilege(role_name,'public.budget_recurring_defaults','DELETE'),
      has_table_privilege(role_name,'public.budget_recurring_defaults_read','SELECT')
    FROM unnest(${sqlArray(roles)}) role_name ORDER BY role_name;
  `).stdout.trim().split('\n');
  for (const row of tablePrivileges) {
    const [role, read, insert, update, remove, viewRead] = row.split('|');
    assert.deepEqual([insert, update, remove], ['f', 'f', 'f']);
    assert.equal(read, role === 'service_role' ? 't' : 'f');
    assert.equal(viewRead, role === 'service_role' ? 't' : 'f');
  }

  for (const signature of [
    'get_funded_budget_month(text)',
    'set_budget_recurring_default(bigint,numeric)',
    'initialize_budget_recurring_defaults(text,uuid,text)',
  ]) {
    const privileges = psql('recurring_acl', `SELECT role_name,
      has_function_privilege(role_name,'public.${signature}','EXECUTE')
      FROM unnest(${sqlArray(roles)}) role_name ORDER BY role_name;`).stdout.trim().split('\n');
    for (const row of privileges) {
      const [role, execute] = row.split('|');
      assert.equal(execute, role === 'service_role' ? 't' : 'f');
    }
  }

  for (const signature of [
    'validate_budget_recurring_default()',
    'prevent_category_type_with_recurring_default()',
    'get_budget_recurring_preview(text)',
    'get_funded_budget_month_foundation(text)',
  ]) {
    const privileges = psql('recurring_acl', `SELECT bool_or(
      has_function_privilege(role_name,'public.${signature}','EXECUTE'))
      FROM unnest(${sqlArray(roles)}) role_name;`).stdout.trim();
    assert.equal(privileges, 'f', signature);
  }

  psql('recurring_acl', `SET ROLE service_role;
    SELECT set_budget_recurring_default(1,100);
    SELECT amount_text FROM budget_recurring_defaults_read WHERE category_id=1;
    SELECT add_manual_budget_funding('2099-10',100,'ACL','51010101-0101-4101-8101-010101010101');
    SELECT initialize_budget_recurring_defaults('2099-10','51010101-0101-4101-8101-010101010102');
    SELECT get_funded_budget_month('2099-10');
    RESET ROLE;
  `);
  for (const role of ['public_probe', 'anon', 'authenticated']) {
    const directRead = psql('recurring_acl', `SET ROLE ${role}; SELECT get_funded_budget_month('2099-10');`, true);
    assert.notEqual(directRead.status, 0, `${role} unexpectedly executed get_funded_budget_month(text)`);
    assert.match(directRead.stderr, /permission denied/i);
  }
  const directWrite = psql('recurring_acl', "SET ROLE service_role; UPDATE budget_recurring_defaults SET amount=200;", true);
  assert.notEqual(directWrite.status, 0);
  assert.match(directWrite.stderr, /permission denied/i);
});

test('migration 019 installs carryover without rewriting funded history', () => {
  createDatabase('carryover_migration');
  psql('carryover_migration', `${fixture()}
    INSERT INTO budgets(id,category_id,month,amount) VALUES (41,1,'2026-01',1000),(42,2,'2026-01',0);
  `);
  applyRecurringFoundation('carryover_migration');
  const before = psql('carryover_migration', `
    SELECT string_agg(id || ':' || starting_amount || ':' || starting_kind,',' ORDER BY id)
    FROM budgets;
  `).stdout.trim();
  psql('carryover_migration', carryoverMigration);
  const after = psql('carryover_migration', `
    SELECT string_agg(id || ':' || starting_amount || ':' || starting_kind,',' ORDER BY id)
    FROM budgets;
  `).stdout.trim();
  assert.equal(after, before);
  assert.equal(psql('carryover_migration', `SELECT
    to_regclass('public.budget_carryover_settings') IS NOT NULL,
    to_regclass('public.budget_carryover_batches') IS NOT NULL,
    to_regclass('public.budget_carryover_transfers') IS NOT NULL,
    to_regprocedure('public.apply_budget_carryover(text,uuid,text,text)') IS NOT NULL;
  `).stdout.trim(), 't|t|t|t');
});

test('carryover settings are expense-only and protect category type', () => {
  createDatabase('carryover_settings');
  psql('carryover_settings', `${fixture()} INSERT INTO categories(id,name,type) VALUES (4,'Salary','income');`);
  applyCarryoverFoundation('carryover_settings');
  assert.match(psql('carryover_settings', "SELECT set_budget_carryover_enabled(4,true);", true).stderr, /expense categories/i);
  psql('carryover_settings', 'SELECT set_budget_carryover_enabled(1,true);');
  assert.equal(psql('carryover_settings', 'SELECT count(*) FROM budget_carryover_settings WHERE category_id=1;').stdout.trim(), '1');
  assert.match(psql('carryover_settings', "UPDATE categories SET type='income' WHERE id=1;", true).stderr, /disable budget carryover/i);
  psql('carryover_settings', 'SELECT set_budget_carryover_enabled(1,false);');
  assert.equal(psql('carryover_settings', 'SELECT count(*) FROM budget_carryover_settings WHERE category_id=1;').stdout.trim(), '0');
});

test('carryover preview is read-only and reports current-month eligibility exactly', () => {
  createDatabase('carryover_preview');
  psql('carryover_preview', fixture());
  applyCarryoverFoundation('carryover_preview');
  psql('carryover_preview', `
    SELECT add_manual_budget_funding(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      1500,'Source','60101010-1010-4010-8010-101010101010');
    SELECT establish_funded_budget(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      1,1500,'manual','60101010-1010-4010-8010-101010101011');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES ((date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month')::date,
      'expense',600,1);
    SELECT set_budget_carryover_enabled(1,true);
  `);
  const before = psql('carryover_preview', `SELECT
    (SELECT count(*) FROM budget_months), (SELECT count(*) FROM budgets),
    (SELECT count(*) FROM budget_operations), (SELECT count(*) FROM budget_funding_entries),
    (SELECT count(*) FROM budget_movements), (SELECT count(*) FROM budget_lifecycle_events),
    (SELECT count(*) FROM budget_carryover_batches), (SELECT count(*) FROM budget_carryover_transfers);
  `).stdout.trim();
  const preview = JSON.parse(psql('carryover_preview', `
    SELECT get_budget_carryover_preview(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'));
  `).stdout.trim());
  assert.equal(preview.eligible, true);
  assert.equal(preview.total_incoming, '900.00');
  assert.equal(preview.ready_categories[0].amount, '900.00');
  assert.equal(preview.ready_categories[0].source_final_funded, '1500.00');
  assert.equal(preview.ready_categories[0].source_raw_actual_spent, '600.00');
  assert.equal(preview.ready_categories[0].source_effective_actual_spent, '600.00');
  assert.match(preview.fingerprint, /^[0-9a-f]{32}$/);
  const after = psql('carryover_preview', `SELECT
    (SELECT count(*) FROM budget_months), (SELECT count(*) FROM budgets),
    (SELECT count(*) FROM budget_operations), (SELECT count(*) FROM budget_funding_entries),
    (SELECT count(*) FROM budget_movements), (SELECT count(*) FROM budget_lifecycle_events),
    (SELECT count(*) FROM budget_carryover_batches), (SELECT count(*) FROM budget_carryover_transfers);
  `).stdout.trim();
  assert.equal(after, before);
  const historical = JSON.parse(psql('carryover_preview', "SELECT get_budget_carryover_preview('2020-01');").stdout.trim());
  assert.equal(historical.eligible, false);
  assert.equal(historical.reason, 'CURRENT_MONTH_ONLY');
});

test('carryover applies an exact balanced transfer and creates carryover-only opening state', () => {
  createDatabase('carryover_balanced');
  psql('carryover_balanced', fixture());
  applyCarryoverFoundation('carryover_balanced');
  psql('carryover_balanced', `
    SELECT add_manual_budget_funding(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      1500,'Source','60202020-2020-4020-8020-202020202020');
    SELECT establish_funded_budget(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      1,1500,'manual','60202020-2020-4020-8020-202020202021');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES ((date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month')::date,
      'expense',600,1);
    SELECT set_budget_carryover_enabled(1,true);
    SELECT apply_budget_carryover(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
      '60202020-2020-4020-8020-202020202022',
      get_budget_carryover_preview(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'))->>'fingerprint');
  `);
  const states = psql('carryover_balanced', `
    SELECT available || ':' || total_allocated || ':' || unallocated
    FROM budget_month_funding_state ORDER BY month;
  `).stdout.trim().split('\n');
  assert.deepEqual(states, [
    '600.00:600.00:0.00',
    '900.00:900.00:0.00',
  ]);
  const transfer = psql('carryover_balanced', `SELECT
    t.amount, t.source_final_funded_snapshot, t.source_raw_actual_spent_snapshot,
    t.source_effective_actual_spent_snapshot,
    source_funding.amount_delta, destination_funding.amount_delta,
    source_movement.source_budget_id IS NOT NULL AND source_movement.destination_budget_id IS NULL,
    destination_movement.source_budget_id IS NULL AND destination_movement.destination_budget_id IS NOT NULL
    FROM budget_carryover_transfers t
    JOIN budget_funding_entries source_funding ON source_funding.operation_id=t.source_operation_id
    JOIN budget_funding_entries destination_funding ON destination_funding.operation_id=t.destination_operation_id
    JOIN budget_movements source_movement ON source_movement.operation_id=t.source_operation_id
    JOIN budget_movements destination_movement ON destination_movement.operation_id=t.destination_operation_id;
  `).stdout.trim();
  assert.equal(transfer, '900.00|1500.00|600.00|600.00|-900.00|900.00|t|t');
  assert.equal(psql('carryover_balanced', `SELECT sum(amount_delta)
    FROM budget_funding_entries WHERE source_kind='carryover_transfer';
  `).stdout.trim(), '0.00');
  assert.equal(psql('carryover_balanced', `SELECT starting_amount || '|' || starting_kind || '|' || final_funded || '|' || incoming_carryover
    FROM budget_category_state JOIN budget_category_carryover_state USING (budget_id)
    WHERE month=to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM');
  `).stdout.trim(), '0.00|carryover_only|900.00|900.00');

  psql('carryover_balanced', 'UPDATE transactions SET total_amount=700 WHERE category_id=1;');
  assert.equal(psql('carryover_balanced', `SELECT
    amount || '|' || source_final_funded_snapshot || '|' || source_raw_actual_spent_snapshot
      || '|' || source_effective_actual_spent_snapshot
    FROM budget_carryover_transfers WHERE reverses_transfer_id IS NULL;
  `).stdout.trim(), '900.00|1500.00|600.00|600.00');
  const sourceMonth = psql('carryover_balanced', `SELECT to_char(
    date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM');
  `).stdout.trim();
  const currentSource = JSON.parse(psql('carryover_balanced', `SELECT get_funded_budget_month('${sourceMonth}');`).stdout.trim());
  assert.equal(currentSource.categories.find((row) => row.category_id === 1).actual_spent, '700.00');
});

test('carryover eligibility handles spent, overspent, negative actual, release, inactive, and disabled cases', () => {
  createDatabase('carryover_eligibility');
  psql('carryover_eligibility', fixture());
  applyCarryoverFoundation('carryover_eligibility');
  psql('carryover_eligibility', `
    SELECT add_manual_budget_funding(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      3000,'Source','60303030-3030-4030-8030-303030303030');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),1,1000,'manual','60303030-3030-4030-8030-303030303031');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),2,1000,'manual','60303030-3030-4030-8030-303030303032');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),3,1000,'manual','60303030-3030-4030-8030-303030303033');
    SELECT set_budget_carryover_enabled(1,true); SELECT set_budget_carryover_enabled(2,true); SELECT set_budget_carryover_enabled(3,true);
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      ((date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month')::date,'expense',1000,1),
      ((date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month')::date,'expense',1200,2),
      ((date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month')::date,'expense',-200,3);
  `);
  const rows = psql('carryover_eligibility', `SELECT category_id || ':' || source_raw_actual_spent || ':'
    || source_effective_actual_spent || ':' || eligible_amount || ':' || status || ':' || coalesce(blocked_reason,'')
    FROM budget_carryover_candidate_rows(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM')) ORDER BY category_id;
  `).stdout.trim().split('\n');
  assert.deepEqual(rows, [
    '1:1000.00:1000.00:0.00:blocked:NO_ELIGIBLE_BALANCE',
    '2:1200.00:1200.00:0.00:blocked:NO_ELIGIBLE_BALANCE',
    '3:-200.00:0.00:1000.00:ready:',
  ]);

  psql('carryover_eligibility', `
    SELECT set_funded_budget_amount((SELECT budget_id FROM budget_category_state WHERE category_id=3),600,'60303030-3030-4030-8030-303030303034');
  `);
  assert.equal(psql('carryover_eligibility', `SELECT eligible_amount FROM budget_carryover_candidate_rows(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM')) WHERE category_id=3;
  `).stdout.trim(), '600.00');
  psql('carryover_eligibility', `SELECT apply_budget_carryover(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
    '60303030-3030-4030-8030-303030303035',
    get_budget_carryover_preview(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'))->>'fingerprint');
  `);
  assert.equal(psql('carryover_eligibility', `SELECT amount || ':' || source_raw_actual_spent_snapshot
    || ':' || source_effective_actual_spent_snapshot
    FROM budget_carryover_transfers WHERE reverses_transfer_id IS NULL;
  `).stdout.trim(), '600.00:-200.00:0.00');
  psql('carryover_eligibility', 'SELECT set_budget_carryover_enabled(3,false);');
  assert.equal(psql('carryover_eligibility', `SELECT count(*) FROM budget_carryover_candidate_rows(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM')) WHERE category_id=3;
  `).stdout.trim(), '0');
});

test('destination precedence blocks recurring, inactive, unbudgeted, and deficit states', () => {
  createDatabase('carryover_blocks');
  psql('carryover_blocks', fixture());
  applyCarryoverFoundation('carryover_blocks');
  psql('carryover_blocks', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),1200,'Source','60404040-4040-4040-8040-404040404040');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),1,400,'manual','60404040-4040-4040-8040-404040404041');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),2,400,'manual','60404040-4040-4040-8040-404040404042');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),3,400,'manual','60404040-4040-4040-8040-404040404043');
    SELECT set_budget_carryover_enabled(1,true); SELECT set_budget_carryover_enabled(2,true); SELECT set_budget_carryover_enabled(3,true);
    SELECT set_budget_recurring_default(1,100);
    SELECT add_manual_budget_funding(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),200,'Target','60404040-4040-4040-8040-404040404044');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),2,100,'manual','60404040-4040-4040-8040-404040404045');
    SELECT remove_funded_budget((SELECT budget_id FROM budget_category_state WHERE month=to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM') AND category_id=2),'60404040-4040-4040-8040-404040404046');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),3,100,'manual','60404040-4040-4040-8040-404040404047');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      (date_trunc('month', timezone('Asia/Jerusalem', now()))::date,'expense',150,3);
  `);
  const rows = psql('carryover_blocks', `SELECT category_id || ':' || blocked_reason
    FROM budget_carryover_candidate_rows(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM')) ORDER BY category_id;
  `).stdout.trim().split('\n');
  assert.deepEqual(rows, [
    '1:RECURRING_INITIALIZATION_REQUIRED',
    '2:DESTINATION_BUDGET_INACTIVE',
    '3:DESTINATION_DEFICIT',
  ]);
});

test('unbudgeted destination actuals block carryover when no destination snapshot exists', () => {
  createDatabase('carryover_unbudgeted_destination');
  psql('carryover_unbudgeted_destination', fixture());
  applyCarryoverFoundation('carryover_unbudgeted_destination');
  psql('carryover_unbudgeted_destination', `
    SELECT add_manual_budget_funding(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      500,'Source','60414141-4141-4141-8141-414141414140');
    SELECT establish_funded_budget(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      1,500,'manual','60414141-4141-4141-8141-414141414141');
    SELECT set_budget_carryover_enabled(1,true);
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES (date_trunc('month', timezone('Asia/Jerusalem', now()))::date,'expense',25,1);
  `);
  assert.equal(psql('carryover_unbudgeted_destination', `SELECT
    status || '|' || blocked_reason || '|' || (destination_budget_id IS NULL)::text
    FROM budget_carryover_candidate_rows(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'))
    WHERE category_id=1;
  `).stdout.trim(), 'blocked|UNBUDGETED_ACTUAL_EXISTS|true');
  assert.equal(psql('carryover_unbudgeted_destination', `SELECT
    (SELECT count(*) FROM budget_carryover_batches) || '|'
      || (SELECT count(*) FROM budget_carryover_transfers) || '|'
      || (SELECT count(*) FROM budgets WHERE month=to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'));
  `).stdout.trim(), '0|0|0');
});

test('carryover adjusts active manual, copied, and recurring destination bases without rewriting them', () => {
  createDatabase('carryover_destination_bases');
  psql('carryover_destination_bases', fixture());
  applyCarryoverFoundation('carryover_destination_bases');
  psql('carryover_destination_bases', `
    SELECT add_manual_budget_funding(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      3000,'Carry source','60424242-4242-4242-8242-424242424240');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),1,1000,'manual','60424242-4242-4242-8242-424242424241');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),2,1000,'manual','60424242-4242-4242-8242-424242424242');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),3,1000,'manual','60424242-4242-4242-8242-424242424243');
    SELECT set_budget_carryover_enabled(1,true);
    SELECT set_budget_carryover_enabled(2,true);
    SELECT set_budget_carryover_enabled(3,true);

    SELECT add_manual_budget_funding(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),600,'Destination bases','60424242-4242-4242-8242-424242424244');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),1,100,'manual','60424242-4242-4242-8242-424242424245');

    SELECT add_manual_budget_funding('2098-01',200,'Copy template','60424242-4242-4242-8242-424242424246');
    SELECT establish_funded_budget('2098-01',2,200,'manual','60424242-4242-4242-8242-424242424247');
    SELECT copy_funded_budget_month('2098-01',to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),'60424242-4242-4242-8242-424242424248');

    SELECT set_budget_recurring_default(3,300);
    SELECT initialize_budget_recurring_defaults(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),'60424242-4242-4242-8242-424242424249');
    SELECT apply_budget_carryover(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
      '60424242-4242-4242-8242-424242424250',
      get_budget_carryover_preview(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'))->>'fingerprint');
  `);
  const rows = psql('carryover_destination_bases', `SELECT category_id || ':' || starting_amount || ':'
    || starting_kind || ':' || adjustment_total || ':' || final_funded || ':' || incoming_carryover
    FROM budget_category_state JOIN budget_category_carryover_state USING (budget_id)
    WHERE month=to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM')
      AND category_id IN (1,2,3) ORDER BY category_id;
  `).stdout.trim().split('\n');
  assert.deepEqual(rows, [
    '1:100.00:manual:1000.00:1100.00:1000.00',
    '2:200.00:copied:1000.00:1200.00:1000.00',
    '3:300.00:recurring_default:1000.00:1300.00:1000.00',
  ]);
});

test('carryover batch month validation accepts December to January across a year boundary', () => {
  createDatabase('carryover_year_boundary');
  psql('carryover_year_boundary', fixture());
  applyCarryoverFoundation('carryover_year_boundary');
  psql('carryover_year_boundary', `
    INSERT INTO budget_months(month_start) VALUES ('2026-12-01'),('2027-01-01'),('2027-02-01');
    INSERT INTO budget_carryover_batches(
      request_key,request_fingerprint,source_budget_month_id,destination_budget_month_id
    ) SELECT '60434343-4343-4343-8343-434343434343','year-boundary',source.id,destination.id
      FROM budget_months source CROSS JOIN budget_months destination
      WHERE source.month_start='2026-12-01' AND destination.month_start='2027-01-01';
  `);
  assert.equal(psql('carryover_year_boundary', `SELECT
    to_char(source.month_start,'YYYY-MM') || '->' || to_char(destination.month_start,'YYYY-MM')
    FROM budget_carryover_batches batch
    JOIN budget_months source ON source.id=batch.source_budget_month_id
    JOIN budget_months destination ON destination.id=batch.destination_budget_month_id;
  `).stdout.trim(), '2026-12->2027-01');
  const skippedMonth = psql('carryover_year_boundary', `INSERT INTO budget_carryover_batches(
    request_key,request_fingerprint,source_budget_month_id,destination_budget_month_id
  ) SELECT '60434343-4343-4343-8343-434343434344','skipped-month',source.id,destination.id
    FROM budget_months source CROSS JOIN budget_months destination
    WHERE source.month_start='2026-12-01' AND destination.month_start='2027-02-01';`, true);
  assert.notEqual(skippedMonth.status, 0);
  assert.match(skippedMonth.stderr, /consecutive calendar months/i);
});

test('carryover preserves exact >2^53 money, idempotency, no-op keys, and duplicate prevention', () => {
  createDatabase('carryover_exact_idempotent');
  psql('carryover_exact_idempotent', fixture());
  applyCarryoverFoundation('carryover_exact_idempotent');
  psql('carryover_exact_idempotent', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),9007199254740993.01,'Exact','60505050-5050-4050-8050-505050505050');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),1,9007199254740993.01,'manual','60505050-5050-4050-8050-505050505051');
    SELECT set_budget_carryover_enabled(1,true);
    SELECT apply_budget_carryover(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),'60505050-5050-4050-8050-505050505052',
      get_budget_carryover_preview(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'))->>'fingerprint');
  `);
  assert.equal(psql('carryover_exact_idempotent', 'SELECT amount::text FROM budget_carryover_transfers;').stdout.trim(), '9007199254740993.01');
  const retry = psql('carryover_exact_idempotent', `SELECT apply_budget_carryover(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
    '60505050-5050-4050-8050-505050505052',
    (SELECT replace(request_fingerprint,'carryover_apply|' || to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM') || '|','') FROM budget_carryover_batches LIMIT 1));
  `);
  assert.equal(retry.status, 0);
  assert.equal(psql('carryover_exact_idempotent', 'SELECT count(*) FROM budget_carryover_transfers;').stdout.trim(), '1');
  assert.match(psql('carryover_exact_idempotent', `SELECT apply_budget_carryover(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
    '60505050-5050-4050-8050-505050505052','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  `, true).stderr, /different carryover request/i);

  psql('carryover_exact_idempotent', 'SELECT set_budget_carryover_enabled(2,true);');
  const noOpFingerprint = JSON.parse(psql('carryover_exact_idempotent', `SELECT get_budget_carryover_preview(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'));
  `).stdout.trim()).fingerprint;
  psql('carryover_exact_idempotent', `SELECT apply_budget_carryover(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
    '60505050-5050-4050-8050-505050505053','${noOpFingerprint}');`);
  assert.equal(psql('carryover_exact_idempotent', 'SELECT count(*) FROM budget_carryover_batches;').stdout.trim(), '2');
});

test('carryover rejects an approved preview made stale by a concurrent source transaction write', async () => {
  createDatabase('carryover_transaction_race');
  psql('carryover_transaction_race', fixture());
  applyCarryoverFoundation('carryover_transaction_race');
  psql('carryover_transaction_race', `
    SELECT add_manual_budget_funding(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      1000,'Source','60515151-5151-4151-8151-515151515150');
    SELECT establish_funded_budget(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      1,1000,'manual','60515151-5151-4151-8151-515151515151');
    SELECT add_manual_budget_funding(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
      1,'Destination marker','60515151-5151-4151-8151-515151515152');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES ((date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month')::date,'expense',100,1);
    SELECT set_budget_carryover_enabled(1,true);
  `);
  const approved = JSON.parse(psql('carryover_transaction_race', `SELECT get_budget_carryover_preview(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'));
  `).stdout.trim());
  assert.equal(approved.ready_categories[0].amount, '900.00');

  const writer = psqlAsync('carryover_transaction_race', `BEGIN;
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES ((date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month')::date,'expense',100,1);
    SELECT pg_sleep(2);
    COMMIT;`);
  await waitForGrantedTableLock('carryover_transaction_race', 'public.transactions', 'RowExclusiveLock');
  const apply = psqlAsync('carryover_transaction_race', `SELECT apply_budget_carryover(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
    '60515151-5151-4151-8151-515151515153','${approved.fingerprint}');`);
  const [writerResult, applyResult] = await Promise.all([writer, apply]);
  assert.equal(writerResult.status, 0, writerResult.stderr);
  assert.notEqual(applyResult.status, 0);
  assert.match(applyResult.stderr, /CARRYOVER_PREVIEW_STALE/i);
  assert.equal(psql('carryover_transaction_race', `SELECT
    (SELECT count(*) FROM budget_carryover_batches) || '|'
      || (SELECT count(*) FROM budget_carryover_transfers) || '|'
      || (SELECT count(*) FROM budget_operations WHERE operation_type IN ('carryover_in','carryover_out')) || '|'
      || (SELECT count(*) FROM budget_funding_entries WHERE source_kind='carryover_transfer') || '|'
      || (SELECT count(*) FROM budget_movements movement JOIN budget_operations operation
          ON operation.id=movement.operation_id
          WHERE operation.operation_type IN ('carryover_in','carryover_out')) || '|'
      || (SELECT count(*) FROM budgets WHERE starting_kind='carryover_only');
  `).stdout.trim(), '0|0|0|0|0|0');
  psql('carryover_transaction_race', 'SELECT budget_assert_reconciled(id) FROM budget_months ORDER BY id;');

  const refreshed = JSON.parse(psql('carryover_transaction_race', `SELECT get_budget_carryover_preview(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'));
  `).stdout.trim());
  assert.equal(refreshed.ready_categories[0].amount, '800.00');
  psql('carryover_transaction_race', `SELECT apply_budget_carryover(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
    '60515151-5151-4151-8151-515151515154','${refreshed.fingerprint}');`);
  assert.equal(psql('carryover_transaction_race', `SELECT amount || '|'
    || source_raw_actual_spent_snapshot || '|' || source_effective_actual_spent_snapshot
    FROM budget_carryover_transfers WHERE reverses_transfer_id IS NULL;
  `).stdout.trim(), '800.00|200.00|200.00');
  psql('carryover_transaction_race', 'SELECT budget_assert_reconciled(id) FROM budget_months ORDER BY id;');
});

test('carryover reversal is compensating, safe, immutable, and rejects spent funding', () => {
  createDatabase('carryover_reversal');
  psql('carryover_reversal', fixture());
  applyCarryoverFoundation('carryover_reversal');
  psql('carryover_reversal', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),1000,'Source','60606060-6060-4060-8060-606060606060');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),1,1000,'manual','60606060-6060-4060-8060-606060606061');
    SELECT set_budget_carryover_enabled(1,true);
    SELECT apply_budget_carryover(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),'60606060-6060-4060-8060-606060606062',
      get_budget_carryover_preview(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'))->>'fingerprint');
    SELECT reverse_budget_carryover(1,'60606060-6060-4060-8060-606060606063');
  `);
  assert.equal(psql('carryover_reversal', 'SELECT count(*) FROM budget_carryover_transfers;').stdout.trim(), '2');
  assert.equal(psql('carryover_reversal', 'SELECT incoming_carryover || \'|\' || outgoing_carryover FROM budget_category_carryover_state ORDER BY budget_id;').stdout.trim(), '0.00|0.00\n0.00|0.00');
  assert.match(psql('carryover_reversal', 'UPDATE budget_carryover_transfers SET amount=1;', true).stderr, /append-only/i);

  psql('carryover_reversal', `
    SELECT apply_budget_carryover(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),'60606060-6060-4060-8060-606060606064',
      get_budget_carryover_preview(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'))->>'fingerprint');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES (date_trunc('month', timezone('Asia/Jerusalem', now()))::date,'expense',1000,1);
  `);
  const unsafe = psql('carryover_reversal', "SELECT reverse_budget_carryover(3,'60606060-6060-4060-8060-606060606065');", true);
  assert.notEqual(unsafe.status, 0);
  assert.match(unsafe.stderr, /spent destination funding/i);
  assert.equal(psql('carryover_reversal', 'SELECT count(*) FROM budget_carryover_transfers;').stdout.trim(), '3');
});

test('carryover ACLs expose reads and bounded commands only to service_role', () => {
  createDatabase('carryover_acl');
  psql('carryover_acl', fixture());
  applyCarryoverFoundation('carryover_acl');
  const roles = ['public_probe', 'anon', 'authenticated', 'service_role'];
  const roleArray = `ARRAY[${roles.map((role) => `'${role}'`).join(',')}]::text[]`;
  for (const table of [
    'budget_carryover_settings', 'budget_carryover_batches', 'budget_carryover_transfers',
    'budget_carryover_settings_read', 'budget_category_carryover_state',
  ]) {
    const rows = psql('carryover_acl', `SELECT role_name,
      has_table_privilege(role_name,'public.${table}','SELECT'),
      has_table_privilege(role_name,'public.${table}','INSERT'),
      has_table_privilege(role_name,'public.${table}','UPDATE'),
      has_table_privilege(role_name,'public.${table}','DELETE')
      FROM unnest(${roleArray}) role_name ORDER BY role_name;
    `).stdout.trim().split('\n');
    for (const row of rows) {
      const [role, read, insert, update, remove] = row.split('|');
      assert.equal(read, role === 'service_role' ? 't' : 'f', `${role} read ${table}`);
      assert.deepEqual([insert, update, remove], ['f', 'f', 'f'], `${role} mutate ${table}`);
    }
  }
  for (const signature of [
    'get_funded_budget_month(text)',
    'set_budget_carryover_enabled(bigint,boolean)',
    'apply_budget_carryover(text,uuid,text,text)',
    'reverse_budget_carryover(bigint,uuid,text)',
  ]) {
    const rows = psql('carryover_acl', `SELECT role_name,
      has_function_privilege(role_name,'public.${signature}','EXECUTE')
      FROM unnest(${roleArray}) role_name ORDER BY role_name;
    `).stdout.trim().split('\n');
    for (const row of rows) {
      const [role, execute] = row.split('|');
      assert.equal(execute, role === 'service_role' ? 't' : 'f', `${role} execute ${signature}`);
    }
  }
  for (const signature of [
    'validate_budget_carryover_setting()',
    'prevent_category_type_with_carryover()',
    'validate_budget_carryover_batch_insert()',
    'validate_budget_carryover_transfer_insert()',
    'budget_carryover_candidate_rows(text)',
    'get_budget_carryover_preview(text)',
    'budget_derived_request_key(uuid,text)',
    'get_funded_budget_month_recurring(text)',
  ]) {
    assert.equal(psql('carryover_acl', `SELECT bool_or(
      has_function_privilege(role_name,'public.${signature}','EXECUTE'))
      FROM unnest(${roleArray}) role_name;
    `).stdout.trim(), 'f', signature);
  }
});

test('carryover serializes with concurrent destination funding without duplicate transfer or deadlock', async () => {
  createDatabase('carryover_concurrency');
  psql('carryover_concurrency', fixture());
  applyCarryoverFoundation('carryover_concurrency');
  psql('carryover_concurrency', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),1000,'Source','60707070-7070-4070-8070-707070707070');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),1,1000,'manual','60707070-7070-4070-8070-707070707071');
    SELECT set_budget_carryover_enabled(1,true);
  `);
  const fingerprint = JSON.parse(psql('carryover_concurrency', `SELECT get_budget_carryover_preview(
    to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'));
  `).stdout.trim()).fingerprint;
  const [carryover, funding] = await Promise.all([
    psqlAsync('carryover_concurrency', `SELECT apply_budget_carryover(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
      '60707070-7070-4070-8070-707070707072','${fingerprint}');`),
    psqlAsync('carryover_concurrency', `SELECT add_manual_budget_funding(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
      50,'Concurrent','60707070-7070-4070-8070-707070707073');`),
  ]);
  assert.equal(carryover.status, 0, carryover.stderr);
  assert.equal(funding.status, 0, funding.stderr);
  assert.equal(psql('carryover_concurrency', 'SELECT count(*) FROM budget_carryover_transfers WHERE reverses_transfer_id IS NULL;').stdout.trim(), '1');
  assert.equal(psql('carryover_concurrency', `SELECT available || '|' || total_allocated || '|' || unallocated
    FROM budget_month_funding_state WHERE month=to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM');
  `).stdout.trim(), '1050.00|1000.00|50.00');
});

test('carryover shares canonical lock order with recurring, copy, adjustment, removal, and reactivation', async () => {
  createDatabase('carryover_mutation_concurrency');
  psql('carryover_mutation_concurrency', `${fixture()}
    INSERT INTO categories(id,name,type) VALUES
      (4,'Reactivated','expense'),(5,'Recurring','expense'),(6,'Copied','expense');
  `);
  applyCarryoverFoundation('carryover_mutation_concurrency');
  psql('carryover_mutation_concurrency', `
    SELECT add_manual_budget_funding(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      1000,'Carry source','60808080-8080-4080-8080-808080808080');
    SELECT establish_funded_budget(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month','YYYY-MM'),
      1,1000,'manual','60808080-8080-4080-8080-808080808081');
    SELECT set_budget_carryover_enabled(1,true);

    SELECT add_manual_budget_funding(
      to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),
      1000,'Destination','60808080-8080-4080-8080-808080808082');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),2,100,'manual','60808080-8080-4080-8080-808080808083');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),3,100,'manual','60808080-8080-4080-8080-808080808084');
    SELECT establish_funded_budget(to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM'),4,100,'manual','60808080-8080-4080-8080-808080808085');
    SELECT remove_funded_budget((SELECT budget_id FROM budget_category_state WHERE month=to_char(date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM') AND category_id=4),'60808080-8080-4080-8080-808080808086');
    SELECT set_budget_recurring_default(5,100);

    SELECT add_manual_budget_funding('2098-02',100,'Copy source','60808080-8080-4080-8080-808080808087');
    SELECT establish_funded_budget('2098-02',6,100,'manual','60808080-8080-4080-8080-808080808088');
  `);
  const destinationMonth = psql('carryover_mutation_concurrency', `SELECT to_char(
    date_trunc('month', timezone('Asia/Jerusalem', now())),'YYYY-MM');
  `).stdout.trim();
  const preview = JSON.parse(psql('carryover_mutation_concurrency', `SELECT get_budget_carryover_preview('${destinationMonth}');`).stdout.trim());
  const budgetIds = psql('carryover_mutation_concurrency', `SELECT category_id || ':' || budget_id
    FROM budget_category_state WHERE month='${destinationMonth}' AND category_id IN (2,3,4)
    ORDER BY category_id;
  `).stdout.trim().split('\n').reduce((ids, row) => {
    const [categoryId, budgetId] = row.split(':');
    ids[categoryId] = budgetId;
    return ids;
  }, {});

  const operations = [
    psqlAsync('carryover_mutation_concurrency', `SELECT apply_budget_carryover('${destinationMonth}','60808080-8080-4080-8080-808080808089','${preview.fingerprint}');`),
    psqlAsync('carryover_mutation_concurrency', `SELECT initialize_budget_recurring_defaults('${destinationMonth}','60808080-8080-4080-8080-808080808090');`),
    psqlAsync('carryover_mutation_concurrency', `SELECT copy_funded_budget_month('2098-02','${destinationMonth}','60808080-8080-4080-8080-808080808091');`),
    psqlAsync('carryover_mutation_concurrency', `SELECT set_funded_budget_amount(${budgetIds['2']},150,'60808080-8080-4080-8080-808080808092');`),
    psqlAsync('carryover_mutation_concurrency', `SELECT remove_funded_budget(${budgetIds['3']},'60808080-8080-4080-8080-808080808093');`),
    psqlAsync('carryover_mutation_concurrency', `SELECT reactivate_funded_budget(${budgetIds['4']},0,'60808080-8080-4080-8080-808080808094');`),
  ];
  const results = await Promise.all(operations);
  for (const result of results) {
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stderr, /deadlock|40P01/i);
  }
  assert.equal(psql('carryover_mutation_concurrency', `SELECT
    (SELECT count(*) FROM budget_carryover_transfers WHERE reverses_transfer_id IS NULL) || '|'
      || (SELECT final_funded FROM budget_category_state WHERE budget_id=${budgetIds['2']}) || '|'
      || (SELECT lifecycle_state FROM budget_category_state WHERE budget_id=${budgetIds['3']}) || '|'
      || (SELECT lifecycle_state FROM budget_category_state WHERE budget_id=${budgetIds['4']}) || '|'
      || (SELECT starting_kind FROM budget_category_state WHERE month='${destinationMonth}' AND category_id=5) || '|'
      || (SELECT starting_kind FROM budget_category_state WHERE month='${destinationMonth}' AND category_id=6);
  `).stdout.trim(), '1|150.00|inactive|active|recurring_default|copied');
  psql('carryover_mutation_concurrency', `SELECT budget_assert_reconciled(id)
    FROM budget_months WHERE month_start IN (
      date_trunc('month', timezone('Asia/Jerusalem', now()))::date,
      (date_trunc('month', timezone('Asia/Jerusalem', now())) - interval '1 month')::date
    ) ORDER BY id;
  `);
});

test('migration 020 installs exact override domains, ACL boundaries, and append-only provenance', () => {
  createDatabase('month_override_schema');
  psql('month_override_schema', fixture());
  applyOverrideFoundation('month_override_schema');
  assert.equal(psql('month_override_schema', `SELECT
    to_regclass('public.budget_month_overrides') IS NOT NULL,
    to_regclass('public.budget_month_override_events') IS NOT NULL,
    pg_get_constraintdef(oid) LIKE '%monthly_override%'
    FROM pg_constraint WHERE conname='budgets_starting_kind_check';`).stdout.trim(), 't|t|t');
  assert.equal(psql('month_override_schema', `SELECT
    has_table_privilege('anon','budget_month_overrides','INSERT'),
    has_table_privilege('authenticated','budget_month_override_events','UPDATE'),
    has_table_privilege('service_role','budget_month_overrides','SELECT'),
    has_function_privilege('service_role','set_budget_month_override(text,bigint,numeric,uuid,text)','EXECUTE'),
    has_function_privilege('authenticated','set_budget_month_override(text,bigint,numeric,uuid,text)','EXECUTE'),
    has_function_privilege('service_role','validate_budget_month_override()','EXECUTE');`).stdout.trim(), 'f|f|t|t|f|f');
  const invalid = psql('month_override_schema', `
    INSERT INTO categories(id,name,type) VALUES (4,'Income','income');
    SELECT set_budget_month_override('2027-01',4,10,'70000000-0000-4000-8000-000000000001');
  `, true);
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /active expense categories/i);
});

test('uninitialized overrides preserve zero-vs-none and initialize ahead of recurring defaults', () => {
  createDatabase('month_override_initialization');
  psql('month_override_initialization', fixture());
  applyOverrideFoundation('month_override_initialization');
  psql('month_override_initialization', `
    SELECT set_budget_recurring_default(1,1000);
    SELECT add_manual_budget_funding('2027-01',2500,'Future envelope','70000000-0000-4000-8000-000000000010');
    SELECT set_budget_month_override('2027-01',1,1500,'70000000-0000-4000-8000-000000000011');
    SELECT set_budget_month_override('2027-01',2,0,'70000000-0000-4000-8000-000000000012');
  `);
  assert.equal(psql('month_override_initialization', `SELECT
    (SELECT count(*) FROM budgets b JOIN budget_months bm ON bm.id=b.budget_month_id WHERE bm.month_start='2027-01-01') || '|'
    || (SELECT count(*) FROM budget_movements m JOIN budget_operations o ON o.id=m.operation_id JOIN budget_months bm ON bm.id=o.budget_month_id WHERE bm.month_start='2027-01-01') || '|'
    || (SELECT count(*) FROM budget_month_overrides mo JOIN budget_months bm ON bm.id=mo.budget_month_id WHERE bm.month_start='2027-01-01') || '|'
    || (SELECT amount FROM budget_month_overrides mo JOIN budget_months bm ON bm.id=mo.budget_month_id WHERE bm.month_start='2027-01-01' AND category_id=2);
  `).stdout.trim(), '0|0|2|0.00');
  const preview = JSON.parse(psql('month_override_initialization', "SELECT get_budget_recurring_preview('2027-01');").stdout.trim());
  assert.equal(preview.required, '1500.00');
  assert.equal(preview.pending_categories.find((row) => row.category_id === 1).starting_kind, 'monthly_override');
  assert.equal(preview.pending_categories.find((row) => row.category_id === 2).amount, '0.00');
  psql('month_override_initialization', "SELECT set_budget_month_override('2027-01',3,2000,'70000000-0000-4000-8000-000000000014');");
  const insufficient = psql('month_override_initialization', "SELECT initialize_budget_recurring_defaults('2027-01','70000000-0000-4000-8000-000000000015');", true);
  assert.notEqual(insufficient.status, 0);
  assert.match(insufficient.stderr, /MONTH_OVERRIDE_INSUFFICIENT_FUNDS: required 3500.00, available 2500.00, shortfall 1000.00/);
  assert.equal(psql('month_override_initialization', "SELECT count(*) FROM budgets b JOIN budget_months bm ON bm.id=b.budget_month_id WHERE bm.month_start='2027-01-01';").stdout.trim(), '0');
  psql('month_override_initialization', "SELECT remove_budget_month_override('2027-01',3,'70000000-0000-4000-8000-000000000016');");
  psql('month_override_initialization', "SELECT initialize_budget_recurring_defaults('2027-01','70000000-0000-4000-8000-000000000013');");
  assert.equal(psql('month_override_initialization', `SELECT category_id || ':' || starting_amount || ':' || starting_kind
    FROM budget_category_state WHERE month='2027-01' ORDER BY category_id;`).stdout.trim(),
  '1:1500.00:monthly_override\n2:0.00:monthly_override');
  assert.equal(psql('month_override_initialization', `SELECT fallback_base || '|' || fallback_source || '|' || effective_base
    FROM budget_category_base_state WHERE month='2027-01' AND category_id=1;`).stdout.trim(),
  '1000.00|recurring_default|1500.00');
  assert.equal(psql('month_override_initialization', 'SELECT amount FROM budget_recurring_defaults WHERE category_id=1;').stdout.trim(), '1000.00');
});

test('pre-initialization removal is configuration-only and no-recurring removal restores no-active-budget state', () => {
  createDatabase('month_override_removal');
  psql('month_override_removal', fixture());
  applyOverrideFoundation('month_override_removal');
  psql('month_override_removal', `
    SELECT set_budget_month_override('2027-02',1,750,'70000000-0000-4000-8000-000000000020');
    SELECT remove_budget_month_override('2027-02',1,'70000000-0000-4000-8000-000000000021');
  `);
  assert.equal(psql('month_override_removal', `SELECT
    (SELECT count(*) FROM budget_month_overrides) || '|'
    || (SELECT count(*) FROM budget_operations o JOIN budget_months bm ON bm.id=o.budget_month_id WHERE bm.month_start='2027-02-01') || '|'
    || (SELECT count(*) FROM budget_month_override_events WHERE financial_operation_id IS NULL);
  `).stdout.trim(), '0|0|2');

  psql('month_override_removal', `
    SELECT add_manual_budget_funding('2027-03',750,'Month only','70000000-0000-4000-8000-000000000022');
    SELECT set_budget_month_override('2027-03',1,750,'70000000-0000-4000-8000-000000000023');
    SELECT initialize_budget_recurring_defaults('2027-03','70000000-0000-4000-8000-000000000024');
    SELECT remove_budget_month_override('2027-03',1,'70000000-0000-4000-8000-000000000025');
  `);
  assert.equal(psql('month_override_removal', `SELECT starting_amount || '|' || starting_kind || '|' || final_funded || '|' || lifecycle_state
    FROM budget_category_state WHERE month='2027-03' AND category_id=1;`).stdout.trim(),
  '750.00|monthly_override|0.00|inactive');
});

test('initialized override accounting preserves carryover, other adjustments, and immutable starting state', () => {
  createDatabase('month_override_composition');
  const { previousMonth, currentMonth } = fixtureMonths('month_override_composition');
  psql('month_override_composition', fixture());
  applyOverrideFoundation('month_override_composition');
  psql('month_override_composition', `
    SELECT add_manual_budget_funding('${previousMonth}',1000,'Source','70000000-0000-4000-8000-000000000030');
    SELECT establish_funded_budget('${previousMonth}',1,1000,'manual','70000000-0000-4000-8000-000000000031');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES ('${previousMonth}-12','expense',600,1);
    SELECT set_budget_carryover_enabled(1,true);
    SELECT add_manual_budget_funding('${currentMonth}',1600,'Destination','70000000-0000-4000-8000-000000000032');
    SELECT establish_funded_budget('${currentMonth}',1,1000,'manual','70000000-0000-4000-8000-000000000033');
  `);
  const preview = JSON.parse(psql('month_override_composition', `SELECT get_budget_carryover_preview('${currentMonth}');`).stdout.trim());
  psql('month_override_composition', `
    SELECT apply_budget_carryover('${currentMonth}','70000000-0000-4000-8000-000000000034','${preview.fingerprint}');
    SELECT set_budget_month_override('${currentMonth}',1,1500,'70000000-0000-4000-8000-000000000035');
    SELECT add_manual_budget_funding('${currentMonth}',100,'Other adjustment','70000000-0000-4000-8000-000000000036');
    SELECT set_funded_budget_amount((SELECT budget_id FROM budget_category_state WHERE month='${currentMonth}' AND category_id=1),2000,'70000000-0000-4000-8000-000000000037');
    SELECT set_budget_month_override('${currentMonth}',1,1400,'70000000-0000-4000-8000-000000000038');
  `);
  assert.equal(psql('month_override_composition', `SELECT fallback_base || '|' || fallback_source || '|' || effective_base || '|'
    || incoming_carryover || '|' || other_adjustments || '|' || final_funded
    FROM budget_category_base_state WHERE month='${currentMonth}' AND category_id=1;`).stdout.trim(),
  '1000.00|manual|1400.00|400.00|100.00|1900.00');
  assert.equal(psql('month_override_composition', `SELECT starting_amount || '|' || starting_kind
    FROM budget_category_state WHERE month='${currentMonth}' AND category_id=1;`).stdout.trim(), '1000.00|manual');
  psql('month_override_composition', `SELECT remove_budget_month_override('${currentMonth}',1,'70000000-0000-4000-8000-000000000039');`);
  assert.equal(psql('month_override_composition', `SELECT effective_base || '|' || incoming_carryover || '|' || other_adjustments || '|' || final_funded
    FROM budget_category_base_state WHERE month='${currentMonth}' AND category_id=1;`).stdout.trim(),
  '1000.00|400.00|100.00|1500.00');
  assert.equal(psql('month_override_composition', `SELECT available || '|' || total_allocated || '|' || unallocated
    FROM budget_month_funding_state WHERE month='${currentMonth}';`).stdout.trim(), '2100.00|1500.00|600.00');
});

test('release limits clamp negative actuals and reject spent base atomically with exact details', () => {
  createDatabase('month_override_release');
  const { currentMonth } = fixtureMonths('month_override_release');
  psql('month_override_release', fixture());
  applyOverrideFoundation('month_override_release');
  psql('month_override_release', `
    SELECT add_manual_budget_funding('${currentMonth}',1500,'Envelope','70000000-0000-4000-8000-000000000040');
    SELECT establish_funded_budget('${currentMonth}',1,1000,'manual','70000000-0000-4000-8000-000000000041');
    SELECT set_budget_month_override('${currentMonth}',1,1500,'70000000-0000-4000-8000-000000000042');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
      VALUES ('${currentMonth}-05','expense',1200,1);
  `);
  const blocked = psql('month_override_release', `SELECT set_budget_month_override('${currentMonth}',1,1000,'70000000-0000-4000-8000-000000000043');`, true);
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /MONTH_OVERRIDE_RELEASE_BLOCKED: requested release 500.00, eligible release 300.00, shortfall 200.00/);
  assert.equal(psql('month_override_release', `SELECT effective_base || '|' || current_override || '|'
    || (SELECT count(*) FROM budget_month_override_events WHERE request_key='70000000-0000-4000-8000-000000000043')
    FROM budget_category_base_state WHERE month='${currentMonth}' AND category_id=1;`).stdout.trim(), '1500.00|1500.00|0');

  psql('month_override_release', "UPDATE transactions SET total_amount=-100 WHERE category_id=1;");
  psql('month_override_release', `SELECT set_budget_month_override('${currentMonth}',1,0,'70000000-0000-4000-8000-000000000044');`);
  assert.equal(psql('month_override_release', `SELECT base.effective_base || '|' || base.final_funded || '|' || funding.unallocated
    FROM budget_category_base_state base JOIN budget_month_funding_state funding USING (budget_month_id)
    WHERE base.month='${currentMonth}' AND base.category_id=1;`).stdout.trim(), '0.00|0.00|1500.00');
});

test('request retries, conflicts, copy preservation, year rollover, and exact large values are deterministic', () => {
  createDatabase('month_override_edges');
  psql('month_override_edges', fixture());
  applyOverrideFoundation('month_override_edges');
  psql('month_override_edges', `
    SELECT set_budget_month_override('2026-12',1,0,'70000000-0000-4000-8000-000000000050');
    SELECT set_budget_month_override('2026-12',1,0,'70000000-0000-4000-8000-000000000050');
    SELECT set_budget_month_override('2027-01',1,9007199254740993.01,'70000000-0000-4000-8000-000000000051');
    SELECT add_manual_budget_funding('2027-01',9007199254740993.01,'Exact','70000000-0000-4000-8000-000000000052');
    SELECT initialize_budget_recurring_defaults('2027-01','70000000-0000-4000-8000-000000000053');
    SELECT add_manual_budget_funding('2027-02',100,'Copy source','70000000-0000-4000-8000-000000000054');
    SELECT establish_funded_budget('2027-02',1,100,'manual','70000000-0000-4000-8000-000000000055');
    SELECT copy_funded_budget_month('2027-02','2026-12','70000000-0000-4000-8000-000000000056');
  `);
  assert.equal(psql('month_override_edges', `SELECT
    to_char((date '2027-01-01' - interval '1 month')::date,'YYYY-MM') || '|'
    || (SELECT starting_amount::text FROM budget_category_state WHERE month='2027-01' AND category_id=1) || '|'
    || (SELECT count(*) FROM budget_month_override_events WHERE request_key='70000000-0000-4000-8000-000000000050') || '|'
    || (SELECT amount::text FROM budget_month_overrides mo JOIN budget_months bm ON bm.id=mo.budget_month_id WHERE bm.month_start='2026-12-01' AND category_id=1);
  `).stdout.trim(), '2026-12|9007199254740993.01|1|0.00');
  const copy = JSON.parse(psql('month_override_edges', "SELECT copy_funded_budget_month('2027-02','2026-12','70000000-0000-4000-8000-000000000056');").stdout.trim());
  assert.equal(copy.copy_preserved_overrides[0].reason, 'MONTH_OVERRIDE_PRESERVED');
  const conflict = psql('month_override_edges', "SELECT set_budget_month_override('2026-12',1,1,'70000000-0000-4000-8000-000000000050');", true);
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /different month override request/i);
  const historical = psql('month_override_edges', "SELECT set_budget_month_override('2026-08',1,1,'70000000-0000-4000-8000-000000000057');", true);
  assert.notEqual(historical.status, 0);
  assert.match(historical.stderr, /HISTORICAL_MONTH_OVERRIDE_FORBIDDEN/);
});

test('transaction changes serialize before override release and cannot produce a stale safe-release decision', async () => {
  createDatabase('month_override_transaction_race');
  const { currentMonth } = fixtureMonths('month_override_transaction_race');
  psql('month_override_transaction_race', fixture());
  applyOverrideFoundation('month_override_transaction_race');
  psql('month_override_transaction_race', `
    SELECT add_manual_budget_funding('${currentMonth}',1500,'Envelope','70000000-0000-4000-8000-000000000060');
    SELECT establish_funded_budget('${currentMonth}',1,1000,'manual','70000000-0000-4000-8000-000000000061');
    SELECT set_budget_month_override('${currentMonth}',1,1500,'70000000-0000-4000-8000-000000000062');
  `);
  const transaction = psqlAsync('month_override_transaction_race', `BEGIN;
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
      VALUES ('${currentMonth}-10','expense',1200,1);
    SELECT pg_sleep(0.5); COMMIT;`);
  await waitForGrantedTableLock('month_override_transaction_race', 'transactions', 'RowExclusiveLock');
  const release = psqlAsync('month_override_transaction_race',
    `SELECT set_budget_month_override('${currentMonth}',1,1000,'70000000-0000-4000-8000-000000000063');`);
  const [transactionResult, releaseResult] = await Promise.all([transaction, release]);
  assert.equal(transactionResult.status, 0, transactionResult.stderr);
  assert.notEqual(releaseResult.status, 0);
  assert.match(releaseResult.stderr, /MONTH_OVERRIDE_RELEASE_BLOCKED/);
  assert.equal(psql('month_override_transaction_race', `SELECT effective_base || '|'
    || (SELECT count(*) FROM budget_month_override_events WHERE request_key='70000000-0000-4000-8000-000000000063')
    FROM budget_category_base_state WHERE month='${currentMonth}' AND category_id=1;`).stdout.trim(), '1500.00|0');
  psql('month_override_transaction_race', `SELECT budget_assert_reconciled(id)
    FROM budget_months WHERE month_start='${currentMonth}-01';`);
});

test('manual, copied, recurring, and carryover-only snapshots layer overrides without rewriting openings', () => {
  createDatabase('month_override_starting_kinds');
  const { previousMonth, currentMonth, nextMonth } = fixtureMonths('month_override_starting_kinds');
  psql('month_override_starting_kinds', `${fixture()}
    INSERT INTO categories(id,name,type) VALUES (4,'Copied','expense');
  `);
  applyOverrideFoundation('month_override_starting_kinds');
  psql('month_override_starting_kinds', `
    SELECT add_manual_budget_funding('${currentMonth}',3000,'Bases','70000000-0000-4000-8000-000000000070');
    SELECT establish_funded_budget('${currentMonth}',1,500,'manual','70000000-0000-4000-8000-000000000071');
    SELECT set_budget_recurring_default(2,600);
    SELECT initialize_budget_recurring_defaults('${currentMonth}','70000000-0000-4000-8000-000000000072');
    SELECT add_manual_budget_funding('${nextMonth}',700,'Copy source','70000000-0000-4000-8000-000000000073');
    SELECT establish_funded_budget('${nextMonth}',4,700,'manual','70000000-0000-4000-8000-000000000074');
    SELECT copy_funded_budget_month('${nextMonth}','${currentMonth}','70000000-0000-4000-8000-000000000075');
    SELECT set_budget_month_override('${currentMonth}',1,800,'70000000-0000-4000-8000-000000000076');
    SELECT set_budget_month_override('${currentMonth}',2,900,'70000000-0000-4000-8000-000000000077');
    SELECT set_budget_month_override('${currentMonth}',4,1000,'70000000-0000-4000-8000-000000000078');
  `);
  assert.equal(psql('month_override_starting_kinds', `SELECT category_id || ':' || starting_amount || ':' || starting_kind || ':' || effective_base
    FROM budget_category_state JOIN budget_category_base_state USING (budget_id,budget_month_id,month,category_id)
    WHERE month='${currentMonth}' AND category_id IN (1,2,4) ORDER BY category_id;`).stdout.trim(),
  '1:500.00:manual:800.00\n2:600.00:recurring_default:900.00\n4:700.00:copied:1000.00');
  psql('month_override_starting_kinds', `
    SELECT set_budget_recurring_default(2,50);
    SELECT remove_budget_month_override('${currentMonth}',2,'70000000-0000-4000-8000-000000000084');
  `);
  assert.equal(psql('month_override_starting_kinds', `SELECT fallback_base || '|' || effective_base || '|'
    || (SELECT amount FROM budget_recurring_defaults WHERE category_id=2)
    FROM budget_category_base_state WHERE month='${currentMonth}' AND category_id=2;`).stdout.trim(),
  '600.00|600.00|50.00');
  psql('month_override_starting_kinds', `
    SELECT set_budget_carryover_enabled(3,true);
    SELECT add_manual_budget_funding('${previousMonth}',400,'Carry','70000000-0000-4000-8000-000000000079');
    SELECT establish_funded_budget('${previousMonth}',3,400,'manual','70000000-0000-4000-8000-000000000080');
  `);
  const preview = JSON.parse(psql('month_override_starting_kinds', `SELECT get_budget_carryover_preview('${currentMonth}');`).stdout.trim());
  psql('month_override_starting_kinds', `
    SELECT apply_budget_carryover('${currentMonth}','70000000-0000-4000-8000-000000000081','${preview.fingerprint}');
    SELECT set_budget_month_override('${currentMonth}',3,250,'70000000-0000-4000-8000-000000000082');
  `);
  assert.equal(psql('month_override_starting_kinds', `SELECT state.starting_amount || '|' || state.starting_kind || '|' || base.effective_base || '|' || base.incoming_carryover || '|' || state.final_funded
    FROM budget_category_base_state base JOIN budget_category_state state USING (budget_id,budget_month_id,month,category_id)
    WHERE base.month='${currentMonth}' AND base.category_id=3;`).stdout.trim(),
  '0.00|carryover_only|250.00|400.00|650.00');
  psql('month_override_starting_kinds', `SELECT remove_budget_month_override('${currentMonth}',3,'70000000-0000-4000-8000-000000000083');`);
  assert.equal(psql('month_override_starting_kinds', `SELECT effective_base || '|' || incoming_carryover || '|' || final_funded || '|' || lifecycle_state
    FROM budget_category_base_state WHERE month='${currentMonth}' AND category_id=3;`).stdout.trim(),
  '0.00|400.00|400.00|active');
});

test('pending override blocks carryover until override-aware initialization establishes its base', () => {
  createDatabase('month_override_carryover_gate');
  const { previousMonth, currentMonth } = fixtureMonths('month_override_carryover_gate');
  psql('month_override_carryover_gate', fixture());
  applyOverrideFoundation('month_override_carryover_gate');
  psql('month_override_carryover_gate', `
    SELECT add_manual_budget_funding('${previousMonth}',1000,'Source','70000000-0000-4000-8000-000000000090');
    SELECT establish_funded_budget('${previousMonth}',1,1000,'manual','70000000-0000-4000-8000-000000000091');
    SELECT set_budget_carryover_enabled(1,true);
    SELECT add_manual_budget_funding('${currentMonth}',1500,'Destination','70000000-0000-4000-8000-000000000092');
    SELECT set_budget_month_override('${currentMonth}',1,1500,'70000000-0000-4000-8000-000000000093');
  `);
  let preview = JSON.parse(psql('month_override_carryover_gate', `SELECT get_budget_carryover_preview('${currentMonth}');`).stdout.trim());
  assert.equal(preview.ready_count, 0);
  assert.equal(preview.blocked_categories[0].reason, 'MONTH_OVERRIDE_INITIALIZATION_REQUIRED');
  assert.equal(psql('month_override_carryover_gate', `SELECT count(*) FROM budgets b JOIN budget_months bm ON bm.id=b.budget_month_id WHERE bm.month_start='${currentMonth}-01';`).stdout.trim(), '0');
  psql('month_override_carryover_gate', `SELECT initialize_budget_recurring_defaults('${currentMonth}','70000000-0000-4000-8000-000000000094');`);
  preview = JSON.parse(psql('month_override_carryover_gate', `SELECT get_budget_carryover_preview('${currentMonth}');`).stdout.trim());
  assert.equal(preview.ready_count, 1);
  psql('month_override_carryover_gate', `SELECT apply_budget_carryover(
    '${currentMonth}','70000000-0000-4000-8000-000000000095','${preview.fingerprint}');`);
  assert.equal(psql('month_override_carryover_gate', `SELECT state.starting_amount || '|' || state.starting_kind || '|' || base.effective_base || '|' || base.incoming_carryover || '|' || state.final_funded
    FROM budget_category_base_state base JOIN budget_category_state state USING (budget_id,budget_month_id,month,category_id)
    WHERE base.month='${currentMonth}' AND base.category_id=1;`).stdout.trim(),
  '1500.00|monthly_override|1500.00|1000.00|2500.00');
});

test('override, initialization, carryover, copy, and generic adjustment share one deadlock-safe month order', async () => {
  createDatabase('month_override_mutation_concurrency');
  const { previousMonth, currentMonth, nextMonth } = fixtureMonths('month_override_mutation_concurrency');
  psql('month_override_mutation_concurrency', `${fixture()}
    INSERT INTO categories(id,name,type) VALUES (4,'Planned copy','expense');
  `);
  applyOverrideFoundation('month_override_mutation_concurrency');
  psql('month_override_mutation_concurrency', `
    SELECT add_manual_budget_funding('${previousMonth}',200,'Carry source','70000000-0000-4000-8000-000000000100');
    SELECT establish_funded_budget('${previousMonth}',2,200,'manual','70000000-0000-4000-8000-000000000101');
    SELECT set_budget_carryover_enabled(2,true);
    SELECT add_manual_budget_funding('${currentMonth}',2000,'Destination','70000000-0000-4000-8000-000000000102');
    SELECT establish_funded_budget('${currentMonth}',1,200,'manual','70000000-0000-4000-8000-000000000103');
    SELECT establish_funded_budget('${currentMonth}',2,200,'manual','70000000-0000-4000-8000-000000000104');
    SELECT establish_funded_budget('${currentMonth}',3,200,'manual','70000000-0000-4000-8000-000000000105');
    SELECT set_budget_month_override('${currentMonth}',1,300,'70000000-0000-4000-8000-000000000106');
    SELECT set_budget_month_override('${currentMonth}',4,100,'70000000-0000-4000-8000-000000000107');
    SELECT add_manual_budget_funding('${nextMonth}',100,'Copy source','70000000-0000-4000-8000-000000000108');
    SELECT establish_funded_budget('${nextMonth}',4,100,'manual','70000000-0000-4000-8000-000000000109');
  `);
  const preview = JSON.parse(psql('month_override_mutation_concurrency', `SELECT get_budget_carryover_preview('${currentMonth}');`).stdout.trim());
  const category3 = psql('month_override_mutation_concurrency', `SELECT budget_id FROM budget_category_state WHERE month='${currentMonth}' AND category_id=3;`).stdout.trim();
  const results = await Promise.all([
    psqlAsync('month_override_mutation_concurrency', `SELECT apply_budget_carryover('${currentMonth}','70000000-0000-4000-8000-000000000110','${preview.fingerprint}');`),
    psqlAsync('month_override_mutation_concurrency', `SELECT initialize_budget_recurring_defaults('${currentMonth}','70000000-0000-4000-8000-000000000111');`),
    psqlAsync('month_override_mutation_concurrency', `SELECT copy_funded_budget_month('${nextMonth}','${currentMonth}','70000000-0000-4000-8000-000000000112');`),
    psqlAsync('month_override_mutation_concurrency', `SELECT set_budget_month_override('${currentMonth}',1,350,'70000000-0000-4000-8000-000000000113');`),
    psqlAsync('month_override_mutation_concurrency', `SELECT set_funded_budget_amount(${category3},250,'70000000-0000-4000-8000-000000000114');`),
  ]);
  for (const result of results) {
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stderr, /deadlock|40P01/i);
  }
  assert.equal(psql('month_override_mutation_concurrency', `SELECT
    (SELECT effective_base FROM budget_category_base_state WHERE month='${currentMonth}' AND category_id=1) || '|'
    || (SELECT incoming_carryover FROM budget_category_base_state WHERE month='${currentMonth}' AND category_id=2) || '|'
    || (SELECT final_funded FROM budget_category_state WHERE budget_id=${category3}) || '|'
    || (SELECT starting_kind FROM budget_category_state WHERE month='${currentMonth}' AND category_id=4) || '|'
    || (SELECT count(*) FROM budget_month_overrides mo JOIN budget_months bm ON bm.id=mo.budget_month_id WHERE bm.month_start='${currentMonth}-01' AND mo.category_id=4);
  `).stdout.trim(), '350.00|200.00|250.00|monthly_override|1');
  psql('month_override_mutation_concurrency', `SELECT budget_assert_reconciled(id) FROM budget_months WHERE month_start IN ('${previousMonth}-01','${currentMonth}-01') ORDER BY id;`);
});

test('migration 021 maps existing carryover settings to one policy without financial backfill', () => {
  createDatabase('disposition_migration');
  psql('disposition_migration', `${fixture()}
    INSERT INTO categories(id,name,type) VALUES
      (4,'Four','expense'),(5,'Five','expense'),(6,'Six','expense');
  `);
  applyOverrideFoundation('disposition_migration');
  psql('disposition_migration', `
    SELECT set_budget_carryover_enabled(1,true); SELECT set_budget_carryover_enabled(2,true);
    SELECT set_budget_carryover_enabled(3,true); SELECT set_budget_carryover_enabled(4,true);
    SELECT set_budget_carryover_enabled(5,true); SELECT set_budget_carryover_enabled(6,true);
  `);
  psql('disposition_migration', dispositionMigration);
  assert.equal(psql('disposition_migration', `SELECT
    (SELECT count(*) FROM budget_unused_balance_policies WHERE policy='carry_forward') || '|'
    || (SELECT count(*) FROM budget_month_disposition_batches) || '|'
    || (SELECT count(*) FROM budget_unused_disposition_events) || '|'
    || (SELECT count(*) FROM budget_savings_entries) || '|'
    || ((to_regprocedure('public.set_budget_carryover_enabled(bigint,boolean)') IS NULL)::integer)::text;
  `).stdout.trim(), '6|0|0|0|1');
  assert.equal(psql('disposition_migration', `SELECT
    position('unused_return_out' in pg_get_constraintdef(oid))>0,
    position('unused_to_savings' in pg_get_constraintdef(oid))>0
    FROM pg_constraint WHERE conname='budget_operations_operation_type_check';
  `).stdout.trim(), 't|t');
  assert.equal(psql('disposition_migration', 'SELECT count(*) FROM budget_carryover_transfers;').stdout.trim(), '0');
});

test('unified policy is exclusive, preserves unconfigured, and enforces active expense categories', () => {
  createDatabase('disposition_policy');
  psql('disposition_policy', `${fixture()} INSERT INTO categories(id,name,type) VALUES (4,'Income','income');`);
  applyDispositionFoundation('disposition_policy');
  assert.equal(psql('disposition_policy', 'SELECT count(*) FROM budget_unused_balance_policies;').stdout.trim(), '0');
  for (const policy of ['carry_forward', 'savings', 'return_to_unallocated']) {
    psql('disposition_policy', `SELECT set_budget_unused_balance_policy(1,'${policy}');`);
    assert.equal(psql('disposition_policy', 'SELECT policy FROM budget_unused_balance_policies WHERE category_id=1;').stdout.trim(), policy);
    assert.equal(psql('disposition_policy', 'SELECT count(*) FROM budget_unused_balance_policies WHERE category_id=1;').stdout.trim(), '1');
  }
  psql('disposition_policy', 'SELECT set_budget_unused_balance_policy(1,NULL);');
  assert.equal(psql('disposition_policy', 'SELECT count(*) FROM budget_unused_balance_policies;').stdout.trim(), '0');
  assert.match(psql('disposition_policy', "SELECT set_budget_unused_balance_policy(4,'savings');", true).stderr, /active expense/i);
  psql('disposition_policy', 'UPDATE categories SET is_active=false WHERE id=2;');
  assert.match(psql('disposition_policy', "SELECT set_budget_unused_balance_policy(2,'savings');", true).stderr, /active expense/i);
});

test('month-close preview is read-only and a mixed policy batch reconciles all three destinations', () => {
  createDatabase('disposition_mixed');
  psql('disposition_mixed', fixture());
  applyDispositionFoundation('disposition_mixed');
  psql('disposition_mixed', `
    SELECT add_manual_budget_funding(
      to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
      3000,'Source','81000000-0000-4000-8000-000000000001');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1,1000,'manual','81000000-0000-4000-8000-000000000002');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),2,1000,'manual','81000000-0000-4000-8000-000000000003');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),3,1000,'manual','81000000-0000-4000-8000-000000000004');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',400,1),
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',500,2),
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',600,3);
    SELECT set_budget_unused_balance_policy(1,'carry_forward');
    SELECT set_budget_unused_balance_policy(2,'return_to_unallocated');
    SELECT set_budget_unused_balance_policy(3,'savings');
  `);
  const before = psql('disposition_mixed', `SELECT
    (SELECT count(*) FROM budget_months)::text||(SELECT count(*) FROM budgets)::text||
    (SELECT count(*) FROM budget_operations)::text||(SELECT count(*) FROM budget_funding_entries)::text||
    (SELECT count(*) FROM budget_movements)::text||(SELECT count(*) FROM budget_lifecycle_events)::text||
    (SELECT count(*) FROM budget_month_disposition_batches)::text||(SELECT count(*) FROM budget_unused_disposition_events)::text||
    (SELECT count(*) FROM budget_savings_entries)::text;
  `).stdout.trim();
  const preview = JSON.parse(psql('disposition_mixed', `SELECT get_budget_month_disposition_preview(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'));
  `).stdout.trim());
  assert.equal(preview.carry_forward_total, '600.00');
  assert.equal(preview.return_to_unallocated_total, '500.00');
  assert.equal(preview.savings_total, '400.00');
  assert.equal(preview.can_apply, true);
  const after = psql('disposition_mixed', `SELECT
    (SELECT count(*) FROM budget_months)::text||(SELECT count(*) FROM budgets)::text||
    (SELECT count(*) FROM budget_operations)::text||(SELECT count(*) FROM budget_funding_entries)::text||
    (SELECT count(*) FROM budget_movements)::text||(SELECT count(*) FROM budget_lifecycle_events)::text||
    (SELECT count(*) FROM budget_month_disposition_batches)::text||(SELECT count(*) FROM budget_unused_disposition_events)::text||
    (SELECT count(*) FROM budget_savings_entries)::text;
  `).stdout.trim();
  assert.equal(after, before, 'preview created financial or provenance state');

  psql('disposition_mixed', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '81000000-0000-4000-8000-000000000005','${preview.fingerprint}');`);
  const months = psql('disposition_mixed', `SELECT available||':'||total_allocated||':'||unallocated
    FROM budget_month_funding_state
    WHERE month_start>=date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month'
    ORDER BY month_start;
  `).stdout.trim().split('\n');
  assert.deepEqual(months, ['1500.00:1500.00:0.00','1100.00:600.00:500.00']);
  assert.equal(psql('disposition_mixed', 'SELECT balance_text FROM budget_savings_state;').stdout.trim(), '400.00');
  assert.equal(psql('disposition_mixed', 'SELECT count(*) FROM budget_carryover_transfers WHERE reverses_transfer_id IS NULL;').stdout.trim(), '1');
  assert.equal(psql('disposition_mixed', `SELECT
    (SELECT count(*) FROM budgets b JOIN budget_months bm ON bm.id=b.budget_month_id
      WHERE bm.month_start=date_trunc('month',timezone('Asia/Jerusalem',now()))::date AND b.category_id IN(2,3))||'|'
    ||(SELECT count(*) FROM budget_movements m JOIN budget_operations o ON o.id=m.operation_id
      WHERE o.operation_type='unused_return_in')||'|'
    ||(SELECT count(*) FROM budget_lifecycle_events le JOIN budget_operations o ON o.id=le.operation_id
      WHERE o.operation_type='unused_return_in');
  `).stdout.trim(), '0|0|0');
  assert.equal(psql('disposition_mixed', 'SELECT count(*) FROM budget_unused_disposition_events;').stdout.trim(), '3');
  assert.equal(psql('disposition_mixed', `SELECT
    coalesce(sum(amount_delta) FILTER (WHERE source_kind='carryover_transfer'),0)||'|'
    ||coalesce(sum(amount_delta) FILTER (WHERE source_kind='unused_disposition_transfer'),0)||'|'
    ||coalesce(sum(amount_delta) FILTER (WHERE source_kind='savings_transfer'),0)
    FROM budget_funding_entries;`).stdout.trim(), '0.00|0.00|-400.00');
  assert.equal(psql('disposition_mixed', `SELECT coalesce(sum(total_amount),0) FROM transactions WHERE movement_type='expense';`).stdout.trim(), '1500');
  psql('disposition_mixed', 'SELECT budget_assert_reconciled(id) FROM budget_months ORDER BY id;');

  psql('disposition_mixed', 'UPDATE transactions SET total_amount=450 WHERE category_id=1;');
  assert.equal(psql('disposition_mixed', `SELECT amount||'|'||source_raw_actual_snapshot||'|'||source_effective_actual_snapshot
    FROM budget_unused_disposition_events WHERE event_kind='apply' AND category_id=1;
  `).stdout.trim(), '600.00|400.00|400.00');
  psql('disposition_mixed', `SELECT reverse_budget_month_disposition(
    (SELECT id FROM budget_month_disposition_batches WHERE reverses_batch_id IS NULL),
    '81000000-0000-4000-8000-000000000006');`);
  assert.equal(psql('disposition_mixed', `SELECT
    (SELECT balance_text FROM budget_savings_state)||'|'
    ||(SELECT count(*) FROM budget_unused_disposition_events WHERE event_kind='reversal')||'|'
    ||(SELECT available||':'||total_allocated||':'||unallocated FROM budget_month_funding_state
       WHERE month_start=(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date)||'|'
    ||(SELECT available||':'||total_allocated||':'||unallocated FROM budget_month_funding_state
       WHERE month_start=date_trunc('month',timezone('Asia/Jerusalem',now()))::date);
  `).stdout.trim(), '0.00|3|3000.00:3000.00:0.00|0.00:0.00:0.00');
});

test('month close blocks deficits and unbudgeted expenses atomically with stable conflicts', () => {
  createDatabase('disposition_blockers');
  psql('disposition_blockers', fixture());
  applyDispositionFoundation('disposition_blockers');
  psql('disposition_blockers', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),100,'Source','82000000-0000-4000-8000-000000000001');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1,100,'manual','82000000-0000-4000-8000-000000000002');
    SELECT set_budget_unused_balance_policy(1,'savings');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',120,1),
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',25,2);
  `);
  let preview = JSON.parse(psql('disposition_blockers', `SELECT get_budget_month_disposition_preview(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'));`).stdout.trim());
  assert.equal(preview.deficit_blockers.length, 1);
  assert.equal(preview.unbudgeted_expense_blockers.length, 1);
  let failed = psql('disposition_blockers', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '82000000-0000-4000-8000-000000000003','${preview.fingerprint}');`, true);
  assert.match(failed.stderr, /MONTH_DISPOSITION_DEFICITS_UNRESOLVED/);
  assert.equal(psql('disposition_blockers', 'SELECT count(*) FROM budget_month_disposition_batches;').stdout.trim(), '0');
  psql('disposition_blockers', 'DELETE FROM transactions WHERE category_id=1;');
  preview = JSON.parse(psql('disposition_blockers', `SELECT get_budget_month_disposition_preview(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'));`).stdout.trim());
  failed = psql('disposition_blockers', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '82000000-0000-4000-8000-000000000004','${preview.fingerprint}');`, true);
  assert.match(failed.stderr, /MONTH_DISPOSITION_UNBUDGETED_EXPENSES/);
  assert.equal(psql('disposition_blockers', `SELECT
    (SELECT count(*) FROM budget_month_disposition_batches)||'|'||(SELECT count(*) FROM budget_savings_entries);
  `).stdout.trim(), '0|0');
});

test('month-close apply rejects a preview made stale by a concurrent transaction insert', async () => {
  createDatabase('disposition_race');
  psql('disposition_race', fixture());
  applyDispositionFoundation('disposition_race');
  psql('disposition_race', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1000,'Source','83000000-0000-4000-8000-000000000001');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1,1000,'manual','83000000-0000-4000-8000-000000000002');
    SELECT set_budget_unused_balance_policy(1,'savings');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
      VALUES((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',100,1);
  `);
  const preview = JSON.parse(psql('disposition_race', `SELECT get_budget_month_disposition_preview(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'));`).stdout.trim());
  const writer = psqlAsync('disposition_race', `BEGIN;
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
      VALUES((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',100,1);
    SELECT pg_sleep(2); COMMIT;`);
  await waitForGrantedTableLock('disposition_race','public.transactions','RowExclusiveLock');
  const apply = psqlAsync('disposition_race', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '83000000-0000-4000-8000-000000000003','${preview.fingerprint}');`);
  const [writerResult, applyResult] = await Promise.all([writer, apply]);
  assert.equal(writerResult.status, 0, writerResult.stderr);
  assert.notEqual(applyResult.status, 0);
  assert.match(applyResult.stderr, /MONTH_DISPOSITION_PREVIEW_STALE/);
  assert.equal(psql('disposition_race', `SELECT
    (SELECT count(*) FROM budget_month_disposition_batches)||'|'
    ||(SELECT count(*) FROM budget_unused_disposition_events)||'|'
    ||(SELECT count(*) FROM budget_savings_entries);
  `).stdout.trim(), '0|0|0');
  const refreshed = JSON.parse(psql('disposition_race', `SELECT get_budget_month_disposition_preview(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'));`).stdout.trim());
  assert.equal(refreshed.savings_total, '800.00');
  psql('disposition_race', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '83000000-0000-4000-8000-000000000004','${refreshed.fingerprint}');`);
  assert.equal(psql('disposition_race', 'SELECT balance_text FROM budget_savings_state;').stdout.trim(), '800.00');
});

test('transaction update and delete also invalidate approved close material without writes', () => {
  for (const [database, mutation] of [
    ['disposition_stale_update', 'UPDATE transactions SET total_amount=200 WHERE category_id=1'],
    ['disposition_stale_delete', 'DELETE FROM transactions WHERE category_id=1'],
  ]) {
    createDatabase(database);
    psql(database, fixture());
    applyDispositionFoundation(database);
    psql(database, `
      SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1000,'Source','83100000-0000-4000-8000-000000000001');
      SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1,1000,'manual','83100000-0000-4000-8000-000000000002');
      SELECT set_budget_unused_balance_policy(1,'savings');
      INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
        VALUES((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',100,1);
    `);
    const preview = JSON.parse(psql(database, `SELECT get_budget_month_disposition_preview(
      to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'));`).stdout.trim());
    psql(database, `${mutation};`);
    const failed = psql(database, `SELECT apply_budget_month_disposition(
      to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
      '83100000-0000-4000-8000-000000000003','${preview.fingerprint}');`, true);
    assert.match(failed.stderr, /MONTH_DISPOSITION_PREVIEW_STALE/);
    assert.equal(psql(database, `SELECT
      (SELECT count(*) FROM budget_month_disposition_batches)||'|'
      ||(SELECT count(*) FROM budget_unused_disposition_events)||'|'
      ||(SELECT count(*) FROM budget_savings_entries);`).stdout.trim(), '0|0|0');
  }
});

test('negative actual totals are preserved raw but never manufacture additional Savings', () => {
  createDatabase('disposition_negative_actual');
  psql('disposition_negative_actual', fixture());
  applyDispositionFoundation('disposition_negative_actual');
  psql('disposition_negative_actual', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1000,'Source','83200000-0000-4000-8000-000000000001');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1,1000,'manual','83200000-0000-4000-8000-000000000002');
    SELECT set_budget_unused_balance_policy(1,'savings');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
      VALUES((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',-200,1);
  `);
  const preview = JSON.parse(psql('disposition_negative_actual', `SELECT get_budget_month_disposition_preview(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'));`).stdout.trim());
  assert.equal(preview.savings_total,'1000.00');
  assert.equal(preview.categories[0].source_raw_actual,'-200.00');
  assert.equal(preview.categories[0].source_effective_actual,'0.00');
  psql('disposition_negative_actual', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '83200000-0000-4000-8000-000000000003','${preview.fingerprint}');`);
  assert.equal(psql('disposition_negative_actual', `SELECT amount||'|'||source_raw_actual_snapshot||'|'||source_effective_actual_snapshot
    FROM budget_unused_disposition_events;`).stdout.trim(),'1000.00|-200.00|0.00');
});

test('a legitimate no-op month close reserves its request key without financial writes', () => {
  createDatabase('disposition_noop');
  psql('disposition_noop', fixture());
  applyDispositionFoundation('disposition_noop');
  psql('disposition_noop', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),100,'Source','83300000-0000-4000-8000-000000000001');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1,100,'manual','83300000-0000-4000-8000-000000000002');
    SELECT set_budget_unused_balance_policy(1,'savings');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
      VALUES((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',100,1);
  `);
  const preview = JSON.parse(psql('disposition_noop', `SELECT get_budget_month_disposition_preview(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'));`).stdout.trim());
  assert.equal(preview.can_apply,false);
  psql('disposition_noop', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '83300000-0000-4000-8000-000000000003','${preview.fingerprint}');`);
  psql('disposition_noop', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '83300000-0000-4000-8000-000000000003','${preview.fingerprint}');`);
  assert.equal(psql('disposition_noop', `SELECT
    (SELECT count(*) FROM budget_month_disposition_batches)||'|'
    ||(SELECT count(*) FROM budget_unused_disposition_events)||'|'
    ||(SELECT count(*) FROM budget_savings_entries);`).stdout.trim(),'1|0|0');
  assert.match(psql('disposition_noop', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '83300000-0000-4000-8000-000000000003','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');`,true).stderr,
    /different month disposition request/i);
});

test('month-close retries, exact large money, corrections, and destination reversal safety are deterministic', () => {
  createDatabase('disposition_exact_reverse');
  psql('disposition_exact_reverse', `${fixture()} INSERT INTO categories(id,name,type) VALUES(4,'Target','expense');`);
  applyDispositionFoundation('disposition_exact_reverse');
  psql('disposition_exact_reverse', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),9007199254740993.01,'Exact','84000000-0000-4000-8000-000000000001');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1,9007199254740993.01,'manual','84000000-0000-4000-8000-000000000002');
    SELECT set_budget_unused_balance_policy(1,'return_to_unallocated');
  `);
  const preview = JSON.parse(psql('disposition_exact_reverse', `SELECT get_budget_month_disposition_preview(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'));`).stdout.trim());
  assert.equal(preview.return_to_unallocated_total, '9007199254740993.01');
  psql('disposition_exact_reverse', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '84000000-0000-4000-8000-000000000003','${preview.fingerprint}');`);
  psql('disposition_exact_reverse', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '84000000-0000-4000-8000-000000000003','${preview.fingerprint}');`);
  assert.equal(psql('disposition_exact_reverse', 'SELECT count(*) FROM budget_month_disposition_batches;').stdout.trim(), '1');
  assert.match(psql('disposition_exact_reverse', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '84000000-0000-4000-8000-000000000003','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');`, true).stderr, /different month disposition request/i);
  psql('disposition_exact_reverse', `
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM'),4,1,'manual','84000000-0000-4000-8000-000000000004');
  `);
  const blocked = psql('disposition_exact_reverse', `SELECT reverse_budget_month_disposition(
    1,'84000000-0000-4000-8000-000000000005');`, true);
  assert.match(blocked.stderr, /REVERSAL_BLOCKED/);
  assert.equal(psql('disposition_exact_reverse', 'SELECT count(*) FROM budget_unused_disposition_events;').stdout.trim(), '1');
});

test('month-close reversal is compensating and policy ACLs expose only intended service surfaces', () => {
  createDatabase('disposition_reversal_acl');
  psql('disposition_reversal_acl', fixture());
  applyDispositionFoundation('disposition_reversal_acl');
  psql('disposition_reversal_acl', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1000,'Source','85000000-0000-4000-8000-000000000001');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1,1000,'manual','85000000-0000-4000-8000-000000000002');
    SELECT set_budget_unused_balance_policy(1,'savings');
  `);
  const preview = JSON.parse(psql('disposition_reversal_acl', `SELECT get_budget_month_disposition_preview(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'));`).stdout.trim());
  psql('disposition_reversal_acl', `SELECT apply_budget_month_disposition(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),
    '85000000-0000-4000-8000-000000000003','${preview.fingerprint}');
    SELECT reverse_budget_month_disposition(1,'85000000-0000-4000-8000-000000000004');
  `);
  assert.equal(psql('disposition_reversal_acl', `SELECT
    (SELECT balance_text FROM budget_savings_state)||'|'
    ||(SELECT count(*) FROM budget_month_disposition_batches)||'|'
    ||(SELECT count(*) FROM budget_unused_disposition_events)||'|'
    ||(SELECT final_funded FROM budget_category_state WHERE category_id=1);
  `).stdout.trim(), '0.00|2|2|1000.00');
  assert.match(psql('disposition_reversal_acl', 'UPDATE budget_unused_disposition_events SET amount=1;', true).stderr, /append-only/i);
  assert.match(psql('disposition_reversal_acl', 'DELETE FROM budget_savings_entries;', true).stderr, /append-only/i);

  const roles = ['public_probe','anon','authenticated','service_role'];
  const roleArray = `ARRAY[${roles.map((role) => `'${role}'`).join(',')}]::text[]`;
  for (const table of ['budget_unused_balance_policies','budget_unused_balance_policies_read',
    'budget_month_disposition_batches','budget_unused_disposition_events',
    'budget_savings_entries','budget_savings_state','budget_month_disposition_history']) {
    const rows = psql('disposition_reversal_acl', `SELECT role_name,
      has_table_privilege(role_name,'public.${table}','SELECT'),
      has_table_privilege(role_name,'public.${table}','INSERT')
      FROM unnest(${roleArray}) role_name ORDER BY role_name;`).stdout.trim().split('\n');
    for (const row of rows) {
      const [role,read,write] = row.split('|');
      assert.equal(read,role==='service_role'?'t':'f',`${role} read ${table}`);
      assert.equal(write,'f',`${role} write ${table}`);
    }
  }
  for (const table of ['budget_carryover_settings','budget_carryover_settings_read']) {
    assert.equal(psql('disposition_reversal_acl', `SELECT bool_or(
      has_table_privilege(role_name,'public.${table}','SELECT'))
      FROM unnest(${roleArray}) role_name;`).stdout.trim(),'f',table);
  }
  for (const signature of [
    'get_funded_budget_month(text)','set_budget_unused_balance_policy(bigint,text)',
    'get_budget_month_disposition_preview(text)','apply_budget_month_disposition(text,uuid,text,text)',
    'reverse_budget_month_disposition(bigint,uuid,text)'
  ]) {
    const rows = psql('disposition_reversal_acl', `SELECT role_name,
      has_function_privilege(role_name,'public.${signature}','EXECUTE')
      FROM unnest(${roleArray}) role_name ORDER BY role_name;`).stdout.trim().split('\n');
    for (const row of rows) {
      const [role,execute] = row.split('|');
      assert.equal(execute,role==='service_role'?'t':'f',`${role} execute ${signature}`);
    }
  }
  for (const signature of ['budget_month_disposition_candidate_rows(text)',
    'validate_budget_disposition_event()','validate_budget_savings_entry()',
    'get_funded_budget_month_overrides(text)',
    'apply_budget_carryover(text,uuid,text,text)']) {
    assert.equal(psql('disposition_reversal_acl', `SELECT bool_or(
      has_function_privilege(role_name,'public.${signature}','EXECUTE'))
      FROM unnest(${roleArray}) role_name;`).stdout.trim(),'f',signature);
  }
});

test('disposition month-pair validation accepts December to January and pending override blocks carry-forward', () => {
  createDatabase('disposition_boundary_pending');
  psql('disposition_boundary_pending', fixture());
  applyDispositionFoundation('disposition_boundary_pending');
  psql('disposition_boundary_pending', `
    INSERT INTO budget_months(month_start) VALUES('2026-12-01'),('2027-01-01');
    INSERT INTO budget_month_disposition_batches(request_key,request_fingerprint,source_budget_month_id,destination_budget_month_id)
    SELECT '86000000-0000-4000-8000-000000000001','boundary',s.id,d.id
    FROM budget_months s,budget_months d WHERE s.month_start='2026-12-01' AND d.month_start='2027-01-01';
    SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),100,'Source','86000000-0000-4000-8000-000000000002');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1,100,'manual','86000000-0000-4000-8000-000000000003');
    SELECT set_budget_unused_balance_policy(1,'carry_forward');
    SELECT set_budget_month_override(to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM'),1,50,'86000000-0000-4000-8000-000000000004');
    SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),100,'Source 2','86000000-0000-4000-8000-000000000005');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),2,100,'manual','86000000-0000-4000-8000-000000000006');
    SELECT set_budget_unused_balance_policy(2,'carry_forward');
    SELECT set_budget_recurring_default(2,50);
  `);
  assert.equal(psql('disposition_boundary_pending', `SELECT category_id||':'||blocked_reason
    FROM budget_month_disposition_candidate_rows(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'))
    WHERE category_id IN(1,2) ORDER BY category_id;
  `).stdout.trim(), '1:MONTH_OVERRIDE_INITIALIZATION_REQUIRED\n2:RECURRING_INITIALIZATION_REQUIRED');
});

test('month close shares the established lock order with override, copy, adjustment, removal, and reactivation', async () => {
  createDatabase('disposition_mutation_concurrency');
  psql('disposition_mutation_concurrency', `${fixture()}
    INSERT INTO categories(id,name,type) VALUES
      (4,'Reactivated','expense'),(5,'Override','expense'),(6,'Copied','expense');
  `);
  applyDispositionFoundation('disposition_mutation_concurrency');
  psql('disposition_mutation_concurrency', `
    SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1000,'Close source','87000000-0000-4000-8000-000000000001');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM'),1,1000,'manual','87000000-0000-4000-8000-000000000002');
    SELECT set_budget_unused_balance_policy(1,'savings');

    SELECT add_manual_budget_funding(to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM'),1000,'Destination','87000000-0000-4000-8000-000000000003');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM'),2,100,'manual','87000000-0000-4000-8000-000000000004');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM'),3,100,'manual','87000000-0000-4000-8000-000000000005');
    SELECT establish_funded_budget(to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM'),4,100,'manual','87000000-0000-4000-8000-000000000006');
    SELECT remove_funded_budget((SELECT budget_id FROM budget_category_state WHERE category_id=4 AND month=to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM')),'87000000-0000-4000-8000-000000000007');
    SELECT add_manual_budget_funding('2098-02',100,'Copy source','87000000-0000-4000-8000-000000000008');
    SELECT establish_funded_budget('2098-02',6,100,'manual','87000000-0000-4000-8000-000000000009');
  `);
  const sourceMonth = psql('disposition_mutation_concurrency', `SELECT to_char(
    date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  const destinationMonth = psql('disposition_mutation_concurrency', `SELECT to_char(
    date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  const preview = JSON.parse(psql('disposition_mutation_concurrency', `SELECT get_budget_month_disposition_preview('${sourceMonth}');`).stdout.trim());
  const ids = psql('disposition_mutation_concurrency', `SELECT category_id||':'||budget_id FROM budget_category_state
    WHERE month='${destinationMonth}' AND category_id IN(2,3,4) ORDER BY category_id;`).stdout.trim().split('\n')
    .reduce((result,row) => { const [category,budget] = row.split(':'); result[category]=budget; return result; }, {});
  const results = await Promise.all([
    psqlAsync('disposition_mutation_concurrency', `SELECT apply_budget_month_disposition('${sourceMonth}','87000000-0000-4000-8000-000000000010','${preview.fingerprint}');`),
    psqlAsync('disposition_mutation_concurrency', `SELECT set_budget_month_override('${destinationMonth}',5,50,'87000000-0000-4000-8000-000000000011');`),
    psqlAsync('disposition_mutation_concurrency', `SELECT copy_funded_budget_month('2098-02','${destinationMonth}','87000000-0000-4000-8000-000000000012');`),
    psqlAsync('disposition_mutation_concurrency', `SELECT set_funded_budget_amount(${ids['2']},150,'87000000-0000-4000-8000-000000000013');`),
    psqlAsync('disposition_mutation_concurrency', `SELECT remove_funded_budget(${ids['3']},'87000000-0000-4000-8000-000000000014');`),
    psqlAsync('disposition_mutation_concurrency', `SELECT reactivate_funded_budget(${ids['4']},0,'87000000-0000-4000-8000-000000000015');`),
  ]);
  const [closeResult, ...mutationResults] = results;
  for (const result of results) {
    assert.doesNotMatch(result.stderr,/deadlock|40P01/i);
  }
  for (const result of mutationResults) assert.equal(result.status,0,result.stderr);

  const closeApplied = closeResult.status === 0;
  if (!closeApplied) {
    assert.match(closeResult.stderr,/^ERROR:\s+MONTH_DISPOSITION_PREVIEW_STALE:/m);
    assert.equal(psql('disposition_mutation_concurrency', `SELECT
      (SELECT count(*) FROM budget_month_disposition_batches)||'|'
      ||(SELECT count(*) FROM budget_unused_disposition_events)||'|'
      ||(SELECT count(*) FROM budget_savings_entries)||'|'
      ||(SELECT count(*) FROM budget_operations WHERE operation_type IN
          ('unused_return_out','unused_return_in','unused_to_savings','unused_disposition_reversal'))||'|'
      ||(SELECT count(*) FROM budget_funding_entries WHERE source_kind IN
          ('unused_disposition_transfer','savings_transfer'));
    `).stdout.trim(),'0|0|0|0|0');

    const freshPreview = JSON.parse(psql('disposition_mutation_concurrency',
      `SELECT get_budget_month_disposition_preview('${sourceMonth}');`).stdout.trim());
    const currentDestinationUnallocated = psql('disposition_mutation_concurrency', `SELECT unallocated
      FROM budget_month_funding_state WHERE month='${destinationMonth}';`).stdout.trim();
    assert.notEqual(freshPreview.fingerprint,preview.fingerprint);
    assert.equal(freshPreview.destination_unallocated_before,currentDestinationUnallocated);
    assert.equal(freshPreview.can_apply,true);
  }
  assert.equal(psql('disposition_mutation_concurrency', `SELECT
    (SELECT balance_text FROM budget_savings_state)||'|'
    ||(SELECT final_funded FROM budget_category_state WHERE budget_id=${ids['2']})||'|'
    ||(SELECT lifecycle_state FROM budget_category_state WHERE budget_id=${ids['3']})||'|'
    ||(SELECT lifecycle_state FROM budget_category_state WHERE budget_id=${ids['4']})||'|'
    ||(SELECT count(*) FROM budget_month_overrides WHERE category_id=5)||'|'
    ||(SELECT count(*) FROM budget_category_state WHERE month='${destinationMonth}' AND category_id=6);
  `).stdout.trim(),`${closeApplied ? '1000.00' : '0.00'}|150.00|inactive|active|1|1`);
  psql('disposition_mutation_concurrency','SELECT budget_assert_reconciled(id) FROM budget_months ORDER BY id;');
});

test('migration 022 extends the deployed foundation without financial backfill', () => {
  createDatabase('reallocation_migration');
  psql('reallocation_migration', `${fixture()} INSERT INTO budgets(category_id,month,amount) VALUES(1,'2026-08',25);`);
  applyDispositionFoundation('reallocation_migration');
  const before = psql('reallocation_migration', `SELECT
    (SELECT count(*) FROM budgets)||'|'||(SELECT count(*) FROM budget_operations)||'|'
    ||(SELECT count(*) FROM budget_savings_entries);`).stdout.trim();
  psql('reallocation_migration', reallocationMigration);
  assert.equal(psql('reallocation_migration', `SELECT
    to_regclass('public.budget_funding_actions') IS NOT NULL,
    to_regclass('public.budget_funding_action_legs') IS NOT NULL,
    to_regprocedure('public.apply_budget_reallocation(text,text,bigint,text,bigint,numeric,uuid,text,text)') IS NOT NULL,
    to_regprocedure('public.apply_budget_deficit_resolution(text,bigint,jsonb,uuid,text,text)') IS NOT NULL,
    (SELECT count(*) FROM budget_funding_actions),
    (SELECT count(*) FROM budget_funding_action_legs),
    (SELECT count(*) FROM budget_savings_entries WHERE entry_kind IN ('withdrawal','withdrawal_reversal'));
  `).stdout.trim(),'t|t|t|t|0|0|0');
  assert.equal(psql('reallocation_migration', `SELECT
    (SELECT count(*) FROM budgets)||'|'||(SELECT count(*) FROM budget_operations)||'|'
    ||(SELECT count(*) FROM budget_savings_entries);`).stdout.trim(),before);
});

test('planned reallocation supports all three funded movement forms and preserves composition', () => {
  createDatabase('reallocation_forms');
  psql('reallocation_forms', fixture());
  applyReallocationFoundation('reallocation_forms');
  const month = psql('reallocation_forms', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('reallocation_forms', `
    SELECT add_manual_budget_funding('${month}',3000,'test','91000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,1000,'manual','91000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${month}',2,500,'manual','91000000-0000-0000-0000-000000000003');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',200,1);
  `);
  const applyMove = (sourceKind, sourceId, destinationKind, destinationId, amount, key) => {
    const preview = JSON.parse(psql('reallocation_forms', `SELECT get_budget_reallocation_preview(
      '${month}','${sourceKind}',${sourceId ?? 'NULL'},'${destinationKind}',${destinationId ?? 'NULL'},${amount});`).stdout.trim());
    assert.equal(preview.can_apply,true);
    psql('reallocation_forms', `SELECT apply_budget_reallocation('${month}','${sourceKind}',${sourceId ?? 'NULL'},
      '${destinationKind}',${destinationId ?? 'NULL'},${amount},'${key}','${preview.fingerprint}');`);
  };
  applyMove('category',1,'category',2,300,'91000000-0000-0000-0000-000000000004');
  applyMove('unallocated',null,'category',2,100,'91000000-0000-0000-0000-000000000005');
  applyMove('category',2,'unallocated',null,50,'91000000-0000-0000-0000-000000000006');
  assert.equal(psql('reallocation_forms', `SELECT
    (SELECT final_funded FROM budget_category_state WHERE month='${month}' AND category_id=1)||'|'
    ||(SELECT final_funded FROM budget_category_state WHERE month='${month}' AND category_id=2)||'|'
    ||available||'|'||total_allocated||'|'||unallocated
    FROM budget_month_funding_state WHERE month='${month}';`).stdout.trim(),'700.00|850.00|3000.00|1550.00|1450.00');
  const composed = JSON.parse(psql('reallocation_forms', `SELECT get_funded_budget_month('${month}');`).stdout.trim());
  const food = composed.categories.find((row) => row.category_id === 1);
  assert.equal(`${food.starting_amount}|${food.incoming_reallocation_resolution}|${food.outgoing_reallocation}|${food.other_adjustments}`,
    '1000.00|0.00|300.00|0.00');
  assert.equal(psql('reallocation_forms','SELECT count(*) FROM budget_funding_actions;').stdout.trim(),'3');
  psql('reallocation_forms','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('source eligibility clamps negative actuals and rejects spent funding atomically', () => {
  createDatabase('reallocation_eligibility');
  psql('reallocation_eligibility', fixture());
  applyReallocationFoundation('reallocation_eligibility');
  const month = psql('reallocation_eligibility', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('reallocation_eligibility', `
    SELECT add_manual_budget_funding('${month}',2000,'test','92000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,1000,'manual','92000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${month}',2,500,'manual','92000000-0000-0000-0000-000000000003');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',-200,1),
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',500,2);
  `);
  const negative = JSON.parse(psql('reallocation_eligibility', `SELECT get_budget_reallocation_preview('${month}','category',1,'unallocated',NULL,1000);`).stdout.trim());
  assert.equal(`${negative.source_raw_actual}|${negative.source_effective_actual}|${negative.source_capacity}|${negative.can_apply}`,'-200.00|0.00|1000.00|true');
  const spent = JSON.parse(psql('reallocation_eligibility', `SELECT get_budget_reallocation_preview('${month}','category',2,'unallocated',NULL,1);`).stdout.trim());
  assert.equal(`${spent.source_capacity}|${spent.can_apply}|${spent.reason}`,'0.00|false|REALLOCATION_SOURCE_INSUFFICIENT');
  assert.equal(psql('reallocation_eligibility','SELECT count(*) FROM budget_funding_actions;').stdout.trim(),'0');
});

test('multi-source deficit resolution is atomic, partial, exact, and Savings is not an expense', () => {
  createDatabase('deficit_mixed');
  psql('deficit_mixed', fixture());
  applyReallocationFoundation('deficit_mixed');
  const current = psql('deficit_mixed', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  const previous = psql('deficit_mixed', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('deficit_mixed', `
    SELECT add_manual_budget_funding('${previous}',1000,'test','93000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${previous}',3,1000,'manual','93000000-0000-0000-0000-000000000002');
    SELECT set_budget_unused_balance_policy(3,'savings');
  `);
  const close = JSON.parse(psql('deficit_mixed', `SELECT get_budget_month_disposition_preview('${previous}');`).stdout.trim());
  psql('deficit_mixed', `SELECT apply_budget_month_disposition('${previous}','93000000-0000-0000-0000-000000000003','${close.fingerprint}');
    SELECT add_manual_budget_funding('${current}',1500,'test','93000000-0000-0000-0000-000000000004');
    SELECT establish_funded_budget('${current}',1,500,'manual','93000000-0000-0000-0000-000000000005');
    SELECT establish_funded_budget('${current}',2,500,'manual','93000000-0000-0000-0000-000000000006');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',100,1),
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',1000,2);
  `);
  const legs = `jsonb_build_array(
    jsonb_build_object('source_kind','unallocated','amount','100.00'),
    jsonb_build_object('source_kind','category','category_id',1,'amount','150.00'),
    jsonb_build_object('source_kind','savings','amount','100.00'))`;
  const preview = JSON.parse(psql('deficit_mixed', `SELECT get_budget_deficit_resolution_preview('${current}',2,${legs});`).stdout.trim());
  assert.equal(`${preview.deficit}|${preview.requested_resolution}|${preview.remaining_deficit}|${preview.can_apply}`,'500.00|350.00|150.00|true');
  psql('deficit_mixed', `SELECT apply_budget_deficit_resolution('${current}',2,${legs},
    '93000000-0000-0000-0000-000000000007','${preview.fingerprint}');`);
  assert.equal(psql('deficit_mixed', `SELECT
    (SELECT final_funded FROM budget_category_state WHERE month='${current}' AND category_id=1)||'|'
    ||(SELECT final_funded FROM budget_category_state WHERE month='${current}' AND category_id=2)||'|'
    ||(SELECT balance_text FROM budget_savings_state)||'|'||available||'|'||unallocated||'|'
    ||(SELECT sum(total_amount) FROM transactions WHERE movement_type='expense')
    FROM budget_month_funding_state WHERE month='${current}';`).stdout.trim(),'350.00|850.00|900.00|1600.00|400.00|1100');
  assert.equal(psql('deficit_mixed', `SELECT requested_amount||'|'||deficit_before||'|'||deficit_after||'|'
    ||(SELECT count(*) FROM budget_funding_action_legs WHERE action_id=budget_funding_actions.id)
    FROM budget_funding_actions WHERE action_kind='deficit_resolution';`).stdout.trim(),'350.00|500.00|150.00|3');
  psql('deficit_mixed','SELECT budget_assert_reconciled(id) FROM budget_months ORDER BY id;');
});

test('immediately completed unclosed deficits are resolvable but planning, closed, and older months are rejected', () => {
  createDatabase('deficit_lifecycle');
  psql('deficit_lifecycle', fixture());
  applyReallocationFoundation('deficit_lifecycle');
  const current = psql('deficit_lifecycle', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  const previous = psql('deficit_lifecycle', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('deficit_lifecycle', `
    SELECT add_manual_budget_funding('${previous}',1000,'test','94000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${previous}',1,600,'manual','94000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${previous}',2,200,'manual','94000000-0000-0000-0000-000000000003');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',350,2);
  `);
  const plan = JSON.parse(psql('deficit_lifecycle', `SELECT get_budget_reallocation_preview('${previous}','category',1,'category',2,50);`).stdout.trim());
  assert.equal(`${plan.can_apply}|${plan.reason}`,'false|COMPLETED_MONTH_REALLOCATION_FORBIDDEN');
  const legs = `jsonb_build_array(jsonb_build_object('source_kind','category','category_id',1,'amount','100.00'))`;
  const resolution = JSON.parse(psql('deficit_lifecycle', `SELECT get_budget_deficit_resolution_preview('${previous}',2,${legs});`).stdout.trim());
  assert.equal(`${resolution.lifecycle}|${resolution.can_apply}|${resolution.remaining_deficit}`,'immediately_completed_unclosed|true|50.00');
  psql('deficit_lifecycle', `SELECT apply_budget_deficit_resolution('${previous}',2,${legs},
    '94000000-0000-0000-0000-000000000004','${resolution.fingerprint}');`);
  let closePreview = JSON.parse(psql('deficit_lifecycle', `SELECT get_budget_month_disposition_preview('${previous}');`).stdout.trim());
  assert.equal(closePreview.deficit_blockers[0].deficit,'50.00');
  const remainingLeg = `jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','50.00'))`;
  const finalPreview = JSON.parse(psql('deficit_lifecycle', `SELECT get_budget_deficit_resolution_preview('${previous}',2,${remainingLeg});`).stdout.trim());
  psql('deficit_lifecycle', `SELECT apply_budget_deficit_resolution('${previous}',2,${remainingLeg},
    '94000000-0000-0000-0000-000000000005','${finalPreview.fingerprint}');`);
  closePreview = JSON.parse(psql('deficit_lifecycle', `SELECT get_budget_month_disposition_preview('${previous}');`).stdout.trim());
  assert.equal(closePreview.deficit_blockers.length,0);
  psql('deficit_lifecycle', `INSERT INTO budget_months(month_start) VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date) ON CONFLICT DO NOTHING;
    INSERT INTO budget_month_disposition_batches(request_key,request_fingerprint,source_budget_month_id,destination_budget_month_id)
    SELECT '94000000-0000-0000-0000-000000000006','close-marker',s.id,d.id FROM budget_months s,budget_months d
    WHERE s.month_start=(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date
      AND d.month_start=date_trunc('month',timezone('Asia/Jerusalem',now()))::date;`);
  const closed = JSON.parse(psql('deficit_lifecycle', `SELECT get_budget_deficit_resolution_preview('${previous}',2,${remainingLeg});`).stdout.trim());
  assert.equal(`${closed.lifecycle}|${closed.reason}`,'closed|BUDGET_MONTH_ALREADY_CLOSED');
  psql('deficit_lifecycle', `INSERT INTO budget_month_disposition_batches(
      request_key,request_fingerprint,source_budget_month_id,destination_budget_month_id,reverses_batch_id)
    SELECT '94000000-0000-0000-0000-000000000007','close-reversal',source_budget_month_id,
      destination_budget_month_id,id FROM budget_month_disposition_batches
    WHERE request_key='94000000-0000-0000-0000-000000000006';`);
  assert.equal(psql('deficit_lifecycle', `SELECT budget_action_month_lifecycle('${previous}');`).stdout.trim(),'closed');
  const older = psql('deficit_lifecycle', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '2 months','YYYY-MM');`).stdout.trim();
  assert.equal(psql('deficit_lifecycle', `SELECT budget_action_month_lifecycle('${older}');`).stdout.trim(),'historical_forbidden');
});

test('no-budget, inactive, and globally inactive deficit destinations are rejected without writes', () => {
  createDatabase('deficit_destinations');
  psql('deficit_destinations', fixture());
  applyReallocationFoundation('deficit_destinations');
  const month = psql('deficit_destinations', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('deficit_destinations', `
    SELECT add_manual_budget_funding('${month}',1000,'test','95000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,500,'manual','95000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${month}',2,0,'manual','95000000-0000-0000-0000-000000000003');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',50,2),
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',50,3);
  `);
  const leg = `jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','10.00'))`;
  assert.equal(JSON.parse(psql('deficit_destinations', `SELECT get_budget_deficit_resolution_preview('${month}',3,${leg});`).stdout.trim()).reason,'NO_BUDGET_DESTINATION');
  const explicitZero = JSON.parse(psql('deficit_destinations', `SELECT get_budget_deficit_resolution_preview('${month}',2,${leg});`).stdout.trim());
  assert.equal(`${explicitZero.current_funded}|${explicitZero.deficit}|${explicitZero.can_apply}`,'0.00|50.00|true');
  psql('deficit_destinations', `SELECT remove_funded_budget((SELECT budget_id FROM budget_category_state WHERE month='${month}' AND category_id=2),'95000000-0000-0000-0000-000000000004');`);
  assert.equal(JSON.parse(psql('deficit_destinations', `SELECT get_budget_deficit_resolution_preview('${month}',2,${leg});`).stdout.trim()).reason,'DESTINATION_BUDGET_NOT_ACTIVE');
  psql('deficit_destinations', `SELECT reactivate_funded_budget((SELECT budget_id FROM budget_category_state WHERE month='${month}' AND category_id=2),0,'95000000-0000-0000-0000-000000000005'); UPDATE categories SET is_active=false WHERE id=2;`);
  assert.equal(JSON.parse(psql('deficit_destinations', `SELECT get_budget_deficit_resolution_preview('${month}',2,${leg});`).stdout.trim()).reason,'DESTINATION_BUDGET_NOT_ACTIVE');
  assert.equal(psql('deficit_destinations','SELECT count(*) FROM budget_funding_actions;').stdout.trim(),'0');
});

test('transaction changes stale an approved resolution and leave zero partial provenance', () => {
  createDatabase('deficit_stale');
  psql('deficit_stale', fixture());
  applyReallocationFoundation('deficit_stale');
  const month = psql('deficit_stale', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('deficit_stale', `
    SELECT add_manual_budget_funding('${month}',1000,'test','96000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,500,'manual','96000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${month}',2,300,'manual','96000000-0000-0000-0000-000000000003');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',500,2);
  `);
  const legs = `jsonb_build_array(jsonb_build_object('source_kind','category','category_id',1,'amount','100.00'))`;
  const preview = JSON.parse(psql('deficit_stale', `SELECT get_budget_deficit_resolution_preview('${month}',2,${legs});`).stdout.trim());
  psql('deficit_stale', `INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',25,1);`);
  const failed = psql('deficit_stale', `SELECT apply_budget_deficit_resolution('${month}',2,${legs},
    '96000000-0000-0000-0000-000000000004','${preview.fingerprint}');`,true);
  assert.match(failed.stderr,/DEFICIT_RESOLUTION_PREVIEW_STALE/);
  assert.equal(psql('deficit_stale', `SELECT
    (SELECT count(*) FROM budget_funding_actions)||'|'||(SELECT count(*) FROM budget_funding_action_legs)||'|'
    ||(SELECT count(*) FROM budget_operations WHERE operation_type='deficit_resolution')||'|'
    ||(SELECT count(*) FROM budget_movements WHERE operation_id IN (SELECT id FROM budget_operations WHERE operation_type='deficit_resolution'));
  `).stdout.trim(),'0|0|0|0');
});

test('funding actions are append-only, service-role bounded, reversible, and exact above 2^53', () => {
  createDatabase('reallocation_acl_exact');
  psql('reallocation_acl_exact', fixture());
  applyReallocationFoundation('reallocation_acl_exact');
  const month = psql('reallocation_acl_exact', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('reallocation_acl_exact', `
    SELECT add_manual_budget_funding('${month}',9007199254740993.99,'test','97000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,9007199254740993.00,'manual','97000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${month}',2,0,'manual','97000000-0000-0000-0000-000000000003');
  `);
  const preview = JSON.parse(psql('reallocation_acl_exact', `SELECT get_budget_reallocation_preview('${month}','category',1,'category',2,0.99);`).stdout.trim());
  psql('reallocation_acl_exact', `SELECT apply_budget_reallocation('${month}','category',1,'category',2,0.99,
    '97000000-0000-0000-0000-000000000004','${preview.fingerprint}');`);
  assert.equal(psql('reallocation_acl_exact', `SELECT final_funded FROM budget_category_state WHERE month='${month}' ORDER BY category_id;`).stdout.trim(),'9007199254740992.01\n0.99');
  psql('reallocation_acl_exact', `SELECT reverse_budget_funding_action((SELECT id FROM budget_funding_actions WHERE action_kind='planned_reallocation'),
    '97000000-0000-0000-0000-000000000005');`);
  assert.equal(psql('reallocation_acl_exact', `SELECT final_funded FROM budget_category_state WHERE month='${month}' ORDER BY category_id;`).stdout.trim(),'9007199254740993.00\n0.00');
  const spentPreview = JSON.parse(psql('reallocation_acl_exact', `SELECT get_budget_reallocation_preview('${month}','category',1,'category',2,0.50);`).stdout.trim());
  psql('reallocation_acl_exact', `SELECT apply_budget_reallocation('${month}','category',1,'category',2,0.50,
    '97000000-0000-0000-0000-000000000006','${spentPreview.fingerprint}');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',0.25,2);`);
  const blockedReversal = psql('reallocation_acl_exact', `SELECT reverse_budget_funding_action(
    (SELECT max(id) FROM budget_funding_actions WHERE action_kind='planned_reallocation'),
    '97000000-0000-0000-0000-000000000007');`,true);
  assert.match(blockedReversal.stderr,/FUNDING_ACTION_REVERSAL_BLOCKED/);
  assert.equal(psql('reallocation_acl_exact', `SELECT count(*) FROM budget_funding_actions WHERE action_kind='reversal';`).stdout.trim(),'1');
  assert.match(psql('reallocation_acl_exact','UPDATE budget_funding_actions SET applied_amount=1;',true).stderr,/append-only/);
  assert.match(psql('reallocation_acl_exact','DELETE FROM budget_funding_action_legs;',true).stderr,/append-only/);
  for (const role of ['anon','authenticated']) {
    assert.equal(psql('reallocation_acl_exact', `SELECT has_table_privilege('${role}','budget_funding_actions','INSERT');`).stdout.trim(),'f');
    assert.equal(psql('reallocation_acl_exact', `SELECT has_function_privilege('${role}',
      'apply_budget_deficit_resolution(text,bigint,jsonb,uuid,text,text)','EXECUTE');`).stdout.trim(),'f');
  }
  assert.equal(psql('reallocation_acl_exact', `SELECT has_function_privilege('service_role',
    'apply_budget_deficit_resolution(text,bigint,jsonb,uuid,text,text)','EXECUTE');`).stdout.trim(),'t');
  assert.equal(psql('reallocation_acl_exact', `SELECT has_function_privilege('service_role',
    'validate_budget_funding_action()','EXECUTE');`).stdout.trim(),'f');
});

test('funding action previews are read-only and apply retries are idempotent with conflicting keys rejected', () => {
  createDatabase('reallocation_idempotency');
  psql('reallocation_idempotency', fixture());
  applyReallocationFoundation('reallocation_idempotency');
  const month = psql('reallocation_idempotency', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('reallocation_idempotency', `
    SELECT add_manual_budget_funding('${month}',1000,'test','98000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,500,'manual','98000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${month}',2,300,'manual','98000000-0000-0000-0000-000000000003');
  `);
  const before = psql('reallocation_idempotency', `SELECT
    (SELECT count(*) FROM budget_operations)||'|'||(SELECT count(*) FROM budget_movements)||'|'
    ||(SELECT count(*) FROM budget_funding_actions)||'|'||(SELECT count(*) FROM budget_funding_action_legs);`).stdout.trim();
  const preview = JSON.parse(psql('reallocation_idempotency', `SELECT get_budget_reallocation_preview(
    '${month}','category',1,'category',2,100);`).stdout.trim());
  assert.equal(psql('reallocation_idempotency', `SELECT
    (SELECT count(*) FROM budget_operations)||'|'||(SELECT count(*) FROM budget_movements)||'|'
    ||(SELECT count(*) FROM budget_funding_actions)||'|'||(SELECT count(*) FROM budget_funding_action_legs);`).stdout.trim(),before);
  const applySql = `SELECT apply_budget_reallocation('${month}','category',1,'category',2,100,
    '98000000-0000-0000-0000-000000000004','${preview.fingerprint}');`;
  psql('reallocation_idempotency', applySql);
  psql('reallocation_idempotency', applySql);
  assert.equal(psql('reallocation_idempotency', `SELECT
    (SELECT count(*) FROM budget_operations WHERE operation_type='budget_reallocation')||'|'
    ||(SELECT count(*) FROM budget_funding_actions)||'|'||(SELECT count(*) FROM budget_funding_action_legs);`).stdout.trim(),'1|1|1');
  const conflict = psql('reallocation_idempotency', `SELECT apply_budget_reallocation('${month}','category',1,'category',2,50,
    '98000000-0000-0000-0000-000000000004','00000000000000000000000000000000');`,true);
  assert.match(conflict.stderr,/request_key was already used/);
  assert.equal(psql('reallocation_idempotency','SELECT count(*) FROM budget_funding_actions;').stdout.trim(),'1');
});

test('over-resolution and insufficient legs fail atomically without consuming Savings or funding', () => {
  createDatabase('deficit_atomic_reject');
  psql('deficit_atomic_reject', fixture());
  applyReallocationFoundation('deficit_atomic_reject');
  const month = psql('deficit_atomic_reject', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('deficit_atomic_reject', `
    SELECT add_manual_budget_funding('${month}',500,'test','99000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,100,'manual','99000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${month}',2,300,'manual','99000000-0000-0000-0000-000000000003');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',350,2);
  `);
  for (const [legs,reason,key] of [
    [`jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','60.00'))`,'DEFICIT_RESOLUTION_EXCEEDS_DEFICIT','99000000-0000-0000-0000-000000000004'],
    [`jsonb_build_array(jsonb_build_object('source_kind','savings','amount','10.00'))`,'SAVINGS_INSUFFICIENT','99000000-0000-0000-0000-000000000005'],
    [`jsonb_build_array(jsonb_build_object('source_kind','category','category_id',1,'amount','101.00'))`,'DEFICIT_SOURCE_INSUFFICIENT','99000000-0000-0000-0000-000000000006'],
  ]) {
    const preview = JSON.parse(psql('deficit_atomic_reject', `SELECT get_budget_deficit_resolution_preview('${month}',2,${legs});`).stdout.trim());
    assert.equal(preview.reason,reason);
    const failed = psql('deficit_atomic_reject', `SELECT apply_budget_deficit_resolution('${month}',2,${legs},'${key}','${preview.fingerprint}');`,true);
    assert.match(failed.stderr,new RegExp(reason));
  }
  assert.equal(psql('deficit_atomic_reject', `SELECT
    (SELECT count(*) FROM budget_funding_actions)||'|'||(SELECT count(*) FROM budget_funding_action_legs)||'|'
    ||(SELECT balance_text FROM budget_savings_state)||'|'||(SELECT final_funded FROM budget_category_state WHERE month='${month}' AND category_id=2);`).stdout.trim(),'0|0|0.00|300.00');
});

test('concurrent funding mutation either precedes an exact resolution or makes its preview stale without deadlock', async () => {
  createDatabase('deficit_funding_concurrency');
  psql('deficit_funding_concurrency', fixture());
  applyReallocationFoundation('deficit_funding_concurrency');
  const month = psql('deficit_funding_concurrency', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('deficit_funding_concurrency', `
    SELECT add_manual_budget_funding('${month}',500,'test','99100000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,100,'manual','99100000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${month}',2,300,'manual','99100000-0000-0000-0000-000000000003');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',400,2);
  `);
  const legs = `jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','100.00'))`;
  const preview = JSON.parse(psql('deficit_funding_concurrency', `SELECT get_budget_deficit_resolution_preview('${month}',2,${legs});`).stdout.trim());
  const [funding, resolution] = await Promise.all([
    psqlAsync('deficit_funding_concurrency', `SET statement_timeout='5s'; SELECT add_manual_budget_funding(
      '${month}',50,'concurrent','99100000-0000-0000-0000-000000000004');`),
    psqlAsync('deficit_funding_concurrency', `SET statement_timeout='5s'; SELECT apply_budget_deficit_resolution(
      '${month}',2,${legs},'99100000-0000-0000-0000-000000000005','${preview.fingerprint}');`),
  ]);
  assert.equal(funding.status,0,funding.stderr);
  assert.ok(resolution.status===0 || /DEFICIT_RESOLUTION_PREVIEW_STALE/.test(resolution.stderr),resolution.stderr);
  const actionCount = Number(psql('deficit_funding_concurrency', `SELECT count(*) FROM budget_funding_actions WHERE action_kind='deficit_resolution';`).stdout.trim());
  assert.equal(actionCount,resolution.status===0 ? 1 : 0);
  assert.equal(psql('deficit_funding_concurrency', `SELECT available||'|'||total_allocated||'|'||unallocated
    FROM budget_month_funding_state WHERE month='${month}';`).stdout.trim(),resolution.status===0 ? '550.00|500.00|50.00' : '550.00|400.00|150.00');
  psql('deficit_funding_concurrency','SELECT budget_assert_reconciled(id) FROM budget_months;');
  if (resolution.status!==0) {
    const fresh = JSON.parse(psql('deficit_funding_concurrency', `SELECT get_budget_deficit_resolution_preview('${month}',2,${legs});`).stdout.trim());
    assert.notEqual(fresh.fingerprint,preview.fingerprint);
    assert.equal(fresh.unallocated_capacity,'150.00');
  }
});

test('migration 023 adds bounded append-only resolution objects without historical backfill', () => {
  createDatabase('unbudgeted_migration');
  psql('unbudgeted_migration', fixture());
  applyUnbudgetedResolutionFoundation('unbudgeted_migration');
  assert.equal(psql('unbudgeted_migration', `SELECT
    (SELECT count(*) FROM budget_unbudgeted_resolution_events)||'|'
    ||(SELECT count(*) FROM budgets WHERE starting_kind='unbudgeted_resolution')||'|'
    ||(SELECT count(*) FROM budget_funding_actions WHERE action_kind='unbudgeted_resolution')||'|'
    ||has_function_privilege('service_role','apply_budget_unbudgeted_resolution(text,bigint,numeric,jsonb,uuid,text,text)','EXECUTE')||'|'
    ||has_function_privilege('authenticated','apply_budget_unbudgeted_resolution(text,bigint,numeric,jsonb,uuid,text,text)','EXECUTE')||'|'
    ||has_function_privilege('service_role','budget_funding_source_rows(text,bigint)','EXECUTE');
  `).stdout.trim(),'0|0|0|true|false|false');
  assert.match(psql('unbudgeted_migration', `INSERT INTO budget_unbudgeted_resolution_events(
    operation_id,budget_month_id,category_id,budget_id,event_kind,resolution_mode,
    raw_actual_snapshot,existing_funded_snapshot,applied_funding,resulting_final_funded,resulting_deficit)
    VALUES(1,1,1,1,'apply','created',1,0,0,0,1);`,true).stderr,/provenance|permission|foreign key|violates/i);
});

test('missing no-budget spending becomes a zero-opening snapshot with atomic partial multi-source funding', () => {
  createDatabase('unbudgeted_missing_partial');
  psql('unbudgeted_missing_partial', fixture());
  applyUnbudgetedResolutionFoundation('unbudgeted_missing_partial');
  const month = psql('unbudgeted_missing_partial', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('unbudgeted_missing_partial', `
    SELECT add_manual_budget_funding('${month}',1000,'test','a1000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,400,'manual','a1000000-0000-0000-0000-000000000002');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',500,3);
  `);
  const legs = `jsonb_build_array(
    jsonb_build_object('source_kind','unallocated','amount','100.00'),
    jsonb_build_object('source_kind','category','category_id',1,'amount','100.00'))`;
  const preview = JSON.parse(psql('unbudgeted_missing_partial', `SELECT get_budget_unbudgeted_resolution_preview('${month}',3,200,${legs});`).stdout.trim());
  assert.equal(`${preview.resolution_mode}|${preview.raw_actual}|${preview.resulting_funded}|${preview.remaining_deficit}|${preview.can_apply}`,'created|500.00|200.00|300.00|true');
  psql('unbudgeted_missing_partial', `SELECT apply_budget_unbudgeted_resolution('${month}',3,200,${legs},
    'a1000000-0000-0000-0000-000000000003','${preview.fingerprint}');`);
  assert.equal(psql('unbudgeted_missing_partial', `SELECT starting_amount||'|'||starting_kind||'|'||final_funded||'|'
    ||(SELECT coalesce(sum(total_amount),0) FROM transactions WHERE movement_type='expense' AND category_id=3)||'|'
    ||greatest((SELECT coalesce(sum(total_amount),0) FROM transactions WHERE movement_type='expense' AND category_id=3)-final_funded,0)
    FROM budget_category_state WHERE month='${month}' AND category_id=3;`).stdout.trim(),'0.00|unbudgeted_resolution|200.00|500|300.00');
  assert.equal(psql('unbudgeted_missing_partial', `SELECT
    (SELECT count(*) FROM budget_funding_action_legs l JOIN budget_funding_actions a ON a.id=l.action_id WHERE a.action_kind='unbudgeted_resolution')||'|'
    ||(SELECT incoming_unbudgeted_resolution FROM budget_category_funding_action_state a JOIN budget_category_state s USING(budget_id) WHERE s.month='${month}' AND s.category_id=3);
  `).stdout.trim(),'2|200.00');
  const close = JSON.parse(psql('unbudgeted_missing_partial', `SELECT get_budget_month_disposition_preview('${month}');`).stdout.trim());
  assert.equal(close.deficit_blockers[0].deficit,'300.00');
  psql('unbudgeted_missing_partial','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('inactive no-budget snapshot is explicitly reactivated with retained funding and zero additional funding', () => {
  createDatabase('unbudgeted_reactivate');
  psql('unbudgeted_reactivate', fixture());
  applyUnbudgetedResolutionFoundation('unbudgeted_reactivate');
  const month = psql('unbudgeted_reactivate', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('unbudgeted_reactivate', `
    SELECT add_manual_budget_funding('${month}',500,'test','a2000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',3,300,'manual','a2000000-0000-0000-0000-000000000002');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',200,3);
    SELECT remove_funded_budget((SELECT budget_id FROM budget_category_state WHERE month='${month}' AND category_id=3),'a2000000-0000-0000-0000-000000000003');
  `);
  const preview = JSON.parse(psql('unbudgeted_reactivate', `SELECT get_budget_unbudgeted_resolution_preview('${month}',3,0,'[]');`).stdout.trim());
  assert.equal(`${preview.resolution_mode}|${preview.existing_funded}|${preview.can_apply}`,'reactivated|200.00|true');
  psql('unbudgeted_reactivate', `SELECT apply_budget_unbudgeted_resolution('${month}',3,0,'[]',
    'a2000000-0000-0000-0000-000000000004','${preview.fingerprint}');`);
  assert.equal(psql('unbudgeted_reactivate', `SELECT starting_amount||'|'||starting_kind||'|'||lifecycle_state||'|'||final_funded
    FROM budget_category_state WHERE month='${month}' AND category_id=3;`).stdout.trim(),'300.00|manual|active|200.00');
  assert.equal(psql('unbudgeted_reactivate', `SELECT resolution_mode||'|'||applied_funding||'|'||(funding_action_id IS NULL)
    FROM budget_unbudgeted_resolution_events;`).stdout.trim(),'reactivated|0.00|true');
});

test('resolution enforces actual cap, pending overrides, category validity, and duplicate source rules', () => {
  createDatabase('unbudgeted_validation');
  psql('unbudgeted_validation', fixture());
  applyUnbudgetedResolutionFoundation('unbudgeted_validation');
  const month = psql('unbudgeted_validation', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('unbudgeted_validation', `
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',100,3);
    INSERT INTO budget_months(month_start) VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date) ON CONFLICT DO NOTHING;
    INSERT INTO budget_month_overrides(budget_month_id,category_id,amount)
    SELECT id,3,50 FROM budget_months WHERE month_start=date_trunc('month',timezone('Asia/Jerusalem',now()))::date;
  `);
  let result = JSON.parse(psql('unbudgeted_validation', `SELECT get_budget_unbudgeted_resolution_preview('${month}',3,50,
    jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','50.00')));`).stdout.trim());
  assert.equal(result.reason,'UNBUDGETED_RESOLUTION_PENDING_OVERRIDE');
  psql('unbudgeted_validation','DELETE FROM budget_month_overrides;');
  result = JSON.parse(psql('unbudgeted_validation', `SELECT get_budget_unbudgeted_resolution_preview('${month}',3,101,
    jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','101.00')));`).stdout.trim());
  assert.equal(result.reason,'UNBUDGETED_RESOLUTION_EXCEEDS_ACTUAL');
  const duplicate = psql('unbudgeted_validation', `SELECT get_budget_unbudgeted_resolution_preview('${month}',3,20,
    jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','10.00'),jsonb_build_object('source_kind','unallocated','amount','10.00')));`,true);
  assert.match(duplicate.stderr,/Duplicate unbudgeted funding source/);
  psql('unbudgeted_validation', `UPDATE categories SET is_active=false WHERE id=3;`);
  result = JSON.parse(psql('unbudgeted_validation', `SELECT get_budget_unbudgeted_resolution_preview('${month}',3,10,
    jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','10.00')));`).stdout.trim());
  assert.equal(result.reason,'CATEGORY_NOT_ACTIVE');
});

test('transaction changes make an approved unbudgeted preview stale with zero partial writes', () => {
  createDatabase('unbudgeted_stale');
  psql('unbudgeted_stale', fixture());
  applyUnbudgetedResolutionFoundation('unbudgeted_stale');
  const month = psql('unbudgeted_stale', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('unbudgeted_stale', `SELECT add_manual_budget_funding('${month}',500,'test','a3000000-0000-0000-0000-000000000001');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',200,3);`);
  const legs = `jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','100.00'))`;
  const preview = JSON.parse(psql('unbudgeted_stale', `SELECT get_budget_unbudgeted_resolution_preview('${month}',3,100,${legs});`).stdout.trim());
  psql('unbudgeted_stale',`UPDATE transactions SET total_amount=250 WHERE category_id=3;`);
  const failed = psql('unbudgeted_stale', `SELECT apply_budget_unbudgeted_resolution('${month}',3,100,${legs},
    'a3000000-0000-0000-0000-000000000002','${preview.fingerprint}');`,true);
  assert.match(failed.stderr,/UNBUDGETED_RESOLUTION_PREVIEW_STALE/);
  assert.equal(psql('unbudgeted_stale', `SELECT
    (SELECT count(*) FROM budgets WHERE category_id=3)||'|'||(SELECT count(*) FROM budget_unbudgeted_resolution_events)||'|'
    ||(SELECT count(*) FROM budget_funding_actions WHERE action_kind='unbudgeted_resolution');`).stdout.trim(),'0|0|0');
  const fresh = JSON.parse(psql('unbudgeted_stale', `SELECT get_budget_unbudgeted_resolution_preview('${month}',3,100,${legs});`).stdout.trim());
  assert.equal(fresh.raw_actual,'250.00');
});

test('mixed Savings resolution is exact, idempotent, reversible, and preserves expense totals', () => {
  createDatabase('unbudgeted_savings_exact');
  psql('unbudgeted_savings_exact', fixture());
  applyUnbudgetedResolutionFoundation('unbudgeted_savings_exact');
  const current = psql('unbudgeted_savings_exact', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  const previous = psql('unbudgeted_savings_exact', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('unbudgeted_savings_exact', `
    SELECT add_manual_budget_funding('${previous}',300,'test','a4000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${previous}',1,300,'manual','a4000000-0000-0000-0000-000000000002');
    SELECT set_budget_unused_balance_policy(1,'savings');
  `);
  const close = JSON.parse(psql('unbudgeted_savings_exact',`SELECT get_budget_month_disposition_preview('${previous}');`).stdout.trim());
  psql('unbudgeted_savings_exact',`SELECT apply_budget_month_disposition('${previous}','a4000000-0000-0000-0000-000000000003','${close.fingerprint}');
    SELECT add_manual_budget_funding('${current}',9007199254740993.99,'test','a4000000-0000-0000-0000-000000000004');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',9007199254740993.99,3);`);
  const legs = `jsonb_build_array(
    jsonb_build_object('source_kind','unallocated','amount','9007199254740893.99'),
    jsonb_build_object('source_kind','savings','amount','100.00'))`;
  const preview = JSON.parse(psql('unbudgeted_savings_exact',`SELECT get_budget_unbudgeted_resolution_preview('${current}',3,9007199254740993.99,${legs});`).stdout.trim());
  assert.equal(`${preview.can_apply}|${preview.remaining_deficit}`,'true|0.00');
  const applySql = `SELECT apply_budget_unbudgeted_resolution('${current}',3,9007199254740993.99,${legs},
    'a4000000-0000-0000-0000-000000000005','${preview.fingerprint}');`;
  psql('unbudgeted_savings_exact',applySql); psql('unbudgeted_savings_exact',applySql);
  assert.equal(psql('unbudgeted_savings_exact',`SELECT final_funded||'|'
    ||(SELECT sum(total_amount) FROM transactions WHERE category_id=3)||'|'||(SELECT balance_text FROM budget_savings_state)
    FROM budget_category_state WHERE month='${current}' AND category_id=3;`).stdout.trim(),'9007199254740993.99|9007199254740993.99|200.00');
  assert.equal(psql('unbudgeted_savings_exact',`SELECT count(*) FROM budget_unbudgeted_resolution_events WHERE event_kind='apply';`).stdout.trim(),'1');
  psql('unbudgeted_savings_exact',`SELECT reverse_budget_unbudgeted_resolution((SELECT id FROM budget_unbudgeted_resolution_events WHERE event_kind='apply'),
    'a4000000-0000-0000-0000-000000000006');`);
  assert.equal(psql('unbudgeted_savings_exact',`SELECT lifecycle_state||'|'||(SELECT balance_text FROM budget_savings_state)
    FROM budget_category_state WHERE month='${current}' AND category_id=3;`).stdout.trim(),'inactive|300.00');
  assert.equal(psql('unbudgeted_savings_exact',`SELECT sum(total_amount) FROM transactions WHERE category_id=3;`).stdout.trim(),'9007199254740993.99');
  psql('unbudgeted_savings_exact','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('migration 024 consolidates the empty feature write model into exactly eleven physical tables', () => {
  createDatabase('budget_consolidation_shape');
  psql('budget_consolidation_shape', fixture());
  applyUnbudgetedResolutionFoundation('budget_consolidation_shape');
  psql('budget_consolidation_shape', `
    SELECT add_manual_budget_funding('2026-09',1000,'fixture','b1000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('2026-09',1,600,'manual','b1000000-0000-0000-0000-000000000002');
    SELECT set_budget_recurring_default(1,700);
    SELECT set_budget_unused_balance_policy(1,'savings');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES('2026-09-01','expense',12.34,3);
  `);
  const before = JSON.parse(psql('budget_consolidation_shape', "SELECT get_funded_budget_month('2026-09');").stdout.trim());
  const retained = psql('budget_consolidation_shape', `SELECT
    (SELECT count(*) FROM budget_months)||'|'||(SELECT count(*) FROM budgets)||'|'
    ||(SELECT count(*) FROM budget_operations)||'|'||(SELECT count(*) FROM budget_funding_entries)||'|'
    ||(SELECT count(*) FROM budget_movements)||'|'||(SELECT count(*) FROM budget_lifecycle_events);`).stdout.trim();
  psql('budget_consolidation_shape', consolidationMigration);
  const after = JSON.parse(psql('budget_consolidation_shape', "SELECT get_funded_budget_month('2026-09');").stdout.trim());
  assert.deepEqual(after.funding, before.funding);
  assert.deepEqual(after.actuals, before.actuals);
  assert.deepEqual(
    after.categories.map(({ unused_disposition_adjustment, ...existingFields }) => existingFields),
    before.categories,
  );
  assert.ok(after.categories.every((category) => category.unused_disposition_adjustment === '0.00'));
  assert.equal(psql('budget_consolidation_shape', `SELECT
    (SELECT count(*) FROM budget_months)||'|'||(SELECT count(*) FROM budgets)||'|'
    ||(SELECT count(*) FROM budget_operations)||'|'||(SELECT count(*) FROM budget_funding_entries)||'|'
    ||(SELECT count(*) FROM budget_movements)||'|'||(SELECT count(*) FROM budget_lifecycle_events);`).stdout.trim(),retained);
  assert.equal(psql('budget_consolidation_shape', `SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname LIKE 'budget%';`).stdout.trim(),'11');
  assert.equal(psql('budget_consolidation_shape', `SELECT count(*)||'|'||(SELECT count(*) FROM budget_operations WHERE parent_operation_id IS NOT NULL)
    FROM budget_operation_items;`).stdout.trim(),'0|0');
  assert.equal(psql('budget_consolidation_shape', `SELECT string_agg(c.relname||':'||c.relkind::text,',' ORDER BY c.relname)
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN ('budget_carryover_batches','budget_carryover_transfers','budget_month_override_events',
      'budget_month_disposition_batches','budget_unused_disposition_events','budget_funding_actions',
      'budget_funding_action_legs','budget_unbudgeted_resolution_events');`).stdout.trim(),
    'budget_carryover_batches:v,budget_carryover_transfers:v,budget_funding_action_legs:v,budget_funding_actions:v,budget_month_disposition_batches:v,budget_month_override_events:v,budget_unbudgeted_resolution_events:v,budget_unused_disposition_events:v');
  assert.equal(psql('budget_consolidation_shape', `SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ('get_funded_budget_month_foundation','get_funded_budget_month_recurring',
      'get_funded_budget_month_carryover','get_funded_budget_month_overrides','get_funded_budget_month_disposition');`).stdout.trim(),'0');
  psql('budget_consolidation_shape','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('migration 024 refuses nonempty retirement history before changing schema', () => {
  createDatabase('budget_consolidation_preflight');
  psql('budget_consolidation_preflight', fixture());
  applyUnbudgetedResolutionFoundation('budget_consolidation_preflight');
  psql('budget_consolidation_preflight', `
    INSERT INTO budget_months(month_start) VALUES('2026-08-01'),('2026-09-01');
    INSERT INTO budget_carryover_batches(request_key,request_fingerprint,source_budget_month_id,destination_budget_month_id)
    SELECT 'b2000000-0000-0000-0000-000000000001','fixture',s.id,d.id
    FROM budget_months s,budget_months d WHERE s.month_start='2026-08-01' AND d.month_start='2026-09-01';
  `);
  const failed = psql('budget_consolidation_preflight', consolidationMigration, true);
  assert.notEqual(failed.status,0);
  assert.match(failed.stderr,/retirement table public\.budget_carryover_batches contains 1 rows/);
  assert.equal(psql('budget_consolidation_preflight', `SELECT
    (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='budget_operations' AND column_name='parent_operation_id')||'|'
    ||(to_regclass('public.budget_operation_items') IS NULL)::text||'|'
    ||(SELECT relkind::text FROM pg_class WHERE oid='public.budget_carryover_batches'::regclass);`).stdout.trim(),'0|true|r');
});

test('consolidated override and reallocation write typed items while postings remain authoritative', () => {
  createDatabase('budget_consolidation_actions');
  psql('budget_consolidation_actions', fixture());
  applyConsolidatedFoundation('budget_consolidation_actions');
  const month = psql('budget_consolidation_actions', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('budget_consolidation_actions', `
    SELECT add_manual_budget_funding('${month}',1000,'fixture','b3000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,600,'manual','b3000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${month}',2,100,'manual','b3000000-0000-0000-0000-000000000003');
    SELECT set_budget_month_override('${month}',1,500,'b3000000-0000-0000-0000-000000000004');
  `);
  const preview = JSON.parse(psql('budget_consolidation_actions', `SELECT get_budget_reallocation_preview('${month}','category',1,'category',2,100);`).stdout.trim());
  psql('budget_consolidation_actions', `SELECT apply_budget_reallocation('${month}','category',1,'category',2,100,
    'b3000000-0000-0000-0000-000000000005','${preview.fingerprint}');`);
  const unallocatedIn = JSON.parse(psql('budget_consolidation_actions', `SELECT get_budget_reallocation_preview('${month}','unallocated',NULL,'category',2,50);`).stdout.trim());
  psql('budget_consolidation_actions', `SELECT apply_budget_reallocation('${month}','unallocated',NULL,'category',2,50,
    'b3000000-0000-0000-0000-000000000006','${unallocatedIn.fingerprint}');`);
  const unallocatedOut = JSON.parse(psql('budget_consolidation_actions', `SELECT get_budget_reallocation_preview('${month}','category',2,'unallocated',NULL,25);`).stdout.trim());
  psql('budget_consolidation_actions', `SELECT apply_budget_reallocation('${month}','category',2,'unallocated',NULL,25,
    'b3000000-0000-0000-0000-000000000007','${unallocatedOut.fingerprint}');
    SELECT set_funded_budget_amount(
      (SELECT budget_id FROM budget_category_state WHERE month='${month}' AND category_id=1),
      450,'b3000000-0000-0000-0000-000000000008','residual classification');`);
  assert.equal(psql('budget_consolidation_actions', `SELECT string_agg(category_id||':'||final_funded,',' ORDER BY category_id)
    FROM budget_category_composition WHERE month='${month}';`).stdout.trim(),'1:450.00,2:225.00');
  assert.equal(psql('budget_consolidation_actions', `SELECT effective_base||'|'||outgoing_reallocation||'|'||other_adjustments||'|'||final_funded
    FROM budget_category_composition WHERE month='${month}' AND category_id=1;`).stdout.trim(),'500.00|100.00|50.00|450.00');
  assert.equal(psql('budget_consolidation_actions', `SELECT string_agg(item_kind||':'||item_count,',' ORDER BY item_kind)
    FROM (SELECT item_kind,count(*) AS item_count FROM budget_operation_items GROUP BY item_kind) counts;`).stdout.trim(),
    'allocation_leg:3,month_override:1,reallocation:3');
  assert.equal(psql('budget_consolidation_actions', `SELECT count(*) FROM budget_funding_actions;`).stdout.trim(),'3');
  assert.equal(psql('budget_consolidation_actions', `SELECT count(*) FROM budget_funding_action_legs;`).stdout.trim(),'3');
  psql('budget_consolidation_actions','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('consolidated operation tree and item shape rules reject grandchildren and malformed provenance', () => {
  createDatabase('budget_consolidation_constraints');
  psql('budget_consolidation_constraints', fixture());
  applyConsolidatedFoundation('budget_consolidation_constraints');
  psql('budget_consolidation_constraints', `INSERT INTO budget_months(month_start) VALUES('2026-09-01');
    INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date)
    SELECT id,'b4000000-0000-0000-0000-000000000001','root','adjustment','2026-09-01' FROM budget_months;
    INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,parent_operation_id)
    SELECT id,'b4000000-0000-0000-0000-000000000002','child','adjustment','2026-09-01',
      (SELECT min(id) FROM budget_operations) FROM budget_months;`);
  let failed = psql('budget_consolidation_constraints', `INSERT INTO budget_operations(
    budget_month_id,request_key,request_fingerprint,operation_type,effective_date,parent_operation_id)
    SELECT id,'b4000000-0000-0000-0000-000000000003','grandchild','adjustment','2026-09-01',
      (SELECT max(id) FROM budget_operations) FROM budget_months;`,true);
  assert.match(failed.stderr,/children must reference a root/);
  failed = psql('budget_consolidation_constraints', `INSERT INTO budget_operation_items(
    operation_id,item_kind,budget_month_id)
    SELECT min(operation.id),'month_override',month.id
    FROM budget_operations operation CROSS JOIN budget_months month GROUP BY month.id;`,true);
  assert.match(failed.stderr,/Invalid month_override operation item shape/);
  for (const role of ['anon','authenticated','service_role']) {
    failed = psql('budget_consolidation_constraints', `SET ROLE ${role}; INSERT INTO budget_operation_items(operation_id,item_kind)
      SELECT min(id),'reallocation' FROM budget_operations;`,true);
    assert.notEqual(failed.status,0,`${role} unexpectedly wrote operation items`);
  }
  assert.equal(psql('budget_consolidation_constraints', `SELECT relrowsecurity||'|'
    ||has_function_privilege('service_role','public.budget_create_action_root(bigint,uuid,text,text,date,text,bigint)','EXECUTE')
    FROM pg_class WHERE oid='public.budget_operation_items'::regclass;`).stdout.trim(),'true|false');
  failed = psql('budget_consolidation_constraints', `INSERT INTO budget_operations(
    budget_month_id,request_key,request_fingerprint,operation_type,effective_date)
    SELECT id,'b4000000-0000-0000-0000-000000000004','other-root','adjustment','2026-09-01' FROM budget_months;
    INSERT INTO budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,source_operation_id)
    SELECT min(id),'carryover','apply',(SELECT id FROM budget_months),max(id)
    FROM budget_operations;`,true);
  assert.match(failed.stderr,/source operation is outside its root/);
  failed = psql('budget_consolidation_constraints', `SET ROLE service_role;
    INSERT INTO budget_carryover_batches(request_key,request_fingerprint,source_budget_month_id,destination_budget_month_id)
    SELECT 'b4000000-0000-0000-0000-000000000005','forbidden',id,id FROM budget_months;`,true);
  assert.match(failed.stderr,/permission denied/i);
});

test('consolidated overrides preserve fallback provenance through uninitialized and initialized removal', () => {
  createDatabase('budget_consolidation_overrides');
  psql('budget_consolidation_overrides', fixture());
  applyConsolidatedFoundation('budget_consolidation_overrides');
  const current = psql('budget_consolidation_overrides', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  const future = psql('budget_consolidation_overrides', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))+interval '1 month','YYYY-MM');`).stdout.trim();
  psql('budget_consolidation_overrides', `
    SELECT set_budget_recurring_default(1,500);
    SELECT set_budget_month_override('${future}',1,750,'b5000000-0000-0000-0000-000000000001');
    SELECT remove_budget_month_override('${future}',1,'b5000000-0000-0000-0000-000000000002');`);
  assert.equal(psql('budget_consolidation_overrides', `SELECT
    (SELECT count(*) FROM budgets b JOIN budget_months bm ON bm.id=b.budget_month_id WHERE bm.month_start=('${future}'||'-01')::date)||'|'
    ||(SELECT count(*) FROM budget_month_overrides mo JOIN budget_months bm ON bm.id=mo.budget_month_id WHERE bm.month_start=('${future}'||'-01')::date)||'|'
    ||(SELECT string_agg(action_kind||':'||base_before||':'||base_after||':'||fallback_base_snapshot||':'||source_kind,',' ORDER BY id)
      FROM budget_operation_items WHERE item_kind='month_override' AND budget_month_id=(SELECT id FROM budget_months WHERE month_start=('${future}'||'-01')::date));`).stdout.trim(),
    '0|0|set:500.00:750.00:500.00:recurring_default,remove:750.00:500.00:500.00:recurring_default');
  psql('budget_consolidation_overrides', `
    SELECT add_manual_budget_funding('${current}',1000,'source','b5000000-0000-0000-0000-000000000003');
    SELECT establish_funded_budget('${current}',1,600,'manual','b5000000-0000-0000-0000-000000000004');
    SELECT set_budget_month_override('${current}',1,400,'b5000000-0000-0000-0000-000000000005');
    SELECT remove_budget_month_override('${current}',1,'b5000000-0000-0000-0000-000000000006');`);
  assert.equal(psql('budget_consolidation_overrides', `SELECT opening_base||'|'||starting_kind||'|'||effective_base||'|'||final_funded
    FROM budget_category_composition WHERE month='${current}' AND category_id=1;`).stdout.trim(),'600.00|manual|600.00|600.00');
  assert.equal(psql('budget_consolidation_overrides', `SELECT string_agg(action_kind||':'||fallback_base_snapshot||':'||source_kind,',' ORDER BY id)
    FROM budget_operation_items WHERE item_kind='month_override' AND budget_month_id=(SELECT id FROM budget_months WHERE month_start=('${current}'||'-01')::date);`).stdout.trim(),
    'set:600.00:manual,remove:600.00:manual');
  psql('budget_consolidation_overrides','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('consolidated standalone carryover is one root tree, idempotent, exact, and reversible', () => {
  createDatabase('budget_consolidation_carryover');
  psql('budget_consolidation_carryover', fixture());
  applyConsolidatedFoundation('budget_consolidation_carryover');
  const current = psql('budget_consolidation_carryover', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  const previous = psql('budget_consolidation_carryover', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('budget_consolidation_carryover', `
    SELECT add_manual_budget_funding('${previous}',9007199254740993.01,'source','c1000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${previous}',1,9007199254740993.01,'manual','c1000000-0000-0000-0000-000000000002');
    SELECT set_budget_unused_balance_policy(1,'carry_forward');
  `);
  const preview = JSON.parse(psql('budget_consolidation_carryover', `SELECT get_budget_carryover_preview('${current}');`).stdout.trim());
  psql('budget_consolidation_carryover', `SELECT apply_budget_carryover('${current}',
    'c1000000-0000-0000-0000-000000000003','${preview.fingerprint}');`);
  assert.equal(psql('budget_consolidation_carryover', `SELECT
    root.parent_operation_id IS NULL AND source.parent_operation_id=root.id
      AND destination.parent_operation_id=root.id
      AND root.request_key<>source.request_key AND root.request_key<>destination.request_key
      AND source.effective_date=source_month.month_start
      AND destination.effective_date=destination_month.month_start
    FROM budget_carryover_batches batch
    JOIN budget_operations root ON root.id=batch.id
    JOIN budget_carryover_transfers transfer ON transfer.batch_id=batch.id
    JOIN budget_operations source ON source.id=transfer.source_operation_id
    JOIN budget_operations destination ON destination.id=transfer.destination_operation_id
    JOIN budget_months source_month ON source_month.id=source.budget_month_id
    JOIN budget_months destination_month ON destination_month.id=destination.budget_month_id;`).stdout.trim(),'t');
  assert.equal(psql('budget_consolidation_carryover', `SELECT string_agg(month||':'||final_funded||':'||incoming_carryover||':'||outgoing_carryover,',' ORDER BY month)
    FROM budget_category_composition WHERE category_id=1;`).stdout.trim(),
    `${previous}:0.00:0.00:9007199254740993.01,${current}:9007199254740993.01:9007199254740993.01:0.00`);
  psql('budget_consolidation_carryover', `SELECT apply_budget_carryover('${current}',
    'c1000000-0000-0000-0000-000000000003','${preview.fingerprint}');`);
  assert.equal(psql('budget_consolidation_carryover', `SELECT count(*) FROM budget_operation_items WHERE item_kind='carryover' AND category_id IS NOT NULL;`).stdout.trim(),'1');
  assert.match(psql('budget_consolidation_carryover', `SELECT apply_budget_carryover('${current}',
    'c1000000-0000-0000-0000-000000000003','00000000000000000000000000000000');`,true).stderr,/different carryover request/i);
  psql('budget_consolidation_carryover', `SELECT reverse_budget_carryover(
    (SELECT id FROM budget_carryover_transfers WHERE reverses_transfer_id IS NULL),
    'c1000000-0000-0000-0000-000000000004','correction');`);
  assert.equal(psql('budget_consolidation_carryover', `SELECT string_agg(month||':'||final_funded||':'||incoming_carryover||':'||outgoing_carryover,',' ORDER BY month)
    FROM budget_category_composition WHERE category_id=1;`).stdout.trim(),
    `${previous}:9007199254740993.01:0.00:0.00,${current}:0.00:0.00:0.00`);
  assert.equal(psql('budget_consolidation_carryover', `SELECT count(*)||'|'||count(*) FILTER(WHERE reversed_item_id IS NOT NULL)
    FROM budget_operation_items WHERE item_kind='carryover' AND category_id IS NOT NULL;`).stdout.trim(),'2|1');
  psql('budget_consolidation_carryover','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('consolidated mixed month close uses one root and reversal never reopens the month', () => {
  createDatabase('budget_consolidation_close');
  psql('budget_consolidation_close', fixture());
  applyConsolidatedFoundation('budget_consolidation_close');
  const previous = psql('budget_consolidation_close', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('budget_consolidation_close', `
    SELECT add_manual_budget_funding('${previous}',3000,'source','c2000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${previous}',1,1000,'manual','c2000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${previous}',2,1000,'manual','c2000000-0000-0000-0000-000000000003');
    SELECT establish_funded_budget('${previous}',3,1000,'manual','c2000000-0000-0000-0000-000000000004');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',400,1),
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',500,2),
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',600,3);
    SELECT set_budget_unused_balance_policy(1,'carry_forward');
    SELECT set_budget_unused_balance_policy(2,'return_to_unallocated');
    SELECT set_budget_unused_balance_policy(3,'savings');
  `);
  const preview = JSON.parse(psql('budget_consolidation_close', `SELECT get_budget_month_disposition_preview('${previous}');`).stdout.trim());
  psql('budget_consolidation_close', `SELECT apply_budget_month_disposition('${previous}',
    'c2000000-0000-0000-0000-000000000005','${preview.fingerprint}');`);
  assert.equal(psql('budget_consolidation_close', `SELECT
    count(*) FILTER(WHERE parent_operation_id IS NULL AND operation_type='month_close')||'|'
    ||count(*) FILTER(WHERE parent_operation_id IS NULL AND operation_type='carryover_out')
    FROM budget_operations;`).stdout.trim(),'1|0');
  assert.equal(psql('budget_consolidation_close', `SELECT string_agg(category_id||':'||outgoing_carryover||':'||unused_disposition_adjustment,',' ORDER BY category_id)
    FROM budget_category_composition WHERE month='${previous}';`).stdout.trim(),
    '1:600.00:0.00,2:0.00:-500.00,3:0.00:-400.00');
  assert.equal(psql('budget_consolidation_close','SELECT balance_text FROM budget_savings_state;').stdout.trim(),'400.00');
  psql('budget_consolidation_close', `SELECT reverse_budget_month_disposition(
    (SELECT id FROM budget_month_disposition_batches WHERE reverses_batch_id IS NULL),
    'c2000000-0000-0000-0000-000000000006','correction');`);
  assert.equal(psql('budget_consolidation_close', `SELECT budget_action_month_lifecycle('${previous}')||'|'
    ||(SELECT balance_text FROM budget_savings_state);`).stdout.trim(),'closed|0.00');
  assert.equal(psql('budget_consolidation_close', `SELECT string_agg(category_id||':'||final_funded||':'||outgoing_carryover||':'||unused_disposition_adjustment,',' ORDER BY category_id)
    FROM budget_category_composition WHERE month='${previous}';`).stdout.trim(),
    '1:1000.00:0.00:0.00,2:1000.00:0.00:0.00,3:1000.00:0.00:0.00');
  psql('budget_consolidation_close','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('consolidated partial deficit resolution preserves multi-source and Savings provenance through reversal', () => {
  createDatabase('budget_consolidation_deficit');
  psql('budget_consolidation_deficit', fixture());
  applyConsolidatedFoundation('budget_consolidation_deficit');
  const current = psql('budget_consolidation_deficit', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  const previous = psql('budget_consolidation_deficit', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('budget_consolidation_deficit', `
    SELECT add_manual_budget_funding('${previous}',1000,'source','c3000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${previous}',3,1000,'manual','c3000000-0000-0000-0000-000000000002');
    SELECT set_budget_unused_balance_policy(3,'savings');
  `);
  const close = JSON.parse(psql('budget_consolidation_deficit', `SELECT get_budget_month_disposition_preview('${previous}');`).stdout.trim());
  psql('budget_consolidation_deficit', `SELECT apply_budget_month_disposition('${previous}',
    'c3000000-0000-0000-0000-000000000003','${close.fingerprint}');
    SELECT add_manual_budget_funding('${current}',1500,'current','c3000000-0000-0000-0000-000000000004');
    SELECT establish_funded_budget('${current}',1,500,'manual','c3000000-0000-0000-0000-000000000005');
    SELECT establish_funded_budget('${current}',2,500,'manual','c3000000-0000-0000-0000-000000000006');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',100,1),
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',1000,2);`);
  const legs = `jsonb_build_array(
    jsonb_build_object('source_kind','unallocated','amount','100.00'),
    jsonb_build_object('source_kind','category','category_id',1,'amount','150.00'),
    jsonb_build_object('source_kind','savings','amount','100.00'))`;
  const preview = JSON.parse(psql('budget_consolidation_deficit', `SELECT get_budget_deficit_resolution_preview('${current}',2,${legs});`).stdout.trim());
  psql('budget_consolidation_deficit', `SELECT apply_budget_deficit_resolution('${current}',2,${legs},
    'c3000000-0000-0000-0000-000000000007','${preview.fingerprint}');`);
  assert.equal(psql('budget_consolidation_deficit', `SELECT final_funded||'|'||incoming_reallocation_resolution||'|'||deficit
    FROM budget_category_composition WHERE month='${current}' AND category_id=2;`).stdout.trim(),'850.00|350.00|150.00');
  assert.equal(psql('budget_consolidation_deficit', `SELECT count(*)||'|'||(SELECT count(*) FROM budget_operation_items WHERE item_kind='allocation_leg')
    FROM budget_operation_items WHERE item_kind='deficit_resolution' AND reversed_item_id IS NULL;`).stdout.trim(),'1|3');
  assert.equal(psql('budget_consolidation_deficit','SELECT balance_text FROM budget_savings_state;').stdout.trim(),'900.00');
  psql('budget_consolidation_deficit', `SELECT reverse_budget_funding_action(
    (SELECT id FROM budget_funding_actions WHERE action_kind='deficit_resolution'),
    'c3000000-0000-0000-0000-000000000008','correction');`);
  assert.equal(psql('budget_consolidation_deficit', `SELECT final_funded||'|'||incoming_reallocation_resolution||'|'||outgoing_reallocation||'|'
    ||(SELECT balance_text FROM budget_savings_state)
    FROM budget_category_composition WHERE month='${current}' AND category_id=2;`).stdout.trim(),'500.00|350.00|350.00|1000.00');
  psql('budget_consolidation_deficit','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('consolidated unbudgeted resolution preserves zero opening and explicit zero-funding reactivation', () => {
  createDatabase('budget_consolidation_unbudgeted');
  psql('budget_consolidation_unbudgeted', fixture());
  applyConsolidatedFoundation('budget_consolidation_unbudgeted');
  const previous = psql('budget_consolidation_unbudgeted', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('budget_consolidation_unbudgeted', `
    SELECT add_manual_budget_funding('${previous}',1000,'source','c4000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${previous}',1,400,'manual','c4000000-0000-0000-0000-000000000002');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',500,3);`);
  const legs = `jsonb_build_array(
    jsonb_build_object('source_kind','unallocated','amount','100.00'),
    jsonb_build_object('source_kind','category','category_id',1,'amount','100.00'))`;
  const preview = JSON.parse(psql('budget_consolidation_unbudgeted', `SELECT get_budget_unbudgeted_resolution_preview('${previous}',3,200,${legs});`).stdout.trim());
  psql('budget_consolidation_unbudgeted', `SELECT apply_budget_unbudgeted_resolution('${previous}',3,200,${legs},
    'c4000000-0000-0000-0000-000000000003','${preview.fingerprint}');`);
  assert.equal(psql('budget_consolidation_unbudgeted', `SELECT opening_base||'|'||starting_kind||'|'||unbudgeted_resolution_adjustment||'|'||final_funded||'|'||deficit
    FROM budget_category_composition WHERE month='${previous}' AND category_id=3;`).stdout.trim(),
    '0.00|unbudgeted_resolution|200.00|200.00|300.00');
  assert.equal(psql('budget_consolidation_unbudgeted', `SELECT resolution_mode||'|'||amount||'|'||funded_before||'|'||funded_after||'|'||deficit_after
    FROM budget_operation_items WHERE item_kind='unbudgeted_resolution';`).stdout.trim(),
    'created|200.00|0.00|200.00|300.00');
  psql('budget_consolidation_unbudgeted', `SELECT reverse_budget_unbudgeted_resolution(
    (SELECT id FROM budget_unbudgeted_resolution_events WHERE event_kind='apply'),
    'c4000000-0000-0000-0000-000000000004','correction');`);
  assert.equal(psql('budget_consolidation_unbudgeted', `SELECT lifecycle_state||'|'||final_funded||'|'||unbudgeted_resolution_adjustment
    FROM budget_category_composition WHERE month='${previous}' AND category_id=3;`).stdout.trim(),
    'inactive|0.00|0.00');
  assert.equal(psql('budget_consolidation_unbudgeted', `SELECT count(*)||'|'||count(*) FILTER(WHERE reversed_item_id IS NOT NULL)
    FROM budget_operation_items WHERE item_kind='unbudgeted_resolution';`).stdout.trim(),'2|1');
  psql('budget_consolidation_unbudgeted','SELECT budget_assert_reconciled(id) FROM budget_months;');

  createDatabase('budget_consolidation_reactivate');
  psql('budget_consolidation_reactivate', fixture());
  applyConsolidatedFoundation('budget_consolidation_reactivate');
  const current = psql('budget_consolidation_reactivate', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('budget_consolidation_reactivate', `
    SELECT add_manual_budget_funding('${current}',500,'source','c4100000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${current}',3,300,'manual','c4100000-0000-0000-0000-000000000002');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',200,3);
    SELECT remove_funded_budget((SELECT budget_id FROM budget_category_state WHERE month='${current}' AND category_id=3),
      'c4100000-0000-0000-0000-000000000003');`);
  const reactivate = JSON.parse(psql('budget_consolidation_reactivate', `SELECT get_budget_unbudgeted_resolution_preview('${current}',3,0,'[]');`).stdout.trim());
  psql('budget_consolidation_reactivate', `SELECT apply_budget_unbudgeted_resolution('${current}',3,0,'[]',
    'c4100000-0000-0000-0000-000000000004','${reactivate.fingerprint}');`);
  assert.equal(psql('budget_consolidation_reactivate', `SELECT lifecycle_state||'|'||final_funded||'|'
    ||(SELECT resolution_mode||':'||amount FROM budget_operation_items WHERE item_kind='unbudgeted_resolution')
    FROM budget_category_composition WHERE month='${current}' AND category_id=3;`).stdout.trim(),
    'active|200.00|reactivated:0.00');
  psql('budget_consolidation_reactivate','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('consolidated carryover still rejects stale transaction material without partial writes', async () => {
  createDatabase('budget_consolidation_stale');
  psql('budget_consolidation_stale', fixture());
  applyConsolidatedFoundation('budget_consolidation_stale');
  const current = psql('budget_consolidation_stale', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  const previous = psql('budget_consolidation_stale', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('budget_consolidation_stale', `
    SELECT add_manual_budget_funding('${previous}',1000,'source','c5000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${previous}',1,1000,'manual','c5000000-0000-0000-0000-000000000002');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',100,1);
    SELECT set_budget_unused_balance_policy(1,'carry_forward');`);
  const preview = JSON.parse(psql('budget_consolidation_stale', `SELECT get_budget_carryover_preview('${current}');`).stdout.trim());
  const writer = psqlAsync('budget_consolidation_stale', `BEGIN;
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',50,1);
    SELECT pg_sleep(2); COMMIT;`);
  await waitForGrantedTableLock('budget_consolidation_stale','public.transactions','RowExclusiveLock');
  const apply = psqlAsync('budget_consolidation_stale', `SELECT apply_budget_carryover('${current}',
    'c5000000-0000-0000-0000-000000000003','${preview.fingerprint}');`);
  const [writerResult,applyResult] = await Promise.all([writer,apply]);
  assert.equal(writerResult.status,0);
  assert.notEqual(applyResult.status,0);
  assert.match(applyResult.stderr,/CARRYOVER_PREVIEW_STALE/);
  assert.equal(psql('budget_consolidation_stale', `SELECT
    (SELECT count(*) FROM budget_operation_items WHERE item_kind='carryover')||'|'
    ||(SELECT count(*) FROM budget_funding_entries WHERE source_kind='carryover_transfer')||'|'
    ||(SELECT count(*) FROM budget_movements m JOIN budget_operations o ON o.id=m.operation_id
      WHERE o.operation_type IN ('carryover_out','carryover_in'));`).stdout.trim(),'0|0|0');
  psql('budget_consolidation_stale','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('migration 025 removes compatibility reads without changing canonical data or retained rows', () => {
  createDatabase('budget_cleanup_shape');
  psql('budget_cleanup_shape', fixture());
  applyConsolidatedFoundation('budget_cleanup_shape');
  const current = psql('budget_cleanup_shape', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  const previous = psql('budget_cleanup_shape', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('budget_cleanup_shape', `
    SELECT add_manual_budget_funding('${previous}',1200,'previous','d1000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${previous}',1,700,'manual','d1000000-0000-0000-0000-000000000002');
    SELECT add_manual_budget_funding('${current}',1500,'current','d1000000-0000-0000-0000-000000000003');
    SELECT establish_funded_budget('${current}',2,600,'manual','d1000000-0000-0000-0000-000000000004');
    SELECT set_budget_recurring_default(1,500);
    SELECT set_budget_unused_balance_policy(1,'carry_forward');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',123.45,1),
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',200.25,2),
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',17.90,3);`);
  const beforePrevious = JSON.parse(psql('budget_cleanup_shape', `SELECT get_funded_budget_month('${previous}');`).stdout.trim());
  const beforeCurrent = JSON.parse(psql('budget_cleanup_shape', `SELECT get_funded_budget_month('${current}');`).stdout.trim());
  const retainedBefore = psql('budget_cleanup_shape', `SELECT
    (SELECT count(*) FROM budget_months)||'|'||(SELECT count(*) FROM budgets)||'|'
    ||(SELECT count(*) FROM budget_operations)||'|'||(SELECT count(*) FROM budget_funding_entries)||'|'
    ||(SELECT count(*) FROM budget_movements)||'|'||(SELECT count(*) FROM budget_lifecycle_events)||'|'
    ||(SELECT count(*) FROM budget_savings_entries)||'|'||(SELECT count(*) FROM budget_recurring_defaults)||'|'
    ||(SELECT count(*) FROM budget_month_overrides)||'|'||(SELECT count(*) FROM budget_unused_balance_policies)||'|'
    ||(SELECT count(*) FROM budget_operation_items);`).stdout.trim();
  psql('budget_cleanup_shape', cleanupMigration);
  assert.deepEqual(JSON.parse(psql('budget_cleanup_shape', `SELECT get_funded_budget_month('${previous}');`).stdout.trim()), beforePrevious);
  assert.deepEqual(JSON.parse(psql('budget_cleanup_shape', `SELECT get_funded_budget_month('${current}');`).stdout.trim()), beforeCurrent);
  assert.equal(psql('budget_cleanup_shape', `SELECT
    (SELECT count(*) FROM budget_months)||'|'||(SELECT count(*) FROM budgets)||'|'
    ||(SELECT count(*) FROM budget_operations)||'|'||(SELECT count(*) FROM budget_funding_entries)||'|'
    ||(SELECT count(*) FROM budget_movements)||'|'||(SELECT count(*) FROM budget_lifecycle_events)||'|'
    ||(SELECT count(*) FROM budget_savings_entries)||'|'||(SELECT count(*) FROM budget_recurring_defaults)||'|'
    ||(SELECT count(*) FROM budget_month_overrides)||'|'||(SELECT count(*) FROM budget_unused_balance_policies)||'|'
    ||(SELECT count(*) FROM budget_operation_items);`).stdout.trim(), retainedBefore);
  assert.equal(psql('budget_cleanup_shape', `SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN('r','p') AND c.relname LIKE 'budget%';`).stdout.trim(),'11');
  assert.equal(psql('budget_cleanup_shape', `SELECT string_agg(c.relname,',' ORDER BY c.relname)
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='v' AND c.relname LIKE 'budget%';`).stdout.trim(),
    'budget_category_composition,budget_category_state,budget_month_category_actuals,budget_month_funding_state,budget_month_overrides_read,budget_operation_history,budget_recurring_defaults_read,budget_savings_state,budget_unused_balance_policies_read');
  assert.equal(psql('budget_cleanup_shape', `SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND (p.prosrc LIKE '%budget_carryover_batches%'
      OR p.prosrc LIKE '%budget_carryover_transfers%' OR p.prosrc LIKE '%budget_month_override_events%'
      OR p.prosrc LIKE '%budget_month_disposition_batches%' OR p.prosrc LIKE '%budget_unused_disposition_events%'
      OR p.prosrc LIKE '%budget_funding_actions%' OR p.prosrc LIKE '%budget_funding_action_legs%'
      OR p.prosrc LIKE '%budget_unbudgeted_resolution_events%');`).stdout.trim(),'0');
  psql('budget_cleanup_shape','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('post-cleanup override, reallocation, deficit, and unbudgeted commands use operation items directly', () => {
  createDatabase('budget_cleanup_actions');
  psql('budget_cleanup_actions', fixture());
  applyCleanBudgetFoundation('budget_cleanup_actions');
  const current = psql('budget_cleanup_actions', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('budget_cleanup_actions', `
    SELECT add_manual_budget_funding('${current}',3000,'source','d2000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${current}',1,1000,'manual','d2000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${current}',2,1000,'manual','d2000000-0000-0000-0000-000000000003');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',1300,2),
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',200,3);
    SELECT set_budget_month_override('${current}',1,900,'d2000000-0000-0000-0000-000000000004');`);
  const move = JSON.parse(psql('budget_cleanup_actions', `SELECT get_budget_reallocation_preview('${current}','category',1,'category',2,100);`).stdout.trim());
  psql('budget_cleanup_actions', `SELECT apply_budget_reallocation('${current}','category',1,'category',2,100,
    'd2000000-0000-0000-0000-000000000005','${move.fingerprint}');`);
  const deficitLegs = `jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','200.00'))`;
  const deficit = JSON.parse(psql('budget_cleanup_actions', `SELECT get_budget_deficit_resolution_preview('${current}',2,${deficitLegs});`).stdout.trim());
  psql('budget_cleanup_actions', `SELECT apply_budget_deficit_resolution('${current}',2,${deficitLegs},
    'd2000000-0000-0000-0000-000000000006','${deficit.fingerprint}');`);
  const resolutionLegs = `jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','200.00'))`;
  const resolution = JSON.parse(psql('budget_cleanup_actions', `SELECT get_budget_unbudgeted_resolution_preview('${current}',3,200,${resolutionLegs});`).stdout.trim());
  psql('budget_cleanup_actions', `SELECT apply_budget_unbudgeted_resolution('${current}',3,200,${resolutionLegs},
    'd2000000-0000-0000-0000-000000000007','${resolution.fingerprint}');`);
  assert.equal(psql('budget_cleanup_actions', `SELECT string_agg(category_id||':'||final_funded||':'||deficit,',' ORDER BY category_id)
    FROM budget_category_composition WHERE month='${current}';`).stdout.trim(),'1:800.00:0.00,2:1300.00:0.00,3:200.00:0.00');
  assert.equal(psql('budget_cleanup_actions', `SELECT string_agg(item_kind||':'||count,',' ORDER BY item_kind)
    FROM (SELECT item_kind,count(*) count FROM budget_operation_items GROUP BY item_kind) grouped;`).stdout.trim(),
    'allocation_leg:3,deficit_resolution:1,funding_action:1,month_override:1,reallocation:1,unbudgeted_resolution:1');
  psql('budget_cleanup_actions', `SELECT reverse_budget_unbudgeted_resolution(
    (SELECT id FROM budget_operation_items WHERE item_kind='unbudgeted_resolution' AND action_kind='apply'),
    'd2000000-0000-0000-0000-000000000008');
    SELECT reverse_budget_funding_action(
    (SELECT id FROM budget_operation_items WHERE item_kind='deficit_resolution' AND reversed_item_id IS NULL),
    'd2000000-0000-0000-0000-000000000009');`);
  assert.equal(psql('budget_cleanup_actions', `SELECT lifecycle_state||'|'||final_funded
    FROM budget_category_composition WHERE month='${current}' AND category_id=3;`).stdout.trim(),'inactive|0.00');
  psql('budget_cleanup_actions','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('issue 47 compact allocation contracts preserve 400/530/130 accounting and distinct operation types', () => {
  const database = 'budget_issue_47';
  createDatabase(database);
  psql(database, fixture());
  applyCurrentBudgetFoundation(database);
  const month = psql(database, `SELECT to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM');`).stdout.trim();
  psql(database, `
    SELECT add_manual_budget_funding('${month}',1000,'fixture','f4700000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',1,400,'manual','f4700000-0000-0000-0000-000000000002');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      ('${month}-12','expense',530,1),('${month}-12','expense',75,3);`);
  const cashBefore = psql(database, 'SELECT count(*)||\'|\'||sum(total_amount) FROM transactions;').stdout.trim();
  const categoryState = () => psql(database, `SELECT final_funded||'|'||actual_spent||'|'||deficit
    FROM budget_category_composition WHERE month='${month}' AND category_id=1;`).stdout.trim();
  assert.equal(categoryState(), '400.00|530.00|130.00');
  // Match the shared UI's exact additional-funding payload: deficit has legs only.
  const fullLegs = `'[{"source_kind":"unallocated","amount":"130.00"}]'::jsonb`;
  const full = JSON.parse(psql(database, `SELECT get_budget_deficit_resolution_preview('${month}',1,${fullLegs});`).stdout.trim());
  assert.equal(`${full.resulting_funded}|${full.remaining_deficit}|${full.can_apply}`, '530.00|0.00|true');
  assert.equal(categoryState(), '400.00|530.00|130.00'); // preview/cancellation is read-only
  // Apply partial coverage, then cover the remainder: total additional funding 130.
  for (const [index, amount] of ['50.00', '80.00'].entries()) {
    const legs = `'[{"source_kind":"unallocated","amount":"${amount}"}]'::jsonb`;
    const preview = JSON.parse(psql(database, `SELECT get_budget_deficit_resolution_preview('${month}',1,${legs});`).stdout.trim());
    const command = `SELECT apply_budget_deficit_resolution('${month}',1,${legs},
      'f4700000-0000-0000-0000-00000000000${index + 3}','${preview.fingerprint}');`;
    psql(database, command);
    psql(database, command); // idempotent receipt retry must not allocate twice
    assert.equal(categoryState(), index === 0 ? '450.00|530.00|80.00' : '530.00|530.00|0.00');
  }
  // The upper entry point still creates an unbudgeted allocation with requested_amount.
  const upperLegs = `'[{"source_kind":"unallocated","amount":"75.00"}]'::jsonb`;
  const upper = JSON.parse(psql(database, `SELECT get_budget_unbudgeted_resolution_preview('${month}',3,75,${upperLegs});`).stdout.trim());
  psql(database, `SELECT apply_budget_unbudgeted_resolution('${month}',3,75,${upperLegs},
    'f4700000-0000-0000-0000-000000000005','${upper.fingerprint}');`);
  assert.equal(psql(database, `SELECT string_agg(item_kind||':'||count,',' ORDER BY item_kind)
    FROM (SELECT item_kind,count(*) count FROM budget_operation_items
      WHERE item_kind IN ('deficit_resolution','unbudgeted_resolution') GROUP BY item_kind) grouped;`).stdout.trim(),
  'deficit_resolution:2,unbudgeted_resolution:1');
  assert.equal(psql(database, 'SELECT count(*)||\'|\'||sum(total_amount) FROM transactions;').stdout.trim(), cashBefore);
  psql(database, 'SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('post-cleanup mixed month close and reversal preserve one root and permanent closed state', () => {
  createDatabase('budget_cleanup_close');
  psql('budget_cleanup_close', fixture());
  applyCleanBudgetFoundation('budget_cleanup_close');
  const previous = psql('budget_cleanup_close', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');`).stdout.trim();
  psql('budget_cleanup_close', `
    SELECT add_manual_budget_funding('${previous}',3000,'source','d3000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${previous}',1,1000,'manual','d3000000-0000-0000-0000-000000000002');
    SELECT establish_funded_budget('${previous}',2,1000,'manual','d3000000-0000-0000-0000-000000000003');
    SELECT establish_funded_budget('${previous}',3,1000,'manual','d3000000-0000-0000-0000-000000000004');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',400,1),
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',500,2),
      ((date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month')::date,'expense',600,3);
    SELECT set_budget_unused_balance_policy(1,'carry_forward');
    SELECT set_budget_unused_balance_policy(2,'return_to_unallocated');
    SELECT set_budget_unused_balance_policy(3,'savings');`);
  const preview = JSON.parse(psql('budget_cleanup_close', `SELECT get_budget_month_disposition_preview('${previous}');`).stdout.trim());
  psql('budget_cleanup_close', `SELECT apply_budget_month_disposition('${previous}',
    'd3000000-0000-0000-0000-000000000005','${preview.fingerprint}');`);
  assert.equal(psql('budget_cleanup_close', `SELECT count(*) FILTER(WHERE parent_operation_id IS NULL AND operation_type='month_close')||'|'
    ||count(*) FILTER(WHERE parent_operation_id IS NULL AND operation_type='carryover_out') FROM budget_operations;`).stdout.trim(),'1|0');
  const root = psql('budget_cleanup_close', `SELECT id FROM budget_operations
    WHERE parent_operation_id IS NULL AND operation_type='month_close';`).stdout.trim();
  psql('budget_cleanup_close', `SELECT reverse_budget_month_disposition(${root},
    'd3000000-0000-0000-0000-000000000006','correction');`);
  assert.equal(psql('budget_cleanup_close', `SELECT budget_action_month_lifecycle('${previous}')||'|'
    ||(SELECT balance_text FROM budget_savings_state);`).stdout.trim(),'closed|0.00');
  assert.equal(psql('budget_cleanup_close', `SELECT string_agg(category_id||':'||final_funded,',' ORDER BY category_id)
    FROM budget_category_composition WHERE month='${previous}';`).stdout.trim(),'1:1000.00,2:1000.00,3:1000.00');
  psql('budget_cleanup_close','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('future migrations cannot reintroduce retired feature-specific Budget relations without explicit test approval', () => {
  const forbidden = [
    'budget_carryover_batches','budget_carryover_transfers','budget_month_override_events',
    'budget_month_disposition_batches','budget_unused_disposition_events','budget_funding_actions',
    'budget_funding_action_legs','budget_unbudgeted_resolution_events',
  ];
  const laterMigrations = fs.readdirSync(path.join(__dirname, '..', 'migrations'))
    .filter((name) => /^0(2[5-9]|[3-9][0-9])_.*\.sql$/.test(name));
  for (const name of laterMigrations) {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', name), 'utf8');
    for (const relation of forbidden) {
      assert.doesNotMatch(sql, new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:TABLE|VIEW)\\s+(?:public\\.)?${relation}\\b`, 'i'),
        `${name} reintroduced retired relation ${relation}`);
    }
  }
});

test('combined update fixes the production-shaped legacy Clothing case atomically', () => {
  createDatabase('budget_combined_clothing');
  const current = psql('postgres', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('budget_combined_clothing', `${fixture()}
    INSERT INTO categories(id,name,type) VALUES(21,'ביגוד והנעלה','expense');
    INSERT INTO budgets(id,category_id,month,amount) VALUES(21,21,'${current}',1000.00);
  `);
  applyCombinedUpdateFoundation('budget_combined_clothing');
  psql('budget_combined_clothing', `SELECT set_budget_recurring_default(21,500.00);`);
  const preview = JSON.parse(psql('budget_combined_clothing', `
    SELECT get_budget_month_and_recurring_default_preview('${current}',21,500.00);
  `).stdout.trim());
  psql('budget_combined_clothing', `SET ROLE service_role;
    SELECT set_budget_month_and_recurring_default(
      '${current}',21,500.00,'e1000000-0000-0000-0000-000000000001','${preview.fingerprint}','inline combined edit');
    RESET ROLE;`);

  assert.equal(psql('budget_combined_clothing', `SELECT b.starting_amount||'|'||b.starting_kind||'|'||c.effective_base||'|'||c.final_funded||'|'
    ||c.recurring_default||'|'||c.current_override FROM budget_category_composition c
    JOIN budgets b ON b.id=c.budget_id
    WHERE c.month='${current}' AND c.category_id=21;`).stdout.trim(),
  '1000.00|legacy_import|500.00|500.00|500.00|500.00');
  assert.equal(psql('budget_combined_clothing', `SELECT m.amount||'|'||(m.source_budget_id IS NOT NULL)||'|'||(m.destination_budget_id IS NULL)
    FROM budget_movements m JOIN budget_operations o ON o.id=m.operation_id
    WHERE o.request_key='e1000000-0000-0000-0000-000000000001';`).stdout.trim(),'500.00|true|true');
  assert.equal(psql('budget_combined_clothing', `SELECT i.amount||'|'||i.base_before||'|'||i.base_after||'|'
    ||i.fallback_base_snapshot||'|'||i.source_kind||'|'||i.recurring_before||'|'||i.resolution_mode
    FROM budget_operation_items i JOIN budget_operations o ON o.id=i.operation_id
    WHERE o.request_key='e1000000-0000-0000-0000-000000000001';`).stdout.trim(),
  '500.00|1000.00|500.00|1000.00|legacy_import|500.00|with_recurring');
  assert.equal(psql('budget_combined_clothing', `SELECT
    (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN('r','p') AND c.relname LIKE 'budget%')||'|'||
    (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind='v' AND c.relname LIKE 'budget%');`).stdout.trim(),'11|9');
  assert.equal(psql('budget_combined_clothing', `SELECT
    (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN('r','p') AND c.relname LIKE 'budget%' AND c.relrowsecurity),
    NOT EXISTS(SELECT 1 FROM pg_proc p
      CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
      WHERE p.oid='budget_assert_reconciled(bigint)'::regprocedure
        AND acl.grantee=0 AND acl.privilege_type='EXECUTE'),
    has_function_privilege('public_probe','public.budget_assert_reconciled(bigint)','EXECUTE'),
    has_function_privilege('anon','public.budget_assert_reconciled(bigint)','EXECUTE'),
    has_function_privilege('authenticated','public.budget_assert_reconciled(bigint)','EXECUTE'),
    has_function_privilege('service_role','public.budget_assert_reconciled(bigint)','EXECUTE'),
    has_function_privilege('anon','public.capture_budget_month_recurring_update(text,bigint,numeric)','EXECUTE'),
    has_function_privilege('authenticated','public.capture_budget_month_recurring_update(text,bigint,numeric)','EXECUTE'),
    has_function_privilege('service_role','public.capture_budget_month_recurring_update(text,bigint,numeric)','EXECUTE'),
    has_function_privilege('service_role','public.populate_budget_combined_recurring_item()','EXECUTE'),
    has_function_privilege('service_role','public.get_budget_month_and_recurring_default_preview(text,bigint,numeric)','EXECUTE'),
    has_function_privilege('service_role','public.set_budget_month_and_recurring_default(text,bigint,numeric,uuid,text,text)','EXECUTE'),
    has_table_privilege('service_role','public.budget_operation_items','INSERT');`).stdout.trim(),
  '11|t|f|f|f|f|f|f|f|f|t|t|f');
  for (const role of ['public_probe', 'anon', 'authenticated', 'service_role']) {
    const directHelper = psql('budget_combined_clothing',
      `SET ROLE ${role}; SELECT budget_assert_reconciled(1);`, true);
    assert.notEqual(directHelper.status, 0, `${role} directly executed budget_assert_reconciled`);
    assert.match(directHelper.stderr, /permission denied/i);
  }
  psql('budget_combined_clothing', `SET ROLE service_role;
    SELECT set_budget_month_and_recurring_default(
      '${current}',21,500.00,'e1000000-0000-0000-0000-000000000001','${preview.fingerprint}','retry');
    RESET ROLE;`);
  assert.equal(psql('budget_combined_clothing', `SELECT
    count(*) FILTER(WHERE o.request_key='e1000000-0000-0000-0000-000000000001')||'|'||
    (SELECT count(*) FROM budget_movements m JOIN budget_operations x ON x.id=m.operation_id
      WHERE x.request_key='e1000000-0000-0000-0000-000000000001')||'|'||
    bool_and(o.parent_operation_id IS NULL) FILTER(WHERE o.request_key='e1000000-0000-0000-0000-000000000001')
    FROM budget_operations o;`).stdout.trim(),'1|1|true');
  psql('budget_combined_clothing','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('combined update handles configuration-only and complete no-op commands without fake movements', () => {
  createDatabase('budget_combined_noop');
  psql('budget_combined_noop', fixture());
  applyCombinedUpdateFoundation('budget_combined_noop');
  const current = psql('budget_combined_noop', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('budget_combined_noop', `
    SELECT add_manual_budget_funding('${current}',1000,'source','e2000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${current}',1,500,'manual','e2000000-0000-0000-0000-000000000002');
    SELECT set_budget_recurring_default(1,1000);`);
  const configurationOnly = JSON.parse(psql('budget_combined_noop', `SELECT get_budget_month_and_recurring_default_preview('${current}',1,500);`).stdout.trim());
  psql('budget_combined_noop', `SELECT set_budget_month_and_recurring_default('${current}',1,500,
    'e2000000-0000-0000-0000-000000000003','${configurationOnly.fingerprint}');`);
  assert.equal(psql('budget_combined_noop', `SELECT
    (SELECT amount FROM budget_recurring_defaults WHERE category_id=1)||'|'||
    (SELECT count(*) FROM budget_movements m JOIN budget_operations o ON o.id=m.operation_id
      WHERE o.request_key='e2000000-0000-0000-0000-000000000003')||'|'||
    (SELECT recurring_before||':'||resolution_mode FROM budget_operation_items i
      JOIN budget_operations o ON o.id=i.operation_id
      WHERE o.request_key='e2000000-0000-0000-0000-000000000003');`).stdout.trim(),
  '500.00|0|1000.00:with_recurring');

  const completeNoop = JSON.parse(psql('budget_combined_noop', `SELECT get_budget_month_and_recurring_default_preview('${current}',1,500);`).stdout.trim());
  psql('budget_combined_noop', `SELECT set_budget_month_and_recurring_default('${current}',1,500,
    'e2000000-0000-0000-0000-000000000004','${completeNoop.fingerprint}');`);
  assert.equal(psql('budget_combined_noop', `SELECT
    (SELECT count(*) FROM budget_movements m JOIN budget_operations o ON o.id=m.operation_id
      WHERE o.request_key='e2000000-0000-0000-0000-000000000004')||'|'||
    (SELECT count(*) FROM budget_operation_items i JOIN budget_operations o ON o.id=i.operation_id
      WHERE o.request_key='e2000000-0000-0000-0000-000000000004');`).stdout.trim(),'0|1');

  const increase = JSON.parse(psql('budget_combined_noop', `SELECT get_budget_month_and_recurring_default_preview('${current}',1,800);`).stdout.trim());
  psql('budget_combined_noop', `SELECT set_budget_month_and_recurring_default('${current}',1,800,
    'e2000000-0000-0000-0000-000000000005','${increase.fingerprint}');`);
  assert.equal(psql('budget_combined_noop', `SELECT effective_base||'|'||recurring_default||'|'||
    (SELECT amount||':'||(destination_budget_id IS NOT NULL) FROM budget_movements m
      JOIN budget_operations o ON o.id=m.operation_id
      WHERE o.request_key='e2000000-0000-0000-0000-000000000005')
    FROM budget_category_composition WHERE month='${current}' AND category_id=1;`).stdout.trim(),
  '800.00|800.00|300.00:true');

  const conflict = psql('budget_combined_noop', `SELECT set_budget_month_and_recurring_default('${current}',1,500,
    'e2000000-0000-0000-0000-000000000004','00000000000000000000000000000000');`,true);
  assert.notEqual(conflict.status,0);
  assert.match(conflict.stderr,/different combined Budget update/);
});

test('combined update rolls both halves back on funded or recurring-side failure and rejects stale previews', () => {
  createDatabase('budget_combined_atomic');
  psql('budget_combined_atomic', fixture());
  applyCombinedUpdateFoundation('budget_combined_atomic');
  const current = psql('budget_combined_atomic', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('budget_combined_atomic', `
    SELECT add_manual_budget_funding('${current}',1500,'source','e3000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${current}',1,1000,'manual','e3000000-0000-0000-0000-000000000002');
    SELECT set_budget_recurring_default(1,1000);
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',800,1);`);

  const unsafe = JSON.parse(psql('budget_combined_atomic', `SELECT get_budget_month_and_recurring_default_preview('${current}',1,500);`).stdout.trim());
  const unsafeResult = psql('budget_combined_atomic', `SELECT set_budget_month_and_recurring_default('${current}',1,500,
    'e3000000-0000-0000-0000-000000000003','${unsafe.fingerprint}');`,true);
  assert.notEqual(unsafeResult.status,0);
  assert.match(unsafeResult.stderr,/MONTH_OVERRIDE_RELEASE_BLOCKED/);
  assert.equal(psql('budget_combined_atomic', `SELECT effective_base||'|'||recurring_default
    FROM budget_category_composition WHERE month='${current}' AND category_id=1;`).stdout.trim(),'1000.00|1000.00');

  const insufficient = JSON.parse(psql('budget_combined_atomic', `SELECT get_budget_month_and_recurring_default_preview('${current}',1,2000);`).stdout.trim());
  const insufficientResult = psql('budget_combined_atomic', `SELECT set_budget_month_and_recurring_default('${current}',1,2000,
    'e3000000-0000-0000-0000-000000000006','${insufficient.fingerprint}');`,true);
  assert.notEqual(insufficientResult.status,0);
  assert.match(insufficientResult.stderr,/MONTH_OVERRIDE_INSUFFICIENT_FUNDS/);
  assert.equal(psql('budget_combined_atomic', `SELECT effective_base||'|'||recurring_default||'|'||
    (SELECT count(*) FROM budget_operations WHERE request_key='e3000000-0000-0000-0000-000000000006')
    FROM budget_category_composition WHERE month='${current}' AND category_id=1;`).stdout.trim(),'1000.00|1000.00|0');

  psql('budget_combined_atomic', `
    CREATE FUNCTION fail_combined_recurring_test() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.amount=1200 THEN RAISE EXCEPTION 'simulated recurring write failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fail_combined_recurring_test BEFORE INSERT OR UPDATE ON budget_recurring_defaults
    FOR EACH ROW EXECUTE FUNCTION fail_combined_recurring_test();`);
  const recurringFailure = JSON.parse(psql('budget_combined_atomic', `SELECT get_budget_month_and_recurring_default_preview('${current}',1,1200);`).stdout.trim());
  const recurringResult = psql('budget_combined_atomic', `SELECT set_budget_month_and_recurring_default('${current}',1,1200,
    'e3000000-0000-0000-0000-000000000004','${recurringFailure.fingerprint}');`,true);
  assert.notEqual(recurringResult.status,0);
  assert.match(recurringResult.stderr,/simulated recurring write failure/);
  assert.equal(psql('budget_combined_atomic', `SELECT effective_base||'|'||recurring_default||'|'||
    (SELECT count(*) FROM budget_operations WHERE request_key='e3000000-0000-0000-0000-000000000004')
    FROM budget_category_composition WHERE month='${current}' AND category_id=1;`).stdout.trim(),'1000.00|1000.00|0');
  psql('budget_combined_atomic','DROP TRIGGER fail_combined_recurring_test ON budget_recurring_defaults; DROP FUNCTION fail_combined_recurring_test();');

  const stale = JSON.parse(psql('budget_combined_atomic', `SELECT get_budget_month_and_recurring_default_preview('${current}',1,1100);`).stdout.trim());
  psql('budget_combined_atomic','SELECT set_budget_recurring_default(1,900);');
  const staleResult = psql('budget_combined_atomic', `SELECT set_budget_month_and_recurring_default('${current}',1,1100,
    'e3000000-0000-0000-0000-000000000005','${stale.fingerprint}');`,true);
  assert.notEqual(staleResult.status,0);
  assert.match(staleResult.stderr,/BUDGET_MONTH_RECURRING_PREVIEW_STALE/);
  assert.equal(psql('budget_combined_atomic', `SELECT effective_base||'|'||recurring_default||'|'||
    (SELECT count(*) FROM budget_operations WHERE request_key='e3000000-0000-0000-0000-000000000005')
    FROM budget_category_composition WHERE month='${current}' AND category_id=1;`).stdout.trim(),'1000.00|900.00|0');

  const transactionStale = JSON.parse(psql('budget_combined_atomic', `SELECT get_budget_month_and_recurring_default_preview('${current}',1,1000);`).stdout.trim());
  psql('budget_combined_atomic', `INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',1,1);`);
  const transactionResult = psql('budget_combined_atomic', `SELECT set_budget_month_and_recurring_default('${current}',1,1000,
    'e3000000-0000-0000-0000-000000000007','${transactionStale.fingerprint}');`,true);
  assert.notEqual(transactionResult.status,0);
  assert.match(transactionResult.stderr,/BUDGET_MONTH_RECURRING_PREVIEW_STALE/);
  assert.equal(psql('budget_combined_atomic', `SELECT count(*) FROM budget_operations
    WHERE request_key='e3000000-0000-0000-0000-000000000007';`).stdout.trim(),'0');

  const future = psql('budget_combined_atomic', `SELECT get_budget_month_and_recurring_default_preview(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))+interval '1 month','YYYY-MM'),1,1000);`,true);
  assert.notEqual(future.status,0);
  assert.match(future.stderr,/BUDGET_MONTH_RECURRING_CURRENT_MONTH_ONLY/);
});

test('combined update preserves exact values beyond JavaScript safe integer and standalone RPCs', () => {
  createDatabase('budget_combined_exact');
  psql('budget_combined_exact', fixture());
  applyCombinedUpdateFoundation('budget_combined_exact');
  const current = psql('budget_combined_exact', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  const future = psql('budget_combined_exact', `SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))+interval '1 month','YYYY-MM');`).stdout.trim();
  const exact = '9007199254740993.01';
  psql('budget_combined_exact', `
    SELECT add_manual_budget_funding('${current}',${exact},'exact','e4000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${current}',1,${exact},'manual','e4000000-0000-0000-0000-000000000002');
    SELECT set_budget_recurring_default(1,1.00);
    SELECT add_manual_budget_funding('${future}',${exact},'future exact','e4000000-0000-0000-0000-000000000005');
    SELECT initialize_budget_recurring_defaults('${future}','e4000000-0000-0000-0000-000000000006');`);
  const preview = JSON.parse(psql('budget_combined_exact', `SELECT get_budget_month_and_recurring_default_preview('${current}',1,${exact});`).stdout.trim());
  assert.equal(preview.requested_target,exact);
  assert.equal(preview.future_months_to_change[0].effective_base_before,'1.00');
  assert.equal(preview.future_months_to_change[0].effective_base_after,exact);
  psql('budget_combined_exact', `SELECT set_budget_month_and_recurring_default('${current}',1,${exact},
    'e4000000-0000-0000-0000-000000000003','${preview.fingerprint}');`);
  assert.equal(psql('budget_combined_exact', `SELECT effective_base||'|'||recurring_default||'|'||
    (SELECT recurring_before FROM budget_operation_items i JOIN budget_operations o ON o.id=i.operation_id
      WHERE o.request_key='e4000000-0000-0000-0000-000000000003'
        AND i.resolution_mode='with_recurring')
    FROM budget_category_composition WHERE month='${current}' AND category_id=1;`).stdout.trim(),
  `${exact}|${exact}|1.00`);
  assert.equal(psql('budget_combined_exact', `SELECT opening_base||'|'||effective_base||'|'||
    coalesce(current_override::text,'none') FROM budget_category_composition
    WHERE month='${future}' AND category_id=1;`).stdout.trim(),`1.00|${exact}|none`);

  psql('budget_combined_exact', `SELECT set_budget_recurring_default(1,2.00);`);
  assert.equal(psql('budget_combined_exact', 'SELECT amount FROM budget_recurring_defaults WHERE category_id=1;').stdout.trim(),'2.00');
  psql('budget_combined_exact', `SELECT set_budget_month_override('${current}',1,${exact},
    'e4000000-0000-0000-0000-000000000004');`);
  assert.equal(psql('budget_combined_exact', `SELECT recurring_before IS NULL FROM budget_operation_items i
    JOIN budget_operations o ON o.id=i.operation_id WHERE o.request_key='e4000000-0000-0000-0000-000000000004';`).stdout.trim(),'t');
});

test('combined recurring update propagates inherited future snapshots and preserves explicit overrides', () => {
  createDatabase('budget_recurring_propagation');
  const [current, october, november, december] = psql('postgres', `SELECT string_agg(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))+(n||' month')::interval,'YYYY-MM'),
    '|' ORDER BY n) FROM generate_series(0,3) n;`).stdout.trim().split('|');
  psql('budget_recurring_propagation', `${fixture()}
    INSERT INTO categories(id,name,type) VALUES(21,'ביגוד והנעלה','expense');
    INSERT INTO budgets(id,category_id,month,amount) VALUES
      (210,21,'${current}',1000.00),(211,21,'${october}',1000.00),
      (212,21,'${november}',1000.00),(213,21,'${december}',1000.00);
  `);
  applyCombinedUpdateFoundation('budget_recurring_propagation');
  psql('budget_recurring_propagation', `
    SELECT set_budget_recurring_default(21,500.00);
    SELECT set_budget_month_override('${current}',21,500.00,
      'f1000000-0000-0000-0000-000000000000','existing deployed combined result');
    SELECT set_budget_month_override('${november}',21,800.00,
      'f1000000-0000-0000-0000-000000000001','explicit November');`);

  const preview = JSON.parse(psql('budget_recurring_propagation', `
    SELECT get_budget_month_and_recurring_default_preview('${current}',21,500.00);
  `).stdout.trim());
  assert.equal(preview.can_apply, true);
  assert.deepEqual(preview.future_months_inspected.map((item) => item.month), [october, november, december]);
  assert.deepEqual(preview.future_months_to_change.map((item) => item.month), [october, december]);
  assert.deepEqual(preview.future_months_skipped.map((item) => [item.month, item.reason]),
    [[november, 'explicit_month_override']]);
  assert.equal(preview.blocking_months.length, 0);

  psql('budget_recurring_propagation', `SELECT set_budget_month_and_recurring_default(
    '${current}',21,500.00,'f1000000-0000-0000-0000-000000000002','${preview.fingerprint}','propagate');`);
  assert.equal(psql('budget_recurring_propagation', `SELECT string_agg(
    c.month||':'||c.opening_base||':'||c.effective_base||':'||coalesce(c.current_override::text,'none'),
    '|' ORDER BY c.month_start)
    FROM budget_category_composition c WHERE c.category_id=21;`).stdout.trim(),
  `${current}:1000.00:500.00:500.00|${october}:1000.00:500.00:none|${november}:1000.00:800.00:800.00|${december}:1000.00:500.00:none`);
  assert.equal(psql('budget_recurring_propagation', `SELECT
    (SELECT count(*) FROM budget_month_overrides override_config
      JOIN budget_months bm ON bm.id=override_config.budget_month_id
      WHERE override_config.category_id=21 AND bm.month_start>public.budget_month_start_from_key('${current}'))||'|'||
    (SELECT count(*) FROM budget_operations child JOIN budget_operations root ON root.id=child.parent_operation_id
      WHERE root.request_key='f1000000-0000-0000-0000-000000000002')||'|'||
    (SELECT count(*) FROM budget_operation_items item JOIN budget_operations root ON root.id=item.operation_id
      WHERE root.request_key='f1000000-0000-0000-0000-000000000002'
        AND item.resolution_mode='recurring_propagation')||'|'||
    (SELECT count(*) FROM budget_movements movement JOIN budget_operations operation ON operation.id=movement.operation_id
      WHERE coalesce(operation.parent_operation_id,operation.id)=(SELECT id FROM budget_operations
        WHERE request_key='f1000000-0000-0000-0000-000000000002'));
  `).stdout.trim(),'1|2|2|2');
  assert.equal(psql('budget_recurring_propagation', `SELECT bool_and(
    child.request_key=public.budget_derived_request_key(
      root.request_key,'recurring-propagation|'||child.budget_month_id||'|21')
    AND child.effective_date=bm.month_start)
    FROM budget_operations child JOIN budget_operations root ON root.id=child.parent_operation_id
    JOIN budget_months bm ON bm.id=child.budget_month_id
    WHERE root.request_key='f1000000-0000-0000-0000-000000000002';`).stdout.trim(),'t');

  psql('budget_recurring_propagation', `SELECT set_budget_month_and_recurring_default(
    '${current}',21,500.00,'f1000000-0000-0000-0000-000000000002','${preview.fingerprint}','retry');`);
  assert.equal(psql('budget_recurring_propagation', `SELECT count(*) FROM budget_movements movement
    JOIN budget_operations operation ON operation.id=movement.operation_id
    WHERE coalesce(operation.parent_operation_id,operation.id)=(SELECT id FROM budget_operations
      WHERE request_key='f1000000-0000-0000-0000-000000000002');`).stdout.trim(),'2');

  const secondPreview = JSON.parse(psql('budget_recurring_propagation', `
    SELECT get_budget_month_and_recurring_default_preview('${current}',21,600.00);
  `).stdout.trim());
  assert.deepEqual(secondPreview.future_months_to_change.map((item) => item.month), [october, december]);
  assert.deepEqual(secondPreview.future_months_skipped.map((item) => item.month), [november]);
  psql('budget_recurring_propagation', `SELECT set_budget_month_and_recurring_default(
    '${current}',21,600.00,'f1000000-0000-0000-0000-000000000003','${secondPreview.fingerprint}','propagate again');`);
  assert.equal(psql('budget_recurring_propagation', `SELECT string_agg(month||':'||effective_base,'|' ORDER BY month_start)
    FROM budget_category_composition WHERE category_id=21;`).stdout.trim(),
  `${current}:600.00|${october}:600.00|${november}:800.00|${december}:600.00`);
  psql('budget_recurring_propagation','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('a blocked future month or stale future customization rolls the combined command back completely', () => {
  createDatabase('budget_recurring_propagation_atomic');
  const [current, nextMonth, blockedMonth] = psql('postgres', `SELECT string_agg(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))+(n||' month')::interval,'YYYY-MM'),
    '|' ORDER BY n) FROM generate_series(0,2) n;`).stdout.trim().split('|');
  psql('budget_recurring_propagation_atomic', `${fixture()}
    INSERT INTO budgets(id,category_id,month,amount) VALUES
      (310,1,'${current}',1000.00),(311,1,'${nextMonth}',1000.00),(312,1,'${blockedMonth}',1000.00);
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(('${blockedMonth}-01')::date,'expense',900.00,1);
  `);
  applyCombinedUpdateFoundation('budget_recurring_propagation_atomic');
  psql('budget_recurring_propagation_atomic','SELECT set_budget_recurring_default(1,1000.00);');

  const blocked = JSON.parse(psql('budget_recurring_propagation_atomic', `
    SELECT get_budget_month_and_recurring_default_preview('${current}',1,500.00);`).stdout.trim());
  assert.equal(blocked.can_apply, false);
  assert.deepEqual(blocked.blocking_months.map((item) => [item.month, item.reason, item.shortfall]),
    [[blockedMonth, 'release_blocked', '400.00']]);
  const rejected = psql('budget_recurring_propagation_atomic', `SELECT set_budget_month_and_recurring_default(
    '${current}',1,500.00,'f2000000-0000-0000-0000-000000000001','${blocked.fingerprint}');`,true);
  assert.notEqual(rejected.status,0);
  assert.match(rejected.stderr,/MONTH_OVERRIDE_RELEASE_BLOCKED/);
  assert.equal(psql('budget_recurring_propagation_atomic', `SELECT
    (SELECT string_agg(month||':'||effective_base,'|' ORDER BY month_start)
      FROM budget_category_composition WHERE category_id=1)||'|'||
    (SELECT amount FROM budget_recurring_defaults WHERE category_id=1)||'|'||
    (SELECT count(*) FROM budget_operations WHERE request_key='f2000000-0000-0000-0000-000000000001');
  `).stdout.trim(),`${current}:1000.00|${nextMonth}:1000.00|${blockedMonth}:1000.00|1000.00|0`);

  const stale = JSON.parse(psql('budget_recurring_propagation_atomic', `
    SELECT get_budget_month_and_recurring_default_preview('${current}',1,900.00);`).stdout.trim());
  psql('budget_recurring_propagation_atomic', `SELECT set_budget_month_override('${nextMonth}',1,950.00,
    'f2000000-0000-0000-0000-000000000002','concurrent explicit choice');`);
  const staleResult = psql('budget_recurring_propagation_atomic', `SELECT set_budget_month_and_recurring_default(
    '${current}',1,900.00,'f2000000-0000-0000-0000-000000000003','${stale.fingerprint}');`,true);
  assert.notEqual(staleResult.status,0);
  assert.match(staleResult.stderr,/BUDGET_MONTH_RECURRING_PREVIEW_STALE/);
  assert.equal(psql('budget_recurring_propagation_atomic', `SELECT
    (SELECT effective_base FROM budget_category_composition WHERE month='${current}' AND category_id=1)||'|'||
    (SELECT effective_base FROM budget_category_composition WHERE month='${nextMonth}' AND category_id=1)||'|'||
    (SELECT amount FROM budget_recurring_defaults WHERE category_id=1)||'|'||
    (SELECT count(*) FROM budget_operations WHERE request_key='f2000000-0000-0000-0000-000000000003');
  `).stdout.trim(),'1000.00|950.00|1000.00|0');
});

test('future propagation supports safe increases and leaves missing months to recurring initialization', () => {
  createDatabase('budget_recurring_propagation_increase');
  const [current, nextMonth, missingMonth] = psql('postgres', `SELECT string_agg(
    to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))+(n||' month')::interval,'YYYY-MM'),
    '|' ORDER BY n) FROM generate_series(0,2) n;`).stdout.trim().split('|');
  psql('budget_recurring_propagation_increase', `${fixture()}
    INSERT INTO budgets(id,category_id,month,amount) VALUES
      (410,1,'${current}',500.00),(411,1,'${nextMonth}',500.00);
  `);
  applyCombinedUpdateFoundation('budget_recurring_propagation_increase');
  psql('budget_recurring_propagation_increase', `
    SELECT set_budget_recurring_default(1,500.00);
    SELECT add_manual_budget_funding('${current}',300.00,'increase','f3000000-0000-0000-0000-000000000001');
    SELECT add_manual_budget_funding('${nextMonth}',300.00,'increase','f3000000-0000-0000-0000-000000000002');`);
  const preview = JSON.parse(psql('budget_recurring_propagation_increase', `
    SELECT get_budget_month_and_recurring_default_preview('${current}',1,800.00);`).stdout.trim());
  assert.deepEqual(preview.future_months_to_change.map((item) => item.month), [nextMonth]);
  assert.equal(preview.future_months_inspected.some((item) => item.month===missingMonth), false);
  psql('budget_recurring_propagation_increase', `SELECT set_budget_month_and_recurring_default(
    '${current}',1,800.00,'f3000000-0000-0000-0000-000000000003','${preview.fingerprint}');`);
  assert.equal(psql('budget_recurring_propagation_increase', `SELECT string_agg(
    month||':'||opening_base||':'||effective_base||':'||coalesce(current_override::text,'none'),
    '|' ORDER BY month_start) FROM budget_category_composition WHERE category_id=1;`).stdout.trim(),
  `${current}:500.00:800.00:800.00|${nextMonth}:500.00:800.00:none`);

  psql('budget_recurring_propagation_increase', `
    SELECT add_manual_budget_funding('${missingMonth}',800.00,'initialize','f3000000-0000-0000-0000-000000000004');
    SELECT initialize_budget_recurring_defaults('${missingMonth}','f3000000-0000-0000-0000-000000000005');`);
  assert.equal(psql('budget_recurring_propagation_increase', `SELECT opening_base||'|'||starting_kind||'|'||effective_base
    FROM budget_category_composition WHERE month='${missingMonth}' AND category_id=1;`).stdout.trim(),
  '800.00|recurring_default|800.00');
  assert.equal(psql('budget_recurring_propagation_increase', `SELECT
    (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN('r','p') AND c.relname LIKE 'budget%')||'|'||
    (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind='v' AND c.relname LIKE 'budget%');
  `).stdout.trim(),'11|9');
  assert.equal(psql('budget_recurring_propagation_increase', `SELECT NOT EXISTS(
    SELECT 1 FROM unnest(ARRAY[
      'budget_carryover_batches','budget_carryover_transfers','budget_month_override_events',
      'budget_month_disposition_batches','budget_unused_disposition_events','budget_funding_actions',
      'budget_funding_action_legs','budget_unbudgeted_resolution_events'
    ]) retired(name) WHERE to_regclass('public.'||retired.name) IS NOT NULL);
  `).stdout.trim(),'t');
  psql('budget_recurring_propagation_increase','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('migration 028 funds a new monthly budget above recorded spending from unallocated money', () => {
  createDatabase('unbudgeted_user_budget_amount');
  psql('unbudgeted_user_budget_amount', fixture());
  applyCurrentBudgetFoundation('unbudgeted_user_budget_amount');
  const month = psql('unbudgeted_user_budget_amount', `SELECT to_char(
    date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('unbudgeted_user_budget_amount', `
    SELECT add_manual_budget_funding('${month}',1500.00,'available funding',
      'fa000000-0000-0000-0000-000000000001');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',27.36,3);
  `);
  const legs = `jsonb_build_array(jsonb_build_object(
    'source_kind','unallocated','amount','200.00'))`;
  const preview = JSON.parse(psql('unbudgeted_user_budget_amount', `SELECT
    get_budget_unbudgeted_resolution_preview('${month}',3,200.00,${legs});`).stdout.trim());
  assert.equal(preview.amount_needed_to_cover_actual, '27.36');
  assert.equal(Object.hasOwn(preview, 'maximum_allocation'), false);
  assert.equal(`${preview.requested_allocation}|${preview.resulting_funded}|${preview.remaining_deficit}|${preview.can_apply}`,
    '200.00|200.00|0.00|true');

  const applySql = `SELECT apply_budget_unbudgeted_resolution('${month}',3,200.00,${legs},
    'fa000000-0000-0000-0000-000000000002','${preview.fingerprint}','chosen monthly budget');`;
  psql('unbudgeted_user_budget_amount', applySql);
  psql('unbudgeted_user_budget_amount', applySql);

  assert.equal(psql('unbudgeted_user_budget_amount', `SELECT
    c.opening_base||'|'||c.starting_kind||'|'||c.final_funded||'|'||c.actual_spent||'|'||
    c.remaining||'|'||f.available||'|'||f.total_allocated||'|'||f.unallocated
    FROM budget_category_composition c JOIN budget_month_funding_state f USING(budget_month_id)
    WHERE c.month='${month}' AND c.category_id=3;`).stdout.trim(),
  '0.00|unbudgeted_resolution|200.00|27.36|172.64|1500.00|200.00|1300.00');
  assert.equal(psql('unbudgeted_user_budget_amount', `SELECT
    (SELECT count(*) FROM budget_operations WHERE request_key='fa000000-0000-0000-0000-000000000002')||'|'||
    (SELECT count(*) FROM budget_movements movement JOIN budget_operations operation
      ON operation.id=movement.operation_id
      WHERE operation.request_key='fa000000-0000-0000-0000-000000000002' AND movement.amount=200.00)||'|'||
    (SELECT count(*) FROM budget_operation_items item JOIN budget_operations operation
      ON operation.id=item.operation_id
      WHERE operation.request_key='fa000000-0000-0000-0000-000000000002')||'|'||
    (SELECT count(*) FROM budget_month_overrides WHERE category_id=3)||'|'||
    (SELECT count(*) FROM transactions WHERE category_id=3 AND total_amount=27.36);
  `).stdout.trim(),'1|1|3|0|1');
  const canonical = JSON.parse(psql('unbudgeted_user_budget_amount', `SELECT get_funded_budget_month('${month}');`).stdout.trim());
  assert.equal(canonical.categories.some((category) => category.category_id === 3 && category.lifecycle_state === 'active'), true);
  assert.equal(canonical.categories.some((category) => category.category_id === 3 && category.lifecycle_state === 'no_budget'), false);
  psql('unbudgeted_user_budget_amount','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('migration 028 preserves partial/exact allocation and retained-funding reactivation semantics', () => {
  createDatabase('unbudgeted_allocation_variants');
  psql('unbudgeted_allocation_variants', fixture());
  applyCurrentBudgetFoundation('unbudgeted_allocation_variants');
  const month = psql('unbudgeted_allocation_variants', `SELECT to_char(
    date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('unbudgeted_allocation_variants', `
    SELECT add_manual_budget_funding('${month}',1000.00,'available funding',
      'fb000000-0000-0000-0000-000000000001');
    SELECT establish_funded_budget('${month}',2,300.00,'manual',
      'fb000000-0000-0000-0000-000000000002');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',100.00,1),
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',200.00,2),
      (date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',300.00,3);
    SELECT remove_funded_budget((SELECT budget_id FROM budget_category_state
      WHERE month='${month}' AND category_id=2),'fb000000-0000-0000-0000-000000000003');
  `);

  const exactLegs = `jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','100.00'))`;
  const exact = JSON.parse(psql('unbudgeted_allocation_variants', `SELECT
    get_budget_unbudgeted_resolution_preview('${month}',1,100.00,${exactLegs});`).stdout.trim());
  assert.equal(`${exact.amount_needed_to_cover_actual}|${exact.remaining_deficit}|${exact.can_apply}`,
    '100.00|0.00|true');

  const partialLegs = `jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','125.00'))`;
  const partial = JSON.parse(psql('unbudgeted_allocation_variants', `SELECT
    get_budget_unbudgeted_resolution_preview('${month}',3,125.00,${partialLegs});`).stdout.trim());
  assert.equal(`${partial.amount_needed_to_cover_actual}|${partial.resulting_funded}|${partial.remaining_deficit}|${partial.can_apply}`,
    '300.00|125.00|175.00|true');

  const reactivation = JSON.parse(psql('unbudgeted_allocation_variants', `SELECT
    get_budget_unbudgeted_resolution_preview('${month}',2,0.00,'[]');`).stdout.trim());
  assert.equal(`${reactivation.resolution_mode}|${reactivation.existing_funded}|${reactivation.amount_needed_to_cover_actual}|${reactivation.can_apply}`,
    'reactivated|200.00|0.00|true');
  psql('unbudgeted_allocation_variants', `SELECT apply_budget_unbudgeted_resolution(
    '${month}',2,0.00,'[]','fb000000-0000-0000-0000-000000000004','${reactivation.fingerprint}');`);
  assert.equal(psql('unbudgeted_allocation_variants', `SELECT lifecycle_state||'|'||starting_amount||'|'||final_funded
    FROM budget_category_state WHERE month='${month}' AND category_id=2;`).stdout.trim(),
  'active|300.00|200.00');
  psql('unbudgeted_allocation_variants','SELECT budget_assert_reconciled(id) FROM budget_months;');
});

test('migration 028 rejects insufficient or stale funding with zero writes and keeps source restrictions', () => {
  createDatabase('unbudgeted_allocation_safety');
  psql('unbudgeted_allocation_safety', fixture());
  applyCurrentBudgetFoundation('unbudgeted_allocation_safety');
  const month = psql('unbudgeted_allocation_safety', `SELECT to_char(
    date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');`).stdout.trim();
  psql('unbudgeted_allocation_safety', `
    SELECT add_manual_budget_funding('${month}',50.00,'available funding',
      'fc000000-0000-0000-0000-000000000001');
    INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id)
    VALUES(date_trunc('month',timezone('Asia/Jerusalem',now()))::date,'expense',27.36,3);
  `);
  const insufficientLegs = `jsonb_build_array(jsonb_build_object(
    'source_kind','unallocated','amount','200.00'))`;
  const insufficient = JSON.parse(psql('unbudgeted_allocation_safety', `SELECT
    get_budget_unbudgeted_resolution_preview('${month}',3,200.00,${insufficientLegs});`).stdout.trim());
  assert.equal(`${insufficient.can_apply}|${insufficient.reason}`,
    'false|UNBUDGETED_RESOLUTION_SOURCE_INSUFFICIENT');
  const rejected = psql('unbudgeted_allocation_safety', `SELECT apply_budget_unbudgeted_resolution(
    '${month}',3,200.00,${insufficientLegs},'fc000000-0000-0000-0000-000000000002',
    '${insufficient.fingerprint}');`,true);
  assert.notEqual(rejected.status,0);
  assert.match(rejected.stderr,/UNBUDGETED_RESOLUTION_SOURCE_INSUFFICIENT/);
  assert.equal(psql('unbudgeted_allocation_safety', `SELECT
    (SELECT count(*) FROM budgets WHERE category_id=3)||'|'||
    (SELECT count(*) FROM budget_operations WHERE request_key='fc000000-0000-0000-0000-000000000002')||'|'||
    (SELECT count(*) FROM budget_movements);`).stdout.trim(),'0|0|0');

  const validLegs = `jsonb_build_array(jsonb_build_object('source_kind','unallocated','amount','50.00'))`;
  const stale = JSON.parse(psql('unbudgeted_allocation_safety', `SELECT
    get_budget_unbudgeted_resolution_preview('${month}',3,50.00,${validLegs});`).stdout.trim());
  psql('unbudgeted_allocation_safety', `UPDATE transactions SET total_amount=28.36 WHERE category_id=3;`);
  const staleResult = psql('unbudgeted_allocation_safety', `SELECT apply_budget_unbudgeted_resolution(
    '${month}',3,50.00,${validLegs},'fc000000-0000-0000-0000-000000000003',
    '${stale.fingerprint}');`,true);
  assert.notEqual(staleResult.status,0);
  assert.match(staleResult.stderr,/UNBUDGETED_RESOLUTION_PREVIEW_STALE/);
  assert.equal(psql('unbudgeted_allocation_safety', `SELECT
    (SELECT count(*) FROM budgets WHERE category_id=3)||'|'||
    (SELECT count(*) FROM budget_operations WHERE request_key='fc000000-0000-0000-0000-000000000003')||'|'||
    (SELECT count(*) FROM budget_movements);`).stdout.trim(),'0|0|0');

  const invalidCategorySource = JSON.parse(psql('unbudgeted_allocation_safety', `SELECT
    get_budget_unbudgeted_resolution_preview('${month}',3,10.00,
      jsonb_build_array(jsonb_build_object('source_kind','category','category_id',1,'amount','10.00')));`).stdout.trim());
  assert.equal(invalidCategorySource.can_apply,false);
  assert.equal(invalidCategorySource.reason,'UNBUDGETED_RESOLUTION_SOURCE_INSUFFICIENT');
});

test('migration 028 production preflight and postflight scripts validate their respective schema states', () => {
  createDatabase('unbudgeted_allocation_deployment_checks');
  psql('unbudgeted_allocation_deployment_checks', fixture());
  applyCombinedUpdateFoundation('unbudgeted_allocation_deployment_checks');

  const preflight = psql(
    'unbudgeted_allocation_deployment_checks',unbudgetedAllocationPreflight
  ).stdout;
  assert.match(preflight,/PRODUCTION_PREFLIGHT_PASS/);

  psql('unbudgeted_allocation_deployment_checks',unbudgetedAllocationAmountMigration);
  const postflight = psql(
    'unbudgeted_allocation_deployment_checks',unbudgetedAllocationPostflight
  ).stdout;
  assert.match(postflight,/MIGRATION_028_POSTFLIGHT_PASS/);
});
