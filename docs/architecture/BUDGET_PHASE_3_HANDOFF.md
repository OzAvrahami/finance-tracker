# Coordinated Budget funding management · Phase 3

## Delivery and owner review

The feature worktree is `D:\code\finance-tracker-worktree\budget-income-funding`, on `feat/budget-income-funding` at `e9e1881e44ad909b870e99bd182a942e362fdaca`. All 59 paths from the accepted Phase 2 checkout were present when Phase 3 began. The owner accepted Phase 2 local development and approved retaining a negative economic target with a nonnegative posted ledger. Phase 3 owner review is pending.

On the local application backed by disposable data, open **תקציב**, select the month and open **ניהול מסגרת התקציב**. The starting total in the screenshots is ₪35,000, with ₪28,000 allocated. Choose **קביעת מסגרת תקציב כוללת**, enter 30000 and a reason, then choose **הצגת סקירה**. Confirming posts −₪5,000 and leaves ₪2,000 free. Reload and inspect the original operation, correction reason, signed entry and before/after amounts. Try deducting ₪2,001.25. The preview identifies the additional ₪1.25 to release. Existing spent allocations retain their release guards. **סקירת ביטול פעולה** opens an explicit compensating-operation preview for supported independent entries.

| Desktop correction in light theme | Mobile history in dark theme |
| --- | --- |
| [Open desktop screenshot](evidence/budget-phase-3/funding-preview-desktop.png) | [Open mobile screenshot](evidence/budget-phase-3/funding-history-mobile.png) |

Keyboard review includes entering the dialog, a separately labelled amount and reason, confirming the preview, Escape and return of focus. The client retains an ambiguous operation’s registered identity through the existing per-actor recovery control. A refreshed session can recover the authoritative frozen receipt. The Budget screen keeps the existing month navigation, category actions and **הוספת כסף זמין**.

## Financial ownership

| Responsibility | Authoritative owner and verification boundary |
| --- | --- |
| Funding composition | `budgetFunding` totals signed canonical entries with BigInt agorot and reconciles independent posted and allocation totals. All allocated category rows count, including inactive retained amounts. Entry facts include effective month/date, recorded time, signed amount, source label and kind, reason, operation, correction, reversal and transfer references. Opening imports keep unknown real-world provenance. |
| Manual addition, deduction and desired total | `budgetFunding` preserves the existing positive addition and validates exact decimal strings. A deduction is an independently authorized positive amount to subtract. A desired total yields a server-calculated signed adjustment. Whitespace-only reasons, invalid precision and no-ops cannot execute. The full confirmed facts and the command digest guard confirmation. During a gap the preview shows both the independent funding required and its settlement. |
| Economic target and obligation | `budgetFunding` computes the exact signed target and the posted amount required to preserve allocations. For signed target E and allocation A, the reconciled posted amount is max(E,A), supported funding for allocation is max(E,0), outstanding is posted minus E, and spendable is max(E−A,0). Discretionary commands cannot create an obligation. Absolute internal source contributions carry a stable source reference and revision. Changed content at a reused revision and older revisions fail closed. Only disposable tests submit those internal inputs in Phase 3. |
| Existing monetary commands | The existing identity gateway checks the actor, scope, writer, fingerprint and original receipt. If the DB signals PBF01 it has discovered pending funding before invoking the financial writer. JavaScript reads the pending facts and supplies per-month expected effects and settlements under the same registered key. Other errors, timeouts and missing receipts never authorize a replacement command. Allocation release, posted funding and settlement become visible in a single commit. |
| Reversals, transfers and close | `budgetReversal` validates the original operation, amount, closed-month restrictions on new adjustments and spendable capacity. A generic funding adjustment leaves the other side of a transfer intact. `budgetMonthClose` blocks an outstanding source obligation even with no allocations, and protects the full earmarked carry when the destination has an obligation. Eligible returned money first settles the destination gap. `budgetReallocation` displays release capacity after settlement. The later zero-transfer finalizer must call the same source obligation guard. |
| PostgreSQL | 069 preserves the canonical operations, signed entries and owned receipts. Append-only adjustment evidence records the economic delta, signed target and outstanding change against its originating operation. Facts RPCs expose exact strings to the backend. Private persistence checks locked facts, appends the specified effects, verifies accounting constraints and commits the receipt. Same-month effects use root/child links. Cross-month settlement can link to the originating operation through evidence without weakening recurring or transfer tree restrictions. |
| UI and API | React displays server values. Private GET `/api/budgets/funded/funding?month=YYYY-MM` reads the breakdown. Authenticated POST `/api/budgets/funded/funding/preview` previews a deduction, desired total or supported entry reversal. POST `/api/budgets/funded/funding/adjust` accepts only `deduct` and `set_total`. Use the existing authenticated register/execute protocol, including the returned preview fingerprint and reason. Add and reversal retain their existing endpoint and receipt retrieval. |

