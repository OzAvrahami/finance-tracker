# Budget server module

Budget owns envelope allocations, attributed funding and the decisions recorded against them. Express mounts `router` at `/api/budgets` after application authentication. The composition root starts the production worker through `startWorker`. The disposable poller retains its separate `scan` entry point.

| Directory | Responsibility |
|---|---|
| activation | Strict deployment policy, live household checks and process-private grants |
| allocation | Reallocation, deficit and unbudgeted resolution, including reversal preparation |
| categories | Category lifecycle, composition, recurring defaults and unused-balance policy |
| close | Month review, pure close and disposition previews, posting, carryover and reversal |
| commands | Scope, key and canonical fingerprint, named preparers, commit and historical recovery |
| forecast | Calendar inputs and arithmetic, review, impact, draft persistence and approved evidence for publication |
| funding | Posted sources, settlements, funding facts, adjustment and shared reversal eligibility |
| history | Reproduce the original month and prepare balanced corrections |
| http | Ordered route bindings, caller authority, registration, validation, response and status mapping |
| income | Configuration, actual receipt reconciliation, approval evidence, decision preparation and worker |
| integrations | Named entry points for Settings, Savings and the disposable rehearsal script |
| planning | Month initialization, category overrides, copying and spending plan |
| reporting | Authoritative fact reads and month, category, annual and dashboard projections |
| savings | Budget eligibility, surplus transfer, reserve retirement and historical Savings attribution |
| shared | Common RPC result handling and the local funding capability gate |
| spending | Eligible canonical expense classification and exact actuals |

### Authority and dependency direction

HTTP adapters obtain the actor and scope through the existing Budget middleware. Registered operations take the request's `req.budgetDb` capability. The command client checks the registered key, selects the named preparer, handles receipt replay, and uses the single `commitPrepared` implementation. Preserve the wire method, path, actor, fingerprint and idempotency key when extending recovery. Production always recomputes actual-income evidence internally. Injected providers remain local-only. A financial projection cannot grant authority to post.

Use the existing RPCs and scoped readers for durable facts. JavaScript calculates financial meaning and prepares effects. PostgreSQL owns locking, constraints, authorization, atomic persistence and receipts. Funding state and reversal preparation both use `funding/reversalPolicy`. Savings transfer previews depend on `close/preview`. Forecast approval consumes `income/approvalEvidence` below the worker. Keep pure calculations free of HTTP, application clients and registry imports.

### External contracts

| Caller | Contract and owner |
|---|---|
| Express composition | Budget exports `router`, `scan` and `startWorker`. The app owns global authentication, middleware order and shutdown. The production runtime owns its timer. |
| Savings routes and controller | `integrations/savings` exports `monetaryCommand`, `savingsReserveCommand`, `capture` and `captureClosePreviews`. Savings owns accounts, deposits, withdrawals and linked cash. Budget owns the attribution and eligibility decision. |
| Settings controller | `integrations/settings` supplies `getCategoriesWithBudgetSettings`, `supportedPolicies`, `setUnusedBalancePolicy` and `setRecurringDefault`. Settings owns its routes and administration. |
| Local rehearsal | `integrations/rehearsal` exposes only the worker and date helpers used by the local harness. Remove this interface if the rehearsal runner retires those calls. |
| Transactions and ingestion | Their canonical facts, reporting dates, approval workflow and durable invalidation retain their original owners. Budget reads facts and reconciles the affected periods. |

Domain internals import their dependency directly. External runtime callers use the public module or a named integration above. Keep test-only controller assemblers under `server/test/helpers`. They support existing test discovery and never enter the image.

### Verification and extension

The canonical server test command is `npm --prefix server test`. It discovers `server/test/**/*.test.js` excluding `.local.test.js`. The Budget architecture suite checks import direction including transitive cycles, route bindings, monetary boundaries and the Docker allowlist. Run integration files explicitly on disposable instances. Run `node --test server/test/budgetImage.local.test.js` from the repository root to build and probe Linux production packaging. Each added runtime directory needs a narrow rule in the root `.dockerignore`. Keep tests, fixtures, credentials and evidence outside the image. See the [repository architecture](../../../docs/architecture/ARCHITECTURE.md) and the [approved design](../../../docs/architecture/BUDGET_FILE_ARCHITECTURE_AUDIT.md).

