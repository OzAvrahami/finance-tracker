# Phase 6 · Actual income and Budget funding

## Scope and activation

Local development on `feat/budget-income-funding` in `D:\code\finance-tracker-worktree\budget-income-funding`, starting at `e9e1881e44ad909b870e99bd182a942e362fdaca`. The initial inventory contained 33 modified tracked files and 68 untracked files. The inventory below covers the entire coordinated branch, including earlier phases. The original precision checkpoint remains available. [Checkpoint](BUDGET_PHASE_6_CHECKPOINT.md) · [Ownership catalog](BUDGET_PHASE_1_CATALOG.json) · [Owner decisions](DECISIONS.md)

**Funded publication is available only in the disposable rehearsal.** Its Express app explicitly receives the capability. The service also requires test mode, a loopback Supabase origin and a loopback destination on the supplied database client when it exposes one. The normal API can review, preview and recover. It rejects publication and owner decisions that require changing approved funding. The optional local scanner also runs with publication disabled. Calling repair uses the same scope and activation checks. A posted forecast cannot be activated by a request field, browser setting or retry.

Before a separate deployment decision, verify installed definitions, ACLs, external/direct writers, historical ownership, the single-household scope, migration order and the ability to recover pending jobs. Rehearse lock duration, queue load, retained audit volume, backup and restore. Existing legacy funding without reviewed replacement blocks approval. A historical correction that affects another month holds financial processing for the linked months pending the protected correction workflow. The full month-close UX, historical re-close and production legacy reconciliation retain their later-phase gates.

## Financial decisions and evidence

The backend aggregates approved, included actual ILS income and remaining expected amounts across the entire reporting month. Integer-scaled arithmetic preserves each original transaction. It floors the aggregate to whole agorot, subtracts any designated advance already present in the ledger, and compares the resulting component with the last recorded source target. Whole-agora advance offsets commute with the monthly floor. The result records exact income, whole supported amount, fractional remainder, source amounts, receipt identities, decisions and approval revision. The remainder stays in its original month. It contributes neither a transfer nor a close blocker.

| Approved or initial state | Reviewed evidence | Effective income | Signed change |
| --- | --- | ---: | ---: |
| 13,163 | 14,000 received, complete | 14,000 | +837 |
| 13,163 | 12,000 received, complete | 12,000 | −1,163 |
| 12,058 | 12,058 received, complete | 12,058 | 0 |
| 10,000 | 4,000 partial | 10,000 | 0 |
| 10,000 | 4,000 and 5,000 partial | 10,000 | 0 |
| 10,000 | 9,000 final | 9,000 | −1,000 |

Two completed ₪10.005 receipts produce ledger deltas of ₪10.00 and ₪10.01. The original values sum to ₪20.010. The precision regression covers ₪10.004, ₪10.005, ₪10.009, ₪20.010 and ₪30.015 as well as signed values. For example, −₪80.005 floors to −₪80.01 with ₪0.005 retained. Unchanged input produces a zero delta. Allocation-reduction precision and historical forecast averaging retain their separately approved rules.

**Identity and completion.** Each receipt ID has at most one disposition in its reporting month. An owner-confirmed source identity can match a single compatible expected source. Multiple candidates, changed evidence or uncertain classification require review. Optional single-payment completion also requires the configured source revision, a single evidenced receipt and applicable effective dates. The owner can record more expected income, full receipt, confirmed zero or a correction. An overdue or numerically exhausted estimate still needs completion evidence. Genuine unexpected income remains in actual reports. The owner may explicitly include, exclude or match it. Historical forecasting exclusions remain independent. A decision fingerprint covers the underlying transaction evidence. Later changes invalidate the old match where appropriate.

**Forecast revisions.** Receipts present before approval contribute once. A synthetic ₪60 receipt matched to a ₪100 expectation with ₪40 still expected funded ₪100. Confirmation of completion reduced it to ₪60. Revising the original expected line to ₪120 and adding a new ₪20 line produced ₪80 effective funding, while preserving the ₪100 original and ₪140 revised forecast snapshots. Changing the identity of a reviewed line or silently discarding a line with matched receipts requires a new review.

