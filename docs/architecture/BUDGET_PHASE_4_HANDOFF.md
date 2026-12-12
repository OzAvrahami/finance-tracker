# Phase 4 · Income settings, sources and historical coverage

Phase 3 has owner acceptance for local development. Phase 4 is submitted for local review in `D:\code\finance-tracker-worktree\budget-income-funding` on `feat/budget-income-funding`, based on `e9e1881e44ad909b870e99bd182a942e362fdaca`. All 70 paths present at phase entry were retained. Local verification used synthetic data. The existing application version and release candidate are unchanged.

## Owner walkthrough

1. In **הגדרות → קטגוריות**, choose **הגדרות תחזית** beside an income category. Initially the category has no decision. Check **כלול בחישוב תחזית ההכנסות**, enter a reason and save. Explicit exclusion is available by clearing the checkbox and saving.
2. Open **מקורות הכנסה וכיסוי היסטורי** from the same tab, or **הגדרות מקורות הכנסה** from the selected Budget month. Create two sources in the same salary category. Set optional start/end dates, one or more expected receipt dates, a payment pattern and identification evidence. Leaving payment frequency unset is supported. The optional stable payer identifier has an issuing authority and a reference. Record who or what substantiates it. Sources retain separate UUIDs even when payer evidence overlaps. Renaming or deactivating a source appends a revision.
3. In **תנועות**, open **תחזית** beside a posted income receipt. Choose **החרג מתחזית ההכנסות**, supply the reason and confirm. Reload the list to see the exclusion badge. Reopen it to restore eligibility. The separate **שיוך למקור הכנסה** action can confirm, correct or remove one source link using explicit evidence. The history control shows the recorded reasons and revisions.
4. In **כיסוי היסטורי**, select a completed month. Record missing or incomplete coverage, or explicitly confirm that all household accounts and sources have been reviewed and describe the evidence. Check a confirmed month without income, and another with the exceptional ₪40,000 salary. Exclusion from historical forecasting leaves the latter month’s actual reported income intact.

[Desktop source settings](evidence/budget-phase-4/income-source-desktop.png) · [Mobile receipt exclusion in dark theme](evidence/budget-phase-4/excluded-income-mobile.png) · [Attested complete month](evidence/budget-phase-4/attested-month-desktop.png)

## Decisions and ownership

| Subject | Backend decision and persistence |
| --- | --- |
| Financial categories | Financial categories are flat in the current schema. The configuration addresses the exact assigned category ID. Missing configuration defaults to excluded. No category name, ancestor, Shopping category or source label supplies eligibility. One posted receipt remains one receipt regardless of the number of configured sources. |
| Receipt eligibility | `budgetIncomeConfiguration` reads posted transaction facts, financial category and active Savings provenance. It uses the financial transaction date. Pending provider observations, voided receipts, expenses, refunds, recognized Savings principal and loan-linked movements cannot supply historical income. A posted interest payout may qualify. Missing or ambiguous classification remains unresolved. Category opt-in and individual exclusion are separate inputs. |
| Exclusion and restoration | An immutable scoped receipt revision stores the transaction ID, its original creation identity, exclusion state, evidence, actor, timestamp and reason. Restoration appends a successor. Hard deletion of the cash record does not cascade through settings history. A reused transaction ID with a different creation identity does not inherit the old exclusion. |
| Source identity | A UUID identifies a source. Configuration includes exact category ID, display name, active status, optional effective dates, optional expected receipt dates, schedule, optional payment pattern, optional issuer-qualified payer reference and evidence. Explicit association stores the exact source revision and a fingerprint of the reviewed cash facts. Correcting the payer description, external reference, payment source, date, category or amount can require renewed review. Historic source revisions and prior links stay readable. An inactive source can still be identified manually for a historical receipt within its configured dates. This does not reactivate it. |
| Coverage | Unknown, incomplete, owner-attested complete and verified complete are distinct. The authenticated owner can attest only a completed reporting month in the household scope. A trusted future adapter must provide independent whole-scope evidence for the exact month and scope. There is no current importer that proves that coverage. A browser cannot mark its own evidence verified. A genuine zero is displayed only with complete coverage and no positive or unresolved income candidates. Excluded salary still counts as actual observed income. |
| Scope and authority | Express uses the existing authenticated Budget actor and ownership scope. JavaScript owns eligibility, source selection, dates, input validation, coverage decisions and conflict handling. React displays those results. Settings writes never invoke a Budget monetary command, transaction writer or account-balance update. No forecast calculation, approval, automatic matching, funding inclusion or actual-income reconciliation runs in this phase. |

The matching foundation preserves uncertainty. A shared description or payment source, equal amount, receipt date or matching category never chooses a source. Phase 5 must apply its own selected historical period and coverage checks. No receipt completion or current-month funding decision can be inferred from this configuration. Historical classification depends on the provenance present in the financial records. An unrecorded real-world transfer cannot be identified automatically from a bank label.

## API, migration and rollback

