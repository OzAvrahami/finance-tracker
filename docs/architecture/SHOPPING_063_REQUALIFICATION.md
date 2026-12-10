# Shopping migration 063 requalification — owner decision required

**10 December 2026 · Disposition: stopped before disposable execution or guard remediation.** The complete published 063 body matches the retained bundle. The enclosing historical cutover transaction and the generator shipped in v3.0.0 enforce different rules when a safety check evaluates to SQL `NULL`. This is a material security difference under section 4 of the requalification approval. The historical Gate 3E record remains the authority for its recorded raw checksum. Current-source qualification is **pending**.

## Artifact identification

Source path: `server/migrations/063_shopping_workflow_persistence.sql`. Release tag `v3.0.0` points to commit `fb7539200e8f6faf4cfe1eff0cde28015d151c62`. The approved worktree baseline is `e9e1881e44ad909b870e99bd182a942e362fdaca`. Both contain Git blob `f14bcd66c144b07276c01f81cdc71cdf745387c2`. Git SHA-1 identifies the object including its header. The following SHA-256 values cover payload bytes.

| Evidence | Bytes and range | SHA-256 |
|---|---|---|
| Historical complete source recorded independently in Gate 3E.1 and 3E.2 | Unknown, original unavailable | `6b87a2e9751ea6f0e03af52d65c7025426d009653b2e0d88c61a67e71584de7d` |
| Published canonical LF source, read directly with `git cat-file blob` | 65,117 | `82e28f1fc68a9273ecdc69d7274c885cf044b0664d4d03e22a67f070fe91171d` |
| Published standalone prefix | 548, [0, 548) | `acff6bc79c364d225783228656a7e71ef5de588f374fdd5a882598da57b3bbdd` |
| SQL body, also matched by direct byte comparison at bundle offsets [83012, 147543) | 64,531, [548, 65079) | `36694f3d1eaa1c31fe05e355f1fee93f223c0fc47906509dd5fde507364801ba` |
| Published standalone suffix | 38, [65079, 65117) | `56c226f4f8ea6beee977012726b7cdf22ba3fa3efda15acee2394ab68dd7a1db` |
| Retained `production-bundle.sql` | 159,417 | `10bf84995157627fd2a8fbb88515a3982e6c593560638e2ef9eeb261381048fc` |
| Retained `bundle-metadata.json`, independently rehashed and reconciled to the bundle | 434 | `f75b5fe9bdba731c13d231e5e67e43c2cf9677a7a071a1935f6232084fbb6a58` |

**Bounded backup search.** All 92 existing files in the three known backup roots were hashed read-only. The finance-tracker backup under `D:/code/backups/` contained 11 files, `D:/FinanceTrackerBackups/v1.3.0/` contained three, and the user's three Shopping #95 backup directories under `finance-tracker-backups/` contained 78. There was no pin match. The original Shopping worktree path is absent. The retained Gate 3E.1 timestamped SQL artifact is an empty authoring marker. The prior search and independently dated manifests are recorded in the [provenance register](BUDGET_STRUCTURAL_VERIFICATION.md#issue-102-chronology-and-scope-of-approval).

**Static wrapper review.** The published prefix begins a transaction, sets a 3-second local lock timeout and a 60-second local statement timeout, and requires the isolated-migration setting to have the Shopping prefix and match the current database's identifying comment. The suffix requests the PostgREST schema reload and commits. Migration ordering, container isolation and writer drain are additional harness responsibilities. The derived transaction replaces that standalone envelope with a bounded transaction covering all four bodies, identity checks, writer fencing, locks, preservation assertions and ledger recording. The retained bundle begins with `BEGIN` and ends with `COMMIT`. Runtime proof of timeout, notification, rollback, grants, RLS and financial behavior for the candidate remains pending.

## Material difference in executable cutover checks

The comparison used the private Issue #102 artifact at `production-cutover-20261114T145130Z/production-bundle.sql` and the **published** generator, Git blob `cbc2e48e6385c368ef4b9380dc291e81ad301d02` (payload SHA-256 `73b1f0c7836a4ca155cd419a17d1f6683d4b5d9d376bae556ea47180040b98df`). The worktree generator matches the release after accounting for checkout line endings. No new bundle using production inputs was generated.

