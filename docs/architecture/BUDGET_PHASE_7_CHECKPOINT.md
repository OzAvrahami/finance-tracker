# Budget dashboard — Phase 7 local checkpoint

Historical checkpoint. The owner subsequently approved destination-plan preservation. The [Phase 7 handoff](BUDGET_PHASE_7_HANDOFF.md) records the resulting implementation and verification. Phase 6 has local owner acceptance. This checkpoint covers the feature worktree on `feat/budget-income-funding` at `e9e1881e44ad909b870e99bd182a942e362fdaca`. The starting inventory contained 36 modified tracked files and 79 untracked files.

## Copied allocations and the monthly spending plan

A disposable PostgreSQL 17 database received authenticated registered monetary commands through Express and PostgREST. A source category had a ₪100 monthly opening plus a ₪40 incoming carryover. Two destination months each received ₪140 of independently identified synthetic funding. One destination had no category and the other already had a ₪60 monthly category. The owner copied the source Budget to both.

| Month | Category before copy | Recorded base | Separate movement | Final allocation |
|---|---|---:|---:|---:|
| Source | ₪100 opening | ₪100 | ₪40 carryover | ₪140 |
| First destination | No snapshot | ₪140, opening kind copied | ₪0 | ₪140 |
| Second destination | ₪60 explicitly established | ₪60 | +₪80 | ₪140 |

The copy command reads source funded balances. Its persisted shape depends on whether the destination category already exists. Both commands are legitimate. Summing recorded bases would count ₪40 of past carryover as new planned spending in the first destination. Treating every movement as planned spending would count it in the second as well.

The owner decision concerns an existing destination plan. Keeping its explicit plan gives ₪60. Replacing it with the verified source plan gives ₪100. Each alternative preserves the ₪140 funded allocation and excludes inherited balances. The dashboard currently withholds planned spending and projected surplus or deficit for months with copy history. Actual income, expenses, category allocations, funding and signed history remain available. The guard covers the entire copied month until individual category provenance is resolved. No copy or funding command was changed.

## Current read model and ownership

| Metric or workflow | Authoritative JavaScript owner and meaning |
|---|---|
| Financial income | Phase 4 classification and Phase 6 receipt facts. Sum each genuine approved current-period receipt once, at its exact ILS precision, including explicitly Budget-excluded income. Show the selected, excluded and undecided portions. |
| Forecast and variance | Original suggestion from preserved origin, original approval total, latest approved total and latest draft separately. The variance is the exact effective income contribution less original approval. The reviewed target is distinct from the amount posted. |
| Remaining and effective financial income | Sum remaining expectations of approved source lines. Expected monthly income is genuine cash income plus remaining expectations. Withhold the combined projection when receipt overlap cannot be resolved. Display each component separately. |
| Current planned expenses | For months without copy ambiguity, use each active category's month base including its override. Include a pending recurring opening or uninitialized override once per category. Carryovers, disposition movements, inactive retained allocations and category transfers are separate from the plan. |
| Cash expenses and results | Sum nonvoid signed expense cash rows for the reporting month, including negative refunds and booked Savings cash expenses. Actual result is genuine income less cash expenses. Expected result is effective monthly financial income less the reviewed current-month plan. Existing category envelope actuals and Savings cash bridge have separate labels. |
| Reconciliation and rounding | Phase 6 owns source matching, partial/completed receipts, advance offsets and exact monthly floor to whole agorot. The dashboard reads these results. Each source retains exact precision. Fractional residuals belong to their reporting month. |
| Funding composition | Phase 3 owns posted, supported, allocated, retained, signed net, obligations and spendable capacity. Signed ledger groups reconcile to posted funding. The linked portion of a manual entry is shown as an advance. Reversals retain the original source grouping when its entry is present. |
| Shortfall | Show outstanding obligation, last increase reason where recorded, releasable active unspent allocations passing the exact spending guard, and replacement still needed. Closed or unreconciled states withhold allocation capacity. The unresolved owner-command state masks available capacity pending authoritative recovery. |
| Read consistency | The scoped dashboard request reads the funded-month facts before and after the forecast/receipt review, checks both snapshots and compares funded totals with the forecast funding snapshot. Changed facts require refresh. |
| Actions | The existing Budget page opens the same source review, forecast, registered monetary commands, funding management and category workflows. A dashboard read has no financial effect. |