## Acceptance evidence

| Scenario | Expected outcome and executable evidence |
| --- | --- |
| Legacy, manual, positive/negative postings, corrections and reversals | The 069 PostgreSQL tests reconcile source entries with the month view on fresh and upgraded schemas. A linked compensating entry preserves both original identifiers. The paired return test checks both months' funding references before and after an aggregate correction. |
| Valid addition, deduction, desired increase/decrease and zero | Exact-money tests cover signed arithmetic, positive deduction, zero target with and without allocations, no-op, invalid numbers and sub-agora inputs. Registered DB commands and the browser exercise persistence. A ₪20 target starting from zero posted and an ₪80 obligation requires ₪100 independent funding and ₪80 settlement. |
| Spent and inactive retained funding | The disposable retained-allocation case removes the category after ₪39,672 of actual spending. A ₪38,000 target against ₪40,172 posted identifies a ₪1,672 required release. The blocked command preserves both allocations and the transaction. The legitimate ₪500 deduction consumes only free funding. |
| Source loss greater than all posted funding | ₪100 support and a valid ₪80 deduction leave ₪20 posted. Losing ₪100 yields a signed target of −₪80, zero posted, supported and spendable funding, and an ₪80 obligation. Separate ₪50, ₪80 and ₪100 additions leave respectively ₪30 outstanding, no outstanding amount, or ₪20 spendable. Source restoration and an authorized reversal of the prior deduction follow the same rule. |
| Authorization, stale state, retries and concurrency | Real HTTP, Auth and PostgREST exercise authorization and exact receipts. Stale confirmation fails before another financial posting. Concurrent requests under one identity have one economic effect. Two independently authorized additions remain distinct. The allocation-release test checks a registered receipt, a concurrent reader, the settlement entry and zero transient free capacity. |
| Rollback and other domains | Injecting a rejection of the settlement entry rolls back the principal, operation and execution receipt together. Financial-history tests compare source and counterpart rows and retain Savings, Loan and transaction state. Injecting failure immediately before the 069 migration commit preserves the pre-migration financial records and catalog. |
| Browser recovery and usability | Chromium drives the normal application. The correction test loses the response after successful posting, reloads, recovers the receipt and verifies one signed correction. It also exercises a blocked mobile deduction and an explicit reversal. The existing persistent-profile test closes and reopens the browser after a committed positive addition. |

## Migration and cutover

069 is a forward development proposal. The normalized schema snapshot appends the proposed 067, 068 and 069 migrations in order. The feature checkout does not own 066. Shopping 066 requires its isolated hierarchy activation and its own preflight. The legacy-layout snapshot alone lacks `shopping_private`. Rehearse coordinated ordering using the authorized disposable activation fixture, and coordinate the shared schema snapshot and Unreleased entries with #109 before integration.

Before any production use, separately authorize read-only verification of deployed definitions, external writers, migration history, the account/household boundary and legacy ownership evidence. Rehearse backup and restore, fence all Budget and linked writers, apply the matched migrations and backend, then enable the matching client. Old writers cannot safely participate in obligation settlement. Require a successful registered synthetic operation, replay and ledger reconciliation in a separately approved target before enabling real writes. Reconcile every month touched by a proposed cutover.

Before migration commit, transaction rollback restores the previous catalog. Once an adjustment or settlement has posted, keep its operation, evidence and receipt. Fence writes and use a reviewed forward repair or restore the corresponding consistent backup with an explicit recovery decision. Removing the evidence table or reverting the executable alone would lose the meaning of a settled or pending adjustment. The same fence applies to named Savings and legacy compatibility writers.

## Scope, workspace and limitations

