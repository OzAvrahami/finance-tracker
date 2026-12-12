# Phase 9 • Legacy funding and historical Budget corrections

Owner review is pending for the historical correction and re-close delivery. The owner separately accepted the legacy funding replacement slice for local development. All balances and account references in the evidence below come from disposable fixtures. Forecast-funded publication and historical financial correction remain gated.

## Workspace and scope

The approved worktree is `D:\code\finance-tracker-worktree\budget-income-funding`, on `feat/budget-income-funding` at `e9e1881e44ad909b870e99bd182a942e362fdaca`. The starting inventory for this continuation was 41 modified tracked paths and 117 untracked paths. The cumulative inventory appears below. The index is empty. This work used the existing worktree. Production, application versions, releases, main, stashes and the #109 checkout were untouched. The original December implementation and its checkpoint remain available. [Original local checkpoint](BUDGET_PHASE_9_CHECKPOINT.md)

## Financial results

| December legacy fixture, ILS | Before | After replacement |
| --- | ---: | ---: |
| Recorded legacy import, retained in history | 40,172.00 | 40,172.00 |
| Replacement income support | — | 28,297.00 |
| Incoming category carryover | 25,802.12 | 25,802.12 |
| Returned previous-month funding | 1,961.05 | 1,961.05 |
| Posted funding | 67,935.17 | 65,474.12 |
| Supported funding | 67,935.17 | 56,060.17 |
| Allocations | 65,474.12 | 65,474.12 |
| Spendable | 2,461.05 | 0.00 |
| Outstanding Budget funding obligation | 0.00 | 9,413.95 |

The backend selected the verified legacy entry, linked its replacement to the approved forecast and calculated a reduction of ₪11,875.00. It could debit ₪2,461.05 immediately. A later independent ₪9,000 addition reduced the obligation to ₪413.95. Another ₪500 settled it, leaving ₪86.05 available. A ₪203 forecast revision raised capacity to ₪289.05. The original import, ₪27,763.17 of incoming balances, independent funding and financial transaction counts were preserved. An unknown import purpose or unverified legacy owner requires explicit review. [December API and browser test](../../server/test/budgetHistoricalFunding.local.test.js)

## Historical impact, corrected facts and original destinations

The historical review shows the recorded close, original approved forecast and revisions, final income snapshot, corrected approved receipts, exclusions and exact financial inputs, spending, funding entries, allocations, spending plans, linked Savings evidence and affected later months. A transaction that moves across reporting months brings both months into the same correction. The service follows recorded disposition and close relationships through later months. Each affected month is reviewed under its own financial facts. A conflicting finalized downstream transfer, spent destination capacity, protected cash leg, incomplete ownership or partial reversal blocks execution and identifies the affected context.

* **Original return, current named Savings.** After a complete reversal of a ₪100 return, a ₪30 late expense left ₪70. The registered historical re-close credited ₪70 to the original destination month's unallocated funding. Its separate ₪5 remained intact. The current Savings setting was preserved. The only financial transaction was the late expense. The correction created zero Savings deposits and zero cash transactions. The corrected close references its original close and reversal, and ordinary close remains unavailable.
* **Original named Savings, current return.** The real four-disposition fixture retained the original account, linked deposit and financial transaction. The supported reversal API protects a close containing a named Savings cash leg. The review displayed the recorded Savings destination and blocked historical execution with HTTP 409. Existing cash history stayed intact. A fully reversed named cash case cannot be produced through the supported reversal workflow. The isolated rule test also exercises an inactive original Savings account.
* **New, ambiguous or incompatible destinations.** Eligibility comes from current historical financial facts, while the disposition comes from the recorded item. A missing or duplicated record, wrong destination month or budget, newly eligible category lacking a decision, or unavailable original destination requires review. Alternative destinations require a separate auditable owner decision. Current category settings are preserved.
* **Later periods.** The three-month fixture found an intervening destination close, identified all three months and rejected an ordinary reversal that would change the finalized downstream balance. Owners can inspect an active close's prospective reversal impact before deciding to use its supported reversal action. Each monetary step has its own confirmation and receipt.
* **Historical refund classification.** Reclassifying a subsequent ₪10 income record to an expense refund reduced the historical category's net actual spending from ₪30 to ₪20. The reviewed downstream close remained protected. The stored re-close receipt and its ₪70 return remained unchanged.
* **Zero-transfer correction.** The synthetic previously finalized month was fully reversed and explicitly re-closed with durable evidence for the original and replacement. The exact positive ₪0.009 remainder remained in its month. No transfer was created.
* **Late provider posting.** A pending ₪50 provider observation had a month-specific owner acknowledgement. After finalization and posting, explicit historical inclusion linked the correction to the existing transaction. The original acknowledgement and final snapshot survived. Replay and a later reconciliation repair did not add another effect.
* **Reporting-date move and obligations.** An approved ₪100.005 transaction moved from finalized November to December. Owner-reviewed compensation calculated −₪100.00 and +₪100.00 in the respective months. The transaction kept its exact value and corrected reporting date. In the consumed allocation variant November kept ₪80 allocated and posted, with zero supported capacity and an ₪80 outstanding obligation. Reconciliation and replay preserved the result. A failure in the second month's write rolled both months back.

