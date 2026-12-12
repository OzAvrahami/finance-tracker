const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const budgetService = {
  addManualFunding: require('../modules/budget/funding/commands').addManualFunding,
  establishBudget: require('../modules/budget/categories/commands').establishBudget,
  removeBudget: require('../modules/budget/categories/commands').removeBudget,
  initializeRecurringBudgets: require('../modules/budget/planning/commands').initializeRecurringBudgets,
  setMonthOverride: require('../modules/budget/planning/commands').setMonthOverride,
  removeMonthOverride: require('../modules/budget/planning/commands').removeMonthOverride,
  applyCarryover: require('../modules/budget/close/commands').applyCarryover,
  getBudgetReallocationPreview: require('../modules/budget/allocation/commands').getBudgetReallocationPreview,
  applyDeficitResolution: require('../modules/budget/allocation/commands').applyDeficitResolution,
  toCompatibilityRows: require('../modules/budget/reporting/legacyRows').toCompatibilityRows,
};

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
const fullSchema = fs.readFileSync(path.join(__dirname, '..', 'full_schema.sql'), 'utf8');
const normalizedSql = (value) => value.replace(/\r\n/g, '\n').trim();
const schemaContains = (value) => normalizedSql(fullSchema).includes(normalizedSql(value));

test('migration 017 and full_schema carry the same funded-budget foundation', () => {
  const marker = '-- Migration 017: funded monthly budget foundation';
  assert.match(migration, new RegExp(marker));
  assert.ok(schemaContains(migration));
});

test('migration 018 and full_schema carry the same recurring-budget extension', () => {
  const marker = '-- Migration 018: recurring monthly budget defaults';
  assert.match(recurringMigration, new RegExp(marker));
  assert.ok(schemaContains(recurringMigration));
  assert.match(recurringMigration, /budget_recurring_defaults/i);
  assert.match(recurringMigration, /starting_kind IN \([^)]+recurring_default/is);
  assert.match(recurringMigration, /month_initialization/i);
  assert.match(recurringMigration, /Asia\/Jerusalem/i);
  assert.doesNotMatch(recurringMigration, /source_transaction_id|carryover|monthly_override/i);
});

test('migration 019 and full_schema carry the balanced carryover extension', () => {
  assert.match(carryoverMigration, /Migration 019: balanced category budget carryover/i);
  assert.ok(schemaContains(carryoverMigration));
  for (const object of [
    'budget_carryover_settings', 'budget_carryover_batches', 'budget_carryover_transfers',
    'get_budget_carryover_preview', 'apply_budget_carryover', 'reverse_budget_carryover',
  ]) assert.match(carryoverMigration, new RegExp(object, 'i'));
  assert.match(carryoverMigration, /'carryover_out'/i);
  assert.match(carryoverMigration, /'carryover_in'/i);
  assert.match(carryoverMigration, /'carryover_transfer'/i);
  assert.match(carryoverMigration, /'carryover_only'/i);
  assert.match(carryoverMigration, /source_raw_actual_spent_snapshot\s+NUMERIC\(18,\s*2\)/i);
  assert.match(carryoverMigration, /source_effective_actual_spent_snapshot\s+NUMERIC\(18,\s*2\)/i);
  assert.match(carryoverMigration, /LOCK TABLE public\.transactions IN SHARE MODE/i);
  assert.match(carryoverMigration, /jsonb_array_elements\(v_preview->'ready_categories'\)/i);
  assert.match(carryoverMigration, /CARRYOVER_PREVIEW_STALE/i);
  assert.doesNotMatch(carryoverMigration, /savings_destination|monthly_override/i);
});

test('migration 020 and full_schema carry the month-base override extension', () => {
  assert.match(overrideMigration, /Migration 020: month-specific funded-budget base overrides/i);
  assert.ok(schemaContains(overrideMigration));
  for (const object of [
    'budget_month_overrides', 'budget_month_override_events', 'budget_category_base_state',
    'set_budget_month_override', 'remove_budget_month_override',
  ]) assert.match(overrideMigration, new RegExp(object, 'i'));
  assert.match(overrideMigration, /LOCK TABLE public\.transactions IN SHARE MODE/i);
  assert.match(overrideMigration, /MONTH_OVERRIDE_INSUFFICIENT_FUNDS/i);
  assert.match(overrideMigration, /MONTH_OVERRIDE_RELEASE_BLOCKED/i);
  assert.match(overrideMigration, /HISTORICAL_MONTH_OVERRIDE_FORBIDDEN/i);
  assert.match(overrideMigration, /MONTH_OVERRIDE_INITIALIZATION_REQUIRED/i);
  assert.doesNotMatch(overrideMigration, /savings_destination|month_close_disposition/i);
});

