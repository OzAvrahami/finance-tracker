# Budget Phase 2 implementation and verification

The approved workspace is `D:\code\finance-tracker-worktree\budget-income-funding`, branch `feat/budget-income-funding`, HEAD `e9e1881e44ad909b870e99bd182a942e362fdaca`. This report covers the proposed Phase 2 cutover. The recovered Phase 2 implementation and verification are ready for owner review. The individual feature issues remain In Progress. The following current sections supersede the dated investigation records below.

## Delivery boundary

The Budget feature worktree contains the coordinated changes for #110, #94, #103 and the Budget portion of #99. The retained PostgreSQL objects, original callers, forward services and per-rule verification are indexed in [the architectural catalog](BUDGET_PHASE_1_CATALOG.json). The earlier baseline and its two original failures remain available in [the Phase 1 handoff](BUDGET_PHASE_1_HANDOFF.md). All proposed schema retirements refer to repository definitions tested on disposable databases.

| Phase 2 slice | Application responsibility | Database responsibility |
|---|---|---|
| Settings, reports, funded month | Compose monthly and annual totals, active and retained allocations, actuals, cash/expense distinctions and per-category movement history. | Return one fact snapshot with exact decimal text, stable identifiers, source links and ledger balances. |
| Funding, lifecycle, allocation, reallocation and copy | Validate manual additions, establishment, removal, reactivation, released spending capacity, copy and compensations. | Compare expected facts, enforce accounting conservation and constraints, persist paired effects and the result together. |
| Recurring, overrides and initialization | Decide eligibility, propagation, exact net spending, pending defaults, source precedence and effect lists for all months. | Lock affected facts and budgets, recheck the complete proposal and persist it in one transaction. |
| Deficit and unbudgeted expenses | Derive signed actuals, source capacities, amounts and previews, determine when compensation is safe. | Persist related allocations, movements, reserve entries and original operation links. |
| Carryover, ordinary close, reversal and Savings | Decide unused disposition, close history, source/destination eligibility, cash confirmations, overlap and safe reversal. | Lock both months and linked Savings data. Persist authorized movement, cash, deposit, reserve and receipt records atomically. |
| Command identity and recovery | Authenticate ownership, fingerprint payloads, decide whether one historical binding is proven, recover committed results and handle uncertainty. | Reserve identities, enforce grants and ownership predicates, serialize retries, persist effects/receipt, preserve immutable evidence. |

## Registered monetary commands

The owner approved mandatory registration for every new Budget monetary command, including older clients that supplied UUIDs. On the original authorized endpoint and HTTP method, send `?budget_intent=register` with the requested payload and a stable `registration_nonce=reg1.<uuid>`. Registration binds the authenticated actor, authorized scope, route, method, canonical SHA-256 payload digest and allowed writer. It creates one nonfinancial record. The server returns `request_key=bi1.<server uuid>`. Execute with the same payload and issued key. A separate authorized submission requires a distinct nonce, even for equal amounts.

Retry lost registration replies with the same nonce or query `GET /api/budgets/funded/intents/:nonce`. A committed intent exposes its authoritative result under its owner. An absent receipt returns 202. The browser persists the recovery pointer and digest before registration, serializes local submissions, and displays recovery on the app layout. A cancellation fences the original registration or execution before allowing a replacement. Form data stays out of local storage. Only verified, assigned historical operations can recover by their existing raw UUID and original fingerprint. Unprovable historical keys remain unresolved. Pre-registration clients require an upgrade for all new monetary commands.

PostgreSQL enforces scope membership, unique nonce per actor and scope, unique issued identity, locks and transactionality. Preparation and financial decisions for the extracted slices run in backend JavaScript. The canonical operation and funding tables retain the financial records. Receipt metadata and committed effects change in the same transaction. An execution failure leaves registration available for a retry. Registration, authorization or recovery alone posts no funds.

## Recurring precision decision

A PostgreSQL 16 pre-cutover fixture funded the current month and a future month at ₪10.00 each, then recorded a genuine synthetic expense of ₪0.004 in the future month. On exactly those facts, an individual override to zero rejected with SQLSTATE 22003. The combined recurring preview displayed ₪0.00 raw actual and offered to release ₪10.00. Executing its confirmed fingerprint committed a root operation, left future allocation ₪0.00 and returned ₪10.00 to unallocated. The underlying expense remained ₪0.004. The legacy characterization in `budgetCategorySettingsPostgres.local.test.js` reproduces both paths.

The owner approved blocking the entire affected reduction when the net of actual expenses and refunds in a month being reduced cannot be represented exactly in agorot. The JavaScript service identifies the month and category in Hebrew during preview and preparation. Any intervening change to the expected facts invalidates the guarded write. This deliberately changes a previously successful operation. The monetary records and their original precision are preserved.

## Additional ownership and retirement evidence

| Decision | JavaScript owner | Persistence and verification |
|---|---|---|
| Reallocation preview and execution | `budgetReallocation` | Reads authoritative source and destination facts, computes capacity and historical fingerprint, then persists paired effects against expected facts. Old/new PostgreSQL fixture compares full preview, signed movements, and stale protection. |
| Generic funded-operation reversal | `budgetReversal` | Determines eligibility and reversal effects, reuses existing operation links, and rechecks expected facts under lock. The same fixture verifies post-reversal balances. |
| New intent and legacy receipt authorization | `budgetCommandIdentity` and Budget middleware | Typed ACL-restricted registration, owner lookup, serialized cancellation and commit. Matching submissions return the original receipt, including when concurrent execution changes preparation facts. |

| Monthly overrides and multi-month recurring updates | `budgetRecurringChanges` | Backend JS owns eligibility, precision, exclusions, changes and original preview fingerprint. One guarded transaction persists the root, monthly override, linked movements, future children and default. The 0.004 ILS case is the owner-approved exception to legacy parity. |
| Recurring Settings | `budgetCategorySettings.setRecurringDefault` | The guarded setter stores an exact default or disables it. Configuration alone creates no money. |
| Deficit and unbudgeted expense resolutions | `budgetExpenseResolution` | Plans each funding leg and source capacity, including reserve withdrawals, and verifies the original preview fingerprint. The guarded transaction records the funding action, lifecycle, movements, reserve entries and related items together. |
| Funding-action and unbudgeted reversals | `budgetResolutionReversal` | Checks the month, prior reversal, releasable funding, and exact net spending. Typed writers post compensating entries preserving original links. |

The proposed schema retires the superseded public routines for the rows above, the old recurring propagation context trigger, and the old funding-source selector. Baseline SQL/application callers, new owners and retained persistence primitives are listed per rule in the catalog. Root/child validation, exact ledger reconciliation, RLS, constraints, row locks and atomic writes remain in PostgreSQL.

## Month-close reversal decision

A pre-cutover disposable database closed the previous month by transferring ₪10.00 to unallocated funding, then reversed the entire batch. The action lifecycle still returned `closed`. A fresh ordinary disposition preview nevertheless returned `can_apply=true` and offered ₪10.00. With a fresh key and confirmed fingerprint, the ordinary endpoint posted a second financial close. The original, reversal and second close have separate operation IDs. The six signed transfer rows net to zero across the two months. The existing consolidated month-close test also explicitly expects a reversed month to retain closed status. The characterization test reproduces the conflict without changing any history.

The owner approved a historical correction as the only route to another close. A new registered ordinary intent now fails on a closed, partially reversed or fully reversed month. Hebrew guidance explains the historical review requirement. A portless PostgreSQL regression moved ₪10.00, reversed the transfer, observed ₪0.00 in the destination and ₪10.00 in the source, then verified that two new close attempts produced no financial rows. Authorized retries of the original close and reversal returned their original results. This is an approved financial behavior correction.