| Predicate result | Retained envelope: raise on `NOT (predicate)` | Published generator: raise on `(predicate) IS DISTINCT FROM TRUE` |
|---|---|---|
| True | Continue | Continue |
| False | Raise | Raise |
| SQL NULL | Continue past this check | Raise |

The retained SQL has **55** occurrences of the gate template beginning `DO $gate$ BEGIN IF NOT (`. Examples are the physical-database check at line 4, ledger check at line 7, writer-fence check at line 8 and transaction-row preservation check at line 1492. The difference affects a real expression: the ledger check uses a nullable aggregate. An indeterminate comparison therefore has different control flow inside the transaction. This does not establish any historical ledger drift, lost financial record, or incorrect migration in production.

The published generator emits the stricter predicate at line 18. The existing disposable test expressly expects an indeterminate check to raise. The activation documentation also describes fail-closed NULL handling. That description agrees with the published generator; the retained artifact limits what can be claimed about the historical envelope. This distinction is outside the shared 64,531-byte financial SQL body. The source pin, body digest and ledger metadata alone cannot reconcile it. [Generator](../../server/scripts/shoppingProductionBundle.js) · [Disposable test](../../server/test/shoppingProductionCutover.local.test.js) · [Activation documentation](../operations/SHOPPING_PRODUCTION_ACTIVATION.md)

## Verification and decision

| Gate | Status at stop |
|---|---|
| Static byte identity, bounded backup search, standalone prefix/suffix inspection | Completed as recorded above |
| Standalone disposable execution, atomic derived execution, settlement/persistence, checkout/receipts, fresh and upgraded catalogs, grants/RLS, rollback and writer retirement | Pending. No candidate runtime result recorded. |
| Rehearsal and bundle checksum guard remediation, single-byte mutation tests and post-change canonical/architecture checks | Pending. Both source guards still enforce the original pin. |
| Complete supplemental Shopping group | Original **140/147**, seven unsuccessful outcomes preserved. No new group run. Original log SHA-256 `6289d63b214cb638fcd9ca7209896719e0e9ad93c6762b921735669a3f566785`. The historical Windows process failure and transport diagnostics remain unresolved. |

**Owner decision requested.** Approve treating the released generator's fail-closed NULL behavior as an intentional difference for **local requalification**. Preserve the historical bundle as evidence of the older behavior. With this decision, the comparison can record the known envelope difference explicitly and the disposable suite can verify the stronger rule along with every remaining qualification gate. Any other material discrepancy would require its own decision. The conditional source-pin remediation still depends on successful independent verification.

**Later read-only production verification.** With separate authorization, establish target and physical database identity, reconcile the applied 063 ledger version, name and available statements with the retained bundle's source, derived-body and mapping digests, and obtain independently retained execution evidence where available. Check deployed routine definitions, retired writers/triggers, grants, RLS and comparable financial fingerprints against the catalog expected after all relevant forward migrations. Record whether contemporaneous evidence establishes determinate preflight and preservation predicates. Current catalog state cannot by itself establish their historical values. Any forward migration requires a separately verified material deployed discrepancy and explicit approval.

**Release / Version gate.** Coordinated impact **Yes**, **Major**. Candidate **Pending**, v4.0.0 proposed for #110, #94, #103 and the Budget portion of #99. Coordinated CHANGELOG entry **Updated under Unreleased**. Version bump and publication **Deferred** to separate owner-authorized release preparation after acceptance. Final architecture and product acceptance **Pending**. #99 remains at Verify, P1 — High. All Issues remain open.

## 10 December 2026 — published migration qualified for local disposable use

The owner explicitly approved the published generator's strict NULL handling for local verification. Each mandatory predicate must evaluate to TRUE. FALSE and NULL raise the named guard error. An error evaluating the expression aborts the transaction. The historical bundle, manifest, original raw pin and original 140/147 run retain their separate provenance. The earlier stop above records the point at which explicit approval was obtained.