Closed-month corrections reuse the existing exact monthly floor, monthly remainder evidence, refund classification, confirmed receipt matching, advance offsets and evidence-backed independent advance decisions. The canonical funding service preserves signed targets, consumed allocations and obligations. A comparison of the original snapshot and newly approved compensation remains possible after correction. Previously recorded policy, transfer, receipt, funding, Savings and financial transaction identifiers remain intact.

## Services, API and persistence

| Responsibility | Authoritative JavaScript owner | Database responsibilities |
| --- | --- | --- |
| Identify eligible legacy entries, calculate linked replacement and safe funding delta | `budgetLegacyFunding`, `budgetForecast`, `budgetFunding` | Migration 075 supplies owned entry and approval facts. Existing ledger and receipts persist the replacement. |
| Read recorded disposition, identify downstream dependencies, validate historical lifecycle and project corrected amounts | `budgetHistoricalClose`, `budgetMonthClose`, `budgetCloseReversal`, `budgetSpendingPlan` | Migration 076 reads recorded root and leg relationships, account and operation references and relevant month snapshots. It extends reversal facts with destination close history. |
| Approve historical inclusion, classification impact, receipt and source decisions, advances, deltas and obligations | `budgetHistoricalIncome`, `budgetIncomeProcessing`, `budgetFunding` | Locked persistence validates expected snapshots, approved generations and all affected months before committing canonical financial entries, audit evidence and one registered receipt. |
| Authorization, command identity, recovery and presentation | Existing Budget command identity service and browser recovery, historical review in the existing Budget page | Existing authenticated actor/scope, intent, fingerprint and receipt bindings. Only the service role can read the new scoped facts. Browser roles cannot execute the private financial primitive. |

Under `/api/budgets/funded/month-close/historical`, GET reads impact and POST executes a reviewed re-close. POST `/income/preview` calculates a linked correction and POST `/income` applies it. Both monetary routes use authenticated intent registration and a fresh authoritative preview. Reasons and explicit confirmations are required. A failed refresh cannot authorize a stale command. Replaying a committed command under its original identity returns its receipt. A conflicting payload or foreign actor cannot recover or post that command. React renders server-provided amounts.

Proposed 076 changes the existing income review key to a command-and-month pair so a single registered correction can persist one decision batch per month. The global command identity remains unique. PostgREST grants, actor/scope checks, common lock ordering, uniqueness, version checks and atomic financial persistence remain database responsibilities. The same schema definitions end the fresh installation snapshot. The ownership catalog records both new command owners. [Ownership catalog](BUDGET_PHASE_1_CATALOG.json) · [Recorded decisions](DECISIONS.md)

## Local rehearsal and owner review

1. Open the normal local Budget application with a synthetic owner, the matching disposable schema and its rehearsal capability. Open **ניהול מסגרת התקציב** for the fixture month. Review funding provenance, then open the forecast's legacy replacement review. Select the identified import, enter a reason and inspect the supported, posted, allocated and outstanding amounts before confirming.
2. In the finalized month open **תיקון חודש סגור**. Expand the affected months, source funding, allocations, monthly plans and historical legs. Inspect the original destination and amount. For the recorded-return fixture verify that the proposed ₪70 goes to unallocated funding even though Settings currently names a Savings account.
3. For a late receipt or reporting-date move choose **תנועות שהתקבלו לאחר סגירת החודש**. Inspect the original snapshot and the newly posted transaction. Enter the reason, select the receipt and source decisions, preview each affected month, then confirm once. Refresh or reopen using the same authenticated owner and inspect history.
4. Try the named Savings and downstream-conflict fixtures. Verify that guidance identifies the protected original records. In the stale-preview fixture change the destination after opening the review. Execution must require a new review. A read, cancellation or failed confirmation must leave the ledger untouched.
5. Check the dialog with Tab, Enter, Space and Escape on desktop and narrow RTL layouts. Confirm the displayed history and the difference between proposed amounts and committed receipts.

