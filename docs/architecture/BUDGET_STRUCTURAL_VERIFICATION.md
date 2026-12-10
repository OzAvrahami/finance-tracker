# Budget structural verification · 10 December 2026

The owner approved the domain architecture before implementation. This register covers the development worktree `feat/budget-income-funding` at `e9e1881e44ad909b870e99bd182a942e362fdaca`. At the contract freeze Git reported 43 modified tracked files and 153 untracked files, including the two audit and recovery reports. The index was empty. The final inventory contains 46 modified tracked paths, 21 tracked deletions and 262 untracked paths against the same HEAD. The 70 retired original paths include previously untracked implementation files. Every path present in the freeze and now absent has a destination in the mapping.

The [file and contract inventory](BUDGET_STRUCTURAL_INVENTORY.md) contains the actual module trees, physical line counts, 113 source and integration mappings, retired paths, retained interfaces, dependency graph, SQL hashes, discovery comparison and full working-tree inventory. See the [server module](../../server/modules/budget/README.md), [client feature](../../client/src/features/budget/README.md), [AGENTS.md](../../AGENTS.md), [architecture](ARCHITECTURE.md) and [technical decisions](DECISIONS.md). The [original audit](BUDGET_FILE_ARCHITECTURE_AUDIT.md), [Phase 10 register](BUDGET_PHASE_10_VERIFICATION.md) and [recovery report](BUDGET_OWNER_RECOVERY_2026_12_09.md) retain their historical evidence.

## Architectural and financial parity

- All 56 ordered method, path, middleware and handler bindings match the freeze. The 12 adjacent Savings and 20 Settings route bindings also match their original lines. The route table contains 25 distinct registered Budget writer identifiers. The registry's 22 explicit preparer keys match. Category and override dispatch, Savings reserve registration and existing receipt recovery retain their owners. Five key/fingerprint functions match their original source hashes.
- The shared client has one authenticated Axios instance. All 153 public exports of the global client API match the freeze. The nine recovery declarations match individually, with combined source digest `eddcb28646a2623a85c1a2c9e8317318ab8071498786be8e7b3006a394564461`. The browser storage prefix, actor identity checks, original registered receipt, cancellation, response-loss recovery and session behavior retain their established contracts.
- All 251 original top-level Budget CSS rules and groups match in cascade order across twelve feature stylesheets.
- All 77 migration files and the consolidated schema match their pre-refactor raw SHA-256 hashes. Both orders of the independent Shopping 066 and Budget 067–077 produced public catalog digest `b6605ff0fce50c9ed47b52ac7593625881f6a90e1327a4ad43dd604b645db40c` and Shopping-private digest `7bab02e3e86f52ce0e3f7817f66ca2176c9399fc8ef6000269519ddd2495e75e`. Each retained the original 10.005 transaction, passed the Budget and Shopping reads and preserved the writer access boundary.
- All three Budget dependency cycles are gone. Runtime graph traversal includes edges through other domains. The independent FlowLink and ingestion cycle remains recorded. The baseline and resulting dependency inventories identify every member. Forecast draft validation and income configuration rules can load independently of their persistence adapters.
- Discovery retained all original files and literal test names, including parameterized suites. The canonical backend added the architecture suite, the opt-in backend added the Linux image suite, and six frontend suites moved with their features. All six moved feature suites passed 75/75.

## Execution evidence

The local evidence directory is `server/node_modules/.cache/budget-structure-dec10/`. Financial writes and grants in these runs used disposable fixtures. The physical worktree served the real React client. Historical SQL fixtures that depend on LF function text ran on a separate byte-checked LF copy. The four recovered owner databases remained online during the maintenance pause.

| Check | Result and evidence |
|---|---|
| Focused backend calculations and handlers | Six calculation files passed 37/37. Four controller files initially passed 51/61. Their fake Supabase loader held the preceding fixture's client after splitting the handlers. Evicting only the test-loaded handler modules restored isolation. All four files then passed 61/61. Financial assertions retained. |
| Authenticated domain HTTP and AC28 | Two disposable suites passed 8/8. The broader workflow run also exercised the protected Savings attribution case and immutable historical attribution through the browser. |
| Canonical backend including architecture | Original structural run passed 784/784. A subsequent canonical run passed 775 and failed one Windows Shopping receipt child file, reporting 776 tests. The isolated file passed 10/10. An unchanged full canonical repeat passed 784/784. Adding the durable calculation/persistence boundary check brought the final canonical result to **785/785**, including all five architecture tests. See `canonical.log`, `canonical-final.log`, `windows-receipts.log` `canonical-repeat.log` and `canonical-delivery.log`. |
| Windows receipt diagnostics | The earlier recorded 0xC0000005 remains relevant. The new canonical failure reported a file-level exit without the native fault code. The local Application event log lookup returned no matching node.exe event for that interval. The native faulting module and cause remain undetermined. |
| Full frontend | First run passed 866/876. All ten failures were in the Transactions navigation suite, which still mocked only the legacy facade. Its mocks now share the same function for a named API across the feature, household reference and facade boundaries. The full run then passed 876/876 across 64 files. |
| Browser and production build | Initial build exposed a case-insensitive recovery component/module name collision. The renamed notice resolved it. The production build passed. A separate disposable production bundle matched Vercel's SPA rewrite, opened a direct Budget URL, signed in, fetched the protected dashboard and rendered the Hebrew monthly view. See `client-build-slice-2.log` `built-spa.log` and `built-spa-delivery.log`. |
| Linux production image | The isolated image check passed with the expected SHA-256 for the entire Budget runtime and its local transitive files. It required the packaged modules, compared the exact Budget file listing and all 56 Express route bindings, checked production capability denial and ran the Railway start command with synthetic environment values and loopback only. Health returned 200 and the anonymous Budget endpoint returned 401. No tests, local fixtures, schema files or credentials are included in the app package. Local image `sha256:bff4de143da3ecc85ccbd66ae3f0a0f767a4f3c8bb76c55dc5ea19710dcf0a2a`, linux/amd64. See `linux-image-pure.log`. |
| Complete Budget and FX | The complete six-file run passed 42/42 with zero skips. The final repeat also passed 42/42. See `full-budget-fx.log` and `final-budget-fx.log`. |
| Complete Budget | The complete seven-file run passed 7/7 with zero skips. The final repeat also passed 7/7. See `full-budget.log` and `final-budget.log`. |
| Complete funded Budget, Savings and ingestion | The five-file group passed **164/164**, zero skipped, including Bulk replay, full-schema and forward-restore paths, Savings release, reporting and transfers. See `full-ledger.log`. |
| Other Budget workflows | 23/23 tests passed with zero skips in the remaining disposable Budget files, covering fine precision, obligations, forecast and actual-income reconciliation, owner dialogs, theme/layout, browser recovery where applicable, month close, correction and AC28. After separating the pure configuration and draft rules, four affected HTTP/precision/AC28 files passed 10/10. See `budget-workflows.log` and `pure-boundary-finance.log`. |
| December owner rehearsal on a disposable household | Planned 30,103.58, effective 28,297.00 and supported 56,060.17 before the receipt. Afterwards the actual was 14,000.00, effective was 29,134.00, supported was 56,897.17 and the obligation was 8,576.95. Settlement and January copy retained 30,103.58 of planned spending. All three disposable rehearsal scripts passed. |
| Shopping workflow | The complete 26-test run initially passed 25/26 because the default Playwright headless binary for that installation was absent. Using the documented Chrome wrapper, the unchanged complete file passed 26/26 with zero skips. See `shopping-workflow.log` and `shopping-workflow-chrome.log`. |
| Loans and Tasks read grants | With the owner's restricted fixture profile, disposable 076 and 077 both returned 400/500. Adding Loans SELECT yielded 200/500. Adding Tasks SELECT yielded 200/200 with the linked loan. Removing those two diagnostic grants restored 400/500. The owner households retained their original privileges. |
| Earlier transport diagnostics | Preserve the prior mixed-run ECONNRESETs, failed host run and isolated rerun denominators. A later successful run alone cannot establish the cause or delivery outcome of a previous request. |

