# Budget Phase 8 · final income review and month close

Local owner review is pending. Branch `feat/budget-income-funding`, worktree `D:\code\finance-tracker-worktree\budget-income-funding`, HEAD `e9e1881e44ad909b870e99bd182a942e362fdaca`. The starting worktree contained 38 modified tracked and 95 untracked files. The complete ending inventory is below. All monetary examples and screenshots use disposable fixtures.

## What the owner can verify

Open the normal local Budget page, select the immediately completed month and find **סקירה וסגירת חודש**. Opening it reads the current evidence. For a source with unfulfilled income, open **סקירת תקבולים ומקורות הכנסה**, select the source and explicitly confirm the remaining expectation. Resolve unmatched receipts and review funding obligations. A reviewed and excluded posted receipt can remain visible in actual income. It contributes no Budget funding.

1. For a category with a positive unused balance and missing policy, choose **הגדרת הטיפול ביתרה** using the keyboard. Settings opens on that category's existing selector. Return without editing to see the same blocker. Save an intentional choice to return to the original month and get a fresh review.
2. Check the amounts labeled **יתרה צפויה לאחר הסגירה — ההעברות טרם בוצעו**. With blockers, the preview identifies which ready categories contribute to the totals. A failed refresh requires a successful new read before confirmation.
3. In the disposable income-funded rehearsal, review the difference between approved, included and excluded income, outstanding expectations, advances, independent manual funding and carryover. A pending provider observation offers a separate month-specific acknowledgement. Supply a reason, preview and confirm. Revocation returns the blocker. Changes to provider evidence require renewed review.
4. Review Savings destinations and supply the existing explicit cash confirmation for each named account. Select **אישור וסגירת החודש** once. Inspect the recorded operation, destination, time and reversal status under **היסטוריית סגירת חודש**. Zero-transfer finalization has its own description. Following response loss, recover the existing registered identity before attempting a different command.
5. A fully reversed close retains its recorded history and requires a dedicated historical correction review. Phase 9 will address that workflow.

Screenshots of the real local application using synthetic data are in [desktop light](evidence/budget-phase-8/light-1366.png), [desktop dark](evidence/budget-phase-8/dark-1366.png), [mobile light](evidence/budget-phase-8/light-390.png), [mobile dark](evidence/budget-phase-8/dark-390.png), [ready mobile preview](evidence/budget-phase-8/ready-mobile.png) and [completed mobile history](evidence/budget-phase-8/completed-mobile.png). The [provider observation review](evidence/budget-phase-8/observation-review.png) shows the credit, evidence version, classification question, required reason and month-specific impact.

## Close sequence and business-rule ownership

| Owner | Responsibility and evidence |
|---|---|
| Backend `budgetIncomeReconciliation` and `budgetIncomeProcessing` | Receipt identity, explicit source completion, inclusion, outstanding expectations and advance coverage. Compute the exact monthly income, floor once to supported agorot, retain its month-scoped remainder and use the existing canonical funding delta and obligation settlement. The worker persists generation evidence and routes later authoritative changes affecting finalized months to historical review. |
| Backend `budgetCloseReview` and `budgetMonthClose` | Check the latest committed income result and ledger component. Resolve source or receipt blockers, then funding obligations, source deficits/unbudgeted expenses, policy/target preparation and Savings validation. Calculate ready-category projections, preserve historic lifecycle, select zero-transfer eligibility, and compare preview facts before execution. The normal manually funded or legacy close keeps its existing financial rules. |
| Backend `budgetFunding` | Shared signed funding composition for the dashboard and final review, including independent funding, advances, advance adjustment, and legitimate incoming balances. |
| Existing command identity, disposition and Savings services | Register and authorize the reviewed financial payload; recover only its scoped receipt. Validate additional Savings confirmations and effect amounts. Commit the root, legs, Savings links, income evidence and canonical receipt in one transaction. |
| React Budget and Settings | Render the backend amounts and explanations, open the existing source, receipt, category, policy or funding editor, restore focus and month, and discard a failed/stale preview. A read or navigation has no financial effect. |
| PostgreSQL | Proposed 074 supplies an owner-scoped read and atomic comparison/persistence. The existing dispatcher owns locking, effect persistence and receipt uniqueness. Existing generation capture records concurrent mutations. No second funding ledger, ingestion queue or close workflow was added. |