**Manual advances.** Only an explicit registered decision designates part of an existing manual entry. The signed income component offsets the full designated amount. Support for an advance comes from the linked receipt or expected source. The backend apportions shared support once in original funding-entry order and records every link and change. With a linked ₪80 advance and ₪100 finally received, the additional income component is ₪20. Cancellation with zero still expected takes that component to −₪80. Posted and spendable funding become zero, and the original ₪80 entry survives. A registered decision with a documented independent source restored ₪30. The replacement ₪100 receipt then brought total funding to ₪130. The original manual row compared equal before and after recovery. Partial cancellations and remaining expectations are recomputed from all surviving receipts and decisions. [Advance decision](BUDGET_PHASE_6_CHECKPOINT.md)

**Obligations and month close.** An independent ₪80 deduction against ₪100 support, followed by complete source loss, produces a −₪80 signed target, zero posted/spendable and an ₪80 obligation. A separate disposable scenario retained ₪95 allocated against ₪30 supported. It posted ₪95, recorded ₪65 outstanding and exposed zero free capacity. Subsequent ₪50 and ₪20 additions left ₪15 and then zero outstanding, with ₪5 finally spendable. Funding, settlement and history commit together. Existing allocations and transfer pairs survive. Pending reconciliation, a funding obligation, unresolved matching or expected income, unconfirmed completion and historical corrections prevent eligible forecast-funded close. Existing Savings confirmations, undisposed balances and closed-month protections still apply. Full reversal does not reopen a month.

## Writers, ownership and recovery

| Authoritative writer or change | Same-transaction evidence | JavaScript owner or protection |
| --- | --- | --- |
| Manual create, resumed approval, installment siblings, edits, voids and deletes | Transaction row identity, exact amount and old/new reporting months and coordinates | Reread current approved cash. An erased or reclassified receipt cannot continue contributing as received income. |
| CSV import, Single/Bulk ingestion, pending approval, evidence linking and later correction | Transaction writes and observation rows, candidate transaction IDs and source-observation dates | Pending observations remain visible outside approved cash. Replays reuse durable results. |
| Savings-linked writes, corrections, withdrawals, interest and loan-linked cash changes | Transaction and Savings entry writes, old/new linked cash IDs and dates | Phase 4 classification and Phase 6 projection preserve principal, internal transfers, refunds and Loan accounting. |
| Source association, exclusion, category/source configuration, and category metadata | Income revision, category, affected receipt IDs and review months | Re-read the effective identity evidence and chosen owner decisions. Historical eligibility alone never funds this month. |
| Forecast draft/approval/revision, owner decisions, independent funding and reversals | Review, forecast and canonically posted funding entries invalidate their monthly generation | Compare current approval revision, immutable evidence, generation and funding snapshot before persisting. |
| Movement between reporting months | The original transaction write records both periods and the receipt identity | Claim connected open months in sorted order and persist the group atomically. A closed dependency records an impact case with downstream transfer references. |

`budgetIncomeReconciliation` owns exact arithmetic, matching, expectation and advance coverage. `budgetIncomeProcessing` owns the live review, owner decisions, generation coordination, financial effect plan, recovery and historical impact cases. `budgetForecast` owns approval and revision decisions. `budgetFunding` owns signed source deltas and obligations. `budgetCommandIdentity` owns registered financial execution. `budgetMonthClose` owns lifecycle and close readiness. React displays the resulting facts and gathers owner decisions. [Per-rule ownership and retained primitives](BUDGET_PHASE_1_CATALOG.json)

Migration **072** appends durable generations, change coordinates, owner reviews, results and scope-bound system principals. Eight typed row triggers capture writes to the underlying relations inside the original mutation. The SQL functions store supplied effects and implement locking, lease/expected-version checks, uniqueness, service permissions and atomic transactions. Reconciliation continues using the canonical funding entries, operations and command receipts. Application roles have no direct write access to the new financial evidence.