| Responsibility | JavaScript owner | Database boundary and evidence |
|---|---|---|
| Carryover, month disposition and history | `budgetMonthClose` | Reads raw category, transaction, policy and root/item evidence. Revalidates those facts under locks before signed transfers or named cash deposits. |
| Carryover and batch reversal | `budgetCloseReversal` | Validates prior compensation, source status, destination capacity and retained reserve. The typed transaction links every compensating entry to the original. |
| Named Savings surplus transfer and reversal | `budgetSavingsTransfer` | Cash, deposit, budget movements, account revision, provenance and receipt commit together. Identical cloned records yielded the historical reversal fingerprint. |
| Monthly override display and category composition | `budgetMonthState` and `budgetCategoryComposition` | JavaScript classifies referenced movements and calculates the opening base, effective base and per-source amounts. The SQL conservation assertion independently checks posting integrity. |

Phase 8 owns the explicit final-income snapshot, including zero-transfer months. Phase 9 owns the historical correction workflow. Its preview must verify a fully reversed predecessor, absence of another active close, current source/destination facts, downstream closed-month dependencies, named Savings protections and the exact proposed effects. Confirmation uses a new owner-bound intent and links the predecessor and reversal to the new root. Execution must reject stale or concurrent corrections and roll back the whole transaction on failure. An ordinary close never stands in for the correction workflow.

Two serial disposable runs passed 153/153 across funded Budget, ingestion and Savings. Their snapshots predate the final close extraction. Migration 064 still requires canonical LF input on Windows. The original combined-run ingestion unknown-commit cause remains undetermined. Later parity and targeted verification are recorded separately.

## Historical request-key collision at upgrade

A synthetic upgrade exposed a second historical identity case. A Budget manual addition of ₪10.00 and an independent Savings opening of ₪30.00 with ₪20.00 of reserve retirement both accepted the same public UUID before the cutover. The two recorded operations have different fingerprints and distinct Budget operation IDs. Replaying each original endpoint left the serialized operations and both ledgers unchanged. The receipt backfill in migration 068 then failed on its primary key with SQLSTATE 23505. The entire migration rolled back, and the fixture verified the original records byte-for-byte. Production prevalence is unknown.

The owner approved command-specific historical recovery. Migration 068 was rechecked as an untracked proposal absent from local Git history and the published baseline. All observed executions were disposable. Production deployment history still requires separate authorization. The revised transaction reserves the public UUID once and creates one immutable source reference per recorded command. A reserve command must corroborate the derived UUID with the original operation item, Savings event and command. Incomplete lineage aborts the upgrade.

An authorized operator must verify the single-household assumption and designate the actor and scope before assigning specific historical bindings with an evidence reference. Unassigned records remain unresolved. Discovering multiple historical owners stops assignment. The owner-only assignment procedure rejects a UUID shared by more than one command unless the operator supplies the original command type and fingerprint. The application and service role cannot perform the assignment.

For recorded history the client posts the exact original `command_type` and `request_fingerprint` to `/api/budgets/funded/receipts/:uuid/recover`. The service requires the authenticated owner and exactly one matching original record. A UUID alone, an unknown UUID, a conflicting fingerprint or residual ambiguity leaves recovery unresolved. The result identifies the recorded operation, its effects and its original linked records. The database did not store a historical HTTP response. The endpoint returns `original_response_recorded: false`. An old monetary POST returns HTTP 409 with the recovery path. For new intents an identical authorized retry returns its frozen result. Missing or invalid identity returns HTTP 400. Conflicting registration, changed payloads and legacy attempts cannot execute. See the caller inventory in the catalog.

The shared-UUID disposable fixture verifies a ₪10.00 signed funding entry and a separate ₪20.00 reserve retirement on a ₪30.00 Savings opening. Read-only recovery preserves the operation IDs, balances, events and transaction links. The new global key registry fences that UUID from new registration, across command types.

A second correction fixture verified one Savings command with two legitimate Budget roots. A new correction reversed ₪50.00 and retired ₪20.00, restoring ₪30.00 to the reserve. Its receipt lists both immutable operation IDs. A historical correction reversed ₪20.00 and retired ₪15.00. Owner-verified recovery returned both original reserve entries and both Savings events. No arbitrary primary operation was chosen. Removing lineage from the synthetic migration input forced a transaction rollback and preserved the original records.

**Verification boundary.** An unrelated ₪0.004 expense exposed a post-commit projection failure on a current-month ₪10.00 funding addition. The old schema rejected the addition and rolled it back. The intermediate draft returned the same error after inserting a funding row. The forward writer now matches the current-month receipt facts to the precision result computed by JavaScript inside the transaction that commits effects and receipt. The regression verifies SQLSTATE 22003, zero new entries and an unexecuted intent. It also covers exact netting through the existing precision suite.

**FX compatibility.** The current normalized adapter differs from the pinned rollout revision in `server/services/unifiedTransactionIngestion.js`, which is unchanged by this branch. The original compatibility test fails its adapter-identity precondition at the current HEAD. The original harness at `ba3d6ac` passed 8/8 on PostgreSQL 17 using LF copies, including recovery and reapplication. A Windows Git archive first materialized CRLF SQL and reproduced the migration 064 anchor failure. The current PostgreSQL 17 FX suite passed 9/9. These are separate compatibility results.