**Qualified artifact.** The qualification applies to the 65,117-byte canonical LF blob at release commit `fb7539200e8f6faf4cfe1eff0cde28015d151c62`, Git SHA-1 `f14bcd66c144b07276c01f81cdc71cdf745387c2`, raw SHA-256 `82e28f1fc68a9273ecdc69d7274c885cf044b0664d4d03e22a67f070fe91171d`. Its 64,531-byte body has SHA-256 `36694f3d1eaa1c31fe05e355f1fee93f223c0fc47906509dd5fde507364801ba`. The original reviewed raw digest remains `6b87a2e9751ea6f0e03af52d65c7025426d009653b2e0d88c61a67e71584de7d`. The bounded backup search yielded no complete historical source. The prefix and suffix receipts above identify the independently tested published standalone wrapper.

### Independent verification before the guard changes

The candidate was read as binary Git blob bytes. Four independently extracted 060–063 bodies were compared byte for byte to the retained bundle, including the documented transactional sequence substitution in 060. Each occurred exactly once and matched its historical derived-body digest. For the atomic test, an isolated file-only composer used the published transaction-template functions with these independently validated body inputs, random disposable database identity and fence key, public synthetic taxonomy, and synthetic row/schema expectations. A separate test reader verified the canonical raw files for the standalone rehearsal. Both repository guard files still enforced the historical pin at this stage.

- **Standalone.** Applied the pre-060 schema, 059 and the exact 060–063 lineage to isolated PostgreSQL 17. Missing and foreign isolation labels refused 063. A DDL observer verified the actual session-local 3-second lock and 60-second statement timeouts. Independent lock contention and delayed DDL triggered each timeout. Pre-063 catalog/privilege and financial snapshots survived cancellation. The successful transaction committed and an actual listener received the PostgREST reload notification. The 4/4 rehearsal exercised HTTP writer admission, drain, backup/restore, forward-only activation, retired writes and command replay.
- **Financial and catalog compatibility.** The hierarchy/PostgreSQL, Shopping workflow and checkout-deletion files passed **93/93**, zero skipped. They exercised actual receipt and checkout persistence, history, financial references, Auth/PostgREST, grants, RLS and browser reload. A separate two-case comparison applied exact 063 to both the fresh and upgraded 060–062 lineage and matched their post-063 catalogs.
- **Atomic bundle.** One bounded transaction passed the 55 actual predicates and committed four distinct source/body ledger entries. Rejections included an unfenced database, wrong physical identity, empty and unexpected ledgers, wrong fingerprint, changed financial data, an indeterminate postcondition and an evaluation error. The recorded rejection snapshots covered public Shopping schema/permissions, Shopping rows, financial rows, category sequence, ledger, fence count and private-schema presence. After guard integration a deferred commit fault also fired **after all four new ledger rows were present**. Rollback restored the pre-run snapshot including ledger, sequence and fence.
- **Historical comparison.** All 55 predicate expressions matched in order after replacing the fixture-specific physical ID, expected ledger, row counts and expected row/schema hashes. The four bodies and the surrounding transaction SQL also matched separately after accounting for the authorized check wrapper, fixture inputs, the three temporary mapping tables and their data loads, and the four ledger metadata statements. The synthetic mapping used one category insert batch where the private mapping used two. Actual financial records, physical identity, key and mapping values remained local to their respective environments. No executable production bundle was distributed.

### Review of all 55 checks

Numbering follows execution order in the retained bundle. Each emitted strict wrapper was exercised against TRUE, FALSE, NULL and an evaluation error (**220 outcomes**). These wrapper probes are distinct from the complete positive run with real predicates and the negative runs against changed evidence.

