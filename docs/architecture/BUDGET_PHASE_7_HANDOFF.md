# Phase 7 Budget dashboard — local development handoff

Phase 7 implements the owner-approved dashboard and spending-plan policy in the existing Hebrew RTL Budget page. Local owner acceptance is pending. The original baseline and current HEAD are `e9e1881e44ad909b870e99bd182a942e362fdaca` on `feat/budget-income-funding` in `D:\code\finance-tracker-worktree\budget-income-funding`. The continuation started with 37 modified tracked and 89 untracked paths. The [earlier checkpoint](BUDGET_PHASE_7_CHECKPOINT.md) retains the original copy reproduction and intermediate test outcomes.

## Owner review

1. Open the normal Budget page with a synthetic owner and choose a test month. Compare expected monthly income, monthly planned expenses and the projected result in the first panel. Compare supported funding and available allocation capacity in the second. In the December browser fixture these two panels use different financial populations.
2. Expand the forecast and a source. Check the original and latest approvals, remaining expectations, receipt dates, partial or complete status, variance, historical eligibility and owner decisions. Open the receipt-specific review by keyboard. Unmatched receipts and observations awaiting approval have separate review states.
3. Expand funding sources and open **ניהול מסגרת התקציב**. Compare signed ledger groups to posted funding. Inspect carryover and returned balances, legacy funding, manual adjustments, linked advances, actual income reconciliation and settlement. Existing addition, reduction, correction, reversal, intent registration and receipt recovery retain their own confirmations.
4. In a copied month expand **פירוט התקציב** for a category. Compare **תכנון ההוצאות לחודש**, **הפרש בין ההקצאה לתכנון**, the actual incoming transfer and final category funding. An inherited plan identifies its source month and copy operation. For an unknown plan, use the named category button. It focuses the corresponding details in the selected month. In an editable month, an owner-authorized monthly override establishes an explicit plan.
5. Refresh and repeat on mobile. In the disposable browser test, reopening the app with an uncertain command withheld the allocation capacity and offered the existing recovery workflow. Reading, expanding, navigating and refreshing preserved the counts of transactions, funding entries and operations.

| Owner screen | Desktop | Mobile |
|---|---|---|
| Monthly dashboard, light theme | [Desktop light](evidence/budget-phase-7/desktop-light.png) | [Mobile light](evidence/budget-phase-7/mobile-light.png) |
| Monthly dashboard, dark theme | [Desktop dark](evidence/budget-phase-7/desktop-dark.png) | [Mobile dark](evidence/budget-phase-7/mobile-dark.png) |
| Copied allocation and preserved spending plan | [Desktop details](evidence/budget-phase-7/copied-plan-desktop.png) | [Mobile details](evidence/budget-phase-7/copied-plan-mobile.png) |

## Financial definitions and ownership

| Dashboard metric | Backend definition and evidence |
|---|---|
| Original suggestion and approvals | Preserved suggestion from the reviewed origin, first approved total, latest approved total and any current draft have separate fields. Actual and forecast changes do not replace the original approval. |
| Genuine actual income | Sum classified, approved genuine receipts for their reporting month, each once. Financial income includes genuine receipts explicitly excluded from Budget funding. Receipt review distinguishes selected, explicitly excluded and unresolved amounts. The verified included metric requires a completed current reconciliation, with zero funded before approval. |
| Expected financial income and result | Genuine actual income plus the approved remaining expectations. Projected surplus or deficit subtracts the verified monthly spending plan. A potentially overlapping receipt and expectation requires review before displaying a combined projection. |
| Actual financial result | Genuine cash income less signed nonvoid expense cash rows by financial reporting date, including refunds and booked Savings cash expenses. Category envelope actuals and the existing Savings bridge retain their separate accounting definitions. |
| Effective income funding | Existing receipt service aggregates included actual receipts and remaining approved expectations at exact precision, then floors the entire month to agorot. Source details show exact contributions. The monthly remainder stays in that month. Signed variance uses the original approved forecast. |
| Posted and supported funding | The signed canonical ledger gives posted funding. Posted less outstanding reductions gives the signed support target. Supported funding and supported free capacity use the Phase 3 nonnegative rules. Signed funding groups reconcile to posted, including split linked advances and their reconciliation. |
| Allocation capacity and obligations | A closed or pending, failed, historically held or mismatched approved reconciliation releases no new displayed capacity. An uncertain browser command masks the amount. An obligation shows the exact gap, cause, safe release and any remaining replacement needed. Only active unspent allocations meeting the exact spending guard participate in releasable capacity. |
| Monthly planned expenses | Sum one verified plan per active expense category, including applicable pending recurring plans and month overrides once. An established zero counts as zero. A category known to have no plan is shown separately. Unknown evidence withholds the total and projected result while actual cash and funding remain available. Inactive retained allocations have their own funding metric. |
| Category composition | The server supplies effective funding, base and override, carryover, signed adjustments, actual spending, balance, deficit, safe release and plan-versus-allocation difference. The detailed component equation is checked against the authoritative category total. |