The final income snapshot records approval and revision evidence, exact approved receipt data and decisions, source completion, linked advances, excluded income, the quantized component and remainder, ledger composition and starting generation. Even a zero-transfer close advances the income generation atomically, so an already prepared acknowledgement or revocation cannot commit after finalization. The recorded ending generation identifies changes caused by the close itself. A subsequent mutation beyond that boundary opens historical review when applicable. A standalone transfer cannot replace final review for a forecast-funded month.

### Financial evidence

- The disposable forecast was ₪30,000.00. Explicit completion left ₪27,500.005 included, ₪0.00 expected, ₪27,500.00 supported, and ₪0.005 retained in the source month. An excluded ₪50 receipt remained in financial records. Independent ₪40 funding remained intact. Revising the receipt to ₪27,500.009 invalidated the old preview even though posted agorot stayed the same. The confirmed ₪0.009 remainder produced no transferable amount.
- A forecast-funded month with no eligible legs completed through an authenticated close root and receipt with zero new transactions, funding entries, movements or Savings entries. Concurrent identical submissions recovered that same result. Reversal restored balances and retained the protected historical state.
- An outstanding ₪80 obligation blocked finalization at zero posted funding and zero allocations. Source targets, pending or failed generations, unreviewed observations and incomplete sources have individual resolution paths. An unsupported linked advance retains its recorded manual entry and remains unavailable; an allocated shortfall requires release or legitimate new funding. An acknowledgement cannot settle it.
- With independent funding of ₪100, the four real disposition paths transferred ₪10 to the category, returned ₪20 to free funding, credited ₪30 to legacy reserve and deposited ₪40 in the named Savings account. A missing cash confirmation rejected the operation. Injected deposit failure rolled back every financial leg. Concurrent distinct close identities could post once. Named-deposit reversal protection remained active.
- The ₪50 unposted card-credit fixture kept its pending refund-classification observation with zero posted transactions. The owner acknowledged its current revision in the Budget dialog. Posted receipt exclusion remained a separate operation. Replays recovered one review, revocation restored the blocker, an evidence update between planning and persistence rejected the close, and renewed acknowledgement permitted a zero-transfer close. After close, the fixture posted the transaction and linked the observation in a single database transaction using its original reporting date. The normal reconciliation worker produced a historical review while retaining the final snapshot. The fixture exercised the authoritative database writer boundary for later posting. The initial held credit itself went through the real ingestion HTTP endpoint.

## Independent #103 acceptance traceability