Worker claims expire after 60 seconds. Each effect uses a stable identity derived from scope, month and generation, with a separate system actor. The commit validates its lease, generation and expected funding facts. Monetary posting, operation history, system receipt and result share the transaction. Older claims are rejected. A lost success response recovers the durable outcome. The worker rereads authoritative facts and checks current income-component drift even for a processed generation. The opt-in, loopback-only scanner revisits every approved month. Failed attempts retain a retryable failure code. An owner repair requests a fresh authoritative pass. The data model continues to rely on the approved single-household deployment assumption.

## API and owner review

The selected month’s forecast route supplies `GET /api/budgets/forecasts/:month/receipts`, `POST …/receipts/preview`, registered `POST …/receipts/review` and owner-scoped `POST …/receipts/repair`. Forecast approval includes the current receipt-impact fingerprint. Preview and execution recheck the approval revision, financial facts and owner review. Execution after a lost acknowledgement uses the original registered identity and authorized receipt. The earlier 071 schema remains able to show an unfunded forecast draft.

1. In a disposable local app with a synthetic owner, open Budget, select the reporting month, then choose **התאמת הכנסות**. Inspect the source, actual amount, remaining expectation, processing status, supported amount and available capacity.
2. Open an unexpected receipt, choose **התאמת הכנסה למקור**, explicit inclusion or exclusion, enter the reason and choose **סקירת השפעה**. Review the server’s amounts and confirm. Reload the month and inspect the recovered decision.
3. Open a source to record more expected income or **אישור שלא צפוי תשלום נוסף**. A linked advance lets the owner identify an independent source, amount and reason. Check the proposed signed effect, spendable amount and remaining obligation before confirmation.
4. The disposable browser suite exercises both viewports using keyboard activation, a real authenticated API and a page reload. The standalone funding rehearsal tests also cover registration, recovery after a lost response and rollback of a multi-month operation.

[Desktop receipt review](evidence/budget-phase-6/desktop.png) · [Mobile receipt review in dark theme](evidence/budget-phase-6/mobile.png)

## Schema and rollback

Apply 072 after 071 in the isolated upgrade. Leave 066 in the Shopping worktree and retain proposed 067–071 and all historical migrations. The fresh snapshot includes the same 072 definition. Injecting a database exception before migration commit rolled back its DDL. Retrying the intact forward migration preserved existing financial records. Applying Shopping 066 both before and after Budget 067–072 produced the same compared catalog digest, `3f0f8694d8870961bb1d31d15f30e7c3`, across functions and grants, constraints, indexes and views. This is disposable evidence only.

Before a future cutover, verify the 071 dispatcher definition, previous constraints, recorded receipts, external writers, permissions and owner scope against the deployed installation. Retain a recoverable backup. If a fault appears after financial effects, stop publication and preserve receipts and generations for a reviewed forward repair. Dropping the audit schema after posting would destroy historical evidence. Production inspection, ownership assignment, migration and activation require separate authorization.

## Acceptance and release

| Gate | State |
| --- | --- |
| Release impact | Yes. Actual-income review and funding reconciliation change product behavior. |
| SemVer impact | Major for the coordinated delivery. A client must register an authenticated monetary intent before submitting covered Budget writes. |
| Candidate release | Pending on #110. No version assigned. |
| Grouping / included release candidate | Pending. #110, #94 and #103 are coordinated. Budget architecture is a subset of #99. |
| CHANGELOG status | Updated under Unreleased. |
| Version-bump status | Deferred to owner-led release preparation on #110. |
| Publication status | Out of scope. |
| Owner verification / acceptance | Pending Phase 6 local review. Earlier local acceptances retain their existing scope. |

Phase 7, after explicit owner authorization, would integrate the receipt, expectation, forecast, manual funding, carryover, obligations and completion states into the common Budget dashboard. Keep the authoritative services and activation guards. The later month-close UX and historical correction workflow remain separate. All work here is unstaged. No production connection, ownership assignment, release or deployment was performed.

