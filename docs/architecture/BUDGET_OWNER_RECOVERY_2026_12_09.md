# Owner-review infrastructure recovery

**Recovered on 9 December 2026.** All four original owner-review households are available through the normal Vite frontend, Express backend, Auth, PostgREST and PostgreSQL. A fresh Chrome session signed in at each original frontend address, reopened the requested Budget month, rendered the monthly Budget heading and received its authenticated dashboard response.

| Household | Working frontend | Express health | Gateway | Transactions / Budget operations / Budget receipts |
|---|---|---|---|---|
| December after salary | [Open December](http://127.0.0.1:60490/budget?month=2026-12) | [57321](http://127.0.0.1:57321/health) | 127.0.0.1:57575 | 8 / 15 / 10 |
| Finalization before final income review | [Open November finalization](http://127.0.0.1:60491/budget?month=2026-11) | [57320](http://127.0.0.1:57320/health) | 127.0.0.1:57576 | 2 / 4 / 5 |
| Historical return after reversal | [Open November history](http://127.0.0.1:60489/budget?month=2026-11) | [57322](http://127.0.0.1:57322/health) | 127.0.0.1:57577 | 1 / 8 / 4 |
| AC28 historical Savings attribution | [Open November attribution](http://127.0.0.1:55005/budget?month=2026-11) | [55008](http://127.0.0.1:55008/health) | 127.0.0.1:57578 | 4 / 5 / 4 |

Use the existing synthetic login in the [owner rehearsal guide](BUDGET_OWNER_REHEARSAL_HE.md). The frontend and Express addresses are the original ones. The loopback gateway ports were allocated when the app processes were reattached.

## Host, instance and storage evidence

The Hyper-V Host Compute Service (`vmcompute`) was running. Docker reported context `desktop-linux`. Its Linux server initially answered as 27.5.1, the named pipe disappeared, and Docker Desktop Installer/Updater processes were visible. The engine next reported 29.9.3 and then 29.10.1. During this transition the owner containers stopped again. The recovery started the same containers after the engine came back. The final Docker Desktop status was running and the Linux engine served all four stacks. The Windows `com.docker.service` helper had reported stopped while `vmcompute` and the WSL Docker distribution were running. No desktop, host-service, Windows or WSL restart was requested by this recovery.

The pre-outage holder register supplied the instance UUID, original container names and manifest SHA-256. All four manifests matched both saved identity checks before attachment. For each database we inspected its existing network and the named Docker volume already mounted at `/var/lib/postgresql/data`. Each row below refers to the existing `finance-refund-<suffix>` network and its `-db`, `-auth` and `-rest` containers. All twelve were running at handoff.

| Household | Network suffix | Original database container ID (short) | Existing PostgreSQL volume | PostgreSQL system identifier |
|---|---:|---|---|---|
| December | 42052 | `d3001820da1e` | `7d0d2f089d379df83bd5bad2ee2ab71cbe9ce0f0a4d0d3bdfac6fa9e88b367c3` | 7717263965116293160 |
| Finalization | 36372 | `61f0d8fac71d` | `b2b7c90d3f5df60c835e18ee569d8c322697ec709a65ef73f4e34643a4125ba2` | 7717263965122441256 |
| Historical return | 44420 | `a09fd1dd04ec` | `662c6fa901990eabc56942c07d85bb9d1485c0647ce9672205a472368963397b` | 7717263965208047656 |
| AC28 | 28476 | `2416247d5572` | `a52753ee6e9363e6aadf5366447bceef5705e86f91739011e13d809ab8047664` | 7717272378439254050 |

Each database passed `pg_isready` and live SQL reads, including the household's single Budget authority. Its actor matched an existing Auth user before the application was attached. The original rehearsal's normal startup provisions a new database and its shutdown removes containers. To recover in place, a local helper started the existing Express app, loopback gateway, Vite server and original reconciliation scan against the existing services. It reused the fixture's local signing configuration to issue seven-day app role tokens. No signup, grants, migration, seed, prune, volume operation or database reset was needed. The worker resumed its normal single-flight 20-second interval after the initial preservation comparison. The temporary attachment uses its own process lifecycle. The original rehearsal guide’s stop/reseed procedure is for creating fresh households. Local process IDs and gateway addresses are in the ignored `server/node_modules/.cache/budget-recovery-dec09/*-runtime.json` files.

## What was verified

For every household, the loopback gateway returned HTTP 200 from Auth health and PostgREST root. Express returned 200 on `/health`. The funded-month API returned 401 before login. The browser password grant returned 200, followed by a 200 for the selected month on the protected dashboard and a visible Budget page. These checks used no financial confirmation or update.

| Household | Preserved financial evidence |
|---|---|
| December | Receipt 9591 for 14,000, the exceptional 40,000 receipt and six historical salary rows were present. The dashboard returned effective income 29,134.00, planned spending 30,103.58, supported funding 56,897.17 and available capacity 0.00. |
| Finalization | Original receipts 9592 and 9593 held 27,500.005 and 50 respectively. One unresolved source observation still required review. The dashboard returned supported funding 30,080.00. |
| Historical return | The original close, return-in and return-out operations, three disposition-reversal operations and the later 30 expense remained. The Savings opening entry was present. No replacement close appeared in the operation list. |
| AC28 | The 100.00 deposit retained its transaction link, and the 100.00 cash expense and original 20 / 30 / 20 expense rows were present. The dashboard showed supported funding 70.00 and capacity 0.00. The attribution-link table contained zero rows. The post-ready logs recorded twelve previews and no confirmed attribution. A confirmed correction recorded in a separate disposable test is not an action on this owner database. |

**Completed actions and evidence limits.** Existing operations and command receipts remained in all four original databases. For each household, queries found zero Budget operations created or receipts assigned after its manifest-ready time. The same cutoff yielded zero subsequent forecast reviews, income decisions/revisions, edits to transactions, new Savings entries, and changes to unused-balance policies or recurring defaults. This agrees with the available post-ready HTTP activity. The previous outage left no independent complete row snapshot or exhaustive owner activity log. Recovery verifies the surviving records, known scenario anchors and available action evidence. It cannot certify unlogged activity from before the restart.

**Recovery-time comparison.** Before starting the application, we read every table outside Auth and PostgreSQL system schemas inside a read-only repeatable-read transaction per household. We compared per-table row counts and sorted row-content fingerprints after browser authentication, then again with the worker running. All 59 / 59 / 59 / 60 table comparisons matched in each pass, including registered receipts, forecasts, settings, linked transactions and Savings history. Auth session tables were excluded because signing in legitimately creates session state. The per-household pre/post/live results are in the ignored `server/node_modules/.cache/budget-recovery-dec09/` directory. These fingerprints cover the recovery interval.

## Outstanding acceptance and release state

Infrastructure recovery removes the local availability blocker. The file-architecture proposal requires a separate owner decision. Final acceptance and release preparation remain suspended. No extensive release-readiness suite ran in this recovery. The earlier mixed **12/13**, **38/42**, **6/7** and **163/164** observations, the outage-period **32/34**, **0/7** and **0/164** reports, the intermittent Shopping native process failure, and the disposable Loans/Tasks widget privilege findings retain their original evidence and interpretation. The successful targeted health checks do not supersede those runs. [Verification register](BUDGET_PHASE_10_VERIFICATION.md) · [Acceptance matrix](BUDGET_PHASE_10_ACCEPTANCE.md) · [Architecture proposal](BUDGET_FILE_ARCHITECTURE_AUDIT.md)

| Release / Version gate | This recovery and audit | Existing Budget product handoff |
|---|---|---|
| Release impact | No. Local recovery and documentation only. | Yes. Coordinated monetary write contract. |
| SemVer impact | None. | Major. Older monetary clients must upgrade. |
| Candidate release | Not applicable. | Pending (TBD). |
| Grouping / included candidate | Not applicable. | Pending owner selection. |
| CHANGELOG status | Not applicable. No shipped change. | Updated under Unreleased. |
| Version-bump status | Not applicable. | Deferred to owner after acceptance. |
| Publication status | Out of scope. | Deferred to separately authorized release. |
| Owner verification / acceptance | Pending architecture review and household walkthrough. | Pending final acceptance. |

[Original release gate](BUDGET_PHASE_10_HANDOFF.md#release-and-acceptance-gates)