The row numbers correspond to the eight original acceptance checkboxes in [Issue #103](https://github.com/OzAvrahami/finance-tracker/issues/103). Unit results come from `server/test/budgetCloseReview.test.js`. Browser results come from `server/test/budgetClosePolicyBrowser.local.test.js` through the normal React, authenticated Express and disposable PostgREST path.

| # | Acceptance requirement | Implementation and specific local evidence |
|---|---|---|
| 1 | Explain missing policies in Hebrew | `budgetCloseReview.blocker` and `MonthClosePanel` render the specific missing-choice explanation. Browser checked the named category and absence of the raw reason code. |
| 2 | Identify blocked categories, accurate singular/plural and mixed counts | `summary` counts distinct category IDs. Unit checks zero, one, four with a duplicate, and a mixed deficit/income/policy group. Mixed reasons keep their own explanations. |
| 3 | Each affected category has a direct, named resolution | Backend returns category, action and specific label. The Budget handler opens the existing Settings selector with the origin month and category. Browser pressed Enter on the category-specific button and verified focus on the correct select. |
| 4 | Translate inventory and handle unknown or missing reasons | Unit checks each of the 13 specified category/carry/Savings reasons, source deficits and unbudgeted expenses, wrong period, missing source, no ready categories, income, funding, stale preview, unknown and null/undefined. The strict fractional-expense blocker identifies the category and period; a positive fractional *income* remainder can finalize. |
| 5 | Distinguish prospective ready-only balances from completed history | Unit verified a ready ₪30 return alongside a blocked category. Browser verified prospective wording, no operation on read and an authoritative history record only after execution. Closed, fully reversed and unresolved lifecycle states are distinct. |
| 6 | Successful save refreshes the originating month; cancel/failure preserves blockers | Browser verified cancel/return, injected 503 on policy save, successful save, fresh counts, injected 503 on preview reload, absent confirmation until retry, and return to the selected month. |
| 7 | Preserve validations, saved policy, explicit confirmation and Savings guards | Browser required the owner's selection and close action. Real-database tests exercised extra named-Savings confirmation, stale facts, atomic rollback, two distinct simultaneous submissions, identical replay, protected reversal and ineligible close months. |
| 8 | Hebrew RTL, focus, accessible labels, mobile and themes | Chromium exercised RTL, category-specific accessible name, keyboard activation, focused existing selector, viewport width/no horizontal overflow and distinct preview/history. Captures cover desktop 1366 and mobile 390 in both themes. Human assistive-technology and owner acceptance remain pending. |

## API, migration and rollback

The existing authenticated `GET /api/budgets/funded/month-close/preview` supplies final income, revisions, typed actionable blockers, ready projections and persisted close history. The registered `POST /api/budgets/funded/month-close/apply` binds the preview and required Savings confirmations. The existing forecast receipts preview/review endpoints support the new `observation` decision kind and explicit acknowledgement/revocation. Existing posted-receipt decisions keep their original meaning. A different reviewed payload requires its own registration.

Proposed `074_budget_final_close_review.sql` extends scoped fact projection and the existing atomic close dispatcher. The final income snapshot uses the existing immutable close receipt. Revision-bound decisions reuse `budget_income_reviews`. The fresh schema includes identical SQL. The scoped reader uses a fixed search path and permits service-role execution. Unassigned or foreign ownership returns no scoped result. Migration 073's stable read provides provenance for copied spending plans. Its security-definer grant is restricted to the service role with an explicit actor/scope check. Read-only access, category plan values, unchanged operation populations and unauthorized reads are covered by the copy upgrade test.

The 073 → 074 rehearsal populated Budget and Savings records first, rolled back the migration transaction to verify restoration, then applied it forward. Shopping 066 and Budget 067–074 were rehearsed in both orderings against disposable databases. The #109 worktree and its migration were preserved. If an applied release ever needs recovery, suspend close writers, retain receipts and snapshots, check command outcomes and reconcile the database/app schema before restoring service. A schema-only downgrade after financial writes would discard the readers and guards needed to interpret the recorded close. Production rollback, schema inspection and cutover require separate authorization.

## GitHub coordination

Verified #110, #94 and #103 are Open / In Progress. #99 is Open / Verify, P1 — High. Progress was posted and read back on [#110](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7525799245) and [#103](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7525680468). The latter preserves its independent eight-criterion owner review. #94 funding evidence is listed in the financial examples and #110 update. #99 retains its broader ownership scope and priority.

## Activation and release

Forecast-funded execution remains gated to the explicit local disposable rehearsal. Remaining gates include legacy-overlap reconciliation, single-household ownership and deployed permissions verification, external transaction-writer and deployed-schema inspection, integrated Phase 10 acceptance and explicit production authorization. The normal application cannot activate the funded close. Production inspection and production verification remain outstanding.

- Release impact — Yes. Phase 8 changes owner-visible close review, finalization evidence, and blockers.
- SemVer impact — Patch for the original #103 messaging/navigation fix alone; Major for the coordinated release because mandatory authenticated monetary intent registration changes older Budget clients.
- Candidate release — Pending (TBD), tracked under #110.
- Grouping / included release candidate — Pending (TBD) under #110, coordinating #94, #103 and the Budget portion of #99.
- CHANGELOG status — Updated under Unreleased.
- Version-bump status — Deferred to separate owner-led release preparation under #110.
- Publication status — Out of scope.
- Owner verification / acceptance status — Pending explicit Phase 8 and individual Issue review.

Phase 9 would address controlled legacy funding overlap and historical correction cases, impact previews spanning downstream months, explicit confirmation, safe reversal and linked re-close preserving the original history. It requires separate owner authorization.

## Verification results

| Suite | Result | What it exercised |
|---|---:|---|
| Canonical server, `node server/test/run-tests.js` | 774/774 | Includes the new blocker, summary and precision tests and existing lifecycle and accounting tests. |
| Full frontend, synthetic loopback configuration | 876/876 in 64 files | Existing pages, Budget, Settings, Transactions, Savings, ingestion and browser recovery contracts. |
| Dedicated Phase 8 group, six test files | 11/11 | Six close decision tests, four-disposition upgrade, scoped observation, RTL browser navigation, copy provenance and final-income zero-transfer close. Includes 073 function execution in a read-only transaction as the service role, denied browser-role grants and a foreign scope probe. |
| Additional observation browser and persistence rehearsal | 1/1 | Displayed the ₪50 credit and evidence revision, tested revocation rollback, interleaved update before close and delayed revocation after zero-transfer close. Recorded later posting as historical. |
| Canonical LF combined PostgreSQL | 154/154 | Funded Budget, Savings surplus and ingestion baseline in the historical LF fixture with the required router dependency. This measures the fixture's contracts. |
| Mixed HTTP/Auth/PostgREST, recovery, current FX and Savings | 16/16 | Budget/Settings, carryover, configuration, lost funding response across browser restart, FX rollback and Savings release rehearsal. |
| Additional current income/dashboard PostgreSQL and browser integration | 4/4 | Exact receipt precision, moved receipts, worker recovery, and real desktop/mobile dashboard. |
| Final schema API and recovery regression | 7/7 | Budget/Settings over real HTTP/Auth/PostgREST; forecast browser review; carryover preservation; immutable approvals and signed revisions; moved receipts and closed history; durable reconciliation on fresh/upgraded schemas; lost-response browser restart recovery. |
| Fresh-schema HTTP and spending-plan upgrade checks | 2/2 | Fresh disposable schema and upgrade with retained finance and copy history. Also covered in the final close group. |
| Compatibility with Shopping 066 | Both orders passed | Final catalog digest `e108edf67acb83fee396927eeb072518`. SHA-256 of the tested 074 SQL `97f9b6ddb52b2acef80928116ec1401c46ab23295ef9f1332576b1294f8b55ac`. |

Counts above are per invocation and overlap. The final reviewed schema explicitly fences pre-close reviews even when no transfers occur. The observation test exercised both orderings of the update/close race in disposable PostgreSQL. A rejected delayed revocation left the canonical review history unchanged.

**Diagnostics retained.** An initial frontend run lacked its synthetic Supabase URL and anonymous key. Four suites could not initialize. The configured full frontend run passed. A preliminary disposable test shared a cached client across two separate clusters and returned 401; the fixtures now run in separate test processes. An early browser harness shadowed the Node process variable and a later UI assertion read the loading state. Corrected tests wait for the actual review controls. In the first grouped close run 10/11 passed. The upgrade readiness probe saw an empty client error code where the test expected a PostgREST missing-function code, before it submitted a financial write. The new bounded read-only readiness probe requires a real owner-scoped response on a fresh connection, reports transport failures and rejects unrelated HTTP errors. The original transport cause remains unknown. The corrected group passed 11/11.

Historical results remain on record. Phase 1 recorded 150/152, including the Windows CRLF patch anchor in applied migration 064 and an ingestion `persistence_unavailable` whose original cause remains undetermined. The LF procedure preserves migration 064. Phase 4 recorded 153/154; Phase 5 verified 154/154 after the synthetic reconciliation-summary fixture supplied the required owner configuration. The archived FX adapter mismatch, intermittent Shopping process failure, the earlier mixed FX/Savings 66/68 run and the Phase 7 12/16 followed by unchanged 16/16 remain documented. The Phase 7 injected-FX connection reset did not recur in the Phase 8 mixed run. Passing reruns do not establish those historical causes.

**Reproduction.** Use the isolated LF setup and local Docker prerequisites documented in the [Phase 2](BUDGET_PHASE_2_HANDOFF.md) and [Phase 7](BUDGET_PHASE_7_HANDOFF.md) handoffs. The browser tests start the normal app against the fixture's loopback Auth and PostgREST services. Set `TEMP`, `TMP`, browser module path and npm cache to the established ignored worktree test directories. Set `BUDGET_CLOSE_SCREENSHOTS=1` to refresh evidence. From the worktree, the dedicated invocation is:

```powershell
node --test --test-concurrency=1 server/test/budgetCloseReview.test.js server/test/budgetFinalClose.local.test.js server/test/budgetCloseObservation.local.test.js server/test/budgetClosePolicyBrowser.local.test.js server/test/budgetCloseEffects.local.test.js server/test/budgetDashboardCopy.local.test.js
```

## Changed-file inventory

The 151 working-tree paths comprise 41 modified tracked and 110 untracked files. All 133 paths from the Phase 7 handoff are still present. The index contains zero staged changes. The inventory includes previous phases, this handoff and all seven Phase 8 screenshots.

Phase 8 extended the existing Budget page, styles, close state, funding/receipt controls, Settings navigation and category policy focus. Backend edits touched the Budget controller, route, command identity dispatcher, Budget service, month-close/funding/dashboard services, income processing and reconciliation. The new close review module, proposed 074, full schema, 073 upgrade test, architecture catalog, decisions and Unreleased entry are part of the same local change. Generated logs and test environments are under the ignored workspace cache or explicitly disposable environments.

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