## Changed-file inventory

The final working tree has 36 modified tracked files and 79 untracked files. All 101 paths from the starting status still appear with their original Git status. There are no staged files. This inventory includes the previous accepted local phases and the current changes.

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
?? docs/architecture/evidence/budget-phase-3/funding-history-mobile.png
?? docs/architecture/evidence/budget-phase-3/funding-preview-desktop.png
?? docs/architecture/evidence/budget-phase-4/attested-month-desktop.png
?? docs/architecture/evidence/budget-phase-4/excluded-income-mobile.png
?? docs/architecture/evidence/budget-phase-4/income-source-desktop.png
?? docs/architecture/evidence/budget-phase-5/forecast-calculation-desktop.png
?? docs/architecture/evidence/budget-phase-5/forecast-impact-mobile.png
?? docs/architecture/evidence/budget-phase-6/desktop.png
?? docs/architecture/evidence/budget-phase-6/mobile.png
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

## Verification method and retained diagnostics

All data and identities in the application, Auth, PostgREST, browser, FX and ledger tests are synthetic. The isolated database suites explicitly start disposable containers. Source checkout, temp directories, package cache, browser evidence and LF fixtures used for this phase are in the approved worktree or the isolated test environments. The original ignored Git-blob fixture remains present.

Run the canonical backend with `node server/test/run-tests.js`. Use `npm.cmd test --prefix client -- --maxWorkers=1` with loopback Vite Supabase configuration and a synthetic anon key for the complete frontend. Use `node --test --test-concurrency=1` for the local PostgreSQL, real HTTP and browser tests. The signed-income HTTP proof runs against a fresh schema by default. Set `BUDGET_INCOME_VERIFY_UPGRADE=1` to execute the same receipt scenarios from 071 with an injected DDL rollback before applying 072. The browser receipt test takes `BUDGET_PLAYWRIGHT_MODULE` for local Playwright Core and writes the two screenshots when `BUDGET_INCOME_SCREENSHOTS=1`.

For Windows history suites, create an ignored fixture inside the worktree. Populate unchanged historical SQL from canonical Git blobs, overlay the current unapplied SQL and application files with LF, include the repository's router dependencies and both historical Savings preflight/postflight SQL files per migration. Point the fixture at the worktree's installed dependencies. Run the complete `fundedBudgetPostgres.local`, `ingestionCorePostgres.local` and `savingsSurplusPostgres.local` suites together. The standalone Savings 030 and 034 probes use the synthetic database despite the historical word “PRODUCTION” in the SQL filenames. No production connection or schema inspection is part of the procedure.

**Diagnostics retained during implementation**

- Early disposable rehearsals caught a malformed proposed dispatcher patch, deletion evidence hashing an absent after-image and an incorrect stale-claim SQLSTATE expectation. The final 072 change uses HTTP 409 for a known stale claim. Real concurrent workers, rollback, an expired lease and unknown-commit recovery are covered. Temporary test credentials and request logs remain in ignored fixtures.
- One three-file run lost the HTTP connection with `ECONNRESET` on the final read of forecast history. The preceding request had already succeeded. A focused run exercised the same history and the original financial assertions. A separate run caught the Hebrew word for “advance” changing to its plural in an existing blocker contract. The singular term was restored in the more specific guidance.
- An early frontend run lacked synthetic Vite configuration and reported four file-collection errors and a test timeout. A configured multi-worker run reported 875/876 with a Settings bank-account test timing out. The complete single-worker runs used the existing assertions and timeouts. A browser probe also initially timed out and was repeated against the real local app.
- One canonical server run reported a Shopping test child process exit, with 750 passing tests and one failed file. The passing full rerun includes all tests within that file. The historical intermittency remains open.
- One six-file Budget/Savings run reached 65/88. Two Savings fixture setup hooks had observed PostgreSQL's temporary Unix socket. The subsequent connection reported a missing socket or a server still starting. The two probes now wait for localhost TCP before running the unchanged accounting assertions. A direct rerun reached 22/23 and reproduced the known 064 Windows CRLF failure. An initial LF copy reached 21/23 because it omitted the two suites' historical preflight files. These setup failures remain recorded alongside the completed-fixture results.
- Phase 1 remains 150/152. Migration 064 and its Windows patch-anchor behavior remain unchanged. The original ingestion `persistence_unavailable` incident has no established root cause. The archived FX adapter mismatch, intermittent Shopping process exit and Phase 3 mixed FX/Savings 66/68 observation retain their earlier status. Phase 4 recorded 153/154. The Phase 5 follow-up passed 154/154 after providing the required synthetic owner configuration to the reconciliation-summary route that previously returned 503.