## Supplemental Shopping checks

The first invocation of the ten additional Shopping files used the physical Windows checkout and the default Playwright executable. It reported 21 passed, 119 failed out of 140, with fixture failures before some nested tests registered. With LF SQL and the established Chrome wrapper the full invocation reported 131/147. The Shopping 029/050 fixtures allowed the bootstrap PostgreSQL socket to satisfy readiness. Immediately following setup, their SQL connections reported the missing socket. Both fixtures now wait for the final TCP listener inside their own disposable containers. Assertions, SQL files, setup grants and data are identical. See `shopping-disposable.log`, `shopping-disposable-lf.log` and `shopping-readiness-final.log`.

The next full ten-file invocation passed 105/147. The corrected 029/050 suites passed. Two other suite fixtures, purchase and receipts, hit the same bootstrap-socket race. Applying the equivalent TCP readiness check to those two files restored their complete focused run, 35/35. All four changes affect test readiness only. The final ten-file invocation passed **140/147** with zero skips. All four readiness-corrected files passed in that complete invocation. The seven remaining TAP failures comprise one cutover case, five nested production-derivation cases and their parent. See `shopping-two-readiness.log` and `shopping-delivery.log`.

The guarded Shopping cutover and production-bundle rehearsal pin 063 to `6b87a2e9751ea6f0e03af52d65c7025426d009653b2e0d88c61a67e71584de7d`. Its LF SHA-256 is `82e28f1fc68a9273ecdc69d7274c885cf044b0664d4d03e22a67f070fe91171d` in the approved baseline and the earlier Shopping commits `c7c573d` and `a869138`. The byte hash on this CRLF checkout is `312a3f41ddfe9978a4193a068dff62263d6049f06217f5248b8000be5b629c37`. That mismatch stops the guarded rehearsal before its bundle can activate. The subsequent assertion that the old Shopping checkout procedure has retired also fails. An independent four-test cutover file reproduced the same digest refusal, 3/4. Updating the trusted baseline or changing a historical migration requires a separate Shopping decision.

## Original owner-review environments

The Docker Desktop Linux engine reported version 29.10.1 and the Hyper-V Host Compute Service was running. Before suspension the worker flag was paused, active claims and financial transactions were checked at quiet boundaries, and the four isolated Windows console groups received Ctrl+C. All twelve original PostgreSQL, Auth and PostgREST containers remained online. Their IDs, published ports, network attachments, mounted volume names and four original manifest hashes matched on return. The local recovery launcher resumed the refactored Express/Vite application on each original port and imported the worker from the public Budget entry.

Password sign-in and the protected Hebrew Budget dashboard returned HTTP 200 in Chrome for each household. Auth health, PostgREST and Express health returned 200, and anonymous Budget reads returned 401. Use the existing synthetic login in the [owner rehearsal guide](BUDGET_OWNER_REHEARSAL_HE.md). Open the links below directly. The ordinary provisioning command in the historical guide creates a fresh household.

