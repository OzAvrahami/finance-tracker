# Final local file and migration inventory

Branch `feat/budget-income-funding`, HEAD `e9e1881e44ad909b870e99bd182a942e362fdaca`, worktree `D:/code/finance-tracker-worktree/budget-income-funding`. The index is empty. 43 modified tracked paths and 151 untracked paths at the AC28 follow-up. All 43 modified and 143 untracked paths from the original Phase 10 handoff are present. All 169 paths recorded at the Phase 9 handoff are present. This list is cumulative across the coordinated development; it includes earlier accepted work. Ignored local test caches and running Docker resources are excluded.

## Forward migrations

| Identity | File | Canonical LF SHA-256 | Responsibility |
|---|---|---|---|
| 067 | [067_budget_domain_foundations.sql](../../server/migrations/067_budget_domain_foundations.sql) | `e61e455931819d7f66a3cef6796a605fc19fae47c0c1c0ae3070e669e6fb63a7` | Reporting snapshots and category/unused-policy persistence |
| 068 | [068_budget_command_identity.sql](../../server/migrations/068_budget_command_identity.sql) | `9875f0c2737711084471f6087ae7a0210443c8f0ff6484066a0dd17b9cdbf0c6` | Registered command identity, scoped recovery, legacy collision binding, typed atomic effects |
| 069 | [069_budget_funding_management.sql](../../server/migrations/069_budget_funding_management.sql) | `b57731954fdc93cc27e9b67179e113a210ea7d3a34d0f26c94bb730d5696f531` | Supported vs posted funding and obligations |
| 070 | [070_budget_income_configuration.sql](../../server/migrations/070_budget_income_configuration.sql) | `c200fef991cd38abe64a690d746e8bcd5e59a559714c81f628ec6be0782c30df` | Source identity, exclusions and historical coverage revisions |
| 071 | [071_budget_forecast_reviews.sql](../../server/migrations/071_budget_forecast_reviews.sql) | `2f3b7d8334b3b6dfcfc8b044b0c7423ad787bacfecee696494ff07af2d9a08d9` | Forecast drafts, approvals and revisions |
| 072 | [072_budget_income_reconciliation.sql](../../server/migrations/072_budget_income_reconciliation.sql) | `3248c6fddbe8928a4a5b5ffb8508dcb55f6dc2c52c8b8eed0a6446ca2eced8c6` | Durable actual-income coordinates, versioned generations and execution |
| 073 | [073_budget_spending_plan_facts.sql](../../server/migrations/073_budget_spending_plan_facts.sql) | `4dd6c881c7b9433e861df21ad6ca27d5b6c1cd9500f1a918222d980ea5fdbcb9` | Read-only owner-scoped spending-plan operation provenance |
| 074 | [074_budget_final_close_review.sql](../../server/migrations/074_budget_final_close_review.sql) | `3815ed4b0faae141406e1eda90172f30a4f8e5f21f5ba3c36e2777cca99d96de` | Final income and observation evidence; atomic close persistence |
| 075 | [075_budget_historical_funding_facts.sql](../../server/migrations/075_budget_historical_funding_facts.sql) | `ddec8de424a50da7b947d6f791a59919007276acf7880e1ea5fd92b83c46f248` | Read-only legacy baseline provenance, source-linked replacement facts |
| 076 | [076_budget_historical_close_evidence.sql](../../server/migrations/076_budget_historical_close_evidence.sql) | `e82fbef6806391a011ef4a6de7e2aa4af1d7e8f3089ff25ce3b5523beca8764d` | Protected historical close and correction evidence |
| 077 | [077_budget_savings_attribution.sql](../../server/migrations/077_budget_savings_attribution.sql) | `a1a82cc8004e326763fd0cda904b08842ffd76fd31d3a7b4e85cfbe0e07be91e` | Owned Savings attribution facts, immutable correction-chain links and atomic canonical allocation movement |

Shopping 066 belongs to #109. The original Phase 10 handoff ended at 076. The subsequently approved AC28 correction adds 077. Two incremental orderings were rehearsed independently. The consolidated snapshot retains its documented scope for the separate Shopping activation bundle. Review the shared CHANGELOG and API client on integration.

## Status by path