The original 11/11 precision checkpoint characterizes the boundary before funded execution. The application and database verification results below cover the implemented decisions.

| Regression run | Observed result |
| --- | --- |
| Canonical backend | 760/760, zero skips. Includes the disposable-only funding-capability test. |
| Complete frontend | 876/876 in 64 files, twice with the documented single-worker synthetic configuration. |
| Canonical LF funded Budget, ingestion and Savings surplus | 154/154 in each of two combined runs, zero skips. |
| Supplementary domain and Savings | 65 cases passed in the initial six-file run. All 23 setup-affected cases subsequently passed together, 23/23 on the complete canonical LF fixture with the TCP probes. |
| Application integration group | 16/16 including Budget domain HTTP, Savings release, funded carryover, configuration, real browser recovery and the current 9/9 FX suite. |
| Funded capability and carryover | Final 4/4 with the service-level local gate, covering carryover pairs, prior receipts, immutable approvals, multi-month rollback, historical correction, cancellation of advance support and authorized recovery. The preceding run was 3/4 because an empty Docker port mapping became port zero before Auth startup. The fixture now waits for a valid published loopback port before checking health. |
| Signed income, upgrade and historical move | 3/3 in the complete approval, income and multi-month run. The fresh income and cross-month pair passed 2/2. The additional upgrade and original precision pair passed 2/2. |
| Close and cross-month protection | 1/1 expanded end-to-end case covering expired claims, stale capacity, group rollback, completed moves, newly affected closed months, repair and immutable approvals. |
| Browser evidence | Forecast and income review passed 2/2. The final receipt workflow also passed 1/1 with the awaiting-approval guidance, keyboard confirmation, authenticated reload and screenshot capture. |
| Migration and Shopping | Both 066 ordering rehearsals matched. The 072 fresh-schema suffix matched the normalized migration. Forced pre-commit DDL failure left the 071 database intact. |

Counts describe separate runs with overlapping tests. Replaying against unchanged facts had zero incremental financial effects. Record-level checks include the original advance, independent funding, carryover transfer pairs, Savings and Loans, exact transaction amounts and immutable forecast approvals. A previous completed move remained settled when its peer later closed. A new move involving the closed month froze the related open month, and an explicit repair preserved that historical case.

Reconciliation failures before an authoritative database read leave the existing work pending. Failures after claiming record a retryable error when the database is available. A later scan can reclaim expired leases. The normal application exposes reviewed state and keeps the money-writing path gated while deployed behavior, external writers and ownership remain unverified.

## GitHub coordination

The progress comments were read back after posting. All four Issues are open. #110, #94 and #103 are In Progress. #99 is at Verify, P1 — High. The #103 evidence covers its Phase 6 dependency. Full blocker presentation and navigation acceptance is still assigned to Phase 8. No Project fields, application versions or release metadata were changed.

[Feature and release evidence on #110](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7518335218) · [Funding evidence on #94](https://github.com/OzAvrahami/finance-tracker/issues/94#issuecomment-7518154064) · [Close dependency on #103](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7518155220) · [Budget architecture on #99](https://github.com/OzAvrahami/finance-tracker/issues/99#issuecomment-7518155910)