Authenticated GET and PUT `/api/budgets/income-configuration` use the existing Budget authority. GET accepts a bounded list of posted transaction IDs and an optional reporting month. PUT binds the reviewed fingerprint to the subject, mode, explicitly supplied reason and new value. A stale view yields HTTP 409 and requires another review. Reading with `history` and `subject` returns at most 25 immutable revisions, newest first. Use the last revision as the exclusive `before` cursor. The service exposes no public upload of verified coverage.

Proposed migration 070 creates `budget_income_revisions` with a primary key on scope and revision and a subject-history index. Old financial rows receive no defaults or backfill. The three role-restricted PostgreSQL functions read facts, read history and append a validated configuration revision. The append checks authority, serializes concurrent editors within the scope, locks the selected cash and category rows, verifies the expected facts and persists one revision atomically. Nonmonetary evidence can outlive a deleted transaction. It is outside the financial and Budget ledgers. RLS and revoked direct table privileges protect the evidence.

070 can follow 069. Coordinate 066 with the Shopping owner and preserve both worktrees’ changes to shared files. Rehearse against a disposable copy, confirm the expected privileges and reload the PostgREST schema cache before enabling the backend and matching client. A failed migration rolls back its DDL. After settings have been used, disable the new routes/UI before application rollback, retain revision history, and use a reviewed forward repair. Removing the table would discard owner decisions. Production migration history, actual privileges, external writers and legacy owner assignment still require separate authorization.

## Known limitations and next phase

The historical Phase 1 PostgreSQL result remains 150/152. The Windows CRLF patch-anchor behavior in migration 064 requires the canonical LF rehearsal procedure. The original ingestion `persistence_unavailable` cause remains unknown. The archived FX adapter identity differs from current HEAD. The Shopping receipt child process has exited intermittently. Phase 3's mixed FX/Savings run initially passed 66/68 and the affected Savings suites subsequently passed. Later passing runs do not establish root causes. The disposable browser logged HTTP 503 on the separate reconciliation summary while the income configuration flows succeeded. Octocode rejected the local search/read argument shapes in this session. The code and callers were verified directly against the worktree.

Proposed Phase 5 covers exactly the three preceding completed reporting months, transparent eligible and excluded history, unresolved-source subtotals, exact monetary arithmetic, owner review and approval, and preservation of approved snapshots. It requires explicit owner authorization. Phase 6 retains actual-income matching and funding reconciliation.

## Release / Version gate

| Field | State |
| --- | --- |
| Release impact | Yes. Owner-facing income settings, receipt exclusions and auditable source and coverage management. |
| SemVer impact | Major for the coordinated delivery because the accepted monetary API requires authenticated intent registration. Phase 4 adds nonmonetary configuration endpoints. |
| Candidate release | Pending owner selection under #110. |
| Grouping | #110, #94, #103 and the Budget domain of #99. Candidate membership is pending. |
| CHANGELOG | Updated under Unreleased. |
| Version bump | Deferred to owner-coordinated release preparation. |
| Publication | Outside the authorized scope. |
| Owner verification and acceptance | Phase 3 accepted for local development. Phase 4 and each coordinated Issue await individual owner review. |

## Complete worktree inventory

The following 87 paths are relative to the approved worktree. All 70 entry paths are included. No changes are staged. The concurrent Shopping worktree also has outstanding changes in `CHANGELOG.md`, `client/src/services/api.js`. Coordinate these files before integration.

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

### Untracked files (54)

```text
client/src/components/BudgetCommandRecovery.jsx
client/src/components/BudgetCommandRecovery.test.jsx
client/src/components/IncomeConfigurationDialog.jsx
client/src/components/IncomeConfigurationDialog.test.jsx
client/src/components/IncomeReceiptSettings.jsx
client/src/pages/Budget/BudgetFundingManagement.jsx
client/src/services/budgetCommandRecovery.js
client/src/services/budgetCommandRecovery.test.js
docs/architecture/BUDGET_PHASE_1_CATALOG.json
docs/architecture/BUDGET_PHASE_1_HANDOFF.md
docs/architecture/BUDGET_PHASE_2_HANDOFF.md
docs/architecture/BUDGET_PHASE_3_HANDOFF.md
docs/architecture/BUDGET_PHASE_4_HANDOFF.md
docs/architecture/evidence/budget-phase-3/funding-history-mobile.png
docs/architecture/evidence/budget-phase-3/funding-preview-desktop.png
docs/architecture/evidence/budget-phase-4/attested-month-desktop.png
docs/architecture/evidence/budget-phase-4/excluded-income-mobile.png
docs/architecture/evidence/budget-phase-4/income-source-desktop.png
server/controllers/budgetIncomeController.js
server/middleware/budgetCommand.js
server/migrations/067_budget_domain_foundations.sql
server/migrations/068_budget_command_identity.sql
server/migrations/069_budget_funding_management.sql
server/migrations/070_budget_income_configuration.sql
server/services/budgetActualSpending.js
server/services/budgetCategoryComposition.js
server/services/budgetCategoryLifecycle.js
server/services/budgetCategorySettings.js
server/services/budgetCloseReversal.js
server/services/budgetCommandIdentity.js
server/services/budgetExpenseResolution.js
server/services/budgetFingerprint.js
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
server/test/budgetFunding.test.js
server/test/budgetFundingManagementBrowser.local.test.js
server/test/budgetIncomeConfiguration.test.js
server/test/budgetIncomeConfigurationBrowser.local.test.js
server/test/budgetIncomeConfigurationHttp.local.test.js
server/test/budgetRecoveryBrowser.local.test.js
```

