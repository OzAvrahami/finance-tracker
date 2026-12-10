# Phase 5 · Monthly Budget forecasts

The normal local application supports historical suggestions, editable drafts, history and an approval-impact preview. **Funded publication is gated.** The approval and revision transaction was executed against disposable databases with injected receipt evidence. The running application has no activation flag, HTTP bypass or trusted receipt provider. Phase 6 requires separate owner authorization.

The worktree is `D:\code\finance-tracker-worktree\budget-income-funding`, branch `feat/budget-income-funding`, HEAD `e9e1881e44ad909b870e99bd182a942e362fdaca`. The 33 modified and 54 untracked paths observed on entry are retained. Phase 4 was accepted for local development subject to two verification items. Both items are addressed below.

## Owner walkthrough

1. In the normal local app against a synthetic database, select a Budget month and open **תחזית הכנסות**. Under **פרטי חישוב התחזית**, expand each historical month to inspect coverage, receipt amounts, category decisions, exclusions, reasons and unassigned income. December 2026 uses September through November. The screenshot fixture contains ₪27,000, ₪29,000 and ₪28,000, yielding ₪28,000.
2. Change an expected amount, add a one-time amount of ₪297, and supply its name and optional receipt dates. Choose a category or an existing source where applicable. Save with **שמירת טיוטה**. Reload or navigate back to the month. The saved expectation is ₪28,297. Open the original suggestion and compare it with the current calculation. An automatic refresh preserves saved edits. **רענון והשוואה** retains unsaved line edits while presenting updated server facts.
3. Try an incomplete historical month. The history remains visible and the suggestion has no reliable average. Enter manual expectations, document the basis and explicitly review the coverage limitation.
4. Open **אישור התחזית · סקירת השפעה**. Inspect actual receipts, manual funding, carryover, returned balances, legacy funding, allocations, outstanding obligations and the proposed delta. **היסטוריית תחזיות** lists dated reviews and the authenticated actor. The public funding confirmation remains disabled. The test-only funded approval, failure injection and recovery procedures are in the integration suites.

[Desktop calculation](evidence/budget-phase-5/forecast-calculation-desktop.png) · [Dark mobile impact preview](evidence/budget-phase-5/forecast-impact-mobile.png)

## Historical calculation and evidence

| Requirement | Implemented behavior |
| --- | --- |
| Three completed periods | JavaScript chooses exactly the three adjacent prior calendar months, including across January. It checks completion using the Jerusalem financial calendar. An unfinished month stays visible and prevents a reliable automatic mean. |
| Full posted population | One snapshot reads all posted income IDs in each period and the target month. It includes the corresponding individual receipt decisions. The scalar PostgREST result avoids a row-page limit. A standalone probe saw all 1,200 distinct receipts. The end-to-end forecast counted all 1,100 eligible receipts in one historical month. |
| Eligibility and classification | The calculation reuses Phase 4 decisions for financial classification, exact assigned category and transaction exclusion. Pending observations never enter the posted population. Voided rows, signed expense refunds, principal withdrawals and loan-linked movements have no forecast contribution. Historical opt-out remains separate from the current-month receipt population. The existing transaction reporting date and ILS accounting amount are authoritative. No additional FX conversion runs. |
| Coverage and transparency | Verified complete, owner-attested complete, genuine zero, incomplete, unknown and unfinished periods remain distinguishable. A genuine zero contributes one zero month to the denominator. A covered month containing an excluded ₪40,000 salary shows actual observed income and zero eligible income from that salary. Missing or unresolved facts require a manual review. |
| Attribution | One transaction ID contributes at most once. Only a valid evidenced association contributes to an identified source. Other eligible income remains in the assigned category's unassigned group. Source categories and names can change over time. Source IDs survive. Inactive, expired or configured one-time sources retain their historical averages. Initial draft lines omit their automatic recurrence. |
| Rounding | Decimal ratios from the established pricing utilities retain sub-agora inputs during aggregation. The overall mean is rounded once by the existing half-away-from-zero rule. Floor each category/source leaf's share and distribute residual agorot by descending fractional remainder, then ascending stable key. Leaf, category, source and overall displayed averages reconcile exactly. |
| Precision and immutable context | The snapshot records exact monthly totals, counts, individual amounts, dates, classifications and source decisions, category opt-ins and revision references, coverage evidence, source metadata and the original automatic suggestion. The backend validates owner-entered amounts and dates. A positive expected line cannot use the Savings principal-withdrawal role. |