The optional `GET /api/budgets/funded?month=YYYY-MM&dashboard=1` uses existing owner authorization and private, uncached responses. The original funded-month API and its client wrapper retain their prior behavior without the dashboard option. Backend composition lives in `server/services/budgetDashboard.js`. No new persistence, schema changes or migration. Migrations 067–072, the independent Shopping 066 and production activation gates retain their Phase 6 status. The dashboard can be withdrawn by returning the Budget page to its existing funded-month read. No financial rollback or data migration is required for this read path.

## Owner review in the normal local Budget page

1. Open Budget and select the synthetic month. The first panel shows monthly income, expenses and results. Compare its income with the separate supported funding and available allocation capacity.
2. Expand the forecast and receipts. Open a source with the keyboard. Compare the original forecast, receipt dates, actuals and remaining expectation. Use the receipt-specific review action to reach the existing workflow.
3. Expand funding sources and inspect signed entries through funding management. Check any funding gap against the amount that can safely be released and the required replacement. Review the existing category details for the base, override, carryover and actual spending.
4. Review a copied month. Planning values display a dash and a Hebrew explanation. Funding and actual financial activity remain visible. Reloading the month only refreshes the read model.

Visual evidence from the real client, scoped API and synthetic database is under [evidence/budget-phase-7](evidence/budget-phase-7). The four images are separate desktop and mobile captures in light and dark themes. The browser fixture has a ₪6,000 spending plan and no carryover. The separate December arithmetic regression includes both carryover sources and the full ₪30,103.58 plan.

## Verification and limitations

The December domain regression checked ₪28,297.00 of original expected income, ₪27,763.17 incoming, ₪56,060.17 supported and a ₪1,806.58 expected deficit. A salary exceeding expectation by ₪837 produced ₪29,134.00 expected monthly income, ₪56,897.17 supported and a ₪969.58 deficit. Other cases cover exact excluded cash, partial and unresolved receipts, pending and failed processing, unsupported advances and zero posted funding with an ₪80 obligation.

Phase 1's original 150/152 remains on record. The migration 064 Windows CRLF anchor, original unexplained ingestion incident, archived FX adapter identity mismatch, intermittent Shopping process and mixed FX/Savings results retain their historical status. The earlier Phase 5 154/154 run supplied synthetic owner configuration for the reconciliation-summary route. Production definitions, deployments and ownership were not inspected. The browser harness initially returned HTTP 400 for the separate Transactions category lookup. In the disposable schema the service role lacked SELECT on categories. Granting only that read privilege in the browser fixture changed the result to HTTP 200 with six synthetic categories. The application route and schema privileges were preserved. Category funding creation was exercised through registered commands.

## Release / Version gate

- Release impact — Yes. Owner-visible Budget dashboard and integrated review workflows.
- SemVer impact — Major for the coordinated delivery because monetary intent registration changed the Budget API contract. The optional read projection is additive.
- Candidate release — Pending (TBD), tracked under #110.
- Grouping / included release candidate — Pending (TBD) under #110. Feature scope includes #94 and #103 with Budget-specific architecture under #99.
- CHANGELOG status — Updated under Unreleased.
- Version-bump status — Deferred to the owner at coordinated release preparation.
- Publication status — Out of scope.
- Owner verification / acceptance status — Pending review. Phase 7 remains in development.

Phase 8 would complete and separately verify #103 Hebrew month-close blockers, direct resolution navigation, refreshed previews, focus management, completed-close history and zero-transfer finalization. It requires separate owner authorization.

## Local implementation and verification inventory

Phase 7 touched the funded-month controller, Budget income processing read result, new dashboard presenter, optional client API and its test, Budget page and tests, Budget summary, overview, forecast and income-receipt screens, funding dialog and Budget CSS. Its additional files include the domain regression, disposable copy regression, browser regression, four screenshots and this checkpoint. The Unreleased CHANGELOG and architectural ownership catalog track the change. Paths below include all accumulated Phase 1–7 work in the feature workspace.