## Production activation

Deploy matching reviewed server and client artifacts with all capabilities off. No migration is required after 067–077. Keep rehearsal configuration absent. Before enabling, verify the host-supplied Railway deployment ID, main commit, environment and Supabase project against the approved deployment record. The server trusts this configuration, not client headers. It checks production NODE_ENV and Railway environment, main branch, deployment UUID, full commit SHA and the canonical HTTPS project URL against the configured Supabase client. These checks are not independent provider attestation. Missing Git metadata on an image or CLI deployment blocks activation. Never invent substitute metadata.

| Server variable | Required value |
|---|---|
| `BUDGET_PRODUCTION_OWNER_ID` | Auth principal UUID, current non-anonymous account without deletion or active ban |
| `BUDGET_PRODUCTION_SCOPE_ID` | Distinct permanent scope UUID returned for that principal by the database |
| `BUDGET_INCOME_RECONCILIATION_ENABLED` | true for funded reconciliation and finalization |
| `BUDGET_INCOME_WORKER_ENABLED` | true together with reconciliation for a live runtime on each serving process |
| `BUDGET_FORECAST_PUBLICATION_ENABLED` | true only after separate approval for new publications and revisions |
| `BUDGET_LEGACY_REPLACEMENT_ENABLED` | true only with publication and specific replacement approval |
| `BUDGET_LEGACY_REPLACEMENT_MONTH` | Exact YYYY-MM only during replacement authorization. Otherwise omit entirely. |
| `BUDGET_HISTORICAL_INCOME_MONTH` | Optional YYYY-MM source month for a registered historical income correction including its reviewed linked months |
| `BUDGET_HISTORICAL_RECLOSE_MONTH` | Optional YYYY-MM source month for re-close after a supported full reversal |
| `BUDGET_SAVINGS_ATTRIBUTION_MONTH` | Optional YYYY-MM source month for balanced attribution of an existing protected deposit |

Historical permissions are independent. Omit all three for ordinary operation. For a separately authorized case set only the relevant month, with a live reconciliation runtime. Each setting permits its operation for that source month until removed. It is not a single-use token. Require a fresh preview, reason, owner confirmation and registered command. Verify the durable receipt and remove the setting on every replica. No historical capability bypasses ownership, linked-month review, downstream, cash, reversal or balance protections.

Flags accept literal true or false and default to false. Invalid combinations disable production grants. Enabling the worker permits processing pending generations of already approved open forecasts. Review that population before enabling. Startup checks Auth, household authority and job enumeration without claiming anything. After a successful probe or pass, readiness lasts 90 seconds at most. A failed pass revokes readiness. Check the owner dashboard for reconciliation_enabled and pending or failed generations on every replica before allowing publication. The preview returns publication_enabled and can_publish. Receipt previews return can_record. Existing command paths and registration remain unchanged.

Every 30 seconds each process scans without overlapping its own pass. Claims use the existing 60-second database lease, five-second release delay and atomic group completion. A system receipt binds scope, month and generation. Closed or closed-linked cases require separate review. Worker, publication and replacement grants cannot authorize historical correction, re-close or Savings attribution. Owner approval binds the reviewed receipt set, forecast and effect to a registered request. Replacement additionally requires the exact reviewed entries and reason. Never retry an uncertain command under a new identity.

To stop all historical commands, remove their month settings. To stop new publications, unset the replacement month and disable replacement and publication across replicas. Leave both reconciliation flags on to drain. To suspend processing, disable both and retire all previous processes. SIGTERM stops new claims and drains the current pass. After interruption inspect receipts, processed generations and outstanding leases. Re-enable the pair only with authorization and let the next pass recover pending work after lease expiry. Do not clear claims, rewrite history or assume disabling removes committed effects.