## Phase 4 verification evidence

All figures below are separate runs. Several suites cover the same scenario. The browser drove the local React and Express application with disposable authentication and database services.

| Verification | Observed result |
| --- | --- |
| Canonical backend | 743/743 on the delivery tree. One earlier run reported 734/735 when the Shopping receipt test process exited before enumerating its cases. Its intermittent exit remains unexplained. |
| Full frontend | 876/876 across 64 files, including two new focused configuration tests. The initial harness lacked synthetic Vite settings. A subsequent run surfaced two test selectors that omitted the required-field marker. Restoring the synthetic environment and selecting by the accessible label resolved these setup and selector failures. |
| Income decision service | 3/3. Cases include two sources in one category, an unassigned payer, explicit category selection, transaction-level precedence, verified and attested coverage, optional patterns and distinct in-period receipt dates. |
| Normal app in Chromium and authenticated upgrade test | 2/2. Desktop at 1320 × 900 and dark mobile at 390 × 844. Exercised focus restoration, a persisted exclusion after reload, and attested zero. The API compared transactions, payment sources, categories, Budget funding and operations, Savings accounts and entries, Loans and payments. The exceptional ₪40,000 remained in the actual income total. |
| Budget domain and registered monetary HTTP regressions | 29/29 disposable domain cases and 3/3 real HTTP/browser cases, including receipt recovery after a lost response. |
| Savings and FX | 22/22 explicit disposable Savings cases and 9/9 current FX integration cases. |
| Historical funded Budget, Savings and ingestion group | 153/154 in the combined run. The worktree-local LF fixture lacked the reconciliation router imported by an ingestion HTTP case. After supplying the application dependencies in the fixture, all 29 ingestion cases passed, including the failed case. The 154-case group was not rerun as a unit. |
| Schema, rollback and access control | Fresh bootstrap and 069→070 upgrade exercised. An injected DDL failure left the new relation absent. An injected settings-write failure left the revision count and financial snapshot unchanged. Two competing changes from one review received one save and one HTTP 409. A second actor could neither write nor read protected history. Anonymous and authenticated clients and the service role lacked direct table insert privileges. |
| Shopping schema compatibility | Both 066-before-Budget and 066-after-Budget orders produced catalog digest `4cb31403c4eafe73388f9c0d305910ac`. An intermediate guard rejected an outdated frozen copy of 070. The final comparison used identical input migrations on both sides. SHA-256 for 070 was `c200fef991cd38abe64a690d746e8bcd5e59a559714c81f628ec6be0782c30df`. |

An early concurrent-edit test found that PostgREST retried the proposed settings compare-and-append conflict when it used serialization error 40001. The disposable run was stopped. The final primitive uses PT409 for this application conflict. A direct PostgREST regression now verifies a bounded 409 response and exactly one saved revision. This finding applies to the new settings primitive. It provides no diagnosis for the original ingestion failure.

The owner walkthrough screenshots use synthetic data. The separate 503 recorded on the reconciliation-summary route did not prevent income configuration or its persistence. A complete trusted historical import remains a future integration. Production was not inspected.

## GitHub coordination

Verified the published text and Project status after recording each update. [Feature configuration evidence on #110](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7511430535), [funding preservation on #94](https://github.com/OzAvrahami/finance-tracker/issues/94#issuecomment-7511431637) and [month-close boundaries on #103](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7511432630) remain open and In Progress. The Budget ownership update on broader [Issue #99](https://github.com/OzAvrahami/finance-tracker/issues/99#issuecomment-7511433741) leaves it open at Verify, P1 — High.

Implementation, test artifacts and screenshots were confined to the feature worktree and disposable environments. The owner retains the commit and release gates. There was no staging, commit, push, merge, production inspection, production migration, deployment, version bump or release.

## Follow-up on the reconciliation summary

During Phase 5 preflight, the original disposable application fixture returned HTTP 503 with `owner_configuration_invalid` for `GET /api/reconciliation/summary?ids=7991`. The fixture had authenticated a synthetic user and had omitted the independent reconciliation owner configuration. Supplying that same user's ID in `FLOWLINK_OWNER_USER_IDS` in the disposable process yielded HTTP 200 for the identical request. The normal Transactions screen subsequently obtained HTTP 200 for the populated selection before and after reload. The Phase 4 browser test now asserts both outcomes and restores the test process environment. No application authorization or database policy was changed. This finding is independent of the historical ingestion unknown-commit failure.

The full corrected LF rehearsal passed **154/154**, with zero skipped, cancelled or failed cases (582.2 seconds). All three test files and the required reconciliation router matched the worktree after LF normalization. The migration 064 fixture matched the historical Git blob byte for byte. The original combined 153/154 result remains part of the record.