| Positions | Predicate and intended evidence |
|---|---|
| 1 | Physical database, database user, name and expected server identifier. Wrong identity stops before migration. |
| 2 | Ordered migration ledger equals the expected pre-cutover ledger. An empty aggregate yields NULL and stops. |
| 3–4 | Exactly 15 matching noninternal fence-trigger records. Expected absence of the pre-cutover private schema. The rehearsal also exercises actual blocked writes. |
| 5–19 | Each of the 15 Shopping tables matches its independently supplied count and row fingerprint. A changed expected fingerprint for each table refused execution. |
| 20 | Schema/permission fingerprint covers columns, constraints, triggers, function definitions/ACLs/owners, table grants and policies. An incorrect digest refused execution. |
| 21–35 | Post-migration evidence equals the captured row projection for each of 14 Shopping tables and transactions. Legitimately empty row sets have an explicit empty-array representation. Removing each required saved evidence row caused its own comparison to refuse. Category links are covered by the separate exact target-mapping/count checks. |
| 36–37 | Target counts match the approved taxonomy and products. Target category, product-category and link tuples agree with the mapping under the published set comparison. |
| 38–52 | Each of the 15 named retired signatures is absent. The verified absence is the required state. The exact ordered signatures are maintained in the [migration readiness inventory](../../server/modules/shopping/shared/migrationReadiness.js). |
| 53 | Retained routine definitions remain equal to the captured definitions. Named pre-cutover routine references are resolved when captured. |
| 54–55 | Recursive visibility matches all six expected list-type results, and the obsolete category-name trigger is absent. |

The 55-check profile includes the schema assertion and the two mapping-specific final assertions supplied by the historical preparation step. The generic supplemental test also exercises the bundle builder with its public synthetic seed. Its denominator is recorded separately.

### Guard remediation and durable regressions

- The shared offline source registry binds each filename to one raw digest and one version. The rehearsal and bundle generator read through the same verifier. The verifier hashes the file before UTF-8 decoding. The Windows CRLF checkout is rejected by both. The canonical LF fixture is prepared explicitly for verification.
- 060–062 retain their existing pins and version identifiers. For 063 the only accepted input is the requalified published LF source. After extraction, the generator separately verifies its body digest. The 063 disposable ledger statement identifies the local qualification and its scope. The original three ledger entries keep their earlier provenance format. The existing database, owner, fence and strict predicate checks remain in place. [Registry](../../server/modules/shopping/cutover/migrationSources.js) · [Generator](../../server/scripts/shoppingProductionBundle.js) · [Rehearsal](../../server/test/helpers/shoppingCutoverRehearsal.js)
- The canonical integrity test exercises both consumers with invalid identity, one-byte changes in 060–062 and the 063 prefix/body/suffix, a different registered file substituted for 063, and the Windows CRLF variant. The disposable suite now requires specific NULL/evaluation refusals, empty-ledger rejection and absence of partial state after an indeterminate final condition. [Source integrity](../../server/test/shoppingMigrationQualification.test.js) · [Transactional assertions](../../server/test/shoppingProductionCutover.local.test.js)

**Diagnostic runs.** An initial observer compared PostgreSQL's formatted timeout text to a literal. Comparing intervals verified the requested values. The first timeout rollback probe assumed a legacy routine still existed before 063. A direct before/after catalog/ACL fingerprint corrected that fixture assumption. The first two-catalog probe used a guard variable outside its helper scope. The corrected probe used the actual disposable identity. The initial expression comparison stripped a trailing newline from its schema fixture. Preserving the original newline yielded exact expression parity. These diagnostics and corrected run logs are separately retained. The historical Windows child-process failure and loopback transport diagnostics retain their previous unresolved status.

### Complete regression and seven recovered results

**147/147 passed**, zero failed, cancelled or skipped, in one serial Node invocation of the original ten supplemental files. The result names match all 147 in the preserved 140/147 log. The suite used the repository's disposable Docker fixture, canonical LF inputs, pinned 059 fixture and Chrome wrapper. The selected test files were `shoppingAdministrationHttp`, `shoppingCheckoutDeletion`, `shoppingCutover`, `shoppingEntryCategoriesPostgres`, `shoppingHierarchyPostgres`, `shoppingListPostgres`, `shoppingProductionCutover`, `shoppingPurchasePostgres`, `shoppingQuickEntryPostgres` and `shoppingReceiptWorkflowPostgres`, each under `server/test/` with the `.local.test.js` suffix.