**GitHub progress.** [Primary feature](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7483017322), [funding management](https://github.com/OzAvrahami/finance-tracker/issues/94#issuecomment-7483018141) and [month-close guidance](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7483018743).

## Session recovery and ingestion evidence

Recovery found the same HEAD and 59 unstaged changed files, including the completed historical-UUID implementation. The 066 draft belongs to the independent #109 worktree. Both 067 and 068 are untracked proposals in the Budget worktree. The schema appendix matches both files after line-ending normalization. Repository history contains no published 068. Proving deployment history or assigning a historical owner requires separate production authorization.

A combined run during concurrent verification passed 152/153. At the failed Bulk assertion the first 25 of 50 additions had been acknowledged, item 26 returned `persistence_unavailable`, and dispatch stopped before the remaining 24 items. A separate database read saw 33 committed transactions, including eight created earlier in that fixture. The recorded `ingestion_core_commit` call was still marked pending. This test loads the historical schema through 058. Its normalized SHA-256 matches HEAD (78da39aca5f219c342510587c1b82df94f6c99ad83636b59e66e11e57d761ee6), and the ingestion core, transport timeout, Bulk dispatcher and normalized adapter have no working-tree changes. The original live assertion captured no later outcome for that item. Subsequent failure diagnostics separately record transport errors, slow RPCs, the immediate committed count, and another read after a bounded wait. The original pass/fail condition, financial checks and five-second service deadline are retained.

The original Phase 1 result remains 150/152. The historical 064 raw Windows anchor failure and original unknown ingestion commit are distinct. Neither the overdue RPC from this run nor a successful serial run establishes the original failure's cause. A separate canonical server attempt also reported a failed Shopping receipt test file without a specific failed assertion. The same file passed 10/10 independently and the unchanged canonical command subsequently passed 737/737. The private worktree logs retain both attempts.

## Current verification and changed files

| Check | Result |
|---|---|
| Canonical server | 737/737. |
| Serial funded Budget, ingestion and Savings surplus | 153/153 on the final LF fixture, including the 50-item Bulk replays, frozen-identity recovery, conservation, stale previews and rollback. The earlier concurrent run was 152/153. |
| Full frontend | 874/874 in 63 files, including Hebrew guidance after a fully reversed close. |
| Dedicated forward schema, old/new financial parity, real HTTP/Auth/PostgREST | 23/23. This includes the original and restored ₪10 funding outcome, named-account transfer and correction, mixed close, receipt rollback, recurring precision and authorized recovery. |
| Focused ingestion verification | 4/4. The 50-item batch and original exact-cash case passed. A lost reply after commit recovered one transaction. A second test observed zero visible rows while the request remained in flight, allowed it to commit, and recovered the same transaction ID on replay. |
| Explicit Savings suites | 62/62 across foundation, manual operations, monthly plans, interest, reporting and disposable release rehearsal. Includes cross-domain Loan and Budget checks. |
| Real-browser restart after a lost funding response | 1/1. The original authorized receipt resolves the reopened browser session. |
| Independently activated Shopping bundle | The 067/068 rehearsal preserved individual funded-month fields, returned the new lifecycle evidence and preserved the Shopping routine digest. |
| Final proposed-schema catalog | The tracked catalog regression passed 1/1. Fresh and upgraded schemas match on public function definitions and grants, table and view privileges, RLS flags, constraints, indexes and view definitions. All 40 routine names explicitly dropped by 068 were absent. The catalog audit found zero remaining schema-qualified calls to those names and confirmed removal of both superseded orchestration triggers. External and production callers require separate verification. |
| Shared UUID across two historical commands | Legacy characterization and forward-schema regression. Revised backfill preserves both operations. Verified owner, original type and fingerprint recover each independently. |
| Current PostgreSQL 17 FX and historical LF compatibility | 9/9 and 8/8 respectively. The old adapter pin at the current HEAD remains a separate reported failure. |

The focused recovery checks can be repeated from the feature worktree with Docker available. Both test modules create their own disposable PostgreSQL databases.

```powershell
node --test --test-name-pattern="one pre-cutover UUID|verified legacy Savings opening|068 fresh and upgraded catalogs" server/test/budgetCategorySettingsPostgres.local.test.js
node --test --test-name-pattern="existing Bulk contract|application decision posts exact cash|lost response after committed ingestion|unconfirmed in-flight ingestion" server/test/ingestionCorePostgres.local.test.js
```

The baseline Git-blob fixture remains intact. Git reports `i/lf w/crlf` for migration 064. Its 84 working-tree CRLF sequences normalize to the original Git blob. The normalized current schema retains the original HEAD prefix and contains the exact proposed 067 and 068 appendices. A Savings release test originally used the Windows temporary directory. Its 21 files were verified by hash and moved into the ignored feature-worktree cache. The original empty directory was removed. Subsequent temporary database and browser fixtures use the worktree cache. The staged diff is empty.

| Directory | Changed or newly created files |
|---|---|
| `.` | `CHANGELOG.md` |
| `client/src/components` | `BudgetCommandRecovery.jsx`, `BudgetCommandRecovery.test.jsx`, `Layout.jsx` |
| `client/src/pages/AnnualSummary` | `AnnualSummary.test.jsx` |
| `client/src/pages/Budget` | `Budget.jsx`, `Budget.test.jsx`, `BudgetAllocation.test.jsx`, `BudgetFundingActions.jsx`, `BudgetSavingsTransfers.jsx`, `BudgetStates.jsx` |
| `client/src/pages/Savings` | `SavingsAccountDialog.jsx` |
| `client/src/services` | `api.js`, `api.test.js`, `budgetCommandRecovery.js`, `budgetCommandRecovery.test.js` |
| `docs/architecture` | `BUDGET_PHASE_1_CATALOG.json`, `BUDGET_PHASE_1_HANDOFF.md`, `BUDGET_PHASE_2_HANDOFF.md` |
| `server/controllers` | `budgetController.js`, `savingsController.js`, `settingsController.js` |
| `server` | `full_schema.sql` |
| `server/middleware` | `budgetCommand.js` |
| `server/migrations` | `067_budget_domain_foundations.sql`, `068_budget_command_identity.sql` |
| `server/routes` | `budgetRoutes.js`, `savingsRoutes.js` |
| `server/services` | `budgetActualSpending.js`, `budgetCategoryComposition.js`, `budgetCategoryLifecycle.js`, `budgetCategorySettings.js`, `budgetCloseReversal.js`, `budgetCommandIdentity.js`, `budgetExpenseResolution.js`, `budgetFingerprint.js`, `budgetLegacyRecovery.js`, `budgetMonthClose.js`, `budgetMonthCopy.js`, `budgetMonthState.js`, `budgetReallocation.js`, `budgetRecurringChanges.js`, `budgetRecurringInitialization.js`, `budgetReportingService.js`, `budgetReserveRetirement.js`, `budgetResolutionReversal.js`, `budgetReversal.js`, `budgetSavingsTransfer.js`, `budgetService.js` |
| `server/test` | `budgetCategorySettingsPostgres.local.test.js`, `budgetController.test.js`, `budgetDomainHttp.local.test.js`, `budgetRecoveryBrowser.local.test.js`, `fundedBudgetFoundation.test.js`, `fundedBudgetPostgres.local.test.js`, `ingestionCorePostgres.local.test.js`, `savingsSurplus.test.js`, `settingsRecurringBudget.test.js` |
| `server/test/helpers` | `refundEnvironment.js` |

**Expense classification and conservation.** Posted transactions, their void markers, original amounts and verified Savings cash links feed the JavaScript services. `budgetActualSpending.isEnvelopeExpense` excludes a void or already funded Savings cash leg from envelope actuals. The annual report, funded month, allocation, recurring, deficit, carry and Savings services share this classification. Cash reporting retains the actual account movement. The private composition view and the SQL projection retained for consistency support exact-range and independent conservation checks on the facts persisted with the receipt. The typed facts readers expose relational evidence. They make no source matching, allocation or disposition choice.

**Cutover prerequisites.** Keep the independently proposed 066 outside this branch. Recheck migration ordering, shared schema drift and the Shopping activation bundle at integration time. Before production, obtain separate read-only authorization to inventory actual definitions, grants, external writers, the single-household ownership claim, evidence for each assignment and collisions across namespaces. Fence old financial writers, back up and rehearse restore, apply matched schema/server/client under the fence, register new intents and verify authorized replay. An old client must receive a safe rejection. Reopening old keyless writes is outside the rollback procedure. Recovery after a new monetary post preserves its receipt, immutable history and ledger relationships.

## Next phase and individual acceptance

After explicit owner acceptance, Phase 3 would extend the existing signed funding ledger and JavaScript funding service for #94/#110. Separate commands cover adding an amount, deducting an amount and setting a desired total. Desired-total correction needs the current/proposed total and unallocated funding, required reason, confirmation, stale-preview checks and audited signed entries. All depend on the registered command and atomic persistence contract and must preserve category allocations and carryover. Shortfalls, authoritative income reconciliation and forecast approval retain their subsequent dependencies. #103 still requires complete Hebrew blocker navigation, refresh after settings changes, focus restoration and desktop/mobile owner verification. Each feature keeps its own evidence and acceptance. The wider #99 migration remains open.

## Current Release / Version gate

Release impact **Yes**. SemVer **Major** for the approved breaking Budget API contract, including older UUID clients. Candidate release **Pending under #110**. Coordinated grouping **#110, #94, #103 and the Budget portion of #99**. CHANGELOG **Unreleased / Changed**. Version bump **deferred to the owner**. Publication **out of scope**. Owner acceptance **Pending** for Phase 2 and each feature. Phase 3 requires separate owner approval.

## GitHub coordination

Registered-intent progress was recorded on [#110](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7483017322), [#94](https://github.com/OzAvrahami/finance-tracker/issues/94#issuecomment-7483018141) and [#103](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7483018743). Individual acceptance remains open. #99 retains its broader scope.

## Earlier verification and implementation records

The following records describe earlier iterations. The registration contract and ownership updates above supersede the earlier proposed contract, hold and release assessment.

### What the old database can prove

On a disposable upgrade, initializing a synthetic month under key A created an operation. Calling the same endpoint under a different valid key B returned the same successful month result. The implementation returned early because the month was already initialized. There was no operation with key B, no financial change on that second call and no source record from which 068 could recover B. Explicit legacy assignment of B refused with SQLSTATE 23514. Both B and a never-submitted UUID returned no receipt for the verified household owner. This case requires neither multiple users nor a UUID collision.

We also compared a historical 10 ILS addition with its legitimate keyed replay after a second 10 ILS addition. The original response showed 10 ILS available. The old replay showed 20 ILS available. Both refer to the same original entry. The keyed history proves who may recover the assigned entry and what was posted. It does not preserve the original HTTP response body. The forward code preserves that distinction. A legacy receipt contains the original operation ID, type and fingerprint. The original response field stays empty. Post-cutover receipts store the result committed alongside the effects.

**Cutover gate.** Where the upgrade sees a historical initialization, the proposed backend and database both decline execution or fencing of a previously unrecorded UUID. The caller cannot claim a historical identity by authenticating, knowing a UUID, or obtaining a negative receipt lookup. This guard also blocks legitimate new monetary commands on an affected upgraded database. It is a verification safeguard and makes that deployment **unfit for release**.

**Decision requested.** Approve a distinct post-cutover first-submission protocol. A new client would explicitly authorize an intent and obtain its new server-issued command identity before submitting financial effects. The issuance record would distinguish the post-cutover namespace and bind the authenticated actor, scope and canonical command digest. Intent creation itself must be safely repeatable from a stable client nonce. The client persists that identity before submitting, including across reloads. A previously unseen legacy UUID would be eligible only for evidence-based investigation. Recorded and assigned historical keys would retain authorized recovery. This changes the contract for old clients that already supply valid UUIDs. It also requires owner acceptance that historical success with no recorded key can remain permanently unverifiable. An alternative is to keep affected upgraded installations closed to new commands until an authorized source independently establishes complete historical request identities. The existence of such a source has not been verified. No first-submission protocol or production compatibility window has been selected.

### Ownership, callers and transaction boundaries

| Responsibility | Previous executable path and caller | Current JavaScript owner and database boundary | Verification and remaining work |
|---|---|---|---|
| Authorization, intent matching and recovery | The Budget service supplied a UUID for some keyless requests. Previously authenticated routes could reach the definer writers directly. | `budgetCommandIdentity` and `middleware/budgetCommand` validate the actor, scope, key and request digest. Receipt lookup, cancellation, uniqueness and the typed write use a locked operation key. The singleton authority requires separately trusted provisioning. | Two synthetic Auth users, rejected cross-user receipt lookup, replay, cancellation and history, SQL-side unassigned owner checks, same-key concurrent commit, transaction rollback and the first-submission gate. |
| Funding and month composition | Manual funding and the SQL-funded month result were called by the Budget API and nested write results. | `manualFundingEffect` and `budgetMonthState` own the manual decision, month totals, allocations, actual/deficit and cash bridge result from versioned facts. Exact decimal arithmetic is applied to signed amounts. `persist_manual_budget_funding` writes one operation and one entry. | Prior public month results compared to JS, including a seeded active Shopping database. The composition views, classification, histories and several subordinate previews remain SQL dependencies. |
| Category lifecycle | Establish, set amount, remove and reactivate RPCs, including compatibility POST/DELETE. | `budgetCategoryLifecycle` checks active or retained funding, adequate unallocated funds and spent funding. One typed persistence function locks and compares the original facts, then writes the operation, movement and lifecycle event. | Identical pre/post category and funding snapshots, matching operation fingerprints, no-op adjustment, 12.34 ILS inactive retained and reactivation. Further compatibility replay cases need acceptance. |
| Recurring initialization | The public recurring preview fed the funded month. Its matching writer separately selected openings for the month. | `budgetRecurringInitialization` computes eligibility, pending categories, override precedence, fallback, shortfall and openings. SQL supplies the Jerusalem calendar month, facts in stable order and guarded root/opening/lifecycle/effect persistence. | Preview/commit parity, insufficient funds, funded override provenance, initialized no-op with its own post-cutover receipt. Recurring Settings, override changes and multi-month propagation still need extraction. |
| Month copy | `copy_funded_budget_month`, Budget copy route, original target and source state readers. | `budgetMonthCopy` decides eligible rows, skipped overrides, establishment, reactivation and net funding. One typed writer locks transactions and both months in stable order, compares facts and posts the root and dependent rows. | Synthetic pre/post destination state and immutable retry. Full copy edge-case parity remains a release prerequisite. |
| Reallocation, deficits, unbudgeted expense | Separate preview/apply/reverse functions and their mounted HTTP/API callers. | The new command boundary supplies identity and authorization. The underlying SQL still decides eligibility, legs, shortfall capacity and reversal. | Extraction, tested stale snapshots and verified retirement remain open. |
| Carryover, disposition, month close and Savings | Existing transfer/apply/reverse trees, cash confirmations, named Savings and Savings opening overlap. | The adapter binds the external keys for Budget-linked commands. Opening and correction may have derived reserve roots. The upgrade cross-references Savings command IDs and Budget roots, and guards historical cross-command reuse. | Financial decisions remain SQL. The affected Savings correction paths, cross-domain lock ordering, legacy child aliases, conflicting intents and failure injection still require dedicated cutover verification. No #103 feature acceptance is claimed. |

The authority scope UUID is separate from the authentication actor UUID. #63 owns the broader tenant/owner model, #70 owns tenant-isolated Budget accounting and #72 owns tenant-isolated Savings. 068 does not provision tenants, infer historical owners, or move those Issues.

The [machine-readable catalog](BUDGET_PHASE_1_CATALOG.json) retains the original SQL/application callers and maps them to the proposed disposition. Forward-only 068 removes the public manual-funding, four category-lifecycle, month-copy, recurring-preview and recurring-initialization definitions. It replaces the funded-month result with a versioned facts projection and renames the two Savings writers behind their scoped access checks. PostgREST grants on still-needed older workflows are restricted to the adapter. Those workflows still own their original decisions. Existing financial tables, operation IDs, root/leg relationships and request fingerprints remain authoritative.

### HTTP and browser contract

The covered Budget POST/PUT/PATCH/DELETE routes require a non-nil UUID in `request_key`. This includes the old upsert, copy and delete routes, initialization, overrides, reallocations, deficit and unbudgeted resolution, reversals and month close. The Savings surplus apply/reverse and reserve-affecting opening/correction paths share the boundary. Plain reports, previews and Settings policy reads do not require a monetary key. The standalone Settings recurring-default mutation only inserts, updates or deletes configuration. The combined month-and-default propagation command can change funded amounts and requires a key. Existing route methods and paths remain available. New receipt endpoints are `GET /api/budgets/funded/receipts/:key` and `POST /api/budgets/funded/receipts/:key/cancel`.

Missing/invalid identity returns 400 before writing. Absent authority returns 403. A changed post-cutover HTTP intent with the same key conflicts. An unchanged authorized retry returns the stored result even after later changes. The retrieval endpoint returns 202 for an unconfirmed key under an authorized principal. Only a confirmed receipt or a cancellation serialized against the original key settles an unknown result. Distinct confirmed operations may have identical monetary inputs. A verified historical operation is labelled historical. No degraded keyless write mode is proposed.

The browser stores the UUID and a digest under the authenticated actor. Web Locks coordinate submissions across same-origin tabs. The recovery panel supplies Hebrew status, recheck and cancellation. Pending input survives remount and navigation without storing financial payloads. Clearing origin storage loses the browser pointer; server-side receipts and ownership remain durable. Browser storage and a lock-capable secure context are prerequisites for this draft. Desktop Chrome restart was verified against the real local app. Mobile/device acceptance and stale, concurrent cross-domain cases remain open.

### Deployment, compatibility and verification gates

1. Keep 066 with #109. Recheck local and remote tips, the actual landed migration history and the shared schema appendix before merge. 067 and proposed 068 were tested against canonical reference paths and activated Shopping definitions. #97 and #98 retain their separate migration-history and fresh-bootstrap responsibilities.
2. Obtain separate production **read-only** approval to verify the single-household assumption, historical principals, actual callers and grants, migration drift and whether independent request evidence exists. Stop on evidence of multiple historical owners. No database size, external caller or owner identity is inferred from disposable evidence.
3. After owner decisions and all regression gates, fence all writers before matched schema, trusted authority provisioning, backend, client and schema-cache activation. Provision a distinct stable scope UUID and an authenticated actor through a trusted DBA procedure. Assign only evidenced legacy keys. Use a non-sensitive evidence reference. No production ID is in the repository. The default schema installs zero owners.
4. Failed migration transactions roll back. Unknown financial outcomes use their original identity and authoritative evidence. Keep a writer fence during any app/schema rollback; preserve committed receipts, historical mappings, cancellation markers and effects. Reintroducing old keyless writers after accepting new receipts would invalidate the guarantee. Rehearse roll-forward and restoration in a disposable environment before reopening.
5. Phase 2 remains incomplete. Phase 3 would add signed funding adjustments and desired-total correction, stale previews and audited supported-versus-posted shortfalls after Phase 2 extraction, verification and owner approval. Income forecasting, durable transaction-lifecycle reconciliation and final-income month close require their later gates. #103's Hebrew blocker explanations, navigation and visual acceptance remain individually open.

### Release / Version gate

| Field | Decision |
|---|---|
| Release impact | Yes. Budget financial-write clients and the schema/backend deployment contract change. |
| SemVer impact | Major if shipped as proposed. Previously valid keyless clients lose write capability. An explicit first-submission protocol would also affect clients already sending UUIDs. |
| Candidate release | Pending under #110. |
| Grouping | Proposed #110, #94 and #103, with Budget-only progress under #99. Formal release membership remains pending. #109 is independent. |
| CHANGELOG status | Updated under Unreleased / Changed. |
| Version-bump status | Deferred to the owner under #110 after compatibility and acceptance. |
| Publication status | Out of scope. |
| Owner verification / acceptance | Phase 1 accepted. This Phase 2 continuation and each feature's individual acceptance remain pending. |

### Verification of the identity and ownership foundation

| Required case | Evidence and limits |
|---|---|
| 1, 4, 6 and 7. Same 10 ILS after lost reply, concurrent identical calls, separately authorized identical commands, authoritative recovery | PostgreSQL 16 committed one 10 ILS entry for repeated/concurrent submission. HTTP re-read the first committed 10 ILS snapshot after two independent entries had reached 20 ILS. |
| 2, 3 and 5. Missing, malformed or changed identity/payload | Real Express/Auth/PostgREST returned 400 on missing/malformed keys and 409 on conflicting amount. Row and amount assertions verify no additional funding. |
| 8, 11 and 12. Failure before commit, stale preview and atomic rollback | Injected exception after effect/receipt insertion rolled both back. The same original key subsequently succeeded. The guarded category change rejected changed funding facts with 40001 and left zero operation and receipt rows. Historical Budget regression covers stale multi-record workflows on their original SQL implementation. |
| 9 and 10. Reopen and unknown result | Browser transport tests exercise two clicks, same-origin keyed persistence, redacted storage and blocking another amount. Mounted Hebrew panel remains pending across remount on 202, then clears only after a matching positive receipt. Headless desktop Chrome also lost the HTTP response after a real commit, closed its persistent context, reopened the same profile, recovered via the original receipt and verified one 10 ILS ledger entry. Mobile and owner-device acceptance remain pending. |
| 13 and 14. Historical contract and unauthorized recovery | An unassigned legacy key cannot be claimed. A designated, explicitly assigned owner can read its original ID and replay confirmed historical funding without changing old rows. Two real Auth principals tested separate access to history, replay, receipt and cancellation. A legacy Savings opening retained its derived Budget reserve relationships; a new opening settled just once. No unrecorded historical UUID was fabricated. |
| 15. All migrated callers | Per-route inventory, shared transport tests, controller regression, live manual funding path and selected Savings coverage. Full end-to-end verification of every write family and all previously keyed clients still depends on the cutover decision. |

### Verification limitations discovered in this continuation

The initial server run was 734/735. The Savings controller test lacked the injected authorized command client. The initial frontend run was 864/866. Two synchronous wrapper mocks still assumed submission before asynchronous session and identity persistence. The updated fixtures exercise the new call contracts. The focused frontend rerun passed 24/24. The complete server and frontend suites subsequently passed.

The first combined LF run passed 152 of 153. The failing fresh-schema assertion still required the removed `remove_funded_budget` signature. Its successor now checks retirement **and** the replacement persistence, command and initialization signatures. The next combined LF run passed the updated fresh-schema assertion and passed 152 of 153 overall. The failure was the ingestion bulk replay assertion at line 129 in that run's fixture. All 50 new items had posted and the count was 58 after the earlier eight successful items. The replay summary returned 23 acknowledged duplicates where the test expected 50. At this failure the test did not record the per-item summary or the final independent count. There is no evidence of 27 extra postings or lost transactions. The original 50-item case passed on its subsequent isolated real-database repeat. The test now includes synthetic batch status, slow/pending/errored RPC stages and an independent committed-row count on mismatch. No timeout or financial assertion was relaxed.

The historical Phase 1 `persistence_unavailable / commit_state=unknown` remains a separate observation with undetermined cause. Controlled loss after a commit still recovered the original posting. The raw Windows Savings clean-install test also reproduced the known unchanged migration 064 CRLF anchor failure. The historical migration remains byte-identical to the Git blob after normalizing checkout EOL. Canonical LF reproduction uses a separate ignored mirror and keeps both the original ignored Phase 1 fixture and the working tree intact.

Adding a direct privilege assertion exposed that the reusable HTTP fixture granted the service role all table privileges **after** loading the schema. Budget's HTTP tests now select the actual schema ACLs. The final strict HTTP run verified RLS on both new tables, denied direct table access and public RPC access, and exercised the application as two real local Auth users. Direct legacy-assignment privileges remain restricted to the trusted operator.

The repository Savings release harness initially wrote 21 synthetic evidence files to the Windows temporary directory. All 21 were copied into the feature worktree's ignored test cache and verified by SHA-256 before the original files and empty temporary directory were removed. Subsequent release rehearsals direct their process temporary directory into the worktree. No other worktree or tracked file outside this branch was modified.

### Changed-file inventory

The table covers all unstaged tracked and untracked repository files relative to the approved baseline, including earlier accepted work. Generated caches and disposable databases are excluded.

| Directory | Changed files |
|---|---|
| Repository root | `CHANGELOG.md` |
| client/src/components | `Layout.jsx`, `BudgetCommandRecovery.jsx`, `BudgetCommandRecovery.test.jsx` |
| client/src/pages/AnnualSummary | `AnnualSummary.test.jsx` |
| client/src/pages/Budget | `Budget.jsx`, `Budget.test.jsx` |
| client/src/services | `api.js`, `api.test.js`, `budgetCommandRecovery.js`, `budgetCommandRecovery.test.js` |
| docs/architecture | `BUDGET_PHASE_1_CATALOG.json`, `BUDGET_PHASE_1_HANDOFF.md`, `BUDGET_PHASE_2_HANDOFF.md` |
| server | `full_schema.sql` |
| server/controllers | `budgetController.js`, `savingsController.js`, `settingsController.js` |
| server/middleware | `budgetCommand.js` |
| server/migrations | `067_budget_domain_foundations.sql`, `068_budget_command_identity.sql` |
| server/routes | `budgetRoutes.js`, `savingsRoutes.js` |
| server/services | `budgetService.js`, `budgetCategoryLifecycle.js`, `budgetCategorySettings.js`, `budgetCommandIdentity.js`, `budgetMonthCopy.js`, `budgetMonthState.js`, `budgetRecurringInitialization.js`, `budgetReportingService.js` |
| server/test | `budgetController.test.js`, `fundedBudgetFoundation.test.js`, `fundedBudgetPostgres.local.test.js`, `ingestionCorePostgres.local.test.js`, `savingsSurplus.test.js`, `settingsRecurringBudget.test.js`, `budgetCategorySettingsPostgres.local.test.js`, `budgetDomainHttp.local.test.js` |

Additional verification files include `server/test/budgetRecoveryBrowser.local.test.js` and `server/test/helpers/refundEnvironment.js`. The reusable local Auth fixture now offers the original schema privileges for Budget verification. The separate manual-refund harness retains its own configured permissions.

For the browser reproduction, point `BUDGET_PLAYWRIGHT_MODULE` at an installed `playwright-core` module, set process TEMP and TMP to an ignored worktree-local test directory and run `node --test server/test/budgetRecoveryBrowser.local.test.js`. The verification used playwright-core 1.60.0, installed only as ignored test tooling, and a persistent synthetic Chrome profile. The loopback backend used the schema's actual grants.

### GitHub progress

The 43 unchecked acceptance items on #110 and eight each on #94 and #103 remain open. The three Project items stayed In Progress. The broader #99 remained open in Verify and its priority was untouched. No candidate was assigned. [#110 ownership and cutover](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7480707720) · [#94 funding evidence](https://github.com/OzAvrahami/finance-tracker/issues/94#issuecomment-7480708403) · [#103 dependency and UX status](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7480708962)

### Earlier Phase 2 records

The dated evidence below predates the accepted legacy-owner decision and the proposed 068. The current handoff and release assessment above supersede its open decisions and its provisional SemVer estimate.


7 December 2026 · #110, #94, #103 and Budget-only #99 · **Partial implementation. Owner decision required before the ledger cutover.**

The approved worktree is `D:\code\finance-tracker-worktree\budget-income-funding` on `feat/budget-income-funding`. HEAD, primary main and remote main were `e9e1881e44ad909b870e99bd182a942e362fdaca`. The two untracked Phase 1 documents and the ignored Git-blob test fixture were present before edits. The original inventory remains in [the Phase 1 catalog](BUDGET_PHASE_1_CATALOG.json). Its `phase_2` overlay identifies the changes to that baseline. All product changes in this handoff are local and unstaged.

## Continuation gate for historical command ownership

The owner accepted the delivered Phase 2 slices and approved mandatory durable request identity for every monetary Budget command. The keyless compatibility option in the original handoff is superseded. The proposed API change removes previously accepted input and has Major SemVer impact. The version and release candidate remain unassigned.

The existing API authenticates a Supabase user before mounting Budget routes. The canonical Budget operation stores a globally unique request key, fingerprint, operation type, month and provenance. Its schema and the operation history view contain no actor or household identity. The repository's [authentication decision](DECISIONS.md) documents this single-user data model. A valid JWT proves who is asking now. The stored key and fingerprint identify a command but do not establish which user may retrieve or replay a pre-cutover operation.

**Owner authorization needed before implementing historical receipt access.** Proposed policy: at cutover, explicitly designate the verified owner of the legacy Budget. Allow that owner to recover existing receipts without changing the original operations, keys or fingerprints. Bind new commands to the verified authenticated actor in the same transaction as their effects. Deny another actor's lookup or replay without disclosing the command. If ownership of a historical operation cannot be established, preserve the record and block automatic recovery pending explicit assignment. Never grant ownership to the first claimant. If more than one historical owner exists, the owner must approve an evidence-backed mapping instead of a blanket assignment. No production lookup or disclosure of a user ID is necessary for this design decision.

The original Phase 2 measurements below remain historical evidence. The continuation investigation used local source and the existing inventory. No financial command or schema cutover was performed. Phase 2 remains open and Phase 3 remains unauthorized.

## Original monetary-command investigation

In a disposable database, a service adapter committed a ₪10 manual addition and discarded its response. Repeating the original client-generated request key left one funding entry of ₪10. Running the same experiment without a client key posted two more entries of ₪10. The existing normal add route accepts an omitted key and `budgetService` generates a new UUID on every delivery. Real HTTP reproduced the same total of three entries and ₪30 across the two experiments. Reuse of the keyed identity with a different amount returned HTTP 409.

The two identical keyless bodies can describe either a retry or an independently intended second addition. Amount, month, source, timestamp proximity and a payload hash cannot distinguish those intentions. The existing open manual-funding form now retains the key for its submitted payload across a failed response and clears it after success or explicit dismissal. A successfully completed second identical addition gets a fresh key. Reload, dismissal and programmatic keyless clients still need an explicit recovery contract. Several other live Budget forms generate keys at submission time. The database has financial provenance once the operation commits. The sender needs the corresponding identity before it sends the money command to recover it reliably.

**Recommended owner decision.** Require a durable client-generated key, or a server-issued intent ID obtained before submission, on retryable monetary commands. Preserve existing stored keys, payload fingerprints and operation identities. Decide whether keyless legacy writers may continue as single-delivery callers with mandatory manual history reconciliation after an uncertain response, or must obtain an identity before their first financial write. Making the key mandatory on the existing route changes its public contract. Enabling automatic replay of keyless commands permits duplicate funding. A policy decision and caller rollout are needed before a coordinated write cutover. No duplicate financial writes were made outside synthetic tests.

## Ownership and transaction boundaries

| Area | Original authority and callers | Implemented owner and persistence boundary | Evidence or outstanding dependency |
|---|---|---|---|
| Annual summary and monthly category matrix | Two controller reads of `budget_month_category_actuals` and `budget_category_state`, plus annual cash reads through `transactions_filtered`. The catalog found no active source SQL consumer of the monthly actuals view. | `budgetReportingService` groups eligible transactions by reporting month and category in JavaScript. It sums arbitrary-scale signed decimals and rounds each group once to the previous numeric(18,2) boundary. It composes eligible and unbudgeted spending, cash bridge, retained historical categories, monthly cells and yearly totals. `budget_report_facts` uses one stable SQL statement for the year, including the optional cash projection. | The forward migration drops the old monthly reporting view. Exact-cent parity covers signed fractions, refunds, null categories, IDs above the JavaScript safe integer limit and 1,010 rows in one month. Read-response size scales with annual household activity. Establish the operating envelope before activation. |
| Cash and funded Savings classification | `budget_actual_transactions`, cash `transactions_filtered`, funded category composition and SQL close/funding callers | The report reads these existing authoritative classifications. The facts function projects bounded dates, text amounts and Savings flags. | The shared eligibility function and underlying composition views still contain SQL policy. Their financial callers make a separate read-only replacement insufficient. |
| Settings category list | `settingsController.getCategories` performed three separate reads and attached recurring amounts and policy destinations | One stable `budget_settings_category_facts()` projects category, recurring and optional policy records. `budgetCategorySettings.getCategoriesWithBudgetSettings` shapes the existing response with exact money, nullable destinations and lossless category identity. | Both read views remain relational inputs. No category filter or automatic policy selection was introduced. |
| Unused-balance setting | `set_budget_unused_balance_policy(bigint,text)` called the three-argument overload. Settings was the application caller. | `budgetCategorySettings.decideUnusedBalancePolicy` checks active expense classification, destination intent, allowed choices and active named Savings evidence. The old two-argument implicit removal guard is preserved. `budget_policy_facts` reads decision inputs. `persist_budget_policy` locks in established order, checks expected facts and writes one desired configuration. | Both old setter overloads are dropped in proposed 067. Both schema paths agree with the old decisions on the same fixtures. Named destination replacement, conflicting concurrent writers, stale version and failure rollback are covered. |
| Stored relationships and permissions | Existing FKs, allowed-value and destination checks, validation trigger, role grants and RLS | Keep relational checks, including the guard on the stored Savings reference. The JS decision owns the allowed workflow. SQL never chooses the destination or default. New RPCs are service-role-only with explicit search paths. | Read committed. Lock transactions then unused-balance policies, then the referenced category and requested account. Re-read facts after locking. Mismatch returns 40001 / HTTP 409, and the owner can refresh. No financial ledger write occurs in a settings save. |
| Manual funding intent | Existing UI regenerated submission keys. `budgetService` calls `add_manual_budget_funding`, which owns posting, fingerprint and conservation checks. | Open-form retries retain their identity. The ledger, balances and SQL write contract are untouched. | Database and real HTTP replay experiments above. Browser regression distinguishes retry from a later intentional addition. |
| Funded-month read, funding totals, allocation, lifecycle and copy | `get_funded_budget_month`, `budget_month_funding_state`, `budget_category_state`, composition and existing mutators | Pending. Twenty baseline SQL caller signatures consume the funded-month routine. Migrate the shared decision and the dependent commands together behind guarded, atomic effects. | Keep retained allocations, request-key conflict detection, stable order of locks, exact money and snapshots on the original paths until parity and recovery hold. |
| Recurring initialization, monthly overrides and propagation | `capture_budget_month_recurring_update`, recurring/override previews, initialization and the combined writer | Pending. The public propagation preview delegates to the same capture function as the atomic writer. The combined writer also calls the recurring setter. | Keep stale fingerprints, all-or-nothing future months and historical openings until the coupled cutover. |
| Deficits, reallocations and unbudgeted resolution | Funding source rows, preview/apply pairs, typed root and leg records, Savings and reverse workflows | Pending. Application Policy must move into cohesive JS decisions, with one transaction for every leg, provenance record and root. | The legacy suite covers insufficient funds, concurrent operations, negative actuals, exact values, rollback and retry. It establishes the oracle for the pending migration. |
| Carryover, month close, dispositions, reversals, Savings links | Candidate rows and close/apply/reverse share original SQL previews, account confirmation and transfer safeguards | Pending. Preserve source and destination locks, stale material, linked Savings/cash rows and compensating reversals. | #103 blocker text, navigation, focus, mobile and completed-versus-preview acceptance still require separate delivery. Zero-transfer income finalization belongs to the later coordinated scope. |

The [per-object overlay](BUDGET_PHASE_1_CATALOG.json) links definitions, app/SQL callers, retained primitives and the test suites. All original ledger tables, identifiers, FKs, operation trees and Savings links remain in place. Some protected action routes already require a key and fingerprint. The keyless ambiguity was demonstrated specifically on manual funding. It affects the common funding total consumed by allocations, deficit resolution and close. Every original routine outside the two retired setter signatures keeps its baseline implementation in this proposal. This is partial progress on #99.

## Migration, compatibility and recovery

Proposed `server/migrations/067_budget_domain_foundations.sql` and its matching appendix to `server/full_schema.sql` install four typed RPCs, drop two setter signatures and drop one read view. There is no table migration, backfill or change to historical money. The migration runs in one transaction and bounds DDL lock waits. No database orchestration trigger was introduced.

The original 20 local branches and 18 live remote branches covered 23 distinct tips. No tip contained a numbered 066 or 067 migration. The separate #109 worktree has an uncommitted `066_household_inventory.sql`. The observed changed-file overlap with #109 was `CHANGELOG.md`. Recheck the shared schema appendix, numbered migration identity and chronology when either branch lands. #109 and its draft have no place in this release grouping. Issue #97 owns the applied-history workflow. Issue #98 owns the wider fresh-bootstrap baseline.

A disposable PostgreSQL 16 database received the fresh LF schema. A sibling received the pre-067 reference followed by the standalone forward migration. JS decisions matched the old setter and old monthly SQL aggregates on identical synthetic data. The separate Shopping rehearsal installed the hash-pinned 059 baseline, the guarded 060–063 bundle, its 065 checkout and 064, then 067. A seeded funded month with manual funds, an allocation and a saved policy retained the same full month JSON. The Shopping function-definition digest also matched. The consolidated reference has a historical Shopping stub, so that additional rehearsal exercises a different upgrade path. The uncommitted 066 draft was neither applied nor edited.

Before eventual rollout, separate production read-only authorization is required for live definition/ACL fingerprints, RLS, dependent views and functions, external callers and scheduled/reporting consumers of the retired names. Establish which financial writers can arrive without durable identity. Verify effective migration history through 065/066, accepted row scales, yearly report volume and the installed Budget/Savings shape. Coordinate a fenced backend/schema cutover since the old backend calls the retired names and the new backend calls 067. Rehearse service-role PostgREST schema reload, smoke readers and a confirmed synthetic configuration edit first. No production access was used.

On failed DDL the transaction rolls back. After a committed cutover, fence calls and restore the three prior object definitions and grants from the verified baseline alongside the compatible backend, or roll forward with an owner-reviewed corrective migration. Verify funding entries and operation history before reopening. Never undo legitimate settings changes or reconstruct balances from forecasts. An uncertain money command must be correlated with its original financial identity before replay.

## Baseline failure investigations

**Migration 064.** The unchanged raw Windows funded fresh-schema test failed again with `064 owner-link patch anchor mismatch`. Git's LF schema at the original HEAD is 1,825,309 bytes (SHA-256 `a00c8af090502bd29b2968aff4df812de1066d1f25a8cb0a90f4be0f4af004e4`). The original checkout contained 28,150 CRLF pairs and 1,853,459 bytes (SHA-256 `e1ff5fe641721add450bd26d9bf82b0c1f1bf8fafceee2a29a3d1c0e22a5e894`). The 064 blob is 6,059 bytes (SHA-256 `de4276644a48c6b23852797f5c62dd3752be5736910e4a993b5bea6fc95e0217`). Its checkout is 6,143 bytes with 84 CRLF pairs (SHA-256 `b49be5a1e74cad490e32a33156839d3e0a90dc4372ffcb06179708f59f9837b6`). CRLF-to-LF normalization reproduces the Git bytes. The migration searches for an exact multiline function-body anchor. Raw checkout text and canonical text yield different stored function strings.

For the unchanged baseline, use `git ls-tree -r --name-only -z HEAD -- server shared docs/operations/sql` to enumerate paths. Read each file with `git cat-file blob HEAD:<path>` using binary subprocess output and write those bytes to the corresponding path in a separate ignored feature-worktree test fixture. Check its SHA-256 against the binary blob before running tests. On Windows, extracting a Git archive can materialize CRLF even when the Git index contains LF. Set `NODE_PATH` to the feature worktree's `server/node_modules`, set TEMP and TMP to a feature-worktree cache, and run the three local test files above with `node --test --test-concurrency=1`. The preserved Phase 1 fixture already contains the verified blobs. For uncommitted code, mirror files reported by `git ls-files --cached --others --exclude-standard -- server shared docs/operations/sql` under a separate local cache. Replace CRLF with LF in SQL and source text only. Run the same entry points against that mirror. This avoids any checkout-wide EOL change. **Separate harness proposal** for #98: use the existing `normalizeSql` helper when the historical funded fixture loads its full-schema input, and assert the original anchor and failure on actual schema drift. The historical migration and its loader have not been patched here.

**Ingestion unknown commit.** The Phase 1 combined result was 150/152. Its first synthetic external receipt returned `{"outcome":"retryable_failure","accepted":false,"financial_posted":null,"retryable":true,"reason_code":"persistence_unavailable","commit_state":"unknown"}`, where the test expected `created`. There was no original RPC-stage timing, database error or independent committed-row count. `boundedCommand` races each snapshot and commit RPC against 5,000 ms. The disposable psql adapter's Promise has no abort signal. Timeout, transport loss and some DB errors all produce the public unknown state. The original 6,086.83 ms was elapsed test time, not measured duration of the commit.

The unchanged isolated rerun returned snapshot/commit successfully. Its four commit times were 421, 296, 322 and 335 ms. The unchanged LF combined repeat passed 152/152. Its commits took 347, 243, 260 and 284 ms for creation, same-key replay, conflicting evidence and a distinct same-source purchase. Controlled loss **after a real commit** produced the original public unknown result, one posted transaction and successful frozen-key recovery to the same transaction ID. The diagnostics now capture RPC name, time, SQLSTATE/exit or pending state, and an independent count at a future failure of the original assertion. The historical cause remains undetermined. There is no evidence assigning it specifically to resource contention, isolation or a timeout. The experiment demonstrates why repeating a financial write under a new key is unsafe.

## Verification and inventory

| Verification | Observed result |
|---|---|
| Original baseline, Windows raw checkout | 150/152 in Phase 1. The 064 CRLF failure reproduced again on the original raw checkout. Historical ingestion cause remains open. |
| Original baseline, canonical Git LF | 152/152, funded Budget + ingestion core + Savings surplus run serially. The isolated original ingestion case passed as well. |
| Feature-worktree LF integration run | 153/153 in the same three suites, including forced loss of the committed reply. The run used an earlier 067 draft. After the final changes, the funded fresh-bootstrap assertion passed again with the exact final LF schema and both current ingestion diagnostic cases passed. |
| Canonical server | 735/735 via `npm --prefix server test`. Includes existing Budget controller, Settings, exact-money and reporting contracts. |
| Full client | 866/866 across 61 files. Budget, Settings and Budget/Transactions navigation also passed 110/110. The first broader run exposed a date-sensitive Annual Summary test (864/865). December's accessible header includes its in-progress label. The existing range assertion now uses a fixed September date and a second test exercises the actual December label. Both the complete Annual Summary file (21/21) and the full suite were rerun. |
| Forward SQL and local application HTTP | 7/7 across `budgetCategorySettingsPostgres.local.test.js` and `budgetDomainHttp.local.test.js`. Includes fresh/upgrade parity, real lock contention, rollback, role permissions, named Savings, receipt identity and an authenticated PostgREST path. An initial least-privilege test caught a denied base-table read (42501). The final facts projection has bounded definer privileges and explicit role grants. The real application route and minimal-role fixture both passed. |
| Ingestion and adjacent integrations | 9/9 in the independent PostgreSQL 17 FX/HTTP/Auth/PostgREST suite. The original exact-cash and new lost-reply tests also passed together, 2/2. |
| Activated Shopping and final 067 | Passed on a guarded disposable fixture with the hash-pinned 059 baseline. Full funded-month JSON, saved policy and the Shopping routine digest survived the forward migration. |
| Source and Git | No controller or service references the retired two setter signatures or old monthly reporting view. The final migration equals the LF-normalized final schema appendix. Historical 064 and earlier schema content were preserved. Staged diff empty. |

For local reproduction use `npm --prefix server test`, `npm --prefix client test -- --maxWorkers=2` with loopback Vite Supabase configuration, and the explicit `node --test --test-concurrency=1` commands above. Run the new database suite and Budget HTTP suite directly from the worktree. Their synthetic schema loaders normalize SQL. Logs, RPC timing traces and the guarded Shopping rehearsal driver are under the ignored `server/node_modules/.cache/budget-phase2` directory. The original Phase 1 Git-blob fixture was preserved. Desktop/mobile owner acceptance for the future #103 interaction and the remaining Budget architectural migration remain pending.

| Changed files | Purpose |
|---|---|
| `server/services/budgetReportingService.js`, `server/controllers/budgetController.js` | Stable report facts, exact expense aggregation, cash and category summaries, existing HTTP routes |
| `server/services/budgetCategorySettings.js`, `server/controllers/settingsController.js` | Category settings composition, eligibility decisions and guarded persistence |
| `server/migrations/067_budget_domain_foundations.sql`, `server/full_schema.sql` | Proposed forward definition and matching schema appendix |
| `client/src/pages/Budget/Budget.jsx`, `client/src/pages/Budget/Budget.test.jsx` | Stable identity for same open-form retry and distinct intent after success |
| `client/src/pages/AnnualSummary/AnnualSummary.test.jsx` | Deterministic monthly matrix ranges and separate December in-progress coverage |
| `server/test/budgetController.test.js`, `server/test/settingsRecurringBudget.test.js` | Verify new internal call contracts while retaining public behavior and precision assertions |
| `server/test/budgetCategorySettingsPostgres.local.test.js`, `server/test/budgetDomainHttp.local.test.js` | Real old/new decisions, concurrency, rollback, role grants, anonymous replay and HTTP contracts |
| `server/test/ingestionCorePostgres.local.test.js` | Controlled unknown-commit recovery and future diagnostic evidence |
| `docs/architecture/BUDGET_PHASE_1_HANDOFF.md`, `docs/architecture/BUDGET_PHASE_1_CATALOG.json`, this document and `CHANGELOG.md` | Baseline preservation, per-rule ownership, gate evidence and Unreleased entry |

## GitHub and release gate

#110, #94 and #103 remain individually open and In Progress. Their 43, 8 and 8 unchecked acceptance items respectively were verified after the progress updates. The individual updates are recorded on [#110](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7479100542), [#94](https://github.com/OzAvrahami/finance-tracker/issues/94#issuecomment-7479101151) and [#103](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7479101669). #99 remains open in Verify at P1 — High. No release version has been assigned.

| Gate | Status |
|---|---|
| Release impact | Yes. Reporting consistency, Settings persistence and safe form retries affect shipped behavior and require matched schema/backend deployment. |
| SemVer impact | Patch for the implemented compatibility fixes. Expected Minor for the coordinated feature. Reassess if an existing financial API loses keyless first-submission support. |
| Candidate release | Pending under #110. |
| Grouping | Proposed #110, #94 and #103 with Budget-only progress under #99. Formal candidate membership remains pending. |
| CHANGELOG | Updated under Unreleased / Changed. |
| Version bump | Deferred to owner-led release preparation under #110 after final scope and compatibility approval. |
| Publication | Out of scope. |
| Owner verification / acceptance | Phase 1 accepted. Phase 2 remains partial and pending owner review. Feature acceptance remains pending for each issue. |

**Order after this gate.** First resolve the monetary request-identity contract and finish the remaining Phase 2 ownership rows with same-facts parity, rollback and unknown-commit tests. Retire each superseded financial SQL workflow only after its callers have moved. Phase 3 would then implement the unified funding ledger operations for #94/#110, including signed additions and reductions, desired-total correction previews, explicit reasons, stale protection and audited outstanding reductions. The supported-versus-posted invariant preserves allocations, independent manual funds and carryover. Durable same-transaction invalidation across all receipt mutation paths precedes income-funding activation. Forecast approvals, source matching, final income snapshots and #103 blocker UX still require their later gates. The owner has authorized none of these subsequent phases.

No staging, commit, push, merge, rebase, deployment, version change, release, production inspection or production write occurred. No other branch, worktree or stash was changed. The owner performs Git commits.