Verified development progress is recorded on [Issue #110](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7519180101). #110, #94 and #103 are open and In Progress. #99 is open at Verify with priority P1 — High. No Project field, release, version or Issue closure changed.

```text
 M CHANGELOG.md
 M client/src/components/Layout.jsx
 M client/src/pages/AnnualSummary/AnnualSummary.test.jsx
 M client/src/pages/Budget/Budget.css
 M client/src/pages/Budget/Budget.jsx
 M client/src/pages/Budget/Budget.test.jsx
 M client/src/pages/Budget/BudgetAllocation.test.jsx
 M client/src/pages/Budget/BudgetFundingActions.jsx
 M client/src/pages/Budget/BudgetSavingsTransfers.jsx
 M client/src/pages/Budget/BudgetStates.jsx
 M client/src/pages/Budget/BudgetSummary.jsx
 M client/src/pages/Savings/SavingsAccountDialog.jsx
 M client/src/pages/Settings/CategoriesTab.jsx
 M client/src/pages/Settings/Settings.css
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
 M server/test/savingsSurplus.test.js
 M server/test/settingsRecurringBudget.test.js
?? client/src/components/BudgetCommandRecovery.jsx
?? client/src/components/BudgetCommandRecovery.test.jsx
?? client/src/components/IncomeConfigurationDialog.jsx
?? client/src/components/IncomeConfigurationDialog.test.jsx
?? client/src/components/IncomeReceiptSettings.jsx
?? client/src/pages/Budget/BudgetForecast.jsx
?? client/src/pages/Budget/BudgetFundingManagement.jsx
?? client/src/pages/Budget/BudgetIncomeReceipts.jsx
?? client/src/pages/Budget/BudgetOverview.jsx
?? client/src/services/budgetCommandRecovery.js
?? client/src/services/budgetCommandRecovery.test.js
?? docs/architecture/BUDGET_PHASE_1_CATALOG.json
?? docs/architecture/BUDGET_PHASE_1_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_2_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_3_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_4_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_5_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_6_CHECKPOINT.md
?? docs/architecture/BUDGET_PHASE_6_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_7_CHECKPOINT.md
?? docs/architecture/evidence/budget-phase-3/funding-history-mobile.png
?? docs/architecture/evidence/budget-phase-3/funding-preview-desktop.png
?? docs/architecture/evidence/budget-phase-4/attested-month-desktop.png
?? docs/architecture/evidence/budget-phase-4/excluded-income-mobile.png
?? docs/architecture/evidence/budget-phase-4/income-source-desktop.png
?? docs/architecture/evidence/budget-phase-5/forecast-calculation-desktop.png
?? docs/architecture/evidence/budget-phase-5/forecast-impact-mobile.png
?? docs/architecture/evidence/budget-phase-6/desktop.png
?? docs/architecture/evidence/budget-phase-6/mobile.png
?? docs/architecture/evidence/budget-phase-7/desktop-dark.png
?? docs/architecture/evidence/budget-phase-7/desktop-light.png
?? docs/architecture/evidence/budget-phase-7/mobile-dark.png
?? docs/architecture/evidence/budget-phase-7/mobile-light.png
?? server/controllers/budgetForecastController.js
?? server/controllers/budgetIncomeController.js
?? server/middleware/budgetCommand.js
?? server/migrations/067_budget_domain_foundations.sql
?? server/migrations/068_budget_command_identity.sql
?? server/migrations/069_budget_funding_management.sql
?? server/migrations/070_budget_income_configuration.sql
?? server/migrations/071_budget_forecast_reviews.sql
?? server/migrations/072_budget_income_reconciliation.sql
?? server/services/budgetActualSpending.js
?? server/services/budgetCategoryComposition.js
?? server/services/budgetCategoryLifecycle.js
?? server/services/budgetCategorySettings.js
?? server/services/budgetCloseReversal.js
?? server/services/budgetCommandIdentity.js
?? server/services/budgetDashboard.js
?? server/services/budgetExpenseResolution.js
?? server/services/budgetFingerprint.js
?? server/services/budgetForecast.js
?? server/services/budgetForecastCalculation.js
?? server/services/budgetFunding.js
?? server/services/budgetIncomeConfiguration.js
?? server/services/budgetIncomeProcessing.js
?? server/services/budgetIncomeReconciliation.js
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
?? server/services/budgetSavingsTransfer.js
?? server/test/budgetActualIncomePrecision.local.test.js
?? server/test/budgetCategorySettingsPostgres.local.test.js
?? server/test/budgetDashboard.test.js
?? server/test/budgetDashboardBrowser.local.test.js
?? server/test/budgetDashboardCopy.local.test.js
?? server/test/budgetDomainHttp.local.test.js
?? server/test/budgetForecast.test.js
?? server/test/budgetForecastBrowser.local.test.js
?? server/test/budgetForecastCarryover.local.test.js
?? server/test/budgetForecastHttp.local.test.js
?? server/test/budgetFunding.test.js
?? server/test/budgetFundingManagementBrowser.local.test.js
?? server/test/budgetIncomeConfiguration.test.js
?? server/test/budgetIncomeConfigurationBrowser.local.test.js
?? server/test/budgetIncomeConfigurationHttp.local.test.js
?? server/test/budgetIncomeMoveHttp.local.test.js
?? server/test/budgetIncomeReceiptsBrowser.local.test.js
?? server/test/budgetIncomeReconciliation.test.js
?? server/test/budgetIncomeReconciliationHttp.local.test.js
?? server/test/budgetRecoveryBrowser.local.test.js
```

## Executed verification

| Suite | Observed result |
|---|---|
| Canonical server, current source | 764/764, including four new dashboard domain regressions. |
| Canonical LF disposable Budget, Savings and ingestion group | 154/154 in the previously prepared Phase 6 Git-blob fixture. Current dashboard and forward-schema reads were separately tested through the actual worktree HTTP/browser suites. |
| Current domain HTTP, forecast carryover, configuration HTTP, owner-command browser recovery, FX ingestion and Savings release rehearsal | 16/16. |
| Protected copy planning projection | 1/1 with separately funded destination months, authenticated copy commands and fresh scoped reads. |
| Dashboard and Phase 6 owner receipt-review browser pair | 2/2. The dashboard checked both themes, keyboard opening of source review, desktop/mobile width, original forecast, supported capacity, an unresolved historical identity after refresh, and stable financial record counts. The separate dashboard rerun with the isolated category SELECT grant passed 1/1. |

Intermediate results remain recorded. The first full frontend run passed 875/876 and exposed a client-wrapper compatibility change. The original wrapper contract was restored using an opt-in parameter. The next full run passed 874/876. Two page tests expected navigation to request the old projection, and the focused run reproduced both failures (86/88). Their assertions now require both the exact selected month and the dashboard projection. The initial dashboard browser fixture exercised the allocation guard while approval reconciliation was pending, receiving HTTP 409 as designed. The test now completes the authoritative worker step before adding a category.

The final full frontend run passed **876/876 across 64 files**. The current disposable precision, funded-review, moved-receipt and historical protection, and funding management browser group passed **4/4**. All container-backed evidence used isolated synthetic data. The feature worktree contained 37 modified tracked and 89 untracked paths at this checkpoint, with zero staged paths. No production action, branch operation, commit or release preparation was performed.

## Approved continuation — copied-category plan provenance

The owner approved retaining an established destination plan, including zero, and inheriting a verified source plan for a category without one. Category allocations and financial operations keep the existing copy semantics. An explicit monthly plan override may establish or replace a plan. Incomplete historical evidence must remain visible for owner review.

Before implementation, the proposed 073 database change is limited to a service-role, owner-scoped, read-only projection of existing facts. The current month-read API omits the creating operation and canonical copy fingerprint. Reading a mutable source base would incorrectly apply later edits to an earlier copy. The canonical copy receipt already contains the destination recurring configuration at execution. JavaScript can reconstruct plan provenance from those facts, opening operations and dated overrides. No new financial or planning persistence, writer changes, migration of existing records or additional ledger is needed.
