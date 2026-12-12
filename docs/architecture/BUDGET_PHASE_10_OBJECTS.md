# Budget database ownership and caller audit

Local catalog acquired from the final fresh PostgreSQL 17 schema. Source references include identifiers used by the registered dispatcher. The Phase 1 ownership catalog preserves previous application and SQL callers. Accessible service primitives below require a trusted backend. Deployed roles, external callers and production definitions are pending inspection.

| Installed public routine | Responsibility | Execute for anon / authenticated / service | Repository references | References from installed routines |
|---|---|---|---|---|
| append_budget_forecast_review(uuid,uuid,text,date[],jsonb,jsonb,uuid) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command, save_budget_forecast_draft |
| append_budget_income_revision(uuid,uuid,integer[],date,jsonb,text,text,jsonb,text) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / yes | server/services/budgetIncomeConfiguration.js | entry point or trigger |
| assign_verified_legacy_budget_binding(uuid,uuid,uuid,text,text,text) | Bind identity, owner and payload; enforce uniqueness, atomic dispatch and durable receipt. | no / no / no | internal or admin | assign_verified_legacy_budget_owner |
| assign_verified_legacy_budget_owner(uuid,uuid,uuid[],text) | Bind identity, owner and payload; enforce uniqueness, atomic dispatch and durable receipt. | no / no / no | internal or admin | entry point or trigger |
| budget_actual_transactions(date,date) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | internal or admin | budget_carry_actual_facts, get_funded_budget_month |
| budget_assert_reconciled(bigint) | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | persist_budget_carry_reversal, persist_budget_carryover, persist_budget_category_effect, persist_budget_close_reversal, persist_budget_disposition, persist_budget_expense_resolution, persist_budget_funding_change, persist_budget_month_copy, persist_budget_obligation_settlements, persist_budget_override, persist_budget_reallocation, persist_budget_recurring_initialization, persist_budget_reversal, persist_funding_action_reversal, persist_manual_budget_funding, persist_savings_surplus_post, persist_savings_surplus_reversal, persist_unbudgeted_reversal |
| budget_assert_reconciled_ledger(bigint) | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | budget_assert_reconciled |
| budget_carry_actual_facts(date) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / no | internal or admin | budget_close_facts, budget_current_carry_actual_facts |
| budget_category_command_facts(text,bigint,bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetCategoryLifecycle.js | persist_budget_category_effect |
| budget_category_movement_facts(bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / no | internal or admin | budget_override_list_facts, budget_recurring_change_facts, get_funded_budget_month |
| budget_close_expense_groups(date) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / no | internal or admin | budget_close_facts |
| budget_close_facts(text) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetMonthClose.js | budget_savings_transfer_facts, get_funded_budget_month, persist_budget_carryover, persist_budget_disposition, persist_historical_income_review |
| budget_close_history_facts(bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / no | internal or admin | budget_close_facts, budget_close_reversal_facts, budget_historical_close_facts, get_funded_budget_month |
| budget_close_reversal_facts(text,bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetCloseReversal.js, server/services/budgetHistoricalClose.js | persist_budget_carry_reversal, persist_budget_close_reversal |
| budget_command_scope(uuid) | Canonical identity, month encoding, record links and uniqueness. | no / no / yes | server/services/budgetCommandIdentity.js | entry point or trigger |
| budget_create_action_root(bigint,uuid,text,text,date,text,bigint) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | persist_budget_carry_reversal, persist_budget_carryover, persist_budget_close_reversal, persist_budget_disposition, persist_budget_expense_resolution, persist_budget_override, persist_budget_reallocation, persist_budget_recurring_initialization, persist_budget_reversal, persist_funding_action_reversal, persist_savings_surplus_post, persist_savings_surplus_reversal, persist_unbudgeted_reversal |
| budget_current_carry_actual_facts() | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetCommandIdentity.js | entry point or trigger |
| budget_default_facts(bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetCategorySettings.js | persist_budget_default |
| budget_derived_request_key(uuid,text) | Canonical identity, month encoding, record links and uniqueness. | no / no / no | internal or admin | persist_budget_carry_reversal, persist_budget_carryover, persist_budget_close_reversal, persist_budget_disposition, persist_budget_funding_change, persist_budget_obligation_settlements, persist_budget_override, persist_budget_reversal, persist_historical_income_review, persist_savings_event_effect, persist_savings_opening_effect, persist_savings_surplus_post, persist_savings_surplus_reversal, validate_budget_operation_tree |
| budget_expense_sources(date,date) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / no | internal or admin | budget_category_command_facts, budget_close_expense_groups, budget_close_reversal_facts, budget_month_copy_facts, budget_reallocation_facts, budget_recurring_change_facts, budget_report_facts, budget_resolution_facts, budget_reversal_facts, get_funded_budget_month |
| budget_final_close_facts(uuid,uuid,text) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetHistoricalClose.js, server/services/budgetHistoricalIncome.js, server/services/budgetMonthClose.js | commit_owned_budget_command |
| budget_forecast_facts(uuid,uuid,text,date[]) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetForecast.js | append_budget_forecast_review, persist_historical_income_review |
| budget_forecast_history(uuid,uuid,text,bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetForecast.js | entry point or trigger |
| budget_funded_cash_link(bigint) | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | budget_actual_transactions, budget_expense_sources |
| budget_funding_management_facts(text) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetFunding.js | budget_final_close_facts, budget_forecast_facts, budget_historical_close_facts, finish_budget_income_job, persist_budget_funding_change, persist_budget_income_review, persist_budget_reversal |
| budget_historical_close_facts(uuid,uuid,text) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetHistoricalClose.js, server/services/budgetHistoricalIncome.js | commit_owned_budget_command, persist_historical_income_review |
| budget_income_facts(uuid,uuid,integer[],date) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetIncomeConfiguration.js | append_budget_income_revision, budget_forecast_facts |
| budget_income_history(uuid,uuid,text,text,bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/controllers/budgetIncomeController.js | entry point or trigger |
| budget_income_jobs() | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetIncomeProcessing.js | entry point or trigger |
| budget_income_work_facts(uuid,uuid,text) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetIncomeProcessing.js | budget_final_close_facts |
| budget_income_write_versions() | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetCommandIdentity.js | commit_owned_budget_command |
| budget_legacy_receipt_facts(uuid,uuid,uuid,text,text) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetLegacyRecovery.js | entry point or trigger |
| budget_month_copy_facts(text,text) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetMonthCopy.js | persist_budget_month_copy |
| budget_month_start_from_key(text) | Canonical identity, month encoding, record links and uniqueness. | no / no / no | internal or admin | append_budget_forecast_review, budget_category_command_facts, budget_close_facts, budget_final_close_facts, budget_forecast_facts, budget_forecast_history, budget_funding_management_facts, budget_historical_close_facts, budget_income_work_facts, budget_month_copy_facts, budget_reallocation_facts, budget_recurring_change_facts, budget_recurring_initialization_facts, budget_resolution_facts, budget_savings_transfer_facts, budget_spending_plan_facts, claim_budget_income_job, commit_owned_budget_command, finish_budget_income_job, get_funded_budget_month, persist_budget_carryover, persist_budget_category_effect, persist_budget_disposition, persist_budget_expense_resolution, persist_budget_funding_change, persist_budget_income_review, persist_budget_month_copy, persist_budget_override, persist_budget_reallocation, persist_budget_recurring_initialization, persist_historical_income_review, persist_manual_budget_funding, persist_savings_surplus_post, refresh_budget_income_job |
| budget_opening_reserve_facts(bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetReserveRetirement.js | persist_savings_event_effect, persist_savings_opening_effect |
| budget_operation_root_id(bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / no | internal or admin | entry point or trigger |
| budget_override_list_facts(bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / no | internal or admin | get_funded_budget_month |
| budget_pending_funding_facts() | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetCommandIdentity.js | budget_close_facts, budget_reallocation_facts, commit_owned_budget_command |
| budget_policy_facts(bigint,bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetCategorySettings.js | persist_budget_policy |
| budget_reallocation_facts(text,bigint,bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetReallocation.js | persist_budget_reallocation |
| budget_recurring_change_facts(text,bigint,boolean) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetRecurringChanges.js | persist_budget_override |
| budget_recurring_initialization_facts(text) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetRecurringInitialization.js | get_funded_budget_month, persist_budget_recurring_initialization |
| budget_registration_status(uuid,uuid,uuid,boolean) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | internal or admin | entry point or trigger |
| budget_report_facts(integer,boolean) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetReportingService.js | entry point or trigger |
| budget_resolution_facts(text,bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetExpenseResolution.js | budget_resolution_reversal_facts, persist_budget_expense_resolution |
| budget_resolution_reversal_facts(bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetResolutionReversal.js | persist_funding_action_reversal, persist_unbudgeted_reversal |
| budget_reversal_facts(bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetReversal.js | persist_budget_reversal |
| budget_savings_reserve_link(uuid,bigint) | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / yes | internal or admin | correct_savings_event, create_savings_account |
| budget_savings_reversal_facts(bigint) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetSavingsTransfer.js | get_funded_budget_month, persist_savings_surplus_reversal |
| budget_savings_transfer_facts(text,bigint,bigint,bigint,date) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetSavingsTransfer.js | persist_budget_disposition, persist_budget_savings_transfer |
| budget_settings_category_facts() | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetCategorySettings.js | entry point or trigger |
| budget_spending_plan_facts(uuid,uuid,text) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetDashboard.js, server/services/budgetHistoricalClose.js | budget_historical_close_facts |
| capture_budget_income_coordinates() | Track or fence affected months and receipt coordinates within the writer transaction. | no / no / no | internal or admin | entry point or trigger |
| claim_budget_income_job(uuid,uuid,text,bigint) | Track or fence affected months and receipt coordinates within the writer transaction. | no / no / yes | server/services/budgetIncomeProcessing.js | entry point or trigger |
| commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb) | Bind identity, owner and payload; enforce uniqueness, atomic dispatch and durable receipt. | no / no / yes | server/services/budgetCommandIdentity.js | entry point or trigger |
| correct_savings_event(uuid,bigint,bigint,jsonb,text) | Savings compatibility entry point. Budget-linked effects require registered command execution. | no / no / yes | server/services/budgetCommandIdentity.js, server/services/budgetReserveRetirement.js, server/services/savingsTransactionService.js, server/controllers/savingsController.js | entry point or trigger |
| create_savings_account(uuid,jsonb,text,text,text) | Savings compatibility entry point. Budget-linked effects require registered command execution. | no / no / yes | server/services/budgetCommandIdentity.js, server/services/savingsService.js | entry point or trigger |
| fence_unconfirmed_budget_command(uuid,uuid,uuid) | Bind identity, owner and payload; enforce uniqueness, atomic dispatch and durable receipt. | no / no / yes | internal or admin | entry point or trigger |
| finish_budget_income_group(jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / yes | server/services/budgetIncomeProcessing.js | entry point or trigger |
| finish_budget_income_job(uuid,uuid,text,bigint,uuid,uuid,text,jsonb,jsonb,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / yes | internal or admin | finish_budget_income_group |
| get_funded_budget_month(text) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetDashboard.js, server/services/budgetService.js | budget_historical_close_facts, commit_owned_budget_command, persist_budget_carry_reversal, persist_budget_carryover, persist_budget_category_effect, persist_budget_close_reversal, persist_budget_disposition, persist_budget_expense_resolution, persist_budget_funding_change, persist_budget_month_copy, persist_budget_override, persist_budget_reallocation, persist_budget_recurring_initialization, persist_budget_reversal, persist_funding_action_reversal, persist_manual_budget_funding, persist_unbudgeted_reversal |
| lock_budget_close_facts() | Common transaction lock order before compare-and-write. | no / no / no | internal or admin | commit_owned_budget_command, persist_budget_carry_reversal, persist_budget_carryover, persist_budget_close_reversal, persist_budget_disposition, persist_budget_savings_transfer, persist_historical_income_review, persist_savings_surplus_reversal |
| owned_budget_receipt(uuid,uuid,uuid) | Read versioned evidence, physical rows or links and preserve historical response and fingerprint contracts. | no / no / yes | server/services/budgetCategoryLifecycle.js, server/services/budgetCloseReversal.js, server/services/budgetCommandIdentity.js, server/services/budgetExpenseResolution.js, server/services/budgetForecast.js, server/services/budgetFunding.js, server/services/budgetMonthClose.js, server/services/budgetMonthCopy.js, server/services/budgetReallocation.js, server/services/budgetRecurringChanges.js, server/services/budgetRecurringInitialization.js, server/services/budgetReserveRetirement.js, server/services/budgetResolutionReversal.js, server/services/budgetReversal.js, server/services/budgetSavingsTransfer.js | fence_unconfirmed_budget_command |
| persist_budget_carry_reversal(uuid,jsonb,bigint) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command, persist_budget_close_reversal |
| persist_budget_carryover(uuid,jsonb,bigint) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command, persist_budget_disposition |
| persist_budget_category_effect(text,uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_close_reversal(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_default(bigint,numeric,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / yes | server/services/budgetCategorySettings.js | persist_budget_override |
| persist_budget_disposition(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_expense_resolution(text,uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_funding_change(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command, finish_budget_income_job, persist_budget_income_review, persist_historical_income_review |
| persist_budget_income_review(uuid,uuid,uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_month_copy(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_obligation_settlements(uuid,jsonb,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_override(text,uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_policy(bigint,text,bigint,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / yes | server/services/budgetCategorySettings.js | entry point or trigger |
| persist_budget_reallocation(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_recurring_initialization(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_reversal(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_budget_savings_transfer(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_funding_action_reversal(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_historical_income_review(uuid,uuid,uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_manual_budget_funding(text,numeric,text,uuid,text,text) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_savings_event_effect(uuid,jsonb,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command, savings_post_event_locked |
| persist_savings_opening_effect(uuid,jsonb,text,text,text,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command, persist_savings_account_opening |
| persist_savings_surplus_post(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | persist_budget_disposition, persist_budget_savings_transfer |
| persist_savings_surplus_reversal(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| persist_unbudgeted_reversal(uuid,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / no | internal or admin | commit_owned_budget_command |
| prevent_budget_history_mutation() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| refresh_budget_income_job(uuid,uuid,text,bigint) | Track or fence affected months and receipt coordinates within the writer transaction. | no / no / yes | server/services/budgetIncomeProcessing.js | entry point or trigger |
| register_budget_intent(uuid,uuid,uuid,text,text,text[]) | Bind identity, owner and payload; enforce uniqueness, atomic dispatch and durable receipt. | no / no / yes | internal or admin | entry point or trigger |
| release_budget_income_job(uuid,text) | Track or fence affected months and receipt coordinates within the writer transaction. | no / no / yes | server/services/budgetIncomeProcessing.js | entry point or trigger |
| save_budget_forecast_draft(uuid,uuid,text,date[],jsonb,jsonb) | Typed atomic persistence of validated effects, revisions, roots or receipts. | no / no / yes | server/services/budgetForecast.js | entry point or trigger |
| savings_assert_links() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| touch_budget_income_months(date[],integer[],name,text,jsonb) | Track or fence affected months and receipt coordinates within the writer transaction. | no / no / no | internal or admin | capture_budget_income_coordinates, commit_owned_budget_command, persist_budget_income_review, persist_historical_income_review, refresh_budget_income_job |
| validate_budget_lifecycle_insert() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| validate_budget_month_override() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| validate_budget_movement_insert() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| validate_budget_operation_insert() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| validate_budget_operation_item() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| validate_budget_operation_tree() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| validate_budget_recurring_default() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| validate_budget_recurring_propagation_item() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| validate_budget_savings_entry() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| validate_budget_snapshot_insert() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |
| validate_budget_unused_balance_policy() | Stored-value bounds, linkage, immutability and accounting integrity. | no / no / no | internal or admin | entry point or trigger |

## AC28 forward addition · migration 077

| Object or caller | Responsibility and privilege |
|---|---|
| `budgetSavingsAttribution.js` | Backend authority for eligibility, exact expense evidence, the attribution chain, source capacity, both directions, unsupported or undeposited amounts and the confirmed effect. |
| `budget_savings_attribution_facts(uuid,uuid,text,bigint)` | Service-role read with the actor/scope and original close ownership predicates. Returns close facts, linked financial rows and revisions, category identities, reachable periods, allocations and prior corrections. |
| `correct_budget_savings_attribution` | Registered Express writer name. The normal command client binds request, actor, scope, key and digest. Budget funding settlement checks include its net allocation movement. |
| `persist_budget_savings_attribution(uuid,uuid,uuid,jsonb)` | Private typed persistence reached through `commit_owned_budget_command`. Holds the existing close and funding locks, compares reviewed snapshots, enforces stored-value consistency, appends the root and movement, links the predecessor, checks ledger conservation and returns evidence for the same transaction's receipt. |
| `budget_savings_attribution_links` | RLS-enabled immutable relationships to the original item, new canonical operation and movement. A composite foreign key binds each predecessor to the same leg. NULL-aware uniqueness also prevents two initial corrections. Application roles have no direct write grants. |
| `BudgetSavingsAttribution.jsx` | Hebrew RTL owner selection, impact display, confirmation and history within the existing historical review dialog. Uses the registered client and recovery flow. |

The original 076 catalog below records the Phase 10 baseline. Verify 077 in addition to that baseline for a future authorized cutover. [Forward migration](../../server/migrations/077_budget_savings_attribution.sql) · [HTTP and database checks](../../server/test/budgetSavingsAttribution.local.test.js)

## Tables and views

| Relation | Kind | RLS | Responsibility |
|---|---|---|---|
| budget_category_composition | v | False | Read projection for row composition, prior contract or integrity checks. |
| budget_category_state | v | False | Read projection for row composition, prior contract or integrity checks. |
| budget_command_authority | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_command_receipts | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_forecast_reviews | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_funding_adjustment_evidence | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_funding_entries | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_income_changes | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_income_generations | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_income_results | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_income_reviews | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_income_revisions | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_income_system_principals | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_legacy_command_bindings | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_lifecycle_events | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_month_funding_state | v | False | Read projection for row composition, prior contract or integrity checks. |
| budget_month_overrides | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_month_overrides_read | v | False | Read projection for row composition, prior contract or integrity checks. |
| budget_months | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_movements | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_operation_history | v | False | Read projection for row composition, prior contract or integrity checks. |
| budget_operation_items | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_operations | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_recurring_defaults | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_recurring_defaults_read | v | False | Read projection for row composition, prior contract or integrity checks. |
| budget_savings_entries | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_savings_state | v | False | Read projection for row composition, prior contract or integrity checks. |
| budget_unused_balance_policies | r | True | Canonical records, revisions, identities, coordination or audited relationships. |
| budget_unused_balance_policies_read | v | False | Read projection for row composition, prior contract or integrity checks. |
| budgets | r | True | Canonical records, revisions, identities, coordination or audited relationships. |

## Triggers

| Relation | Trigger | Function | Responsibility |
|---|---|---|---|
| budget_forecast_reviews | budget_income_change | capture_budget_income_coordinates | Record prior and new coordinates and version change in writer transaction. |
| budget_funding_entries | budget_funding_entries_immutable | prevent_budget_history_mutation | Stored record invariants and audit history integrity. |
| budget_funding_entries | budget_income_change | capture_budget_income_coordinates | Record prior and new coordinates and version change in writer transaction. |
| budget_income_reviews | budget_income_change | capture_budget_income_coordinates | Record prior and new coordinates and version change in writer transaction. |
| budget_income_revisions | budget_income_change | capture_budget_income_coordinates | Record prior and new coordinates and version change in writer transaction. |
| budget_lifecycle_events | budget_lifecycle_immutable | prevent_budget_history_mutation | Stored record invariants and audit history integrity. |
| budget_lifecycle_events | budget_lifecycle_validate_insert | validate_budget_lifecycle_insert | Stored record invariants and audit history integrity. |
| budget_month_overrides | budget_month_overrides_validate | validate_budget_month_override | Stored record invariants and audit history integrity. |
| budget_months | budget_months_immutable | prevent_budget_history_mutation | Stored record invariants and audit history integrity. |
| budget_movements | budget_movements_immutable | prevent_budget_history_mutation | Stored record invariants and audit history integrity. |
| budget_movements | budget_movements_validate_insert | validate_budget_movement_insert | Stored record invariants and audit history integrity. |
| budget_operation_items | budget_operation_items_immutable | prevent_budget_history_mutation | Stored record invariants and audit history integrity. |
| budget_operation_items | budget_operation_items_recurring_propagation_validate | validate_budget_recurring_propagation_item | Stored record invariants and audit history integrity. |
| budget_operation_items | budget_operation_items_savings_reconciled | savings_assert_links | Stored record invariants and audit history integrity. |
| budget_operation_items | budget_operation_items_validate | validate_budget_operation_item | Stored record invariants and audit history integrity. |
| budget_operations | budget_operations_immutable | prevent_budget_history_mutation | Stored record invariants and audit history integrity. |
| budget_operations | budget_operations_tree_validate | validate_budget_operation_tree | Stored record invariants and audit history integrity. |
| budget_operations | budget_operations_validate_insert | validate_budget_operation_insert | Stored record invariants and audit history integrity. |
| budget_recurring_defaults | budget_recurring_defaults_validate | validate_budget_recurring_default | Stored record invariants and audit history integrity. |
| budget_savings_entries | budget_savings_entries_immutable | prevent_budget_history_mutation | Stored record invariants and audit history integrity. |
| budget_savings_entries | budget_savings_entries_validate | validate_budget_savings_entry | Stored record invariants and audit history integrity. |
| budget_unused_balance_policies | budget_unused_balance_policies_validate | validate_budget_unused_balance_policy | Stored record invariants and audit history integrity. |
| budgets | budgets_immutable | prevent_budget_history_mutation | Stored record invariants and audit history integrity. |
| budgets | budgets_validate_insert | validate_budget_snapshot_insert | Stored record invariants and audit history integrity. |
| categories | budget_income_change | capture_budget_income_coordinates | Record prior and new coordinates and version change in writer transaction. |
| savings_entries | budget_income_change | capture_budget_income_coordinates | Record prior and new coordinates and version change in writer transaction. |
| transaction_source_observations | budget_income_change | capture_budget_income_coordinates | Record prior and new coordinates and version change in writer transaction. |
| transactions | budget_income_change | capture_budget_income_coordinates | Record prior and new coordinates and version change in writer transaction. |

## SQL retirement

Phase 2 retirement inventory intersected with current public routine names: [].


## Effective relation grants

Actual fresh-schema grants. Letters encode SELECT, INSERT, UPDATE and DELETE respectively. A dash indicates the role lacks all four. Roles with BYPASSRLS still require table privileges. The five canonical money and receipt tables had no direct INSERT, UPDATE or DELETE for any of these three roles.

| Relation | anon | authenticated | service_role | RLS policies |
|---|---|---|---|---:|
| budget_category_composition | — | — | — | 0 |
| budget_category_state | — | — | S | 0 |
| budget_command_authority | — | — | — | 0 |
| budget_command_receipts | — | — | — | 0 |
| budget_forecast_reviews | — | — | — | 0 |
| budget_funding_adjustment_evidence | — | — | — | 0 |
| budget_funding_entries | — | — | S | 0 |
| budget_income_changes | — | — | — | 0 |
| budget_income_generations | — | — | — | 0 |
| budget_income_results | — | — | — | 0 |
| budget_income_reviews | — | — | — | 0 |
| budget_income_revisions | — | — | — | 0 |
| budget_income_system_principals | — | — | — | 0 |
| budget_legacy_command_bindings | — | — | — | 0 |
| budget_lifecycle_events | — | — | S | 0 |
| budget_month_funding_state | — | — | S | 0 |
| budget_month_overrides | — | — | S | 0 |
| budget_month_overrides_read | — | — | S | 0 |
| budget_months | — | — | S | 0 |
| budget_movements | — | — | S | 0 |
| budget_operation_history | — | — | S | 0 |
| budget_operation_items | — | — | S | 0 |
| budget_operations | — | — | S | 0 |
| budget_recurring_defaults | — | — | S | 0 |
| budget_recurring_defaults_read | — | — | S | 0 |
| budget_savings_entries | — | — | S | 0 |
| budget_savings_state | — | — | S | 0 |
| budget_unused_balance_policies | — | — | S | 0 |
| budget_unused_balance_policies_read | — | — | S | 0 |
| budgets | — | — | S | 1 |