| Previously unsuccessful result, exact title | Observed in the complete rerun |
|---|---|
| `local fence drains an admitted HTTP writer, migrates 060-063, rejects old writes and activates JS persistence` | An admitted request drained. The migrated writer replayed the original response, the old writer was rejected, and the financial/receipt snapshot remained equal. |
| `unfenced execution and wrong physical database fail closed` | Both attempts refused and the complete fixture snapshot stayed unchanged. |
| `unexpected ledger and unexplained data fingerprint reject` | Wrong and empty ledgers and wrong fingerprints refused. The empty-ledger case matched the named drift error and preserved its preceding state. |
| `failure after all four bodies rolls back DDL, rows, ledger AND sequence state` | The injected division-by-zero failure rolled back schema, financial/Shopping rows, sequence and ledger. A separate run also forced a deferred failure after four ledger inserts. |
| `successful bounded transaction records four versions and preserves evidence` | Four distinct expected versions were committed. Row/cash snapshots, mapping counts and the installed fence were verified. |
| `release leaves retired paths denied and narrow persistence available` | Retired checkout was absent, direct writes were denied, the authorized commit RPC remained available, and the later read-boundary grants and cash snapshot were verified. |
| `production derivation: guarded full migration, exact preservation and transactional failure recovery` | The parent and its complete nested suite passed in the ten-file invocation. |

The normal backend runner passed **786/786** including the new exact-byte tests. The focused architecture gate passed **5/5**, zero skipped. All **78/78** frozen migration and consolidated-schema hashes matched, including the existing worktree schema. The four owner-review frontend and backend listeners remained available on their original ports. All database tests used separate disposable instances.

**Evidence receipts.** The following SHA-256 values identify the local verification logs under `server/node_modules/.cache/shopping-063-qualification/`. The pre-remediation and final 55-check summaries were emitted by separate executions and contain the same success text. Original supplemental evidence remains in its earlier directory.

| Log | SHA-256 |
|---|---|
| `standalone-interval.log` | `580a4f876bb91ce4a0f02d55060ab2e788e9b9ccca2ad63d018dbabff578bde4` |
| `actual-timeouts-state.log` | `b9f130f9a358a53d525662f47339c2c0962fcb88b64881dbccd319b55d59529f` |
| `predicate-parity-exact.log` | `c18d5d27f24509a79c91abc2af9e32574dc1b6429bbdba0674b99cf182857e7f` |
| `independent-drain.log` | `429bc07440fd8987c83cb4c7e09e46a3376f36386d459b19b98200b40cc6e1fc` |
| `catalog-final.log` | `7898add3f5ebe628d886f40028ba4b672c0c32aca3e786babce7a3bfabc9aee9` |
| `independent-financial.log` | `593ba7885a7b71b5e2549fbc5cd5e3afffde67d8f3412fa9f1dec552e2bb86fe` |
| `final-55.log` | `c18d5d27f24509a79c91abc2af9e32574dc1b6429bbdba0674b99cf182857e7f` |
| `all-preservation-gates.log` | `1219c742ce2dc66c77be13f57c0c96112899bf899ca3237c7c1e1c6281eb30ec` |
| `deferred-commit.log` | `99ffc564da4e09d29510bd26b0cbe55b8d3b74af9d08b8c095f8ebcc609fceb8` |
| `supplemental.log` | `9e65c18f4acf6f23714fd02c1f4c6d05e37beb8ca2c6b1798dba69a767d2ca77` |
| `canonical.log` | `846f6b42d61217446754e95293e3d7647b8e814c0aeb7c52af8c37f6bcf28a40` |
| `architecture.log` | `55bb07a2ef3c80df4ebbe42905e9898e546bd9bd10f2e6265f7c59327b34e3fa` |

**Disposition.** Local migration-source integrity and supplemental Shopping verification passed. Historical production predicate values and exact applied input bytes remain unverified. The separate read-only production plan above still requires owner authorization. Final architecture and product acceptance remain pending. The coordinated Major release candidate remains proposed, with version bump and publication deferred.