test('migrations 021 and 022 remain ordered and exact in full_schema', () => {
  assert.ok(schemaContains(dispositionMigration));
  assert.ok(schemaContains(reallocationMigration));
  assert.ok(normalizedSql(fullSchema).indexOf(normalizedSql(dispositionMigration))
    < normalizedSql(fullSchema).indexOf(normalizedSql(reallocationMigration)));
  for (const object of [
    'budget_funding_actions', 'budget_funding_action_legs', 'budget_action_month_lifecycle',
    'get_budget_reallocation_preview', 'apply_budget_reallocation',
    'get_budget_deficit_resolution_preview', 'apply_budget_deficit_resolution',
    'reverse_budget_funding_action',
  ]) assert.match(reallocationMigration, new RegExp(object, 'i'));
  assert.match(reallocationMigration, /LOCK TABLE public\.transactions IN SHARE MODE/i);
  assert.match(reallocationMigration, /finance_tracker_budget_savings/i);
  assert.match(reallocationMigration, /DEFICIT_RESOLUTION_PREVIEW_STALE/i);
  assert.match(reallocationMigration, /COMPLETED_MONTH_REALLOCATION_FORBIDDEN/i);
});

test('migration 023 remains ordered and exact in full_schema', () => {
  assert.ok(schemaContains(unbudgetedResolutionMigration));
  assert.ok(normalizedSql(fullSchema).indexOf(normalizedSql(reallocationMigration))
    < normalizedSql(fullSchema).indexOf(normalizedSql(unbudgetedResolutionMigration)));
  for (const object of [
    'budget_unbudgeted_resolution_events', 'budget_funding_source_rows',
    'get_budget_unbudgeted_resolution_preview', 'apply_budget_unbudgeted_resolution',
    'reverse_budget_unbudgeted_resolution', 'unbudgeted_resolution',
  ]) assert.match(unbudgetedResolutionMigration, new RegExp(object, 'i'));
  assert.match(unbudgetedResolutionMigration, /LOCK TABLE public\.transactions IN SHARE MODE/i);
  assert.match(unbudgetedResolutionMigration, /UNBUDGETED_RESOLUTION_PREVIEW_STALE/i);
});

test('migration 024 is the ordered Budget schema consolidation', () => {
  assert.ok(schemaContains(consolidationMigration));
  assert.ok(normalizedSql(fullSchema).indexOf(normalizedSql(unbudgetedResolutionMigration))
    < normalizedSql(fullSchema).indexOf(normalizedSql(consolidationMigration)));
  assert.match(consolidationMigration, /CREATE TABLE public\.budget_operation_items/i);
  assert.match(consolidationMigration, /ADD COLUMN parent_operation_id BIGINT/i);
  assert.match(consolidationMigration, /CREATE VIEW public\.budget_category_composition/i);
  assert.match(consolidationMigration, /retirement table public\.% contains % rows/i);
  assert.match(consolidationMigration, /expected 11 physical Budget tables/i);
  assert.match(consolidationMigration, /DROP TABLE public\.budget_retired_funding_actions/i);
  assert.doesNotMatch(consolidationMigration, /set_budget_month_and_recurring|combined recurring/i);
});