The Savings release test formerly persisted evidence to the process-wide OS temporary directory through `os.tmpdir()`. It now creates evidence beneath the executing worktree’s `server/node_modules/.cache`. The original 21-file evidence archive remains available in the approved worktree and its former external path was absent. The similarly named Windows Temp directories checked during recovery predate this work. The rerun recorded its files under the approved worktree. Process TEMP/TMP, the browser profiles, npm test cache, schema mirrors and diagnostic logs used for this phase were scoped to the worktree or disposable environments. The primary checkout remained clean. No cleanup of unrelated files was performed.

Phase 1's historical result remains 150/152. Migration 064 retains its Windows CRLF anchor failure. Rehearse raw-historical tests on LF-normalized fixture files inside the approved cache and keep applied files unchanged. The original ingestion unknown-commit failure has no established cause. Controlled loss of a committed response and recovery by original identity has separate evidence. The archived FX harness still pins a historical adapter identity. Current FX coverage is reported separately. The intermittently exiting Shopping receipt test process remains a separate limitation.

The later phases own eligibility settings and independently identifiable income sources (proposed Phase 4), forecasting, actual-income matching and reconciliation, final-income snapshots and the remainder of the #103 blocker navigation work. They require separate owner authorization.

## Release / Version gate

| Field | Decision |
| --- | --- |
| Release impact | Yes. New funding management UI, API and financial persistence. |
| SemVer impact | Major for the coordinated delivery because every new Budget monetary command requires authenticated intent registration. |
| Candidate release | Pending owner-coordinated release planning under #110. |
| Grouping | #110, #94, #103 and the Budget portion of #99. #109 remains independently coordinated. |
| CHANGELOG | Updated under Unreleased. |
| Version bump | Deferred to the owner’s release preparation. |
| Publication | Outside the authorization for this task. |
| Owner acceptance | Phase 2 local development accepted. Phase 3 review and individual Issue acceptance pending. |

## Verification results

Counts below belong to their own runs. Several runs exercise the same scenarios. The browser used the normal local frontend, Express server, Auth and PostgREST with synthetic accounts and a disposable database.

| Verification | Result and evidence |
| --- | --- |
| Canonical server | 740/740 passed with `node server/test/run-tests.js` and test-only `UV_THREADPOOL_SIZE=1` and `VIPS_CONCURRENCY=1`. An earlier run recorded 731 passes and one Shopping receipt child-process failure. The same child also exited on an isolated rerun. Its cause remains undetermined. |
| Full frontend | 874/874 tests across 63 files passed. |
| Funding unit and disposable database | All three funding unit tests passed. All six 069 financial scenarios passed on the final migration. The final full disposable Budget domain run passed 29/29, including the strengthened case with populated financial records. These include fresh/upgrade equivalence, financial history, replay, historical receipt ownership, allocation precision and closed-month parity. |
| Funded Budget, Savings surplus and ingestion | 154/154 passed in the combined LF fixture run. The original Phase 1 result remains 150/152. |
| Current FX and Savings | The mixed run passed 66/68. All nine current FX cases passed. A Windows migration 064 anchor mismatch and a Docker timeout affected two Savings cases. A subsequent LF fixture initially omitted a historical preflight SQL file. After supplying the original file, the complete affected Savings suites passed 18/18. The separate Savings release rehearsal passed 3/3. |
| HTTP, authorization and browser | 3/3 passed together on the final application code. This includes actor-scoped reads and receipts, correction confirmation, recovery after a lost response and browser restart, a blocked mobile deduction, and return of focus. The explicit reversal restored ₪35,000. An earlier browser run exposed a missing JavaScript export in the reversal preview. The export was corrected and the full scenario rerun. The synthetic browser also logged a 400 on the separate transactions/categories request. Its general application behavior was outside this Budget check. |
| Migration coordination | The activated Shopping schema accepted both 066 → 067 → 068 → 069 and 067 → 068 → 069 → 066. Both orders produced the same routine, constraint, index and view catalog digest `1412a9caf1b3b35757613c46fdc2405f`. The frozen 069 SHA-256 was `af20d09f442e797d85789de7526402c74e444b05d52c3f2f60ce6a844e0c0548`. The schema snapshot ends in the same normalized 069 SQL. |
| Financial rollback | An injected failure rolled back the settlement, principal and receipt together. An injected migration failure preserved the prior catalog, records and transfer relationships. Production deployment history and backup recovery remain unverified. |

