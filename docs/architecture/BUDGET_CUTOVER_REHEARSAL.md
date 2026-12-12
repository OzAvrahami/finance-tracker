# Budget cutover and recovery rehearsal

**Authorization gate.** This is a plan for a separately authorized production change. All execution evidence in the handoff comes from disposable databases. First obtain owner acceptance of the product walkthrough, approval of the exact migration/client bundle and a separate dated authorization for each production activity. Forecast-funded publication remains restricted to the loopback rehearsal. Shipping the proposed schema alone does not activate it.

**AC28 scope update, 9 December.** The original 067–076 rehearsal below predates the approved attribution policy. A future candidate also requires 077, its scoped facts, immutable relationship table, registered writer, supported client and rollback/upgrade evidence. Keep cash-linked reversal protected. Compare migration hashes, ownership evidence, direct grants, deployed external writers, recoverable backup and restored balances before requesting separate activation approval. [Current local inventory](BUDGET_PHASE_10_INVENTORY.md)

## Windows release-preparation checklist for Shopping 063

Use this checklist at a **later owner-authorized release-preparation gate**. It verifies local source files only.

- [ ] Record the full owner-approved candidate commit. Use its guard implementations and registry. Confirm its four 060–063 migration blobs against the published source. For 063, the qualified reference is commit `fb7539200e8f6faf4cfe1eff0cde28015d151c62`, path `server/migrations/063_shopping_workflow_persistence.sql`, Git blob `f14bcd66c144b07276c01f81cdc71cdf745387c2`. The candidate must resolve that path to the same blob.
- [ ] Materialize each candidate blob **directly into a fresh temporary directory outside the working tree**, preserving repository-relative paths. Use a binary process API. For example, in Python, read `raw = subprocess.check_output(["git", "cat-file", "blob", f"{candidate}:{relpath}"])` and write `destination.write_bytes(raw)` after creating its parent directory. Follow the same procedure for the candidate rehearsal helper, offline generator, shared source registry and their local imports. This avoids PowerShell text pipelines, editors, checkout filters and changes to historical SQL or Git settings.
- [ ] Check the raw SHA-256 of each migration against its pinned source identity. For 063 require **65,117 bytes** and `82e28f1fc68a9273ecdc69d7274c885cf044b0664d4d03e22a67f070fe91171d`. From the temporary tree, call `migrationText(i)` in `server/test/helpers/shoppingCutoverRehearsal.js` for indices 0–3 and `derivedBodies()` in `server/scripts/shoppingProductionBundle.js`. Require all checks to pass, including the 64,531-byte 063 body with SHA-256 `36694f3d1eaa1c31fe05e355f1fee93f223c0fc47906509dd5fde507364801ba`. These entry points need no database, credentials or executable cutover bundle.
- [ ] Record the candidate commit, blob ID, raw size/digest, body size/digest and both guard results. Stop on any mismatch. A CRLF refusal in the physical Windows checkout calls for verification of the canonical Git source as above. Never convert the rejected input to obtain a pass, edit a historical migration, change an expected digest or disable a guard. The original Gate 3E pin belongs to its historical record. [Qualification and evidence](SHOPPING_063_REQUALIFICATION.md)

## Evidence to collect before any production write

1. Record deployed frontend and API artifacts, commit hashes, feature flags, worker versions, database major version, PostgREST schema exposure, role memberships and applied migration checksums. Compare the intended catalog with [the final local inventory](BUDGET_PHASE_10_OBJECTS.md). Record missing, extra and changed objects and owners. Check platform default grants as well as explicit ACLs and RLS.
2. Enumerate schedulers, scripts, PostgREST consumers, mobile/offline clients, CSV/import services, bank/provider writers, background jobs and manual SQL integrations. Confirm the actual transaction/observation tables each one mutates. Check both write permissions and any bypass roles, disabled triggers, replication modes or direct ledger calls. Require a migrated caller or an enforced write freeze before proceeding. Source-code search alone cannot establish deployed coverage.
3. Verify the single-household assumption against trusted administrative records and the intended historical principal. Enumerate pre-cutover operations, financial linkages, unbound UUIDs and legitimate same-UUID records. Resolve using original type and fingerprint and an authenticated, independently verified owner. Multiple plausible owners or matches require investigation. Obtain separate signed authorization for the exact assignment scope, user and batch. Never infer ownership from key possession or first login.
4. Record a recoverable database backup and immutable schema dump. Restore to an isolated environment, compare operation IDs, ledger totals per month, Savings deposit/transaction links, ownership bindings, forecast snapshots and outstanding obligations. Rehearse migration time, locks, worker drain, retry, unknown commits and a forward repair from a post-write backup. Record actual recovery objective and time with the owner.
5. Read-only SQL examples below are intended for a separately authorized operator. Restrict results containing financial identifiers to the owner's audit system. Counts and schema hashes suffice for the public Issue record. Inspect each named table for existence on the deployed baseline before running stage-specific statements.