test('migrations 025 through 027 are ordered and preserve the consolidated object boundary', () => {
  assert.ok(schemaContains(cleanupMigration));
  assert.ok(schemaContains(combinedUpdateMigration));
  assert.ok(schemaContains(futurePropagationMigration));
  assert.ok(normalizedSql(fullSchema).indexOf(normalizedSql(consolidationMigration))
    < normalizedSql(fullSchema).indexOf(normalizedSql(cleanupMigration)));
  assert.ok(normalizedSql(fullSchema).indexOf(normalizedSql(cleanupMigration))
    < normalizedSql(fullSchema).indexOf(normalizedSql(combinedUpdateMigration)));
  assert.ok(normalizedSql(fullSchema).indexOf(normalizedSql(combinedUpdateMigration))
    < normalizedSql(fullSchema).indexOf(normalizedSql(futurePropagationMigration)));
  assert.match(combinedUpdateMigration, /set_budget_month_and_recurring_default/i);
  assert.match(combinedUpdateMigration, /get_budget_month_and_recurring_default_preview/i);
  assert.match(combinedUpdateMigration, /11 Budget tables and 9 Budget views/i);
  assert.match(combinedUpdateMigration, /PERFORM public\.set_budget_month_override/i);
  assert.match(combinedUpdateMigration, /PERFORM public\.set_budget_recurring_default/i);
  assert.doesNotMatch(combinedUpdateMigration, /CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW)\s+public\.budget_/i);
  assert.match(futurePropagationMigration, /recurring_propagation/i);
  assert.match(futurePropagationMigration, /future_months_to_change/i);
  assert.match(futurePropagationMigration, /parent_operation_id/i);
  assert.doesNotMatch(futurePropagationMigration, /CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW)\s+public\.budget_/i);
});

test('migration 028 replaces the expense ceiling without changing the consolidated object boundary', () => {
  assert.ok(schemaContains(unbudgetedAllocationAmountMigration));
  assert.ok(normalizedSql(fullSchema).indexOf(normalizedSql(futurePropagationMigration))
    < normalizedSql(fullSchema).indexOf(normalizedSql(unbudgetedAllocationAmountMigration)));
  assert.match(unbudgetedAllocationAmountMigration, /amount_needed_to_cover_actual/i);
  assert.match(unbudgetedAllocationAmountMigration, /selected source legs and their captured capacities/i);
  const replacement = unbudgetedAllocationAmountMigration.slice(
    unbudgetedAllocationAmountMigration.indexOf(
      'CREATE OR REPLACE FUNCTION public.get_budget_unbudgeted_resolution_preview'
    ),
    unbudgetedAllocationAmountMigration.indexOf(
      'REVOKE ALL ON FUNCTION public.get_budget_unbudgeted_resolution_preview'
    )
  );
  assert.doesNotMatch(replacement, /UNBUDGETED_RESOLUTION_EXCEEDS_ACTUAL|maximum_allocation/i);
  assert.doesNotMatch(unbudgetedAllocationAmountMigration, /CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW)\b/i);
});

test('migration preflight rejects malformed legacy data instead of normalizing it', () => {
  for (const diagnostic of [
    'unexpected shape',
    'invalid legacy budget month rows',
    'non-canonical calendar month rows',
    'null legacy budget categories',
    'duplicate logical budget rows',
    'invalid legacy budget amounts',
    'legacy budgets reference missing categories',
  ]) {
    assert.match(migration, new RegExp(diagnostic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  }
  assert.doesNotMatch(migration, /DELETE\s+FROM\s+public\.budgets/i);
});

test('schema defines canonical months, immutable snapshots, and append-only provenance', () => {
  for (const table of [
    'budget_months', 'budget_operations', 'budget_funding_entries',
    'budget_movements', 'budget_lifecycle_events',
  ]) {
    assert.match(migration, new RegExp(`CREATE TABLE public\\.${table}`, 'i'));
  }
  assert.match(migration, /starting_amount\s+NUMERIC\(18,\s*2\)/i);
  assert.match(migration, /starting_kind/i);
  assert.match(migration, /created_by_operation_id/i);
  assert.match(migration, /CREATE TRIGGER budgets_immutable/i);
  assert.match(migration, /CREATE TRIGGER budget_operations_immutable/i);
  assert.match(migration, /CREATE TRIGGER budget_movements_immutable/i);
  assert.match(migration, /CREATE TRIGGER budget_lifecycle_immutable/i);
});

test('funding sources are deliberately bounded and manual labels are required', () => {
  assert.ok(migration.includes("source_kind IN ('manual_available_funds', 'legacy_import')"));
  assert.ok(migration.includes("source_label TEXT NOT NULL CHECK (btrim(source_label) <> '')"));
  assert.doesNotMatch(migration, /source_transaction_id/i);
  assert.doesNotMatch(migration, /projected_income|expected_salary/i);
  const runtimeStart = migration.indexOf('CREATE OR REPLACE FUNCTION public.add_manual_budget_funding');
  const runtimeEnd = migration.indexOf('CREATE OR REPLACE FUNCTION', runtimeStart + 40);
  const runtimeFunction = migration.slice(runtimeStart, runtimeEnd);
  assert.match(runtimeFunction, /'manual_available_funds'/i);
  assert.doesNotMatch(runtimeFunction, /'legacy_import'/i);
});

test('legacy backfill creates one funding assumption per month and active lifecycle per row', () => {
  assert.match(migration, /Legacy budget import assumption; historical real-world funding source is unknown/i);
  assert.match(migration, /INSERT INTO public\.budget_lifecycle_events/i);
  assert.match(migration, /'active'/i);
  assert.match(migration, /Post-backfill reconciliation is part of the migration transaction/i);
  assert.match(migration, /expected one initial active lifecycle event per budget/i);
});

test('read model includes funding, all actuals, categories, deficit, and history', () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.get_funded_budget_month/i);
  for (const key of [
    "'available'", "'total_allocated'", "'active_allocated'", "'inactive_retained_funding'",
    "'unallocated'", "'budgeted'", "'unbudgeted'", "'starting_amount'",
    "'adjustment_total'", "'final_funded'", "'deficit'", "'history'",
  ]) assert.match(migration, new RegExp(key));
  assert.match(migration, /FROM public\.transactions[\s\S]*movement_type = 'expense'/i);
});

