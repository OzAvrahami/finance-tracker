# v4.0.0 coordinated Budget release preparation

**Prepared locally, unpublished · 10 December 2026.** The owner accepted the overall local functional review after final structural acceptance and selected v4.0.0. Acceptance records no additional individual manual test outcomes. Production acceptance and final delivery remain open. #110 coordinates #94, #103, the Budget portion of #99, the Shopping 063 integrity remediation and associated checks and documentation. #109 is excluded. [Release notes](../history/RELEASE_4_0_0.md) · [Owner acceptance](BUDGET_PHASE_10_ACCEPTANCE.md) · [CHANGELOG](../../CHANGELOG.md#400---prepared-unpublished)

## Source and integration findings

- GitHub's Latest release is v3.0.0, published 22 November 2026 at 19:38:57 UTC, stable and non-draft. Its annotated tag `fbf8743ed6b1be95cf9687fb3bd32eceb0c245a7` peels to `fb7539200e8f6faf4cfe1eff0cde28015d151c62`. No remote v4.0.0 tag or feature-branch ref was present at preparation. [Published release](https://github.com/OzAvrahami/finance-tracker/releases/tag/v3.0.0)
- Remote `main`, approved feature HEAD and original baseline all resolved to `e9e1881e44ad909b870e99bd182a942e362fdaca`. Main already contains one post-v3.0.0 commit for standalone bank income; it is inherited baseline, outside the Budget change inventory. Its existing changelog entry stays under Unreleased. No open PR or unmerged index entry was found. The local #109 branch ref points at the same baseline. Its separate worktree was outside this review. Future integration risks include its reserved Shopping 066, shared UI/API surfaces, schema snapshot and CHANGELOG. Repeat the comparison if either line moves.
- The initial 335 paths matched the accepted structural inventory exactly. The [release path manifest](BUDGET_V4_PATHS.tsv) enumerates the final worktree changes, including tracked deletions, module replacements, and the physical SHA-256 of every present file except the manifest itself. `SELF` marks its own row. Git can infer renames from the staged deletes/additions. The five synchronized package files include the existing server architecture-test parser dev dependency. The version edit preserves the pre-preparation dependency trees.
- Scope review covered the new Budget roots and their callers, authenticated transport, 56-route contract, test discovery, Docker allowlist, SQL, shared source guards, owner rehearsal tooling and documentation. The 34 PNGs were reviewed as the intentional synthetic Budget UI evidence set. They contain no PNG metadata fields. The path/content scan found no private key, recognizable provider credential, serialized JWT, private cutover bundle, database dump, standalone credential file, dependency cache or compiled build in the candidate. Credential-like strings reviewed in tests and the local launcher are synthetic fixture values or generated local connection strings. Private evidence references identify receipts or locations only. Generated diagnostics remain outside the manifest.
- All 66 Git-tracked historical migration paths have a clean diff. All 78 frozen physical migration/schema fingerprints matched the pre-refactor inventory, including the existing consolidated schema change and the eleven proposed Budget migrations. The scoped 063 source qualification continues to require canonical Git LF bytes on Windows. [Windows procedure](BUDGET_CUTOVER_REHEARSAL.md#windows-release-preparation-checklist-for-shopping-063)
- Accepted evidence: backend 786/786, frontend 876/876, Budget/FX 42/42, Budget 7/7, Budget/Savings/ingestion 164/164, Shopping 147/147 and architecture 5/5. Release preparation reran the five architecture checks and the exact-source guard regression, independently of those accepted full-suite denominators. The historical 140/147 Shopping run, independent FlowLink/ingestion cycle, Windows receipt-process failure, historical loopback failures, and unavailable raw Gate 3E standalone artifact remain documented. [Verification register](BUDGET_STRUCTURAL_VERIFICATION.md)

## Final preparation checks

| Check | Outcome |
|---|---|
| Worktree and review groups | 343 paths: 54 modified tracked files, 21 tracked deletions and 268 untracked files. Manifest groups are Shopping 10, Budget 266 and release/evidence 67. Index empty. |
| Metadata and changelog | 7/7 fields read 4.0.0. The two lockfile root entries agree with their packages. The 13 finalized Budget/Shopping entries moved into the prepared section. The other Unreleased bullets and the historical v3.0.0-and-earlier sections were preserved. |
| Runtime and guards | Complete 86-file Budget backend root and 61-file frontend root accounted for, along with all 11 Budget migrations and the packaging/architecture checks. Five architecture cases and the Shopping integrity case passed. Exact v3.0.0 Git bytes for 060?063 also passed both actual guards in a temporary local tree using the worktree guard sources. Repeat on the eventual owner commit. |
| Local availability | December, Finalization, Historical and Attribution returned their frontend shells and HTTP 200 from all four paired Express health endpoints. |
| GitHub readback | All four progress comments and open Issue states were verified. #110, #94 and #103 retained In Progress. Broader #99 retained Verify and P1 ? High. [#110](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7597885153) ? [#94](https://github.com/OzAvrahami/finance-tracker/issues/94#issuecomment-7597886279) ? [#103](https://github.com/OzAvrahami/finance-tracker/issues/103#issuecomment-7597887266) ? [#99](https://github.com/OzAvrahami/finance-tracker/issues/99#issuecomment-7597888298) |

## Owner-only PowerShell review and commit plan

These commands are for a later owner session. Start from the approved worktree and an empty index. Keep the three commits local until the deployment gates below have been satisfied. The manifest is a frozen path list, so a new unrelated file cannot silently enter a commit. Inspect its diff and compare its SHA-256 with the preparation handoff before using it.

1. **Shopping source integrity.** Commit the shared registry, both callers, exact-byte and disposable regressions, targeted Shopping fixture readiness corrections and the qualification record.
2. **Budget implementation.** Commit the backend and frontend module trees, legacy removals, cross-domain callers, tests, owner launcher, packaging, snapshot and migrations 067–077. Keep all seven version fields with this implementation because the server manifests already carry its architecture-test dependency.
3. **Release and acceptance records.** Commit the architecture rule, phase records, synthetic evidence, approved scope, release notes, changelog, inventory and operational plan.

First review the complete candidate and its byte identities:

```powershell
Set-Location -LiteralPath 'D:\code\finance-tracker-worktree\budget-income-funding'
$ErrorActionPreference = 'Stop'
function Git-Checked {
    & git @args
    if ($LASTEXITCODE -ne 0) { throw "Git command failed: $args" }
}
if ((Git-Checked branch --show-current) -ne 'feat/budget-income-funding') { throw 'Wrong branch' }
$baseline = 'e9e1881e44ad909b870e99bd182a942e362fdaca'
if ((Git-Checked rev-parse HEAD) -ne $baseline) { throw 'Recheck the integration baseline' }
$remoteMain = (Git-Checked ls-remote origin refs/heads/main) -split '\s+'
if ($remoteMain[0] -ne $baseline) { throw 'Remote main moved; review the new base' }
if (@(Git-Checked diff --cached --name-only).Count) { throw 'Review the pre-existing index first' }
$manifest = 'docs/architecture/BUDGET_V4_PATHS.tsv'
Get-FileHash -LiteralPath $manifest -Algorithm SHA256
$rows = @(Import-Csv -LiteralPath $manifest -Delimiter ([char]9))
$expected = @($rows | ForEach-Object { $_.Path } | Sort-Object)
$actual = @(Git-Checked -c core.quotepath=false status --porcelain=v1 --no-renames -uall |
    ForEach-Object { $_.Substring(3) } | Sort-Object)
if (Compare-Object $expected $actual) { throw 'Changed paths differ from the reviewed inventory' }
function Check-Row($row) {
    if ($row.Status -eq 'D') {
        if (Test-Path -LiteralPath $row.Path) { throw "Deletion changed: $($row.Path)" }
    } elseif ($row.SHA256 -ne 'SELF') {
        if ((Get-FileHash -LiteralPath $row.Path -Algorithm SHA256).Hash -ne $row.SHA256) {
            throw "Bytes changed: $($row.Path)"
        }
    }
}
$rows | ForEach-Object { Check-Row $_ }
Git-Checked status --short --untracked-files=all
Git-Checked diff --check
Git-Checked diff --stat
Git-Checked diff -- .dockerignore server/full_schema.sql CHANGELOG.md
```

Use each pair of stage/review and commit commands separately. Review the staged full diff including new files, the deletions and the detected renames before typing its commit command. If any path or content is unexpected, stop with the current index available for inspection. Obtain a new reviewed inventory if the candidate changes.

```powershell
function Stage-ReviewedGroup([string]$group) {
    if (@(Git-Checked diff --cached --name-only).Count) { throw 'Index already contains changes' }
    $selected = @($rows | Where-Object Group -eq $group)
    if (!$selected.Count) { throw 'Unknown group' }
    $selected | ForEach-Object { Check-Row $_ }
    $paths = @($selected | ForEach-Object { $_.Path } | Sort-Object)
    $list = [IO.Path]::GetTempFileName()
    try {
        [IO.File]::WriteAllLines($list, [string[]]$paths, [Text.UTF8Encoding]::new($false))
        Git-Checked --literal-pathspecs add -A "--pathspec-from-file=$list"
    } finally { Remove-Item -LiteralPath $list }
    $staged = @(Git-Checked -c core.quotepath=false diff --cached --no-renames --name-only | Sort-Object)
    if (Compare-Object $paths $staged) { throw 'Staged path set differs' }
    Git-Checked diff --cached --check
    Git-Checked diff --cached --find-renames --stat
    Git-Checked diff --cached --find-renames
}

Stage-ReviewedGroup 'shopping'
# After owner review:
Git-Checked commit -m 'fix(shopping): qualify the published migration 063 and enforce exact source integrity'

Stage-ReviewedGroup 'budget'
# After owner review:
Git-Checked commit -m 'feat(budget)!: coordinate registered funding, income forecasts and month close for v4.0.0'

Stage-ReviewedGroup 'release'
# After owner review:
Git-Checked commit -m 'docs(release): record Budget acceptance and prepare the v4.0.0 cutover'

Git-Checked status --short --untracked-files=all
Git-Checked log --oneline "$baseline..HEAD"
Git-Checked diff --check "$baseline..HEAD"
```

## Deployment triggers and ordered production gates

Local review, staging and committing do not contact a deployment provider under the inspected repository configuration. The only checked-in GitHub Actions workflow, `process-due-loans.yml`, runs on a schedule or explicit dispatch and invokes a protected job. It is not a push/PR deployment interlock. The release YAML categorizes notes. An absence of Actions deployment jobs does not prevent host-managed deploys.

Railway's checked-in Docker configuration watches `server/**`, `shared/**`, the backend Dockerfile, `.dockerignore`, `railway.json` and root `package.json`. This candidate hits those paths. The historical activation record identifies a GitHub connection to main. A push or merge updating the currently connected branch can deploy when automatic deploys are enabled. Vercel's client configuration installs with npm ci, builds Vite to dist and rewrites SPA routes. A connected non-production branch push or PR update may create a preview; updating the configured production branch may create a production deployment. Current provider-side branch selections, preview environments, credentials, hooks and auto-deploy switches are unverified. [Railway configuration](../../railway.json) · [Vercel configuration](../../client/vercel.json) · [Railway Git triggers](https://docs.railway.com/deployments/github-autodeploys) · [Vercel Git deployments](https://vercel.com/docs/git)

| Order | Responsible decision and required evidence |
|---|---|
| 1. Pin integration and contain deployment triggers | Owner verifies local commits, remote main, candidate SHA, diff, conflicts and #109 overlap. Before any push or PR, separately authorize inspection of provider settings, confirm branch-to-environment mapping and isolate previews from production data/workers. Before merging, obtain approval to hold automatic production deployment or arrange an explicitly authorized coordinated cutover. If isolation or the hold cannot be demonstrated, stop before the triggering Git operation. |
| 2. Read-only production preflight | With separate authorization, identify project, physical DB, SQL/PostgREST versions and applied ledger. Read actual columns, constraints, routine bodies, triggers, search paths, grants, RLS, role memberships and privileged write surfaces. Inventory Express/REST/RPC, external clients, old tabs, ingestion callbacks, reconciliation workers, schedulers and direct service-role writers. Capture comparable privacy-preserving financial counts, links and balances. Missing ownership, incompatible definitions or an unknown writer blocks cutover. |
| 3. Verify Shopping 063 and ownership | Compare available applied ledger statements, source/body/mapping digests, retained bundle and execution records. Inspect deployed routines, writer retirement, grants/RLS and later forward migrations. The local requalification does not prove the exact historical production bytes or predicate values. Reconcile pre-068 Budget/Savings operations and receipts against trusted principals, type and canonical fingerprints. Resolve ambiguous ownership before cutover. Any actual legacy binding requires separately signed actor and batch scope. |
| 4. Verify recoverability and exact migration path | Take an authorized, consistent pre-write backup and schema dump, restore to a disposable isolated database and verify ACLs, operation IDs, funding/allocations/obligations, Savings deposit/cash links, forecasts and ledger fingerprints. Record restore time, recovery point and operator. The historical Shopping backup waiver does not cover this cutover. Rehearse the candidate against that verified predecessor. Use the Windows canonical-source procedure for 060–063. Coordinate any independently landed Shopping 066 with its owner. #109/066 is excluded from this bundle. |
| 5. Gate the merge and quiesce writers | Verify the exact proposed merge tree against the reviewed candidate and repeat affected checks if the base changed. Only after receiving Git and operational authorization, merge with deployment held or within the approved cutover boundary. Before any incompatible write or application rollout, enter maintenance, drain in-flight monetary/ingestion work and reconciliation, preserve pending identities, receipts, claims and acknowledgements, and reconcile the final pre-write snapshot. Do not admit old and new monetary writers concurrently. |
| 6. Apply authorized database upgrade | For an existing verified predecessor use 067 foundations, 068 actor-bound command identity, 069 funding, 070 income configuration, 071 forecast review, 072 reconciliation, 073 plan facts, 074 final close, 075 historical funding, 076 close evidence and 077 Savings attribution, in order with each file's own boundaries and stop-on-error. Verify ledger/objects, ACLs and preservation after each stage. A fresh-schema rehearsal and an incremental upgrade are distinct paths. Never replay the consolidated snapshot onto an existing household. |
| 7. Deploy compatible application with writes held | On explicit deployment authorization roll out the matched backend and frontend from the verified commit. Check Linux runtime imports, routes, startup capability gates, worker state, Auth/PostgREST, SPA deep links and cache/client refresh. Require authenticated intent registration, actor-bound execution, exact fingerprint, durable receipt/recovery and rejection of unregistered or stale requests. Reconcile interrupted commands from receipts before retry. Keep production forecast-funded capability gated. |
| 8. Postflight and production acceptance | Compare the same counts, ledger, receipts, allocations, obligations, income generations, close/disposition evidence, Savings and cash links. Verify API role restrictions and financial/RTL owner views. Authorize controlled writer/worker resumption and monitor reconciliation and transport errors. Obtain owner production acceptance and final delivery evidence before Issue closure. Broader #99 stays open. |
| 9. Separate activation and correction | Production forecast-funded activation needs an independently approved production capability and activation decision. Local-only evidence providers are not production credentials. For any historical correction, obtain specific source IDs, household/principal, immutable operation evidence, original and proposed amounts, expected effects/obligation and exact owner-approved batch. Re-preview against current facts, execute only under separate authorization via the registered command, then reconcile linked history. Local December figures are synthetic. |
| 10. Failure and recovery | On any failed stage, hold writes, stop advancing and retain the last successful ledger, SQLSTATE, receipts and fingerprints. Before new writes, a verified consistent restore and matched application rollback may be authorized. After durable financial writes, preserve receipts and linked records, reconcile unknown commits and use a separately approved forward fix or compensating operation. An old-client redeploy alone cannot undo the command contract. Reopen only after integrity checks and owner approval. |

[Cutover queries and Windows procedure](BUDGET_CUTOVER_REHEARSAL.md) · [Objects and grants](BUDGET_PHASE_10_OBJECTS.md) · [Shopping provenance and later verification](SHOPPING_063_REQUALIFICATION.md)

## Release / Version gate

Release impact **Yes**. SemVer **Major**, due to the incompatible mandatory authenticated monetary intent contract. Candidate **v4.0.0**, grouping approved under #110 as listed above. CHANGELOG **prepared v4.0.0 section**, version **synchronized in seven fields across five files**. Publication **deferred to the owner** after authorized integration, cutover and production acceptance, followed by separate annotated-tag and GitHub Release authorization. Local architecture and functional review **accepted**. Production acceptance and final delivery **pending**. The owner performs Git commits.