Backend ownership resides in `budgetDashboard` for composition and read consistency, `budgetSpendingPlan` for as-of plan resolution, `budgetIncomeProcessing` and the existing income services for matching and exact projections, and `budgetFunding` and `budgetMonthState` for funding and category accounting. React renders these values. The optional read is `GET /api/budgets/funded?month=YYYY-MM&dashboard=1`. It uses the existing verified principal, private no-store responses, before/after monthly facts and a funding-total consistency check. The ordinary funded-month request and monetary command endpoints retain their contracts.

## Copied plan provenance

The resolver uses the creating operation, canonical copy fingerprint, immutable receipt evidence of destination settings, and ordered category override and lifecycle events. It follows a source category only to operations preceding that copy. Following a copy of an earlier copy uses the earlier cutoff again. A later source edit cannot change a prior destination's plan. Active destination overrides and a verified existing plan take precedence. The newly created category can also have an applicable pending destination recurring plan, including zero. A legacy allocation alone cannot establish a spending plan. Missing source, scope or configuration evidence leads to review where it is material. A future explicit override can resolve unknown provenance without replacing the old financial record.

| Synthetic category | Verified plan | Actual carryover into that month | Final allocation | Allocation above plan |
|---|---:|---:|---:|---:|
| Source with ₪40 incoming | ₪100 | ₪40 | ₪140 | ₪40 |
| New destination | ₪100 | ₪0 | ₪140 | ₪40 |
| Existing destination | ₪60 | ₪0 | ₪140 | ₪80 |
| Explicit-zero destination | ₪0 | ₪0 | ₪140 | ₪140 |
| Copy of first destination | ₪100 | ₪0 | ₪140 | ₪40 |

The HTTP upgrade regression preserved category, movement, operation and ledger rows and transaction counts across migration and reads. A later ₪95 source-month override affected the next new copy. A destination copied earlier retained ₪100. A separately unproven ₪90 opening withheld its plan until an explicit ₪75 override. Registered concurrent retries committed a single copy operation. Unauthorized and underfunded attempts created no financial effects.

## December planning and funding verification

| Backend result | Original approval | After completed receipt ₪837 above expectation |
|---|---:|---:|
| Effective expected monthly income | ₪28,297.00 | ₪29,134.00 |
| Incoming category carryover | ₪25,802.12 | ₪25,802.12 |
| Returned previous-month balance | ₪1,961.05 | ₪1,961.05 |
| Total supported funding | ₪56,060.17 | ₪56,897.17 |
| Planned current-month expenses | ₪30,103.58 | ₪30,103.58 |
| Projected monthly result | −₪1,806.58 | −₪969.58 |

The separate browser fixture used a ₪6,000 plan. After a copy increased the allocation to ₪6,100, the real API and normal RTL interface retained the ₪6,000 plan and ₪23,134 projected surplus. The December arithmetic above uses the full fixed-plus-living expense fixture.

## Migration, rollback and activation

Proposed **073_budget_spending_plan_facts.sql** adds a single stable, owner-scoped, service-role read function and requests a PostgREST schema-cache refresh. It projects existing immutable evidence, with identifiers and monetary values as text. The database creates no new table or financial record. The writer, copy amount, signed movements, operation identity, receipt transaction and locking stay under the previously approved contracts. The schema snapshot includes the same SQL. Migrations 067–072 and Shopping's 066 remain intact.

In a future authorized deployment, apply the read function before deploying the backend that calls it and verify the gateway can resolve it. Roll back the dashboard application first. If the read function must be removed after a caller inventory, its signature is `public.budget_spending_plan_facts(uuid,uuid,text)`. Removing the reader requires no financial compensation, history rewrite or backfill. Disposable verification covered upgrade from 072 with real copy history already present, transactional DDL rollback, fresh schema, denied client-role execution, wrong-principal reads, and 066 before and after the Budget migrations.

Forecast-funded publication still requires the existing explicit isolated rehearsal capability. Production activation, migrated definitions, actual legacy ownership, external callers and hosted privileges remain unverified. The Phase 8 complete month-close safeguards and Phase 9 historical/legacy reconciliation gates continue to apply. No staging, commits, pushes, merges, production actions, version changes or Phase 8 implementation occurred.

## Issue coordination and next phase