A genuine financial transaction can remain unassigned to a payer. One-time expectations exist only in the designated month's review history. The application does not generate future transactions or infer genuine income from an arbitrary account-transfer description. Legacy records lacking trustworthy real-world classification continue to require owner review.

## Drafts, approvals and persistence

| Owner | Responsibilities |
| --- | --- |
| `budgetForecastCalculation` and `budgetIncomeConfiguration` | Historical date selection, posted-income classification, exclusions, source attribution, exact averages and residuals. |
| `budgetForecast` | Review composition, saved draft comparison, expected-line validation, baseline overlap, protected revisions and receipt-evidence checks. A settings or cash change never rewrites a saved review. |
| `budgetFunding` and `budgetCommandIdentity` | Compute a delta against the previous target of the monthly forecast component. Preserve independent entries and protected allocations. Reuse actor-bound intents, fingerprints, atomic obligation settlement and recovery. |
| `BudgetForecast` | Render server calculations, gather editable source lines and explicit review, and present history and impact in the selected month. |
| PostgreSQL | Persist immutable revisions, enforce ACLs, RLS, row uniqueness and foreign keys, read one authoritative snapshot, serialize writers and commit the approved snapshot, funding effects and original command receipt together. |

The owner-scoped API uses GET `/api/budgets/forecasts/:month`, GET `/history`, PUT `/draft`, POST `/preview` and registered POST `/approve` under the month route. History uses an exclusive revision cursor with up to ten snapshots per page. A stale review returns HTTP 409. Draft saves append a revision and create no financial effect. Reopening a draft exposes its frozen suggestion alongside the newly computed suggestion. The owner can change source lines, dates, temporary items and one-time expectations.

Proposed migration **071** adds `budget_forecast_reviews`, its primary key on scope/month/revision, and a unique optional reference to the existing monetary receipt. Authenticated users, anonymous users and the service role lack direct insert, update and delete privileges. Restricted fact, history and draft functions serve Express. The private append primitive checks expected state inside the transaction. The existing registered command dispatcher delegates the funding write to `persist_budget_funding_change`. The draft stores its lines, review and origin. Each approval adds a new evidence snapshot with current receipts, reviewed dispositions, remaining expectations, actor, timestamp, total and funding effect. The original approval remains addressable after later revisions.

The absolute source target is recomputed against the prior forecast component. A discretionary decrease beyond supported free capacity is blocked. A positive target change can settle an existing funding obligation. For an ₪80 outstanding obligation, a ₪50 source increase gives ₪30 outstanding and ₪0 spendable. A positive legacy baseline blocks publication pending reviewed replacement. Manual entries require explicit review of their independence. Paired carryover and returned funding retain their own operation references. Nothing is automatically debited from another month or a financial account.

## Verification gates and operational limits

**Phase 4 follow-up.** The full three-suite canonical LF run passed 154/154 with zero skips or cancellations. The earlier 153/154 run remains recorded. The router and test sources matched their working-tree counterparts after LF normalization. Migration 064 matched its historical Git blob exactly. The prior reconciliation-summary 503 was reproduced as `owner_configuration_invalid`. Supplying the already authenticated synthetic user's ID to the disposable reconciliation owner configuration changed the same request to 200. The real Transactions browser now asserts the denied and allowed cases. No production configuration was inspected.

**Funding activation.** Phase 5 accepts a trusted receipt review only in the disposable integration boundary. It verifies the entire current-month receipt population and the reviewed fingerprint. Every observed receipt needs one decision, a precise amount and evidence. Matched amounts plus separately reviewed remaining expectations must conserve each approved source line. A receipt counted twice, missing evidence, incomplete population or different effective target blocks execution. Phase 5 never guesses whether a receipt completes a source. The normal UI and backend deny funded execution without the trusted dependency.