Local run transcripts are under `server/node_modules/.cache/budget-phase2/`. The relevant stems are `phase3-owner-server`, `phase3-final-ui`, `phase3-reversal-unit`, `phase3-release-financial`, `phase3-final-domain-all`, `phase3-combined`, `phase3-fx-savings`, `phase3-complete-savings`, `phase3-savings-release`, `phase3-owner-browser` and `phase3-frozen-shopping`. The repository includes the executable tests and both screenshots independently of these ignored transcripts.

## Complete changed-file inventory

The current worktree has 70 changed paths, including all work carried over from Phase 2. The index is empty.

### Modified tracked files (29)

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

### Untracked files (41)

```text
client/src/components/BudgetCommandRecovery.jsx
client/src/components/BudgetCommandRecovery.test.jsx
client/src/pages/Budget/BudgetFundingManagement.jsx
client/src/services/budgetCommandRecovery.js
client/src/services/budgetCommandRecovery.test.js
docs/architecture/BUDGET_PHASE_1_CATALOG.json
docs/architecture/BUDGET_PHASE_1_HANDOFF.md
docs/architecture/BUDGET_PHASE_2_HANDOFF.md
docs/architecture/BUDGET_PHASE_3_HANDOFF.md
docs/architecture/evidence/budget-phase-3/funding-history-mobile.png
docs/architecture/evidence/budget-phase-3/funding-preview-desktop.png
server/middleware/budgetCommand.js
server/migrations/067_budget_domain_foundations.sql
server/migrations/068_budget_command_identity.sql
server/migrations/069_budget_funding_management.sql
server/services/budgetActualSpending.js
server/services/budgetCategoryComposition.js
server/services/budgetCategoryLifecycle.js
server/services/budgetCategorySettings.js
server/services/budgetCloseReversal.js
server/services/budgetCommandIdentity.js
server/services/budgetExpenseResolution.js
server/services/budgetFingerprint.js
server/services/budgetFunding.js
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
server/test/budgetRecoveryBrowser.local.test.js
```

## Owner review and Issue coordination

| Issue | Verified Project state | Phase 3 evidence |
| --- | --- | --- |
| [#94 funding management](https://github.com/OzAvrahami/finance-tracker/issues/94#issuecomment-7509399183) | Open, In Progress | Breakdown, additions, discretionary reductions, desired totals, explicit reversal, RTL UI and receipt recovery. |
| [#110 income-based Budget](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7509399698) | Open, In Progress | Signed funding target, monthly obligations, atomic settlement and preservation of independent funding. Historical coverage, income matching and forecasting remain in subsequent phases. |
| [#103 month-close guidance](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7509400274) | Open, In Progress | The funding obligation blocks ordinary close even with zero posted and allocated funding. The existing panel presents the amount and guidance in Hebrew. Other blocker workflows retain their own acceptance requirements. |
| [#99 domain migration](https://github.com/OzAvrahami/finance-tracker/issues/99#issuecomment-7509400904) | Open, Verify, P1 — High | Backend JavaScript funding rules and retained PostgreSQL primitives are recorded in the ownership catalog. The broader architectural Issue retains its existing state. |

The links above are the verified progress comments. The owner retains individual acceptance and the commit decision. Phase 4 would introduce category eligibility and independently identifiable income sources, subject to separate approval.

The two active worktrees share the same baseline. Their outstanding file inventories overlap on `CHANGELOG.md` and `client/src/services/api.js`. Preserve the separate Shopping and Budget hunks at integration. Schema snapshot order also requires coordination even though it is currently modified only in the Budget worktree. The primary checkout has none of the proposed 066–069 migration files. No staging, commit, push, merge, release, version change, production action, Phase 4 work or unrelated workspace edit was performed.

Two additional disposable checks tightened the financial evidence. A rejected correction and a successful deduction left every stored field unchanged in populated transaction, payment-source, loan, linked payment, Savings account and Savings entry records (`phase3-populated-financial-history`, 1/1). A registered ordinary close against the zero-posted month failed before creating a close operation. The specific funding blocker remained after partial settlement and cleared after full settlement, while ordinary close eligibility continued to use the existing rules (`phase3-obligation-close-execution`, 1/1).