- **#110** owns the dashboard, verified plan and income/funding separation. Local owner review is pending.
- **#94** retains separate funding-management coverage for signed source history, authorized adjustments, previews and supported capacity.
- **#103** retains its own acceptance gate. Phase 7 links to current resolution workflows. Phase 8 would complete the Hebrew blocker catalog, category-specific navigation preserving month and focus, refreshed previews, failed/cancelled saves, historical close presentation and protected zero-transfer finalization. It requires explicit authorization.
- **#99** retains its broader architectural scope. The added SQL function reads provenance. JavaScript owns the decision and the financial presentation.

## Release / Version gate

- Release impact — Yes, owner-visible dashboard and spending-plan correctness.
- SemVer impact — Major for the coordinated delivery because of mandatory authenticated monetary intents. Phase 7 adds an opt-in read projection.
- Candidate release — Pending (TBD), tracked under #110.
- Grouping / included release candidate — Pending (TBD) under #110. Coordinated scope includes #94 and #103 and the Budget portion of #99.
- CHANGELOG status — Updated under Unreleased.
- Version-bump status — Deferred to the owner for release preparation.
- Publication status — Out of scope.
- Owner verification / acceptance status — Pending explicit Phase 7 local review.

## Complete worktree inventory

The final feature worktree contains 38 modified tracked and 95 untracked paths, including all earlier phases. The index is empty of staged changes. The six new untracked paths since the continuation checkpoint are this handoff, the two copied-plan screenshots, the JavaScript plan resolver, its focused regression file and proposed migration 073. The existing category list is the additional modified tracked path. Other Phase 7 updates extend files already included in that checkpoint. The following snapshot includes the handoff itself.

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
?? docs/architecture/BUDGET_PHASE_7_HANDOFF.md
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
?? server/services/budgetSpendingPlan.js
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
?? server/test/budgetSpendingPlan.test.js
```


## Automated verification and retained diagnostics

| Verification on synthetic data | Result |
|---|---|
| Canonical backend | 768/768 passed. Includes the December regression, exact allocation/plan separation, explicit zero, recurring and override provenance, chained copies and missing evidence. |
| Full frontend | 876/876 passed across 64 files. |
| Current disposable copy upgrade and HTTP/Auth/PostgREST regression | 1/1 passed. Covered owner permissions, rollback leaving schema 072, read-only 073 upgrade over existing records, idempotent concurrent copy, exact category plans and insufficient-funding rollback. The first upgrade attempt exposed a PostgREST schema-cache miss (PGRST202). The migration now requests schema reload, and the rehearsal waits for the function to become visible. |
| Current dashboard browser | 1/1 passed. Normal application, real scoped API, synthetic owner. Includes both themes and viewports, keyboard category navigation, review of unknown history, read-only refresh, and comparison of the visible monthly result with the backend. |
| Current precision, receipt processing, funded reviews and owner browser regressions | 5/5 passed using disposable databases, including closed-month protection and restart recovery. |
| Shopping 066 and Budget 067–073 | Both migration orders produced catalog digest `9eb61bd0ebc35a7baac92e631df2e1c9`. The fresh-schema snapshot ends with migration 073, including its permissions and cache notification. |

The first mixed Budget/Auth/PostgREST, browser recovery, FX and Savings run reported **12/16**. Three FX subtests failed, and Node counted their parent suite as the fourth failure. The first observed error was a loopback HTTP connection reset during the injected atomic-refund failure, before the test could drop its synthetic failure trigger. The next two tests received HTTP 503 with unknown commit state. The FX fixture builds an older schema independently of the new dashboard reader. A separate unchanged FX run passed **9/9**. The cause of the connection reset remains undetermined.

The historical Phase 1 combined result remains **150/152**. Historical migration 064 retains its Windows CRLF patch-anchor behavior. The canonical LF Git-blob fixture is necessary for that suite on this checkout. The original ingestion `persistence_unavailable` incident remains unexplained. Earlier verification also recorded an archived FX adapter mismatch, intermittent Shopping process failures and a 66/68 mixed FX/Savings result. Phase 4's 153/154 and the subsequent 154/154 synthetic run with the required reconciliation-summary owner configuration remain distinct results. Production configurations, external callers and migration deployment state have not been examined.

The final canonical LF combined Budget, Savings and ingestion fixture passed **154/154**, with zero skipped. The subsequent unchanged mixed HTTP/Auth/PostgREST, browser recovery, FX and Savings rehearsal passed **16/16**, with zero skipped. These results supplement the failing run documented above. The LF regression harness exercises its historical baseline, while the fresh-schema and 072-to-073 upgrade tests exercise the new reader.

Verified progress is recorded on [Issue #110](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7520309925). GitHub shows #110, #94 and #103 open and In Progress, and #99 open at Verify, P1 — High. The owner acceptance and release gates above remain pending.