Phase 6 must implement evidence-based matching and receipt completion, unresolved and unexpected-income review, durable invalidation on all relevant transaction and association mutations, old/new reporting-month capture, recovery after unknown commits, and concurrency fences for late and corrected receipts. It must support changed effective source amounts and validate their new financial impact. Test reconciliation after approval, replay, manual advances, settlement, shortfalls and finalization before requesting activation. Production owner assignment, external writers, actual migration history, transaction volume, latency and permissions still need separate authorized verification. The current synthetic approval locks transaction, category and Savings-entry tables while checking the receipt population. Live activation needs a verified concurrency and throughput review with the Phase 6 versioning design.

**Migration and recovery.** Apply 071 after 070 in a disposable rehearsal. The fresh schema contains the same migration text. Preserve 066 and 067–070. Refresh PostgREST's schema cache before enabling the new compatible backend and client. An injected DDL failure left the review relation absent. An injected failure on receipt commit rolled back both the approved snapshot and funding. After reviews have been saved, application rollback should disable forecast routes and retain history. A funded deployment would additionally require the sanctioned recovery or forward-repair procedure. Dropping the table or reversing individual ledger rows would discard evidence. Shopping 066 before and after Budget 067–071 produced identical schema digests, `a6042cba9e9f5ecc61edabe025960608`. SHA-256 for 071 was `311a56dfdbbb87dc08d91b6c50bb3365d23013e70346271a8d6805bd6457586e`.

**Historical limitations.** Phase 1 remains 150/152. Migration 064's Windows CRLF anchor, the original unexplained ingestion unknown-commit failure, the archived FX adapter mismatch, the intermittent Shopping child process and Phase 3's initial 66/68 mixed FX/Savings run retain their documented status. Current passes do not diagnose those historical failures. Octocode local search rejected its query shape. The code, migration and caller evidence used here came from direct repository reads and executable disposable tests.

## Financial examples and regression results

| Synthetic scenario | Verified result |
| --- | --- |
| Target month already contains ₪5. Draft expects ₪11 on that line and ₪9 once. | The disposable adapter supplied the reviewed ₪5 partial receipt, ₪6 remaining on its line and ₪9 on the other line. The registered approval posted exactly ₪20. Omitting the receipt or leaving all ₪20 still expected was rejected. The existing receipt stayed in the transaction ledger. |
| Revise ₪20 forecast to ₪17, with an independent ₪7 already posted. | The canonical entries are +₪7, +₪20 and −₪3. Posted total is ₪24. Original approved snapshot remains ₪20. Two concurrent distinct approvals of the revision yielded one successful posting. Identical retries recovered one stored result. |
| New cash after preview | A receipt inserted after preparing the SQL arguments invalidated execution with PT409. The two existing approved revisions and ₪24 posted total were preserved. |
| Rollback and lost response | An injected failure on the receipt update left zero approved snapshots and zero forecast entries. The original registered intent then succeeded. Receipt lookup recovered the exact committed result. Conflicting payload reuse and unauthorized recovery failed. |
| Independent funding and carryover | Executed a real previous-month close, carried ₪30 into an earmarked allocation and added an independent ₪7. After synthetic forecast approval for ₪20, posted funding was ₪57 and allocations remained ₪30. Before-and-after values for both transfer legs, related operation items, movements and budgets matched. No transaction was created. |
| Baseline overlap and shortfall | Positive legacy funding blocks an unreviewed overlay. Signed reversals were included in the impact preview. A zero legacy entry contributed no overlap. A requested discretionary decrease of ₪25 with ₪15 free required ₪10 of release or restored support. The established source-settlement policy also preserved a negative signed target in the obligation example above. |
| Draft and report preservation | Draft saves, reload, controlled comparison and one-time entries created no funding. Historical data changed a live suggestion from ₪11 to ₪12 while the saved origin and edited lines survived. Hashes of transaction, payment-source, Savings-account and Loan records matched before and after the approved financial scenarios. |