```sql
BEGIN READ ONLY;
SELECT version(), current_setting('session_replication_role');
SELECT to_regclass('supabase_migrations.schema_migrations') AS platform_history;
SELECT n.nspname,p.oid::regprocedure AS routine,r.rolname AS owner,p.prosecdef,p.proacl,
       md5(pg_get_functiondef(p.oid)) AS definition_hash,
       has_function_privilege('anon',p.oid,'execute') AS anon_exec,
       has_function_privilege('authenticated',p.oid,'execute') AS authenticated_exec,
       has_function_privilege('service_role',p.oid,'execute') AS service_exec
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_roles r ON r.oid=p.proowner
WHERE n.nspname IN ('public','shopping_private') AND p.prokind='f' ORDER BY 1,2;
SELECT n.nspname,c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relacl
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('r','v','S') ORDER BY 2;
SELECT * FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname;
SELECT c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)
FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
WHERE c.relnamespace='public'::regnamespace AND NOT t.tgisinternal ORDER BY 1,2;
SELECT conrelid::regclass,conname,pg_get_constraintdef(oid) FROM pg_constraint
WHERE connamespace='public'::regnamespace ORDER BY 1,2;
SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY 1,2;
SELECT defaclrole::regrole,defaclnamespace::regnamespace,defaclobjtype,defaclacl FROM pg_default_acl;
SELECT member::regrole,roleid::regrole,admin_option FROM pg_auth_members ORDER BY 1,2;
SELECT request_key,count(*),count(DISTINCT operation_type),count(DISTINCT request_fingerprint)
FROM public.budget_operations WHERE request_key IS NOT NULL GROUP BY request_key HAVING count(*)>1;
ROLLBACK;
```

For installed stage 068+, also inspect `budget_legacy_command_bindings`, `budget_command_authority` and `budget_command_receipts` with the catalog column list for the actual stage. Reconcile Savings-associated and Budget history together; a Budget-only UUID grouping is only an initial diagnostic. For stage 072+, compare `budget_income_generations`, `budget_income_changes` and `budget_income_results` before and after drain. Compare installed dependencies on any retirement candidate through `pg_depend`, stored routine bodies and external client inventory. PostgreSQL dependency metadata alone cannot discover every dynamic call.

## Ordering, client contract and recovery

- Schedule a controlled monetary-write and ingestion maintenance boundary. Quiesce asynchronous writers, capture pending registrations, unresolved acknowledgements, generation claims and receipts. Obtain a clean before-state reconciliation and confirm the restore test. An old tab sending an ordinary UUID cannot establish a new intent.
- Preserve original migrations and their stored checksums. Apply agreed prerequisites including the Shopping integration decision. Rehearse the exact release snapshot or the sequential incremental path from the verified deployed predecessor. Apply Budget 067 through 077 in order with stop-on-error, transaction boundaries and postflight comparison. Apply Shopping 066 only in the separately coordinated Shopping scope. Fresh bootstrap uses the consolidated snapshot for its documented baseline; the separate Shopping activation bundle has its own prerequisites.
- Roll out the registration-aware API and client together while writes are held. Reload PostgREST metadata and verify restricted roles, typed effect allowlist and expected error for missing registration. Use a synthetic rehearsal for key collisions, replay and concurrency. Confirm authorized readers can recover existing historical results without writing. Eliminate direct access to superseded monetary RPCs and legacy clients before reopening writes. No keyless transition window is approved.
- After local and production preflight evidence is independently accepted, obtain explicit authorization for any change to the forecast-funded activation gate. Verify owner scope, external writer coverage, reconciliation/repair staffing and processing, historical Savings limitation, stale-preview protection, backup/recovery and postflight reconciliation. No production flag is provided by the owner rehearsal.
- Before a production December correction, reread actual legacy source IDs, approved forecast and receipts, advances, allocations, incoming transfers, previous corrections and linked closed months. Produce a source-specific before/after preview. Have the verified owner confirm exact figures and reason for that month. A single registered command posts only the safe difference and records the remaining obligation. Read back the original and new operation, receipt, ledger conservation, allocations, carryover and account links. Synthetic December figures are not production inputs.
- Before a SQL transaction commits, let an error abort that transaction. An already committed migration requires its own reviewed recovery plan. Before new-format writes a tested coordinated restore may be viable with all writers frozen. After any new-format write, stop writes, retain receipts and evidence, determine committed state using the original identity and restore to a separate rehearsal for diagnosis. Prefer a reviewed forward repair or supported linked compensation. Avoid restoring an old client over an active new ledger or dropping identity, forecast, obligation or historical review evidence. Verify both sides of transfers and deposits before resuming.