| Review | Verified frontend | Original Express API | Tables | Durable receipts | Before and after financial-table fingerprint |
|---|---|---|---:|---:|---|
| December | [http://127.0.0.1:60490/budget?month=2026-12](http://127.0.0.1:60490/budget?month=2026-12) | `http://127.0.0.1:57321/api` | 59 | 10 | `79e2e011a59513541ae0e741ec262b758819ec4a4f90b134e2553aa3c49c7c48` |
| Finalization | [http://127.0.0.1:60491/budget?month=2026-11](http://127.0.0.1:60491/budget?month=2026-11) | `http://127.0.0.1:57320/api` | 59 | 5 | `8b264c4e29b6407c3f76442a3035ed926558c13e25de1c2b01cb79dd6deb2b72` |
| Historical | [http://127.0.0.1:60489/budget?month=2026-11](http://127.0.0.1:60489/budget?month=2026-11) | `http://127.0.0.1:57322/api` | 59 | 4 | `41d9a5d398f8826d4f8c02cfc746f3d39d5ac4795e0fc92b96b6ecb5c2f2d057` |
| Attribution | [http://127.0.0.1:55005/budget?month=2026-11](http://127.0.0.1:55005/budget?month=2026-11) | `http://127.0.0.1:55008/api` | 60 | 4 | `c2d562d1deb3284829d2a87ee749dac2f5406cc47237afdcfd9894b233929b3b` |

The financial evidence covers sorted whole-row fingerprints and counts for every table outside Auth and system schemas, plus explicit transaction, operation, Savings and receipt facts. Auth session rows change on normal sign-in. All 237 table comparisons matched before suspension, after attachment with workers paused, and after each worker logged its first successful resumed scan. The stored progress markers also matched. The existing manifests recorded zero monetary operations or receipts after their original ready markers. December and finalization each have one normally scheduled approved-month review. All households had zero unprocessed or claimed generations at the post-resume check. The applications and workers are running for owner review.

## Remaining limitations

The ten-file Shopping cutover group remains red on its independent 063 guard and the consequent retirement check. The Windows Shopping receipt child-process failure remains intermittent and its native cause remains unknown. The preceding loopback resets retain their original diagnostic status. The three mandatory combined financial groups passed in full. Architecture and product acceptance remain with the owner.

## Release / Version gate

| Field | Status |
|---|---|
| Release impact | Yes, as part of the coordinated Budget delivery |
| SemVer | Major. Older monetary clients need the registered, authenticated intent contract. |
| Candidate | Pending (TBD). v4.0.0 is proposed only. |
| Grouping | Pending owner selection for #110, #94, #103 and the Budget portion of #99. #109 requires separate inclusion approval. |
| CHANGELOG | The existing coordinated Budget entry remains under Unreleased. |
| Version bump | Deferred to owner release preparation after acceptance. Package versions remain 3.0.0. |
| Publication | Deferred pending separate authorization. |
| Owner verification / acceptance | The proposed structure was approved. Final architecture and product acceptance are pending. #110, #94 and #103 are open and In Progress. #99 remains open at Verify, P1 — High. |

## Owner review of Shopping 063 and the final Budget structure

The owner accepted the Budget handoff for local review. The full supplemental Shopping result remains **140/147**. Both source guards reproduce the same refusal on the approved Git blob. The complete group is held for an owner decision. This review used local file reads, Git and release metadata, a disposable file-only guard reproduction and the five architecture checks.

### Migration provenance

The file is `server/migrations/063_shopping_workflow_persistence.sql`, authoring ID `20261111203921`. The Gate 3E.2 rehearsal and offline bundle generator independently pin the SHA-256 of the raw file contents. The generator verifies the digest before decoding UTF-8 and normalizing line endings. The repository’s operations record identifies these source hashes as the cutover contract. [Rehearsal guard](../../server/test/helpers/shoppingCutoverRehearsal.js) · [Bundle guard](../../server/scripts/shoppingProductionBundle.js) · [Activation record](../operations/SHOPPING_PRODUCTION_ACTIVATION.md)

| Evidence | SHA-256 of file contents | Bytes and representation |
|---|---|---|
| Expected in both guards | `6b87a2e9751ea6f0e03af52d65c7025426d009653b2e0d88c61a67e71584de7d` | Reviewed input named by the pins. Its originating bytes remain unverified. |
| Approved Windows worktree | `312a3f41ddfe9978a4193a068dff62263d6049f06217f5248b8000be5b629c37` | 65,785 bytes, 668 CRLF endings, valid UTF-8, no BOM |
| Exact baseline blob at `e9e1881e44ad909b870e99bd182a942e362fdaca` | `82e28f1fc68a9273ecdc69d7274c885cf044b0664d4d03e22a67f070fe91171d` | 65,117 bytes, 668 LF endings, valid UTF-8, no BOM |
| Published v3.0.0 source | `82e28f1fc68a9273ecdc69d7274c885cf044b0664d4d03e22a67f070fe91171d` | Byte-identical migration and byte-identical guard files at the release commit |

Git identifies the migration blob as `f14bcd66c144b07276c01f81cdc71cdf745387c2` using SHA-1 over the Git object header and payload. The two guard values are SHA-256 over the payload alone. Binary reads used `git cat-file blob <ref>:<path>` directly. The remote annotated tag object `fbf8743ed6b1be95cf9687fb3bd32eceb0c245a7` peels to commit `fb7539200e8f6faf4cfe1eff0cde28015d151c62`. GitHub records the release as published on 22 November 2026 at 19:38:57 UTC. [Published v3.0.0](https://github.com/OzAvrahami/finance-tracker/releases/tag/v3.0.0)

**Chronology.** The 12 November Shopping checkpoint `c7c573dbc03c1afb7f91ec36c718c02734cfdea9` already contained the rehearsal pin and the differing migration. The 14 November checkpoint `a8691382e98704ed470f678f7f8181234c06fa74` included the bundle pin. The same discrepancy was present at release and at the approved 24 November baseline, before the coordinated Budget changes.

**Line endings and encoding.** Git reports `i/lf w/crlf` and `core.autocrlf=true`. Removing exactly the 668 CR bytes produces an exact byte match with the baseline and tag. Thus the checkout-to-Git difference is fully explained by line endings and contains no SQL edit. Canonical LF still disagrees with the reviewed pin. Uniform LF/CRLF, UTF-8 BOM, UTF-16 LE/BE with and without BOM, final-newline variants, and a single contiguous alternate line-ending interval also failed to reproduce the pin in the comparisons performed. A digest alone cannot distinguish a different historical SQL revision, an untested byte representation or an erroneous recorded pin. The original reviewed artifact is needed to resolve that distinction.

**Guard reproduction.** A fresh temporary directory received eight files directly from the baseline blobs, including 060–063, both guard modules and their two local dependencies. Each file also matched its release-tag blob. The original rehearsal’s `migrationText(0..2)` accepted 060–062. `migrationText(3)` reported `Reviewed migration changed`. The original generator’s `derivedBodies()` reported `Migration source hash mismatch` at 063. Both errors contained the expected and actual SHA-256 above. This reproduction needed no database, migrations, application processes or credentials. The earlier disposable full group remains the SQL execution evidence. Its preserved `shopping-delivery.log` has SHA-256 `6289d63b214cb638fcd9ca7209896719e0e9ad93c6762b921735669a3f566785`.

### Seven unsuccessful results in the full group

There are six failing leaf tests and one failed parent. Earlier fixture-readiness failures have their own denominators in this register. **Zero of these seven results records a failed financial balance, cash-preservation or ledger-value assertion.** Several such assertions were unreachable, so those behaviors remain unverified by this invocation. [Disposable cutover suite](../../server/test/shoppingCutover.local.test.js) · [Disposable bundle suite](../../server/test/shoppingProductionCutover.local.test.js)

| Exact test title | Classification and stopping point |
|---|---|
| `local fence drains an admitted HTTP writer, migrates 060-063, rejects old writes and activates JS persistence` | Direct guard refusal. The admitted write, drain, backup/restore check and preceding migrations completed in the fixture. Reading 063 failed before its SQL or activation could run. |
| `unfenced execution and wrong physical database fail closed` | Bundle construction failed before the first intended SQL rejection or comparison of the before/after snapshot. |
| `unexpected ledger and unexplained data fingerprint reject` | Bundle construction failed before the intended ledger and row-fingerprint cases could execute. |
| `failure after all four bodies rolls back DDL, rows, ledger AND sequence state` | Bundle construction failed before the intentional division by zero. The rollback assertions were unreachable. |
| `successful bounded transaction records four versions and preserves evidence` | Bundle construction failed before applying the bounded transaction. The four-version and preservation assertions were unreachable. |
| `release leaves retired paths denied and narrow persistence available` | Downstream schema assertion. The legacy `shopping_checkout(bigint,bigint,bigint,jsonb)` procedure still existed in the uncut disposable database. The retirement predicate returned `f` where `t` was expected. The final cash comparison was unreachable. |
| `production derivation: guarded full migration, exact preservation and transactional failure recovery` | Parent reported five failed subtests. Its authorization/target precheck passed. The parent contributes one result to 147 and no independent financial assertion. |

**Decision required.** Treat this as a historical source-integrity and provenance blocker for Shopping cutover. The LF harness exposes it faithfully, and its exact reproduction predates Budget. The evidence establishes neither deployed damage nor equivalence between the reviewed artifact and Git. Preserve both pins, the historical SQL and the consolidated schema. The recommended next step is an owner-authorized offline comparison against the original Gate 3E.1/E.2 source artifact and its signed or independently recorded manifest. Verify its raw SHA-256 first, then review a byte and SQL diff against the release blob. A verified packaging-only difference can support a documented canonicalization decision. A different SQL body calls for explicit impact review and a separately approved forward correction. If the original artifact is unavailable, keep the gate closed pending independent provenance or formal re-qualification. Rerun the exact ten-file supplemental group after the owner approves the resolution. Preserve 140/147 as the original result.

### Final Budget structure

The following directory listings were checked against the worktree, including every filename and line count in the [full inventory](BUDGET_STRUCTURAL_INVENTORY.md#final-module-trees). The backend has 86 files across the root and 15 responsibility directories. The frontend has 61 files across the root and 14 responsibility directories.

```text
server/modules/budget/
  README.md, index.js
  allocation/      commands.js, expenseResolution.js, reallocation.js, reverseResolution.js
  categories/      commands.js, composition.js, lifecycle.js, settings.js
  close/           carryover.js, commands.js, disposition.js, preview.js, reverseClose.js, review.js
  commands/        authority.js, commit.js, fingerprint.js, identity.js, legacyRecovery.js, registry.js
  forecast/        approval.js, approvalPreview.js, calculation.js, draft.js, draftSnapshot.js, impact.js, review.js
  funding/         adjustment.js, commands.js, facts.js, legacySources.js, prepareAdjustment.js, reversal.js, reversalPolicy.js, settlements.js, state.js
  history/         closeCorrection.js, incomeCorrection.js
  http/            allocationHandlers.js, closeHandlers.js, commandAccess.js, commandMiddleware.js, forecastHandlers.js, fundingHandlers.js, historyHandlers.js, incomeConfigurationHandlers.js, incomeReviewHandlers.js, monthHandlers.js, planningHandlers.js, receiptHandlers.js, reportHandlers.js, router.js, validation.js
  income/          approvalEvidence.js, configuration.js, configurationStore.js, processing.js, reconciliation.js, review.js, worker.js
  integrations/    rehearsal.js, savings.js, savingsCommands.js, settings.js
  planning/        commands.js, copyMonth.js, initializeRecurring.js, overrides.js, spendingPlan.js
  reporting/       annualSummary.js, dashboard.js, fundedMonth.js, legacyRows.js, monthState.js, monthlyBreakdown.js, reportFacts.js, reportTotals.js
  savings/         attribution.js, reserveRetirement.js, transfer.js, transferPreview.js
  shared/          callBudgetRpc.js, localFundingEnvironment.js
  spending/        actualSpending.js
```

```text
client/src/features/budget/
  README.md, index.js
  allocation/      AddCategoryPanel.jsx, AllocationDialogs.test.jsx, AllocationResolutionDialog.jsx, CategoryComposition.jsx, CategoryEditor.jsx, CategoryList.jsx, DeleteBudgetDialog.jsx, ReallocationDialog.jsx, UnbudgetedExpensesPanel.jsx, allocation.css, allocationInput.js, editor.css, unbudgeted.css
  close/           CarryoverPanel.jsx, MonthClosePanel.jsx, carryover.css, close.css
  commands/        CommandRecovery.test.jsx, CommandRecoveryNotice.jsx, commandRecovery.js, commandRecovery.test.js, registeredTransport.js
  dashboard/       BudgetOverview.jsx, BudgetPage.jsx, BudgetPage.test.jsx, BudgetSummary.jsx, Insights.jsx, LoadStates.jsx, budget.css, insights.css, layout.css, overview.css, responsive.css, summary.css, useBudgetActions.js, useBudgetMonth.js
  forecast/        BudgetForecast.jsx
  funding/         FundingManagement.jsx, ManualFundingPanel.jsx, funding.css
  history/         HistoricalCorrection.jsx, historical.css
  income/          IncomeConfigurationDialog.jsx, IncomeConfigurationDialog.test.jsx, IncomeReceiptSettings.jsx, IncomeReceipts.jsx
  navigation/      BudgetOriginNotice.css, BudgetOriginNotice.jsx, budgetOrigin.js
  planning/        CopyBudgetDialog.jsx, RecurringPanel.jsx
  presentation/    BudgetMoneyAmount.jsx, budgetMonth.js
  savings/         SavingsAttribution.jsx, SavingsTransfers.jsx, SavingsTransfers.test.jsx
  services/        budgetApi.js
  settings/        BudgetSettingsTab.jsx, budgetSettings.css
```

**Responsibility splits.** Counts are physical lines. Selected resulting files are shown below. Shared destinations can receive declarations from multiple originals. The [full mapping](BUDGET_STRUCTURAL_INVENTORY.md#original-files-and-resulting-responsibilities) lists every destination and its line count.

| Original | Before | Principal resulting files and lines |
|---|---:|---|
| `budgetController.js` | 816 | Allocation handlers 233, planning 130, month 126, close 117, validation 110, history 75, funding 63, reporting 36 |
| `budgetService.js` | 369 | Allocation commands 86, planning 81, close 63, categories 56, funding 40, compatibility rows 34, shared RPC 11, funded month 9 |
| `budgetReportingService.js` | 357 | Annual summary 164, monthly breakdown 137, reporting facts 18 |
| `budgetFunding.js` | 327 | Adjustment 124, settlements 107, state 96, prepare adjustment 19, facts 12 |
| `budgetIncomeProcessing.js` | 309 | Review 162, processing 119, approval evidence 22, local capability 22, worker 16, shared funding adjustment 124 |
| `budgetMonthClose.js` | 275 | Preview 176, disposition 95, carryover 31 |
| `budgetForecast.js` | 209 | Impact 93, review 56, draft snapshot 43, approval 36, approval preview 25, draft store 13 |
| `budgetCommandIdentity.js` | 139 | Registry 81, commit 47, fingerprint 28, identity 22, authority 12, shared funding adjustment 124 |
| `budgetSavingsTransfer.js` | 124 | Transfer 66, transfer preview 71 |
| `Budget.css` | 1,762 | Ordered 12-line entry, twelve stylesheets of 11–403 lines, all 251 original top-level rules/groups in order |
| `Budget.jsx` | 840 | Page 296, actions hook 274, month hook 249, month presentation 47 |
| `BudgetStates.jsx` | 593 | Close 140, carryover 108, add category 86, unbudgeted 75, manual funding 71, recurring 53, insights 49, load states 37 |
| `BudgetFundingActions.jsx` | 537 | Resolution 377, reallocation 109, input 54 |
| `BudgetList.jsx` | 510 | List 284, editor 114, composition 119 |
| `BudgetDialogs.jsx` | 103 | Copy 80, delete 21 |

**Public contracts and exceptions.** The server entry exports `router` and `scan`. Express owns authentication, mounting and worker scheduling. The frontend entry exports the default Budget page plus `BudgetSettingsTab`, `BudgetOriginNotice`, `IncomeConfigurationDialog`, `BudgetCommandRecovery`, `IncomeReceiptProvider` and `IncomeReceiptAction`. Both READMEs describe the actual entry exports and directory ownership. The canonical architecture and decision record point to the same two READMEs. [Server README](../../server/modules/budget/README.md) · [Feature README](../../client/src/features/budget/README.md) · [Architecture](ARCHITECTURE.md) · [Decisions](DECISIONS.md)

- The six named external import exceptions are the Savings router and controller, Settings controller, local owner-rehearsal script, global client API facade and Transactions navigation adapter. Savings and Settings consume their respective named integration modules. The rehearsal script consumes only `processMonth`, `scan`, `periods` and `currentMonth` through its integration.
- The global API facade preserves the existing export surface. Transactions forwards Budget-origin helpers alongside its own return/navigation contract. Retire forwarding names only after the public contract and hosts have migrated. Server test helpers `budgetHandlers.js` and `budgetOperations.js` assemble existing test contracts and retire with their callers.
- The global HTTP client, shared household reference readers, Settings controls, application shell and reporting hosts retain their shared or host ownership. The rehearsal launcher, server suites, fixtures, the Transactions navigation integration test and historical SQL remain in their established tooling, test and migration locations. The runtime tree check found no separate legacy Budget implementation.

**Dependency direction.** The baseline graph contained the forecast/income, funding/reversal and month-close/Savings-transfer cycles. Forecast approval now consumes trusted income approval evidence. Funding reads and reversal preparation consume the same pure reversal policy. Savings transfer eligibility consumes the close preview below the executors. The resulting graph has 419 runtime JS modules, 1,222 unique outgoing edges summed across modules and zero cycles touching Budget. The separate FlowLink/ingestion cycle persists. [Before/after graph](BUDGET_STRUCTURAL_INVENTORY.md#dependency-graph)

**Architecture checks.** A focused review run passed all five, zero skipped. The first checks legacy locations, private imports, feature self-imports, global API imports and transitive Budget cycles. The second traverses pure calculation dependencies for persistence, transport and registry access. The third freezes ordered route methods, paths, middleware, handlers and writer names. The fourth checks single monetary registration, commit and browser execution paths and flags recognized direct write bypasses. The fifth verifies the deny-by-default packaging allowlist and test exclusions. The separately recorded Linux image probe covers the actual build. [Canonical architecture tests](../../server/test/budgetArchitecture.test.js)

**Approved design adjustments.** One ordered 56-route table delegates to separate handlers. The notice component has a case-distinct filename. Common household reads and Settings controls have shared homes. The cascade uses twelve ordered CSS fragments. Fact readers, pure previews and local capability checks use finer-grained modules, and Docker admits the specific v1 and ingestion directories needed at normal startup. [Deviation ledger](BUDGET_STRUCTURAL_INVENTORY.md#design-adjustments)

**Durable rule.** New domain code belongs in `server/modules/<domain>/` and `client/src/features/<domain>/`, grouped by cohesive responsibility with documented owners, public interfaces and dependency boundaries. New domains and substantial expansions require an architecture inspection, a proposed tree and responsibility, interface, discovery and packaging plan, and owner approval before material implementation. Legacy placement needs an explicit exception. Cross-domain calls use public or approved injected contracts, dependencies stay acyclic, temporary adapters have owners and retirement criteria, and architecture verification is an acceptance gate. The rule applies prospectively. [AGENTS.md](../../AGENTS.md)

**Acceptance and release.** Local handoff accepted for review. Final architectural and product acceptance remain pending. The coordinated release retains Major impact and the proposed grouping of #110, #94, #103 and the Budget portion of #99. v4.0.0 is a proposal only. The existing Unreleased entry, deferred version bump and deferred publication retain the statuses in the release gate above. Git integration and release preparation remain suspended.

## 10 December 2026 — offline provenance decision for Shopping migration 063

**Disposition.** The original Gate 3E records independently corroborate the historical raw SHA-256 pin. The complete source file with that digest was not located. The entire 063 SQL body retained in the derived cutover bundle is byte-identical to the corresponding body of the released migration. The original standalone file's full representation and isolation wrapper remain unresolved. The Shopping integrity blocker stays open. The original ten-file supplemental run remains **140/147** with the seven outcomes recorded above.

### Issue #102 chronology and scope of approval

Times below are UTC. The private paths are relative to `D:/code/finance-tracker-private-evidence/issue-102/`. The historical source path was `D:/code/finance-tracker-worktree/finance-tracker-shopping/server/migrations/063_shopping_workflow_persistence.sql`. The original worktree is absent.

| Date and time (2026) | Evidence and conclusion |
|---|---|
| Nov 11, 20:35–20:39 | The original Gate 3E.1 owner instruction authorized narrowly scoped persistence changes where needed, with existing Shopping behavior, locking and atomicity preserved. Preflight recorded branch `feat/shopping-category-hierarchy` at `43dc936600038da07a808a8b52627491ca722987`. The CLI authoring identifier is `20261111203921`. Its retained timestamped SQL file is empty. The separately retained `gate3e1/build-receipt-tail.cjs` documents an authoring step that inserted receipt SQL into the working migration. It is a source fragment generator. |
| Nov 11, 23:02:31 | Gate 3E.1 verification recorded the full raw pin under `finalHashes` for 063, before its first Git commit. The archived Issue #102 comment at 23:03:44 matches the independent readback's comment-body SHA-256 `cce36f3bab51cd78a799d75aa94858610376be885365e6a09012b7728f09d49c`. The comment records pending owner acceptance. The migration hash itself is in the private manifest. |
| Nov 12, 04:32–04:56 | The owner acknowledged earlier design approvals and the presence of 060–063, authorized an isolated cutover rehearsal and reserved approval of changes to verified semantics. The E.2 preflight at 04:35 lists 063 as untracked with the same raw pin. The disposable cutover journal names 063 and the pin, completed at 04:44:16.115. That historical run passed 4/4. E.2 final verification records all 107 inventoried files preserved and repeats the pin. Archived Issue #102 comment 6814999211 reports production cutover blocked at this stage. |
| Nov 12, 08:55:40 | `c7c573dbc03c1afb7f91ec36c718c02734cfdea9` first committed 063 and the raw-byte rehearsal guard together. The source already had the LF blob digest shown below. |
| Nov 13, 14:43:28 | A single pre-merge snapshot at HEAD `cff2b9d33ba2618ed7f9b446b550746f85fffdb9` records both the historical raw pin in `fileHashes` and blob `f14bcd66…` for the **same path** at stage 0 of the Git index. The status inventory has no entry for 063. The two representations already coexisted in the original Shopping workspace. |
| Nov 14, before cutover | The fixture-preservation and Gate 4A source inventories again record the raw pin. Gate 4A at HEAD `81b2de6e34f7e4b0a2c1429aa5722262607b56d1` records it in both file and migration inventories. At 12:34 the owner accepted the local UI direction and reserved production acceptance. |
| Nov 14, 14:41 onward | The owner's original execution instruction explicitly authorized a **derived** production bundle for 060–063, an atomic cutover and a backup waiver. It specified the mapping, writer retirements, retained integrity functions, permissions and RLS. It did not specify a 063 raw SHA-256 or authorize changing either integrity check. The 14:51 execution-evidence directory retains the generator invocation, bundle, matching bundle manifest and final readback. The local activation report records final owner production review as pending at that time. |
| Nov 14, 17:23:33 | `a8691382e98704ed470f678f7f8181234c06fa74` introduced the separately enforced offline bundle pin with the same expected raw SHA-256. The 063 blob remained identical. |
| Nov 22–24 | The annotated v3.0.0 tag `fbf8743ed6b1be95cf9687fb3bd32eceb0c245a7` peels to `fb7539200e8f6faf4cfe1eff0cde28015d151c62`. The earlier register records publication at 19:38:57 UTC on Nov 22. The approved Nov 24 baseline `e9e1881e44ad909b870e99bd182a942e362fdaca` contains the same migration and both guard blobs. Local Git history across refs shows one change to this migration path and no later revision to either guard file after its introduction. |

The chronology draws on the original owner instructions from the archived Shopping worktree session, the locally retained Issue #102 comments, the gate inventories and Git objects. No located owner instruction attests the complete migration bytes or declares the published LF representation interchangeable with the raw pin. The activation record documents the approved transformation. [Gate 3E.1 comment](https://github.com/OzAvrahami/finance-tracker/issues/102#issuecomment-6809229545) · [Gate 3E.2 comment](https://github.com/OzAvrahami/finance-tracker/issues/102#issuecomment-6814999211) · [Activation record](../operations/SHOPPING_PRODUCTION_ACTIVATION.md)

### Sources, representations and independent receipts

| Artifact and provenance | Bytes and representation | SHA-256 of contents | Reviewed-source status |
|---|---|---|---|
| Original standalone input in E.1/E.2 inventories and rehearsal journal | Length, encoding, BOM and endings unknown. Complete file unavailable. | `6b87a2e9751ea6f0e03af52d65c7025426d009653b2e0d88c61a67e71584de7d` | Independently recorded reviewed-input digest. No located raw file permits rehashing it. |
| Gate E.1 CLI file, `gate3e1/supabase/migrations/20261111203921_shopping_workflow_persistence.sql` | 0, no BOM or terminators, encoding indeterminate | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | Authoring marker only. |
| `server/migrations/063_shopping_workflow_persistence.sql` in the approved worktree, primary checkout and `D:/code/finance-tracker-worktree/shopping-review-checkout/` | 65,785 each, UTF-8 without BOM, 668 CRLF | `312a3f41ddfe9978a4193a068dff62263d6049f06217f5248b8000be5b629c37` | All three physical copies differ from the historical pin. |
| Same path in the first checkpoint, activation checkpoint, v3.0.0 and approved baseline. Later local LF test mirrors have identical bytes. | 65,117, UTF-8 without BOM, 668 LF | `82e28f1fc68a9273ecdc69d7274c885cf044b0664d4d03e22a67f070fe91171d` | Git blob `f14bcd66c144b07276c01f81cdc71cdf745387c2`. Distinct from the raw pin. |
| `production-cutover-20261114T145130Z/production-bundle.sql`, matched independently to `bundle-metadata.json` | 159,417, UTF-8 without BOM, 1,518 LF | `10bf84995157627fd2a8fbb88515a3982e6c593560638e2ef9eeb261381048fc` | Authorized derived multi-migration artifact. Its embedded 063 ledger statement binds the source pin and derived body digest. |
| 063 body within that bundle, also compared directly to the Git blob | 64,531 ASCII bytes, UTF-8 compatible, no BOM, 655 LF | `36694f3d1eaa1c31fe05e355f1fee93f223c0fc47906509dd5fde507364801ba` | Exact match to the **derived body** digest. Separate from the complete-file contract. |

Git SHA-1 identifies an object including its Git header. Both guards compute SHA-256 over raw source bytes. Their Git blob IDs at baseline and release are `7026a1ca17dd6b4069001c99590241356e594027` (rehearsal) and `cbc2e48e6385c368ef4b9380dc291e81ad301d02` (bundle). All 2,418 blobs in the available local object database, including unreferenced objects enumerated by Git, were hashed directly. None matched the pin. The scoped search also covered the retained Issue #102 evidence, named checkout copies and local verification mirrors. The E.2 tracked patch and the later staged patch contain no 063 file diff. External archives and the production database were outside the search.

The repeated LF copies reside under the approved worktree's `server/node_modules/.cache/`, at the same `server/migrations/` suffix under `ac28/lf`, `budget-phase1/git-blobs`, `budget-phase3/{lf,final-lf}`, `budget-phase4-lf`, `budget-structure-dec10/lf` and `budget-phase2/{archival-fx,current-lf,final-lf,gate-lf,identity-lf,p10-shopping-app,phase10-lf,phase6-final-lf,phase6-lf,strict-lf,verification-lf}`. These later test copies add no independent historical approval.

The following independently rehashed evidence receipts allow a subsequent reviewer to identify the local records. The SHA-256 column covers each entire evidence file. All JSON entries below are UTF-8 without BOM with LF endings. The rehearsal log is UTF-16LE with BOM and CRLF.

| Private evidence path | Bytes | Receipt SHA-256 |
|---|---:|---|
| `gate3e1/verification.json` | 28,158 | `6c152b4518c1f25cfb536285e8dea0fd501174f2a5d3bd682958daffdf6f5f9c` |
| `gate3e2/preflight.json` | 28,591 | `9e19e8d8ac31cae96f50547b6343da2330ff364e9bb6bb85946bf05f2e84a90f` |
| `gate3e2/cutover.log` | 3,018 | `597d7fc8667108251b7fd85678fec50516953ed0fd01db7794cbebb872eb601f` |
| `gate3e2/verification.json` | 20,896 | `738ac8ce2ba0718571c95443565f8aba98896d85a84ff7cb77db853b62bba8e7` |
| `premerge-20261113T144328Z/before.json` | 156,550 | `33d47e3a871f771f9fd60f628d2980bc6dd8469e90a2eb58460a16ad9412b861` |
| `fixture-fix-20261114T105159Z/preservation.json` | 1,971 | `2d955140d460a4e7cbd624ba61020f8d95764943806dbb4217a5ee1076610c76` |
| `gate4a-20261114T123630Z/source-before.json` | 86,522 | `d74d0725df4891410db1b7d88f86be9545f150bbee3fa1bc60bfb4c05f88cc69` |
| `production-cutover-20261114T145130Z/bundle-metadata.json` | 434 | `f75b5fe9bdba731c13d231e5e67e43c2cf9677a7a071a1935f6232084fbb6a58` |
| `production-cutover-20261114T145130Z/final-verification.json` | 1,319 | `f397e613d05e3a08f42534a457fa47e33f849d97aa74be0fee4504316ee412ba` |

### Byte boundaries and financial implications

The 668 CR bytes explain the entire Windows-to-Git difference. Removing only those CRs gives an exact match to the published blob. The canonical LF bytes still fail the historical raw pin.

The bundle generator verifies raw bytes before decoding and normalizing CRLF. It validates parts of the standalone guard and the exact normalized suffix, then removes the outer envelope. Its sequence substitution applies only to 060. Direct binary comparison found Git 063 bytes **[548, 65079)** exactly once in the bundle, at **[83012, 147543)**, using zero-based half-open offsets. Every byte in that span matches, including comments, whitespace, schema alterations, routine definitions, writer-retirement provisions and privilege statements. This covers the Shopping checkout, receipt and catalog persistence functions. Any trigger, RLS or privilege effects of those identical statements have identical definitions in the comparison. Later forward read-boundary changes have their own migration and scope. [Generator](../../server/scripts/shoppingProductionBundle.js)

The published 548-byte prefix contains the header, transaction start, timeouts and physical-database isolation check. Its 38-byte suffix sends the PostgREST reload notification and commits. The generator discards the prefix after checking for required markers and requires the normalized suffix exactly. The retained body cannot recover the original prefix or the raw encoding of the suffix or body. The outer cutover transaction also has its own identity, fence, preservation and ledger checks. The available bytes establish no executable difference inside the body. They leave standalone isolation, full-file equivalence and the exact bytes applied in production unproven.

The local final-verification receipt reports `financial_unchanged = true` and a ledger row named `063_shopping_workflow_persistence`, version `20261111203921`. Its ledger entries contain only name and version. The private bundle contains an intended digest-bearing ledger statement. The receipt does not attest that statement's text or record the raw input applied. Replaying the known body in another database cannot resolve the missing source. No new database run was made.

### Owner decision and later verification

**Classification:** insufficient evidence to identify the exact authoritative standalone representation. Multiple independent records support the original checksum registration. The tagged source and Windows checkout provide two demonstrably different representations, neither of which satisfies it. The evidence does not establish an erroneous pin, a later authorized or unauthorized SQL edit, or a solely line-ending explanation for the historical mismatch. The failure predates Budget and concerns reproducibility of the Shopping cutover. The original financial and retirement assertions that were unreachable remain outstanding.

1. Preserve both pins, the published migration and the original 140/147 result. Seek a read-only, independently dated backup of the original Shopping worktree file. Hash the original bytes before opening it in a text editor. A pin match would permit a complete comparison of the wrapper, transaction protections, encoding and body against v3.0.0.
2. If the original cannot be recovered, seek explicit owner approval for **formal requalification of the versioned published source**. Review the complete standalone guard and bundle envelope, document both representations and their provenance, and design verification for a specifically attested artifact and purpose. Requalify disposable guard refusal, identity checks, writer fencing/retirement, ACL/RLS, rollback and financial preservation against that artifact. A raw-pin substitution or unconditional LF normalization would lose the original integrity contract.
3. If later evidence establishes a material executable, security or persistence difference, assess its actual scope. Correct deployed database behavior through a separately approved forward migration when required. A source-verification discrepancy alone does not establish a need for schema changes. Rerun the exact complete supplemental Shopping group only after owner-approved remediation.
4. At a separately authorized read-only production gate, verify project and physical database identity, read the full 063 ledger entry including its statements and source/body/mapping digests, and reconcile it with the retained bundle and deployment records. Compare routine definitions, retired writers/triggers, object grants and RLS against the expected catalog at the applicable migration level. Account for later forward migrations and use authorized preservation fingerprints at comparable points in time. A ledger digest is a recorded claim; independent execution evidence is needed to attribute exact historical bytes.

**Release / Version gate.** Coordinated release impact **Yes**, SemVer **Major** for the registered authenticated monetary intent contract. This documentation adds no separate product change. Candidate **Pending (TBD)**, with **v4.0.0 proposed only**. Proposed group **#110, #94, #103 and the Budget portion of #99**. CHANGELOG **Updated under Unreleased** for the coordinated delivery. Version bump **Deferred** to owner release preparation after acceptance. Publication **Deferred** pending owner authorization. Local structural handoff accepted for review. Final architecture and product acceptance **Pending**. The Shopping blocker and existing Issues remain open. #99 retains Verify, P1 — High. Git integration and release preparation remain suspended.

## Migration 063 requalification paused on cutover-envelope integrity

On 10 December 2026 the published 063 body matched the retained 64,531 bytes again. The retained cutover envelope and published generator differ on indeterminate SQL predicates, including the ledger comparison. Section 4 requires an owner decision before disposable execution or source-pin remediation. The Shopping result remains **140/147**. The separate record contains the exact byte receipts, predicate comparison, pending checks and decision requested. [Requalification record](SHOPPING_063_REQUALIFICATION.md)

## Shopping 063 strict-safety decision and final local result

The owner approved fail-closed NULL handling for the local requalification. The exact released source passed independent standalone and atomic disposable verification before either source guard was changed. The original **140/147** result is preserved. The complete rerun passed **147/147** with the same 147 named outcomes, including all seven previously unsuccessful results. Canonical backend **786/786**, focused architecture **5/5**, and all 78 frozen migration/schema hashes matched. Both source consumers now enforce one qualified raw source. The publication and production verification gates remain separate. [Full qualification, seven results and log receipts](SHOPPING_063_REQUALIFICATION.md#complete-regression-and-seven-recovered-results)

## Owner architectural acceptance, 10 December 2026

The owner accepted the completed Budget structure and reported local financial and structural evidence, including the Shopping 147/147 result. Functional owner acceptance remains pending. All four registered frontend review URLs returned the application shell with HTTP 200 and all four paired Express health endpoints returned HTTP 200. This availability check used read-only loopback GET requests. [Acceptance matrix](BUDGET_PHASE_10_ACCEPTANCE.md#current-owner-acceptance-10-december-2026)