Visual evidence from the normal application and synthetic authenticated HTTP backend covers the desktop and mobile correction flows. [Legacy desktop](evidence/budget-phase-9/legacy-light-1366.png) · [Legacy mobile](evidence/budget-phase-9/legacy-dark-390.png) · [Historical desktop](evidence/budget-phase-9/reclose-light-1366.png) · [Historical mobile](evidence/budget-phase-9/reclose-dark-390.png)

## Migration, recovery and activation

Apply the unchanged existing migrations through 074 followed by proposed 075 and 076 in a disposable upgrade; compare against a clean current-schema install. Controlled rollback of the 076 transaction preserved predecessor data and removed the proposed function. The four-disposition upgrade verified retained Savings, transaction and Budget history, restricted grants and owner-scoped reads. Applying Shopping 066 before or after Budget 067–076 yielded the same disposable catalog digest `25a12374447d9b949650f1108ce58272`. Shopping's migration and worktree were untouched. A failed financial command rolls back its proposed new effects. Once financial operations have committed, retain receipts and original records, reconcile unknown commits with the same identity and use reviewed compensation. A blind down-migration after financial writes could strand dependencies and audit evidence.

Production activation still requires separate authorization. Proposed Phase 10 preflight includes deployed migration and schema comparison, service grants and active SQL/external-writer inventory, verification of the designated single-household owner, old-client mandatory registration cutover, backward compatibility for recorded historical UUIDs, restore/replay rehearsal and individual Issue acceptance. For a potential production legacy correction, verify the exact owned import and downstream facts, obtain a source-linked approved preview and reason, obtain separate owner authorization for those exact effects, execute with its registered identity and reconcile the receipt. The local evidence supplies no production balances or ownership assignment.

## Independent Issue evidence

#110 owns the historical correction and original-destination regression. #94 retains its signed-ledger and obligation evidence, including the December impact above. #103 retains its eight independently mapped criteria and owner review. Its browser workflow and backend regression were rerun. The broader #99 retains separate verification for the Budget domain and outstanding production inventory. [Issue #103 acceptance matrix](BUDGET_PHASE_8_HANDOFF.md) · [Issue #103 evidence](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7525680468)

## Verification and retained failures

| Local run | Result | Evidence |
| --- | --- | --- |
| Canonical server runner | 778/778 passed | Includes three historical disposition rule tests and broader Budget, Transactions, Loans and Shopping contracts. |
| Full frontend | 876/876 passed in 64 files in the single-worker rerun and again after the final historical display changes | Original run passed 875/876. A Settings bank-account workflow exceeded its 5-second limit. Assertions and test timeouts were preserved. |
| Complete combined Budget, Savings and ingestion PostgreSQL suite | 154/154 passed | Canonical LF Git fixture with the required router dependency. |
| Current integrated domain group | 19/19 passed | Real HTTP/Auth/PostgREST, Budget and Settings, exact income, #103 browser navigation, funding UI, receipt movement and intake, browser restart recovery, current FX, Savings release/upgrade and grant rehearsals. |
| Complete Phase 9 historical group, final instrumented run | 10/10 passed, zero skipped | All eight historical test files on the final application and schema, with socket diagnostics enabled. Prior combined run was 9/10. |
| Matched historical behavior group | 4/4 passed | Re-close, real four-disposition Savings protection, historical observation correction and final-income zero-transfer correction. |
| Cross-month financial rollback and allocation preservation | 2/2 passed | Both original allocation variants, changed command rejection, recovery and duplicate concurrency. |
| Final December and original-destination owner scenarios | 2/2 passed | The December legacy replacement and actual browser-backed re-close fixtures. Verified pre-reversal impact, exactly ₪70 returned, full reversal history, three-month downstream protection and second close rejection. |
| Upgrade and rollback, repeated independently | 1/1 passed | Canonical predecessor upgrade, rollback practice, authority and role grants, lock selection, recorded Savings destination protection. |
| Refund classification and final historical browser flow | 1/1 passed | Re-read signed expense facts and verified identical persisted close evidence after the classification change. |
| Shopping compatibility | Both orders matched | Exact catalog digest and 066–076 file hashes are in the local migration-order log. |

The canonical funding tests also exercise a retained independent deduction that drives the signed target below zero. Income-domain regressions cover cancellation, partial support, restoration and independent reclassification of linked advances, two advances competing for the same income, and resulting obligations. These are shared domain regressions; the dedicated end-to-end historical compensation fixtures exercise the receipt move, late provider posting and preserved allocation. The #103 mapping includes missing policies, mixed Hebrew reason summaries, navigation and focus, save/cancel/error/refresh, ready-only preview styling, validation and mobile RTL. [Funding tests](../../server/test/budgetFunding.test.js) · [Advance and income tests](../../server/test/budgetIncomeReconciliation.test.js) · [Close review tests](../../server/test/budgetCloseReview.test.js)