## Proposed owner Git workflow

**Superseded Phase 10 proposal.** The approved v4.0.0 preparation uses the frozen path manifest and three owner-only commit groups in the [current release report](BUDGET_V4_RELEASE_PREPARATION.md#owner-only-powershell-review-and-commit-plan). The older example below records the proposal at that checkpoint.

The Budget tree and #109 both currently change `CHANGELOG.md` and `client/src/services/api.js`. Preserve both domains' entries and wrappers. Shopping 066 and Budget 067–076 coexist in either rehearsed order. Verify the independently committed Shopping migrations, snapshot integration and shared callers again when the actual merge commits are known. A coordinated Budget release candidate would contain #110, #94, #103 and only the Budget portion of #99. Shopping needs its own scope/approval.

After separate authorization, the owner can review and stage explicit paths on the existing feature branch. The worktree contains interdependent cross-phase code. A single integrated implementation commit plus a separately reviewed acceptance-evidence commit is preferable to splitting a migration from its callers. The commands below are for later owner operation. They have not been executed. Prepare two UTF-8, one-path-per-line manifests under the ignored test cache by selecting reviewed rows from the final inventory. Exclude the manifests themselves, test caches, secrets and unrelated work. If a file contains unrelated edits, use interactive patch staging for that file instead.

```powershell
Set-Location -LiteralPath 'D:\code\finance-tracker-worktree\budget-income-funding'
if ((git branch --show-current) -ne 'feat/budget-income-funding') { throw 'Wrong branch' }
git status --short --untracked-files=all
git diff --check
$manifest = 'server/node_modules/.cache/budget-phase2'
git add --dry-run --pathspec-from-file="$manifest/owner-implementation.txt"
git add --pathspec-from-file="$manifest/owner-implementation.txt"
git diff --cached --check
git diff --cached --stat
git diff --cached
git commit -m "Implement audited income-based Budget funding and protected month close"
git add --dry-run --pathspec-from-file="$manifest/owner-evidence.txt"
git add --pathspec-from-file="$manifest/owner-evidence.txt"
git diff --cached --check
git diff --cached --stat
git commit -m "Document coordinated Budget acceptance, migration rehearsal and recovery"
git status --short --branch
```

A future separately authorized push would be `git push -u origin feat/budget-income-funding`. Review the exact target main commit and concurrent #109 diff before opening or merging an integration PR. Run the final suites on the merged proposal. Production access, deployment, version preparation, publishing and issue closure each retain their own authorization gate.

For a mixed-content shared file, the owner can stage reviewed hunks using `git add -p -- CHANGELOG.md client/src/services/api.js` and inspect `git diff --cached` before committing. Leave those paths out of the whole-file manifest. Once the owner separately authorizes a push and PR, a possible draft PR command is:

```powershell
gh pr create --repo OzAvrahami/finance-tracker --base main --head feat/budget-income-funding --draft --title "Coordinated Budget income funding and reconciliation" --body-file "$manifest/owner-pr-body.md"
```

In the draft, link the four existing Issues without auto-close keywords, include the intended integration base, cite the acceptance matrix, describe the protected historical Savings case and retain the production gate. If #109 lands first, prepare the integration resolution against the new reviewed main at that time and re-run both migration orderings and shared client/CHANGELOG verification. If Budget lands first, #109 retains numbered migration 066 and its own fixture and cutover obligations. No production order can be inferred from filename sorting alone.