| Verification | Result |
| --- | --- |
| Canonical backend | 750/750 passed, including seven focused forecasting domain cases. |
| Full frontend | 876/876 passed across 64 files. |
| Full canonical LF Budget/Savings/ingestion baseline | 154/154 passed in the single combined run. Original 153/154 retained. |
| Disposable Budget domain | 29/29 passed. |
| Explicit Savings integration | 22/22 passed. |
| Current FX integration | 9/9 passed. |
| Financial HTTP/Auth/PostgREST | Forecast approval and revisions passed on fresh and upgraded schemas. The final forecast/real-carryover pair passed 2/2. Registered Budget HTTP and upgraded forecast integration also passed 2/2. The owner-configured Phase 4 browser and its 503/200 control passed 1/1. |
| Browser and recovery | Normal desktop and mobile forecast walkthrough and the upgrade integration passed 2/2. Existing monetary browser-restart recovery and funding management passed 2/2. |
| Schema coordination | Migration 071 DDL rollback passed. Both 066 ordering rehearsals matched. `server/full_schema.sql` has the proposed 071 migration as its suffix. |

The suites overlap and their counts are reported separately. Tests used synthetic data, scoped worktree caches and disposable databases.

## GitHub coordination

[#110 forecast evidence](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7515863498), [#94 funding compatibility](https://github.com/OzAvrahami/finance-tracker/issues/94#issuecomment-7515864797) and [#103 month-close preservation](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7515865933) remain open and In Progress. The [Budget-domain update on #99](https://github.com/OzAvrahami/finance-tracker/issues/99#issuecomment-7515867028) leaves the broader Issue open at Verify, P1 — High. Published text and Project status were read back after posting.

## Release / Version gate

| Field | Status |
| --- | --- |
| Release impact | Yes. Owners can inspect historical income, manage a monthly draft and preview its funding impact. |
| SemVer impact | Major for the coordinated delivery because the existing monetary API requires authenticated intent registration. The Phase 5 endpoints are additive. |
| Candidate release | Unassigned. Owner selection is pending. |
| Grouping / included release candidate | Coordinated scope covers #110, #94, #103 and the Budget portion of #99. Release membership remains pending. |
| CHANGELOG status | Updated under Unreleased. |
| Version-bump status | Deferred to owner-coordinated release preparation. |
| Publication status | Outside the authorized scope. |
| Owner verification / acceptance status | Phase 4 locally accepted and both requested follow-up checks completed. Phase 5 and individual Issue acceptance are pending. |

Phase 5 ends at owner review. The primary checkout was verified clean. There was no production access, ownership assignment, staging, commit, push, merge, deployment, version change, publication or Issue closure.

## Complete changed-file inventory

All 87 entry paths remain present. The full coordinated worktree now contains 99 changed paths. Files in this list include accepted work from previous phases. Nothing is staged.

### Modified tracked files (33)

```text
CHANGELOG.md
client/src/components/Layout.jsx
client/src/pages/AnnualSummary/AnnualSummary.test.jsx
client/src/pages/Budget/Budget.css
client/src/pages/Budget/Budget.jsx
client/src/pages/Budget/Budget.test.jsx
client/src/pages/Budget/BudgetAllocation.test.jsx
client/src/pages/Budget/BudgetFundingActions.jsx
client/src/pages/Budget/BudgetSavingsTransfers.jsx
client/src/pages/Budget/BudgetStates.jsx
client/src/pages/Savings/SavingsAccountDialog.jsx
client/src/pages/Settings/CategoriesTab.jsx
client/src/pages/Settings/Settings.css
client/src/pages/Transactions/Transactions.jsx
client/src/pages/Transactions/TransactionsList.jsx
client/src/services/api.js
client/src/services/api.test.js
docs/architecture/DECISIONS.md
server/controllers/budgetController.js
server/controllers/savingsController.js
server/controllers/settingsController.js
server/full_schema.sql
server/routes/budgetRoutes.js
server/routes/savingsRoutes.js
server/services/budgetService.js
server/test/budgetController.test.js
server/test/fundedBudgetFoundation.test.js
server/test/fundedBudgetPostgres.local.test.js
server/test/helpers/refundEnvironment.js
server/test/ingestionCorePostgres.local.test.js
server/test/savingsReleasePostgres.local.test.js
server/test/savingsSurplus.test.js
server/test/settingsRecurringBudget.test.js
```

### Untracked files (66)

```text
client/src/components/BudgetCommandRecovery.jsx
client/src/components/BudgetCommandRecovery.test.jsx
client/src/components/IncomeConfigurationDialog.jsx
client/src/components/IncomeConfigurationDialog.test.jsx
client/src/components/IncomeReceiptSettings.jsx
client/src/pages/Budget/BudgetForecast.jsx
client/src/pages/Budget/BudgetFundingManagement.jsx
client/src/services/budgetCommandRecovery.js
client/src/services/budgetCommandRecovery.test.js
docs/architecture/BUDGET_PHASE_1_CATALOG.json
docs/architecture/BUDGET_PHASE_1_HANDOFF.md
docs/architecture/BUDGET_PHASE_2_HANDOFF.md
docs/architecture/BUDGET_PHASE_3_HANDOFF.md
docs/architecture/BUDGET_PHASE_4_HANDOFF.md
docs/architecture/BUDGET_PHASE_5_HANDOFF.md
docs/architecture/evidence/budget-phase-3/funding-history-mobile.png
docs/architecture/evidence/budget-phase-3/funding-preview-desktop.png
docs/architecture/evidence/budget-phase-4/attested-month-desktop.png
docs/architecture/evidence/budget-phase-4/excluded-income-mobile.png
docs/architecture/evidence/budget-phase-4/income-source-desktop.png
docs/architecture/evidence/budget-phase-5/forecast-calculation-desktop.png
docs/architecture/evidence/budget-phase-5/forecast-impact-mobile.png
server/controllers/budgetForecastController.js
server/controllers/budgetIncomeController.js
server/middleware/budgetCommand.js
server/migrations/067_budget_domain_foundations.sql
server/migrations/068_budget_command_identity.sql
server/migrations/069_budget_funding_management.sql
server/migrations/070_budget_income_configuration.sql
server/migrations/071_budget_forecast_reviews.sql
server/services/budgetActualSpending.js
server/services/budgetCategoryComposition.js
server/services/budgetCategoryLifecycle.js
server/services/budgetCategorySettings.js
server/services/budgetCloseReversal.js
server/services/budgetCommandIdentity.js
server/services/budgetExpenseResolution.js
server/services/budgetFingerprint.js
server/services/budgetForecast.js
server/services/budgetForecastCalculation.js
server/services/budgetFunding.js
server/services/budgetIncomeConfiguration.js
server/services/budgetLegacyRecovery.js
server/services/budgetMonthClose.js
server/services/budgetMonthCopy.js
server/services/budgetMonthState.js
server/services/budgetReallocation.js
server/services/budgetRecurringChanges.js
server/services/budgetRecurringInitialization.js
server/services/budgetReportingService.js
server/services/budgetReserveRetirement.js
server/services/budgetResolutionReversal.js
server/services/budgetReversal.js
server/services/budgetSavingsTransfer.js
server/test/budgetCategorySettingsPostgres.local.test.js
server/test/budgetDomainHttp.local.test.js
server/test/budgetForecast.test.js
server/test/budgetForecastBrowser.local.test.js
server/test/budgetForecastCarryover.local.test.js
server/test/budgetForecastHttp.local.test.js
server/test/budgetFunding.test.js
server/test/budgetFundingManagementBrowser.local.test.js
server/test/budgetIncomeConfiguration.test.js
server/test/budgetIncomeConfigurationBrowser.local.test.js
server/test/budgetIncomeConfigurationHttp.local.test.js
server/test/budgetRecoveryBrowser.local.test.js
```