```text
 M CHANGELOG.md
 M client/src/components/Layout.jsx
 M client/src/pages/AnnualSummary/AnnualSummary.test.jsx
 M client/src/pages/Budget/Budget.css
 M client/src/pages/Budget/Budget.jsx
 M client/src/pages/Budget/Budget.test.jsx
 M client/src/pages/Budget/BudgetAllocation.test.jsx
 M client/src/pages/Budget/BudgetFundingActions.jsx
 M client/src/pages/Budget/BudgetList.jsx
 M client/src/pages/Budget/BudgetSavingsTransfers.jsx
 M client/src/pages/Budget/BudgetSavingsTransfers.test.jsx
 M client/src/pages/Budget/BudgetStates.jsx
 M client/src/pages/Budget/BudgetSummary.jsx
 M client/src/pages/Savings/SavingsAccountDialog.jsx
 M client/src/pages/Settings/BudgetSettingsTab.jsx
 M client/src/pages/Settings/CategoriesTab.jsx
 M client/src/pages/Settings/Settings.css
 M client/src/pages/Settings/Settings.jsx
 M client/src/pages/Settings/SettingsComponents.jsx
 M client/src/pages/Transactions/Transactions.jsx
 M client/src/pages/Transactions/TransactionsList.jsx
 M client/src/services/api.js
 M client/src/services/api.test.js
 M docs/architecture/DECISIONS.md
 M server/controllers/budgetController.js
 M server/controllers/savingsController.js
 M server/controllers/settingsController.js
 M server/full_schema.sql
 M server/index.js
 M server/routes/budgetRoutes.js
 M server/routes/savingsRoutes.js
 M server/services/budgetService.js
 M server/test/budgetController.test.js
 M server/test/fundedBudgetFoundation.test.js
 M server/test/fundedBudgetPostgres.local.test.js
 M server/test/helpers/refundEnvironment.js
 M server/test/ingestionCorePostgres.local.test.js
 M server/test/savingsMonthlyPostgres.local.test.js
 M server/test/savingsPostgres.local.test.js
 M server/test/savingsReleasePostgres.local.test.js
 M server/test/savingsReportingPostgres.local.test.js
 M server/test/savingsSurplus.test.js
 M server/test/settingsRecurringBudget.test.js
?? client/src/components/BudgetCommandRecovery.jsx
?? client/src/components/BudgetCommandRecovery.test.jsx
?? client/src/components/IncomeConfigurationDialog.jsx
?? client/src/components/IncomeConfigurationDialog.test.jsx
?? client/src/components/IncomeReceiptSettings.jsx
?? client/src/pages/Budget/BudgetForecast.jsx
?? client/src/pages/Budget/BudgetFundingManagement.jsx
?? client/src/pages/Budget/BudgetHistoricalCorrection.jsx
?? client/src/pages/Budget/BudgetIncomeReceipts.jsx
?? client/src/pages/Budget/BudgetOverview.jsx
?? client/src/pages/Budget/BudgetSavingsAttribution.jsx
?? client/src/services/budgetCommandRecovery.js
?? client/src/services/budgetCommandRecovery.test.js
?? docs/architecture/BUDGET_CUTOVER_REHEARSAL.md
?? docs/architecture/BUDGET_OWNER_REHEARSAL_HE.md
?? docs/architecture/BUDGET_PHASE_10_ACCEPTANCE.md
?? docs/architecture/BUDGET_PHASE_10_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_10_INVENTORY.md
?? docs/architecture/BUDGET_PHASE_10_OBJECTS.md
?? docs/architecture/BUDGET_PHASE_10_VERIFICATION.md
?? docs/architecture/BUDGET_PHASE_1_CATALOG.json
?? docs/architecture/BUDGET_PHASE_1_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_2_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_3_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_4_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_5_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_6_CHECKPOINT.md
?? docs/architecture/BUDGET_PHASE_6_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_7_CHECKPOINT.md
?? docs/architecture/BUDGET_PHASE_7_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_8_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_9_CHECKPOINT.md
?? docs/architecture/BUDGET_PHASE_9_HANDOFF.md
?? docs/architecture/evidence/budget-phase-10/december-dark-390.png
?? docs/architecture/evidence/budget-phase-10/december-light-1366.png
?? docs/architecture/evidence/budget-phase-10/historical-dark-390.png
?? docs/architecture/evidence/budget-phase-10/historical-light-1366.png
?? docs/architecture/evidence/budget-phase-10/income-review-dark-390.png
?? docs/architecture/evidence/budget-phase-10/income-review-light-1366.png
?? docs/architecture/evidence/budget-phase-10/savings-attribution-dark-390.png
?? docs/architecture/evidence/budget-phase-10/savings-attribution-light-1366.png
?? docs/architecture/evidence/budget-phase-3/funding-history-mobile.png
?? docs/architecture/evidence/budget-phase-3/funding-preview-desktop.png
?? docs/architecture/evidence/budget-phase-4/attested-month-desktop.png
?? docs/architecture/evidence/budget-phase-4/excluded-income-mobile.png
?? docs/architecture/evidence/budget-phase-4/income-source-desktop.png
?? docs/architecture/evidence/budget-phase-5/forecast-calculation-desktop.png
?? docs/architecture/evidence/budget-phase-5/forecast-impact-mobile.png
?? docs/architecture/evidence/budget-phase-6/desktop.png
?? docs/architecture/evidence/budget-phase-6/mobile.png
?? docs/architecture/evidence/budget-phase-7/copied-plan-desktop.png
?? docs/architecture/evidence/budget-phase-7/copied-plan-mobile.png
?? docs/architecture/evidence/budget-phase-7/desktop-dark.png
?? docs/architecture/evidence/budget-phase-7/desktop-light.png
?? docs/architecture/evidence/budget-phase-7/mobile-dark.png
?? docs/architecture/evidence/budget-phase-7/mobile-light.png
?? docs/architecture/evidence/budget-phase-8/completed-mobile.png
?? docs/architecture/evidence/budget-phase-8/dark-1366.png
?? docs/architecture/evidence/budget-phase-8/dark-390.png
?? docs/architecture/evidence/budget-phase-8/light-1366.png
?? docs/architecture/evidence/budget-phase-8/light-390.png
?? docs/architecture/evidence/budget-phase-8/observation-review.png
?? docs/architecture/evidence/budget-phase-8/ready-mobile.png
?? docs/architecture/evidence/budget-phase-9/legacy-dark-390.png
?? docs/architecture/evidence/budget-phase-9/legacy-light-1366.png
?? docs/architecture/evidence/budget-phase-9/reclose-dark-390.png
?? docs/architecture/evidence/budget-phase-9/reclose-light-1366.png
?? server/controllers/budgetForecastController.js
?? server/controllers/budgetIncomeController.js
?? server/middleware/budgetCommand.js
?? server/migrations/067_budget_domain_foundations.sql
?? server/migrations/068_budget_command_identity.sql
?? server/migrations/069_budget_funding_management.sql
?? server/migrations/070_budget_income_configuration.sql
?? server/migrations/071_budget_forecast_reviews.sql
?? server/migrations/072_budget_income_reconciliation.sql
?? server/migrations/073_budget_spending_plan_facts.sql
?? server/migrations/074_budget_final_close_review.sql
?? server/migrations/075_budget_historical_funding_facts.sql
?? server/migrations/076_budget_historical_close_evidence.sql
?? server/migrations/077_budget_savings_attribution.sql
?? server/scripts/budgetOwnerRehearsal.js
?? server/services/budgetActualSpending.js
?? server/services/budgetCategoryComposition.js
?? server/services/budgetCategoryLifecycle.js
?? server/services/budgetCategorySettings.js
?? server/services/budgetCloseReversal.js
?? server/services/budgetCloseReview.js
?? server/services/budgetCommandIdentity.js
?? server/services/budgetDashboard.js
?? server/services/budgetExpenseResolution.js
?? server/services/budgetFingerprint.js
?? server/services/budgetForecast.js
?? server/services/budgetForecastCalculation.js
?? server/services/budgetFunding.js
?? server/services/budgetHistoricalClose.js
?? server/services/budgetHistoricalIncome.js
?? server/services/budgetIncomeConfiguration.js
?? server/services/budgetIncomeProcessing.js
?? server/services/budgetIncomeReconciliation.js
?? server/services/budgetLegacyFunding.js
?? server/services/budgetLegacyRecovery.js
?? server/services/budgetMonthClose.js
?? server/services/budgetMonthCopy.js
?? server/services/budgetMonthState.js
?? server/services/budgetReallocation.js
?? server/services/budgetRecurringChanges.js
?? server/services/budgetRecurringInitialization.js
?? server/services/budgetReportingService.js
?? server/services/budgetReserveRetirement.js
?? server/services/budgetResolutionReversal.js
?? server/services/budgetReversal.js
?? server/services/budgetSavingsAttribution.js
?? server/services/budgetSavingsTransfer.js
?? server/services/budgetSpendingPlan.js
?? server/test/budgetActualIncomePrecision.local.test.js
?? server/test/budgetCategorySettingsPostgres.local.test.js
?? server/test/budgetCloseEffects.local.test.js
?? server/test/budgetCloseObservation.local.test.js
?? server/test/budgetClosePolicyBrowser.local.test.js
?? server/test/budgetCloseReview.test.js
?? server/test/budgetDashboard.test.js
?? server/test/budgetDashboardBrowser.local.test.js
?? server/test/budgetDashboardCopy.local.test.js
?? server/test/budgetDomainHttp.local.test.js
?? server/test/budgetFinalClose.local.test.js
?? server/test/budgetFinalUpgrade.local.test.js
?? server/test/budgetForecast.test.js
?? server/test/budgetForecastBrowser.local.test.js
?? server/test/budgetForecastCarryover.local.test.js
?? server/test/budgetForecastHttp.local.test.js
?? server/test/budgetFunding.test.js
?? server/test/budgetFundingManagementBrowser.local.test.js
?? server/test/budgetHistoricalClose.test.js
?? server/test/budgetHistoricalFunding.local.test.js
?? server/test/budgetHistoricalMove.local.test.js
?? server/test/budgetHistoricalMoveObligation.local.test.js
?? server/test/budgetHistoricalPolicy.local.test.js
?? server/test/budgetIncomeConfiguration.test.js
?? server/test/budgetIncomeConfigurationBrowser.local.test.js
?? server/test/budgetIncomeConfigurationHttp.local.test.js
?? server/test/budgetIncomeMoveHttp.local.test.js
?? server/test/budgetIncomeReceiptsBrowser.local.test.js
?? server/test/budgetIncomeReconciliation.test.js
?? server/test/budgetIncomeReconciliationHttp.local.test.js
?? server/test/budgetRecoveryBrowser.local.test.js
?? server/test/budgetSavingsAttribution.local.test.js
?? server/test/budgetSavingsAttributionBrowser.local.test.js
?? server/test/budgetSpendingPlan.test.js
?? server/test/helpers/budgetSavingsAttributionHousehold.js
?? server/test/helpers/historicalIncomeMove.js
```