test('bounded RPC set is present and narrowly exposed', () => {
  for (const rpc of [
    'add_manual_budget_funding', 'establish_funded_budget', 'set_funded_budget_amount',
    'remove_funded_budget', 'reactivate_funded_budget', 'reverse_funded_budget_operation',
    'copy_funded_budget_month',
  ]) {
    assert.match(migration, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}`, 'i'));
  }
  const grants = migration.slice(migration.lastIndexOf('GRANT EXECUTE ON FUNCTION'));
  for (const rpc of [
    'add_manual_budget_funding', 'establish_funded_budget', 'set_funded_budget_amount',
    'remove_funded_budget', 'reactivate_funded_budget', 'reverse_funded_budget_operation',
    'copy_funded_budget_month',
  ]) assert.match(grants, new RegExp(`public\\.${rpc}`, 'i'));
  const internalRevokes = migration.slice(migration.lastIndexOf('REVOKE ALL ON FUNCTION public.prevent_budget_history_mutation'));
  assert.match(internalRevokes, /public\.budget_assert_reconciled\(BIGINT\)/i);
});

test('removal snapshots actual spending and never deletes the category snapshot', () => {
  const removal = migration.slice(
    migration.indexOf('CREATE OR REPLACE FUNCTION public.remove_funded_budget'),
    migration.indexOf('CREATE OR REPLACE FUNCTION public.reactivate_funded_budget'),
  );
  assert.match(removal, /greatest\(v_state\.final_funded - v_actual, 0\)/i);
  assert.match(removal, /actual_spent_snapshot/i);
  assert.match(removal, /'inactive'/i);
  assert.doesNotMatch(removal, /DELETE/i);
});

test('budget service maps commands to one database RPC each', async () => {
  const calls = [];
  const supabase = {
    rpc: async (name, params) => {
      calls.push({ name, params });
      if (name==='budget_reallocation_facts') return {data:{categories:[],current:'2026-08',previous:'2026-07',closed:false,unallocated:'0.00'}};
      return { data: { ok: true }, error: null };
    },
  };
  await budgetService.addManualFunding(supabase, {
    month: '2026-08', amount: '10.00', sourceLabel: 'Confirmed cash', requestKey: '76e90345-841b-50d0-8f86-4643278e5c46',
  });
  await budgetService.establishBudget(supabase, {
    month: '2026-08', categoryId: 1, startingAmount: '0.00', requestKey: 'caba4f67-c7c7-506e-bd00-19377d60678c',
  });
  await budgetService.removeBudget(supabase, { budgetId: 5, requestKey: '633e0fa7-eede-5e2c-8d0e-6a1e3d0dd68b' });
  await budgetService.initializeRecurringBudgets(supabase, { month: '2026-08', requestKey: '10aef0c6-3ec8-5b8a-b053-4aea84d873b9' });
  await budgetService.applyCarryover(supabase, {
    destinationMonth: '2026-08', previewFingerprint: 'abc', requestKey: '22ecaca3-875d-5321-9eaa-7ed84b718061',
  });
  await budgetService.setMonthOverride(supabase, {
    month: '2026-09', categoryId: 1, amount: '12.34', requestKey: 'a4dfee77-ad53-593e-b74f-225e4bec9a82',
  });
  await budgetService.removeMonthOverride(supabase, {
    month: '2026-09', categoryId: 1, requestKey: 'd37e2075-c561-528c-9298-d97f61013d79',
  });
  const reallocationPreview=await budgetService.getBudgetReallocationPreview(supabase, {
    month: '2026-09', sourceKind: 'category', sourceCategoryId: 1,
    destinationKind: 'unallocated', destinationCategoryId: null, amount: '1.00',
  });
  await budgetService.applyDeficitResolution(supabase, {
    month: '2026-09', categoryId: 2,
    legs: [{ source_kind: 'unallocated', amount: '1.00' }], requestKey: '23e580ca-ee00-58c7-b916-7cef58460ce3',
    previewFingerprint: 'fingerprint',
  });
  assert.deepEqual(calls.map(({ name }) => name), [
    'add_manual_budget_funding', 'establish_funded_budget', 'remove_funded_budget',
    'initialize_budget_recurring_defaults', 'apply_budget_carryover',
    'set_budget_month_override', 'remove_budget_month_override',
    'budget_reallocation_facts', 'apply_budget_deficit_resolution',
  ]);
  assert.equal(calls[0].params.p_source_label, 'Confirmed cash');
  assert.equal(calls[1].params.p_starting_amount, '0.00');
  assert.equal(calls[3].params.p_request_key, '10aef0c6-3ec8-5b8a-b053-4aea84d873b9');
  assert.equal(calls[4].params.p_preview_fingerprint, 'abc');
  assert.equal(calls[5].params.p_amount, '12.34');
  assert.equal(reallocationPreview.requested_amount, '1.00');
  assert.equal(calls[8].params.p_legs[0].amount, '1.00');
});

test('compatibility amount is final funded and inactive/no-budget categories are omitted', () => {
  const rows = budgetService.toCompatibilityRows({
    month: '2026-08',
    categories: [
      { budget_id: 1, category_id: 2, lifecycle_state: 'active', starting_amount: '10.00', final_funded: '15.00' },
      { budget_id: 2, category_id: 3, lifecycle_state: 'inactive', final_funded: '5.00' },
      { budget_id: null, category_id: 4, lifecycle_state: 'no_budget', actual_spent: '3.00' },
    ],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, '15.00');
  assert.equal(rows[0].starting_amount, '10.00');
});

test('identical category commands recover a concurrent commit during preparation', async () => {
  const { commandClient } = require('../modules/budget/commands/registry');
  const key = '941c1577-f620-4d12-bef3-57008954bb24';
  const context = { p_actor: 'verified-actor', p_scope: 'verified-scope', p_key: key, p_hash: 'a'.repeat(64) };
  for (const digest of [context.p_hash, 'b'.repeat(64)]) {
    let reads = 0;
    const db = { async rpc(name, args) {
      if (name === 'budget_category_command_facts') return { data: { budget_id: '12', lifecycle: 'inactive', unallocated: '1.00' } };
      assert.equal(name, 'owned_budget_receipt');
      assert.deepEqual(args, { p_actor: context.p_actor, p_scope: context.p_scope, p_key: key });
      return { data: ++reads === 1 ? { state: 'registered' } : { state: 'committed', digest, result: { saved: true } } };
    } };
    const submission = commandClient(db, context).rpc('remove_funded_budget', { p_request_key: key, p_budget_id: 12 });
    if (digest === context.p_hash) assert.deepEqual(await submission, { data: { saved: true } });
    else await assert.rejects(submission, { code: '55000' });
    assert.equal(reads, 2);
  }
});