Independent suites overlap. Their counts describe the actual runners. Rehearsals used synthetic disposable services, GoTrue, PostgREST and PostgreSQL. Detailed local logs are in the feature worktree under `server/node_modules/.cache/budget-phase2`, including `p9-canonical-server-final.log`, `p9-frontend-rerun.log`, `p9-frontend-final-evidence.log`, `phase9-history-combined.log`, `p9-current-domain.log`, `p9-historical-final-evidence.log`, `p9-cross-month-final.log`, `p9-history-owner-final.log`, `p9-order-final.log` and `p9-upgrade-isolated.log`.

**Failed attempts retained.** The first canonical server run passed 766 checks and lost one Shopping receipt test process. The initial focused historical run passed one of three: the fixture omitted the explicit null required when removing an existing named destination, and another request lost its loopback connection. During development, a six-file group passed five, with a 503 on the history read while the running fixture and application expected different revisions of the proposed facts shape. The matched four-file rerun passed. The first two-variant move run passed one of two after the second test used the previous disposable auth instance. An isolated-file attempt passed one of two when the allocation preceded its required reconciliation. The fixtures now run in separate processes and await the verified generation before allocation. A later upgrade/re-close group passed one of two. The migration and privilege assertions had succeeded before an HTTP Settings request reset its loopback connection. The unchanged isolated upgrade passed; the transport cause remains undetermined.

A subsequent serial run of all eight historical test files recorded **9/10**. The failing observation-revocation test received a loopback `ECONNRESET` when attempting its deliberately fault-injected review command, before it obtained the expected HTTP response. Its isolated socket-instrumented run passed **1/1**. The fixture now retains transaction, funding, close, review and committed-receipt counts if it fails, and propagates the original failure. No financial submission is automatically retried by these diagnostics. The final full instrumented historical suite passed 10/10. The failed run, isolated diagnostic and final combined run are retained as `p9-complete-history-acceptance.log`, `p9-provider-transport-diagnostic.log` and `p9-complete-history-diagnostic.log`. Successful runs do not identify the cause of the earlier reset.

Earlier results remain part of the record. Phase 1 recorded 150/152, including the unchanged migration 064 Windows CRLF anchor and the unexplained ingestion `persistence_unavailable` incident. The canonical LF procedure and a controlled lost-commit recovery have separate evidence. Phase 4's 153/154 and Phase 5's 154/154 with the synthetic owner supplied are retained. The archived FX adapter mismatch, Shopping process failures, mixed FX/Savings 66/68, Phase 7 mixed 12/16 followed by 16/16, injected-FX connection reset and Phase 8 initial 10/11 close run remain documented. Passing reruns establish local behavior for those runs. The original intermittent process and transport causes remain unverified.

## Release / Version gate

| Field | Disposition |
| --- | --- |
| Release impact | Yes. The coordinated delivery changes Budget funding, correction and monetary command contracts. |
| SemVer impact | Major. Authenticated intent registration is mandatory even for older Budget clients that supplied UUIDs. |
| Candidate release | Pending (TBD) under #110. |
| Grouping / included release candidate | Pending (TBD) under #110 with #94, #103 and the Budget portion of #99. |
| CHANGELOG status | Updated under Unreleased for Budget funding and historical correction. |
| Version-bump status | Deferred to separate owner-led release preparation under #110. |
| Publication status | Out of scope. |
| Owner verification / acceptance status | Pending for Phase 9 completion and each individual Issue. The legacy replacement slice has local owner acceptance. |

GitHub Project readback confirmed #110, #94 and #103 remain open and In Progress. #99 remains open at Verify, P1 — High. Verified progress and the Release / Version gate were recorded on the primary Issue. [Phase 9 Issue update](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7528215036)

 Phase 10 awaits a separate owner decision. Its proposed scope is integrated acceptance against each Issue, final architectural and compatibility review, independent owner rehearsal, and a separately authorized production preflight. Actual production corrections and activation require further explicit authorization.

## Complete changed-file inventory

The cumulative worktree contains 169 changed or untracked paths, including 41 modified tracked paths and 128 untracked paths. All 151 Phase 8 paths are present. The index is empty. Rehearsal caches and disposable database volumes are excluded from the Git inventory.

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
?? docs/architecture/BUDGET_PHASE_8_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_9_CHECKPOINT.md
?? docs/architecture/BUDGET_PHASE_9_HANDOFF.md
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
?? server/test/budgetSpendingPlan.test.js
?? server/test/helpers/historicalIncomeMove.js
```
