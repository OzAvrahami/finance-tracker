# Budget server module

Budget owns envelope allocations, attributed funding and the decisions recorded against them. Express mounts `router` at `/api/budgets` after application authentication. The other export from `index.js`, `scan`, reconciles pending income work for the application worker. The composition root owns the worker timer and local activation gates.

| Directory | Responsibility |
|---|---|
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

HTTP adapters obtain the actor and scope through the existing Budget middleware. Registered operations take the request's `req.budgetDb` capability. The command client checks the registered key, selects the named preparer, handles receipt replay, and uses the single `commitPrepared` implementation. Preserve the wire method, path, actor, fingerprint and idempotency key when extending recovery. The app supplies the exact trusted actual-income evidence provider behind the existing local-only guard. A financial projection cannot grant authority to post.

Use the existing RPCs and scoped readers for durable facts. JavaScript calculates financial meaning and prepares effects. PostgreSQL owns locking, constraints, authorization, atomic persistence and receipts. Funding state and reversal preparation both use `funding/reversalPolicy`. Savings transfer previews depend on `close/preview`. Forecast approval consumes `income/approvalEvidence` below the worker. Keep pure calculations free of HTTP, application clients and registry imports.

### External contracts

| Caller | Contract and owner |
|---|---|
| Express composition | Budget exports only `router` and `scan`. Global authentication, middleware order and worker scheduling belong to the app. |
| Savings routes and controller | `integrations/savings` exports `monetaryCommand`, `savingsReserveCommand`, `capture` and `captureClosePreviews`. Savings owns accounts, deposits, withdrawals and linked cash. Budget owns the attribution and eligibility decision. |
| Settings controller | `integrations/settings` supplies `getCategoriesWithBudgetSettings`, `supportedPolicies`, `setUnusedBalancePolicy` and `setRecurringDefault`. Settings owns its routes and administration. |
| Local rehearsal | `integrations/rehearsal` exposes only the worker and date helpers used by the local harness. Remove this interface if the rehearsal runner retires those calls. |
| Transactions and ingestion | Their canonical facts, reporting dates, approval workflow and durable invalidation retain their original owners. Budget reads facts and reconciles the affected periods. |

Domain internals import their dependency directly. External runtime callers use the public module or a named integration above. Keep test-only controller assemblers under `server/test/helpers`. They support existing test discovery and never enter the image.

### Verification and extension

The canonical server test command is `npm --prefix server test`. It discovers `server/test/**/*.test.js` excluding `.local.test.js`. The Budget architecture suite checks import direction including transitive cycles, route bindings, monetary boundaries and the Docker allowlist. Run integration files explicitly on disposable instances. Run `node --test server/test/budgetImage.local.test.js` from the repository root to build and probe Linux production packaging. Each added runtime directory needs a narrow rule in the root `.dockerignore`. Keep tests, fixtures, credentials and evidence outside the image. See the [repository architecture](../../../docs/architecture/ARCHITECTURE.md) and the [approved design](../../../docs/architecture/BUDGET_FILE_ARCHITECTURE_AUDIT.md).
