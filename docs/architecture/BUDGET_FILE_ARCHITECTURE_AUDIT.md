# Budget file architecture audit and proposal

9 December 2026 · Approval requested for the structure only. Worktree `D:/code/finance-tracker-worktree/budget-income-funding`, branch `feat/budget-income-funding`, HEAD `e9e1881e44ad909b870e99bd182a942e362fdaca`. Counts and import paths include uncommitted work.

**Decision requested.** Give Budget ownership of its server behavior under `server/modules/budget/` and its UI, commands and transport under `client/src/features/budget/`. Keep the existing routes, authentication, monetary contracts, numbered migrations and test entry points. Approve a staged move with compatibility exports, followed by responsibility splits. The proposed rule below would apply to future domains. Both the rule and the refactor await explicit approval.

The [mapping](#current-to-target-inventory) covers 204 files with physical line counts, responsibilities and dispositions. The [current tree](#current-budget-owned-client-and-server-files), [target trees](#proposed-module-trees-at-steady-state), [static dependencies](#static-dependency-evidence) and [56-route catalogue](#express-route-surface-to-preserve) are part of this audit. For SQL ownership, grants, historical callers and AC28 evidence, use the separate [object register](BUDGET_PHASE_10_OBJECTS.md). The [recovery report](BUDGET_OWNER_RECOVERY_2026_12_09.md) covers the live households.

## What Shopping establishes

| Boundary | Actual Shopping implementation | Consequence for Budget |
|---|---|---|
| Server composition | 43 files below the Shopping root. The installed tree groups categories, catalog, list-types, lists, receipts and intelligence with HTTP adapters and shared contracts/persistence. The normal Express app mounts the production router conditionally, after authentication, and has a separately mounted legacy Shopping router. | Group by financial responsibility within Budget. Keep app-level middleware and mount selection in the composition root. Use a router entry and explicit Settings/Savings integration functions. Budget has its own existing activation and access rules. |
| Reads, commands and persistence | Category hierarchy and validation are separate from `lists/listReads.js`, `lists/listCommands.js`, `shared/factsReader.js`, `shared/requestIdentity.js` and `shared/persistence.js`. Some older Shopping services still live in top-level services. | Keep pure amount/decision functions below fact readers, command orchestration and transport. A shared Budget command registry can compose handlers without requiring all financial calculations to import the registry. |
| Frontend | 25 files under the Shopping feature. `services/httpCatalogApi.js` and `workflowTransport.js` own feature API concerns. Settings panels, components, presentation and hooks are distinct. Normal route pages and some Shopping methods still live elsewhere. | Keep the global route and application shell small. Move Budget-owned screens, settings panels, recovery UI and API functions together. Keep the normal Vite application and shared design-system controls. |
| Test and release wiring | Shopping registers colocated pure suites through `server/test/shoppingHierarchyFoundation.test.js` and `shoppingPersistenceFoundation.test.js`. The backend Docker context explicitly includes Shopping runtime directories. | Preserve Budget test scheduling and explicitly admit every proposed runtime path. Copying Shopping’s directory names alone would leave both discovery and packaging incomplete. |

The Shopping README contains historical gate descriptions. The comparison above uses files and current mount points in the approved worktree. [Shopping server](../../server/modules/shopping) · [Shopping feature](../../client/src/features/shopping) · [Express mounts](../../server/index.js) · [React routes](../../client/src/App.jsx)

## Where ownership breaks down

| Current file or group | Why it needs attention | Proposed first seam |
|---|---|---|
| `server/controllers/budgetController.js` · 816 lines, 42 exported handlers | One file validates money and resolution legs, maps errors, reads reports and serves lifecycle, funding, close, historical correction and compatibility endpoints. Several handlers load services inside the handler. | Keep one route table initially. Split validation and handlers by use case. Preserve the effective database client for every branch, especially `req.budgetDb` on a registered execution. |
| `budgetService.js` · 369, `budgetCommandIdentity.js` · 139 | The facade includes funded reads, numerous command wrappers and the legacy row projection. The shorter identity module imports 20 distinct local modules and combines wire identity, actor authority, handler selection and commit/replay. Size alone misses this dependency concentration. | Extract identity encoding, handler registry, commit protocol and compatibility projection. Keep a thin old service export for controller and test callers. |
| `budgetReportingService.js` · 357, `budgetFunding.js` · 327, `budgetIncomeProcessing.js` · 309, `budgetMonthClose.js` · 275 | Annual and monthly read models share a facts reader. Funding couples facts, support, settlement and reversal. Income processing mixes projection, authority guards, approval evidence and job execution. Close owns both preview and cross-domain execution. | Split by listed target ownership. Keep exact decimal handling and versioned evidence below orchestration. Separate receipt facts, presentation and execution without recomputing accounting policy in React. |
| `Budget.jsx` · 840, `BudgetStates.jsx` · 593, `BudgetFundingActions.jsx` · 537, `BudgetList.jsx` · 510 | The route owns month navigation, loading, many command lifecycles and dialogs. A file named “States” contains an executable month-close panel. The allocation file combines two related resolution modes and a distinct reallocation workflow. The list mixes category editing and detailed balance presentation. | Separate page, month data and command coordination. Keep the shared leg editor for deficit/unbudgeted, isolate reallocation, move each close/funding panel to its owner and keep editor and composition separate from rows. |
| `Budget.css` · 1,762, `Budget.test.jsx` · 1,304 | One stylesheet spans unrelated panel and responsive states. The test imports CSS by its physical path, mocks the global API and exercises many workflows through the route. | Move the page suite intact first, preserving mocks and adjusting its path-sensitive CSS checks. Split CSS by component, retaining cascade, RTL, responsive and dark-mode behavior. |
| `client/src/services/api.js` · 341 | Owns the Axios instance, Budget intent/recovery and report calls, Savings command selection and Shopping transport. Recovery UI also lives in the generic component folder. | Keep one authenticated transport instance and re-export stable names from the old API. The feature can take the transport as a dependency. Do not create a feature-to-global-API-to-feature cycle. |
| SQL and database test files | `full_schema.sql` is 31,602 lines. Migration 068 is 2,138. `fundedBudgetPostgres.local.test.js` is 4,208 and `budgetCategorySettingsPostgres.local.test.js` is 1,325. These sizes reflect an installable schema, historical migration identity and suites with ordered setup. | Retain the original SQL and fixture boundaries. Any later division of tests must preserve lifecycle, teardown, discovery, historical paths and denominators. This proposal keeps them in place. |

## Dependency direction and cycle removal

The proposed server direction is Express composition → HTTP or integration adapter → use case / command preparer → fact reader and domain calculation. The SQL commit boundary revalidates locked facts and records the receipt with the effects. UI hosts → feature entry → screen and hooks → Budget API / registered transport → authenticated HTTP client. The common HTTP client must be able to initialize without either feature importing the legacy export facade.

| Observed cycle | Evidence and effect | Removal proposed |
|---|---|---|
| Forecast ↔ income processing | `budgetIncomeProcessing.js:4` imports forecast at load time. `budgetForecast.js:189–193` requires income processing during approval and compares the provided function with `approvalEvidence`. Moving files alone preserves the cycle. | Keep forecast review below income evidence. Compose approval, the named evidence provider and the existing local-only capability check at the command boundary. Preserve the explicit provider identity/trust check, including the earlier schema path. |
| Funding ↔ reversal | `budgetFunding.js:148` calls the reversal decision. `budgetReversal.js:48` re-reads funding and checks the reversal preview fingerprint. | Place the pure decision in `funding/reversalPolicy.js`. Let the reversal command consume funding facts and the preview, and let the preview use only the policy. |
| Month close ↔ Savings transfer | `budgetMonthClose.js:241` captures a savings leg. `budgetSavingsTransfer.js:6` imports the disposition preview and uses it to detect blockers. | Put the pure close preview below both callers. The close orchestrator may capture a Savings leg. Savings transfer reads the preview without importing the orchestrator. |
| FlowLink and ingestion | The wider reachable graph contains a separate four-file component in FlowLink bindings, ingestion core/readers and transaction ingestion. There is no Budget module in that component. | Record the boundary and retain those files. An ingestion redesign would require a separate decision. |

The literal-import graph found no client cycle in the examined closure. There is a foreseeable new cycle if Budget API helpers import the old `services/api.js` while that file re-exports those helpers. Extract the base Axios client first, or inject it. CommonJS requires inside a function defer evaluation. None of these observations establishes an actual initialization failure. [Full graph evidence](#static-dependency-evidence)

## Cross-domain and persistence contracts

| Owner | Contract to preserve |
|---|---|
| Authentication and command recovery | Global `requireAuth` stays ahead of Budget. Keep the existing route-specific authority checks and writer lists. Keep actor/scope, method and path fingerprint, canonical body, registration nonce, cancellation/fencing, older key binding, repeat and uncertain-result semantics. Keep `finance:budget-command:v1:` and its actor-specific locks/events so browser upgrades recover outstanding requests. Preserve exact status codes and response shapes, including an unconfirmed receipt. |
| Savings | Savings owns the account, entry, linked cash transaction, date and normal Savings endpoints. Budget owns allocation, disposition, eligibility, surplus capacity and attribution. Route previews and linked reserve commands through the narrow adapters in the mapping. Keep standalone Savings operations on their existing path. Historical attribution must append the Budget relationship/movement and owned receipt together while preserving the original deposit and expense. |
| Settings and Transactions | Settings keeps category and payment-source administration and its existing URLs. Budget supplies recurring defaults, unused-balance policies and source configuration. Transactions owns posted cash, reporting dates, filters and return navigation. It hosts income receipt actions and consumes Budget origin links. Preserve actor, month, category, source identifiers and round-trip focus. |
| Reporting, dashboard and ingestion | Keep `/api/budgets/annual-summary` and `/monthly-category-breakdown`, the funded monthly response and the dashboard flag. Annual Summary remains the report host. Keep exact transaction-pricing arithmetic and ingestion’s protection of captured cash. Preserve ambiguous/unknown plan values, explicit zero, and the distinction between reported cash, planned spending and supported funding. |
| Worker and local activation | Express and the owner rehearsal remain separate entry points. Preserve scan scheduling and single-flight behavior, the local test database check, explicit funding capability and service actor. New module imports must have no implicit listener, worker or database-write side effects. |
| Database and migrations | Leave numbered migrations in `server/migrations/`, the consolidated schema at its current path, and canonical hashes/read-write ownership in the object register. Make no change to RPC signatures, SQL dispatch keys, grants, RLS, lock order, precision, snapshot evidence and receipt atomicity during moves. The registered writer is the sole entry for the corresponding monetary effect. The recorded two-order Shopping 066/Budget 077 comparison remains the compatibility baseline. |

## Compatibility, build and test discovery

1. **Routes and exports.** Keep the protected React path `/budget?month=YYYY-MM`, historical query parameters, the Settings return path, all 56 Budget method/path pairs and the Savings/Settings surfaces. Preserve unprefixed compatibility `GET /`, `POST /`, `DELETE /:id` relative to `/api/budgets`, the copy route and the funded dashboard/report response shapes. Re-exports at `pages/Budget/index.js`, `routes/budgetRoutes.js`, `controllers/budgetController.js`, `services/budgetService.js`, `middleware/budgetCommand.js`, client recovery and the named client API keep old imports working during migration. Test fakes that replace a module by resolved path must still intercept the client used by the handlers.
2. **Retirement.** After every caller has migrated, retire the old implementation bodies and redundant forwarding files. Keep externally used client exports and route contracts until an explicit compatibility decision. `getCarryoverPreview` and `applyCarryover` in the old controller have no corresponding forward route in the inspected router. Their lower-level functions have test callers. Verify callers, including outside the repository if applicable, before deciding to remove either export. The audit establishes no broader deletion list for SQL or financial operations.
3. **Server testing.** `server/test/run-tests.js` recursively selects `.test.js` under its own directory and excludes `.local.test.js`. The proposal retains the current canonical and local server test files at their paths. If a later approved change colocates a pure suite, use exactly one discoverable loader as Shopping does, and compare the discovered filenames/test names to the prior list. Keep local DB/browser suites opt-in and their helpers outside runtime packaging. Existing direct reads of migration files, mock injection and the LF mirror must resolve to the intended sources.
4. **Client testing and build.** Vitest includes `src/**/*.test.{js,jsx}`, so colocated moved client tests remain discoverable. Check test setup, relative mocks, `vi.mock('../../services/api')`, literal stylesheet reads and import casing on Linux. Preserve one authenticated Axios client, actor binding and auth-draft behavior, existing Vite variables, API base path and normal Supabase session storage. Vite builds from the client root and emits `dist`. The frontend SPA rewrite serves direct Budget links. The separate Shopping preview and local proxy remain Shopping-owned.
5. **Backend image.** Root-context `Dockerfile.backend` installs from server manifests and copies `server/` and `shared/`. The deny-by-default `.dockerignore` currently admits Shopping subdirectories, not Budget. Add each new Budget runtime directory and its parents before moving the first import. Keep local tests, fixtures, migrations/evidence, caches and local configuration excluded from the image as today. Verify the module and all transitive imports resolve with production dependencies in the built Linux image. Railway already watches server, shared, Dockerfile and ignore changes. Its existing start command and `/health` check suffice for this layout. An HTTP health check alone would miss an unvisited deferred require.
6. **Financial safety in the refactor.** Keep old path aliases one-way, avoiding two copies of a registry, client or worker singleton. Retain class/error identity and numeric string formats. Preserve `require.main` behavior, module-relative paths, registration header/query handling, private/no-store responses and response statuses. Use only the narrow shared Settings controls from feature code, via the proposed shared components path. Keep Budget navigation helpers below both features so they do not import the route page to format a month.

## Implementation and regression sequence after approval

| Step | Change | Evidence required before proceeding |
|---|---|---|
| 1. Freeze contracts | Capture current route table, request/response shapes, export names, runner discovery, import/cycle list, CSS entry paths, SQL hashes and previous unresolved results. Select narrow reviewable slices. | Owner approves the proposed tree and boundaries. Preserve the original rehearsal databases. Run financial fixtures on separate disposable storage. |
| 2. Prepare module wiring | Add module entry, compatibility re-exports, shared client transport and the Docker allowlist. Move pure money-adjacent domain computations, formatting and immutable read projections first. | Verify imports in physical worktree and Linux image, route/discovery parity, and focused calculation/transport tests. Preserve all registered intent bytes and receipt recovery. |
| 3. Split the backend | Move forecast, income, funding, close, allocation, reporting and Savings adapters one group at a time. Break the three named cycles at their documented edges. Move receipt handling, registry and router composition once preparer contracts are stable. | Focused tests for old/current key identity, two concurrent confirmations, duplicate or lost response, stale facts, rollback, precision, carryover and historical close/attribution. Compare the route binder, HTTP statuses, read projections and SQL dispatch names after every slice. |
| 4. Move the frontend | Keep the route adapter and shell recovery mounted. Move screens, month hooks, controls, styles and feature API in workflow groups. Migrate the Settings, Transactions, Savings and reporting host imports. | Targeted Vitest and disposable authenticated Vite flows for month links, old pending intents, preview/confirm/cancel, RTL, narrow viewport, theme, focus and return navigation. Check selectors in cascade order. |
| 5. Remove proven obsolete adapters | Migrate remaining mocks, old import paths, docs and owner/test launcher references. Retain explicit public compatibility. | Re-scan callers, dynamic requires, RPC literals and graph components. Compare canonical and local discovery separately. Confirm image runtime files, production client build, protected routes and worker gates. |
| 6. Final regression | After structural work is complete, run the extensive verification under its existing workflow, serializing resource-heavy disposable suites as appropriate. | Preserve separate denominators for each original and new group. Cover Budget/FX, funded Budget/Savings/ingestion, AC28, upgrade/order, Shopping receipt failure and production build packaging. An isolated pass cannot close an unresolved whole-group failure. Owner walkthrough and release decisions follow separately. |

## Proposed AGENTS.md rule

> Place new domain-owned backend code under `server/modules/<domain>/` and domain-owned frontend code under `client/src/features/<domain>/`. Give each domain a documented entry point. Group calculations, reads, command preparation, HTTP handlers, feature transport and workflow UI by the capability they serve. Keep route mounts, generic UI, authenticated transport, ordered migrations and other domains’ records with their existing owners. Cross-domain callers use named public contracts or explicitly injected dependencies. A feature’s internal modules must not import its public barrel or depend on another feature’s private paths. Keep new dependency cycles out of the runtime graph.
>
> For a new domain or substantial expansion, record the current and proposed file tree, ownership, callers, route and persistence contracts, test discovery and production packaging in the implementation handoff. Explain any exception and its owner. When migrating existing paths, specify adapter retirement criteria and verify the normal app, canonical and opt-in test discovery, and packaged runtime. Obtain owner approval before structural refactoring of an existing domain.

## Decision and release gate

This report proposes structure and records current source. No structural implementation or acceptance decision occurred. For this audit and recovery, release impact **No**, SemVer **None**, candidate **Not applicable**, grouping **Not applicable**, CHANGELOG **Not applicable** and version bump **Not applicable**, because there is no released product change. Publication is **Out of scope**. Owner verification / acceptance is **Pending**. The underlying Budget product gate remains **Yes / Major**, candidate and grouping pending, Unreleased updated, bump and publication deferred to the owner, final acceptance pending. [Phase 10 handoff](BUDGET_PHASE_10_HANDOFF.md#release-and-acceptance-gates)

## File trees and migration ledger

The trees use two spaces per directory level. LOC counts physical text lines, including comments and blanks. They describe the dirty worktree at the specified HEAD. Database files, runners, tests and multi-domain consumers appear in the supporting inventory with their own paths and line counts. Generated dependencies and cached test mirrors are excluded.

### Current Budget-owned client and server files

```text
client/
  src/
    components/
      BudgetCommandRecovery.jsx
      BudgetCommandRecovery.test.jsx
      BudgetOriginNotice.css
      BudgetOriginNotice.jsx
      IncomeConfigurationDialog.jsx
      IncomeConfigurationDialog.test.jsx
      IncomeReceiptSettings.jsx
    pages/
      Budget/
        Budget.css
        Budget.jsx
        Budget.test.jsx
        BudgetAllocation.test.jsx
        BudgetDialogs.jsx
        BudgetForecast.jsx
        BudgetFundingActions.jsx
        BudgetFundingManagement.jsx
        BudgetHistoricalCorrection.jsx
        BudgetIncomeReceipts.jsx
        BudgetList.jsx
        BudgetMoneyAmount.jsx
        budgetMonth.js
        BudgetOverview.jsx
        BudgetSavingsAttribution.jsx
        BudgetSavingsTransfers.jsx
        BudgetSavingsTransfers.test.jsx
        BudgetStates.jsx
        BudgetSummary.jsx
        index.js
      Settings/
        BudgetSettingsTab.jsx
      Transactions/
        BudgetNavigation.test.jsx
    services/
      budgetCommandRecovery.js
      budgetCommandRecovery.test.js
server/
  controllers/
    budgetController.js
    budgetForecastController.js
    budgetIncomeController.js
  middleware/
    budgetCommand.js
  routes/
    budgetRoutes.js
  services/
    budgetActualSpending.js
    budgetCategoryComposition.js
    budgetCategoryLifecycle.js
    budgetCategorySettings.js
    budgetCloseReversal.js
    budgetCloseReview.js
    budgetCommandIdentity.js
    budgetDashboard.js
    budgetExpenseResolution.js
    budgetFingerprint.js
    budgetForecast.js
    budgetForecastCalculation.js
    budgetFunding.js
    budgetHistoricalClose.js
    budgetHistoricalIncome.js
    budgetIncomeConfiguration.js
    budgetIncomeProcessing.js
    budgetIncomeReconciliation.js
    budgetLegacyFunding.js
    budgetLegacyRecovery.js
    budgetMonthClose.js
    budgetMonthCopy.js
    budgetMonthState.js
    budgetReallocation.js
    budgetRecurringChanges.js
    budgetRecurringInitialization.js
    budgetReportingService.js
    budgetReserveRetirement.js
    budgetResolutionReversal.js
    budgetReversal.js
    budgetSavingsAttribution.js
    budgetSavingsTransfer.js
    budgetService.js
    budgetSpendingPlan.js
```


<details>
<summary>Current files by directory, including test, database and integration boundaries</summary>

```text
./
  .dockerignore
  Dockerfile.backend
  railway.json
client/
  package.json
  vercel.json
  vite.config.js
client/src/
  App.jsx
client/src/components/
  BudgetCommandRecovery.jsx
  BudgetCommandRecovery.test.jsx
  BudgetOriginNotice.css
  BudgetOriginNotice.jsx
  IncomeConfigurationDialog.jsx
  IncomeConfigurationDialog.test.jsx
  IncomeReceiptSettings.jsx
  Layout.jsx
  Layout.test.jsx
client/src/components/shell/
  navigation.js
  navigation.test.js
client/src/pages/AddTransaction/
  AddTransaction.jsx
client/src/pages/AnnualSummary/
  AnnualSummary.css
  AnnualSummary.jsx
  AnnualSummary.test.jsx
  AnnualSummarySections.jsx
  MonthlyBreakdownTable.jsx
client/src/pages/Budget/
  Budget.css
  Budget.jsx
  Budget.test.jsx
  BudgetAllocation.test.jsx
  BudgetDialogs.jsx
  BudgetForecast.jsx
  BudgetFundingActions.jsx
  BudgetFundingManagement.jsx
  BudgetHistoricalCorrection.jsx
  BudgetIncomeReceipts.jsx
  BudgetList.jsx
  BudgetMoneyAmount.jsx
  BudgetOverview.jsx
  BudgetSavingsAttribution.jsx
  BudgetSavingsTransfers.jsx
  BudgetSavingsTransfers.test.jsx
  BudgetStates.jsx
  BudgetSummary.jsx
  budgetMonth.js
  index.js
client/src/pages/Dashboard/
  Dashboard.css
  Dashboard.jsx
  Dashboard.test.jsx
  DashboardSections.jsx
client/src/pages/Savings/
  SavingsAccountDialog.jsx
  SavingsMonthlyDialog.jsx
client/src/pages/Settings/
  BudgetSettingsTab.jsx
  CategoriesTab.jsx
  Settings.css
  Settings.jsx
  Settings.test.jsx
  SettingsComponents.jsx
client/src/pages/Transactions/
  BudgetNavigation.test.jsx
  Transactions.jsx
  Transactions.test.jsx
  TransactionsList.jsx
  TransactionsRoundTrip.test.jsx
client/src/services/
  api.js
  api.test.js
  budgetCommandRecovery.js
  budgetCommandRecovery.test.js
client/src/utils/
  money.js
  transactionsNavigation.js
  transactionsNavigation.test.js
server/config/
  supabase.js
server/controllers/
  budgetController.js
  budgetForecastController.js
  budgetIncomeController.js
  savingsController.js
  settingsController.js
server/
  full_schema.sql
  index.js
  package.json
server/middleware/
  budgetCommand.js
server/migrations/
  017_funded_budget_foundation.sql
  018_recurring_budget_defaults.sql
  019_budget_category_carryover.sql
  020_month_budget_overrides.sql
  021_unused_budget_disposition.sql
  022_budget_reallocation_deficit_resolution.sql
  023_unbudgeted_expense_resolution.sql
  024_budget_schema_consolidation.sql
  025_budget_schema_cleanup.sql
  026_budget_month_recurring_update.sql
  027_budget_recurring_future_propagation.sql
  028_unbudgeted_allocation_amount.sql
  033_savings_funded_surplus.sql
  067_budget_domain_foundations.sql
  068_budget_command_identity.sql
  069_budget_funding_management.sql
  070_budget_income_configuration.sql
  071_budget_forecast_reviews.sql
  072_budget_income_reconciliation.sql
  073_budget_spending_plan_facts.sql
  074_budget_final_close_review.sql
  075_budget_historical_funding_facts.sql
  076_budget_historical_close_evidence.sql
  077_budget_savings_attribution.sql
server/routes/
  budgetRoutes.js
  savingsRoutes.js
  settingsRoutes.js
server/scripts/
  budgetOwnerRehearsal.js
server/services/
  budgetActualSpending.js
  budgetCategoryComposition.js
  budgetCategoryLifecycle.js
  budgetCategorySettings.js
  budgetCloseReversal.js
  budgetCloseReview.js
  budgetCommandIdentity.js
  budgetDashboard.js
  budgetExpenseResolution.js
  budgetFingerprint.js
  budgetForecast.js
  budgetForecastCalculation.js
  budgetFunding.js
  budgetHistoricalClose.js
  budgetHistoricalIncome.js
  budgetIncomeConfiguration.js
  budgetIncomeProcessing.js
  budgetIncomeReconciliation.js
  budgetLegacyFunding.js
  budgetLegacyRecovery.js
  budgetMonthClose.js
  budgetMonthCopy.js
  budgetMonthState.js
  budgetReallocation.js
  budgetRecurringChanges.js
  budgetRecurringInitialization.js
  budgetReportingService.js
  budgetReserveRetirement.js
  budgetResolutionReversal.js
  budgetReversal.js
  budgetSavingsAttribution.js
  budgetSavingsTransfer.js
  budgetService.js
  budgetSpendingPlan.js
server/services/ingestion/
  reconciliation.js
server/test/
  applePayPostgres.local.test.js
  budgetActualIncomePrecision.local.test.js
  budgetCategorySettingsPostgres.local.test.js
  budgetCloseEffects.local.test.js
  budgetCloseObservation.local.test.js
  budgetClosePolicyBrowser.local.test.js
  budgetCloseReview.test.js
  budgetController.test.js
  budgetDashboard.test.js
  budgetDashboardBrowser.local.test.js
  budgetDashboardCopy.local.test.js
  budgetDomainHttp.local.test.js
  budgetFinalClose.local.test.js
  budgetFinalUpgrade.local.test.js
  budgetForecast.test.js
  budgetForecastBrowser.local.test.js
  budgetForecastCarryover.local.test.js
  budgetForecastHttp.local.test.js
  budgetFunding.test.js
  budgetFundingManagementBrowser.local.test.js
  budgetHistoricalClose.test.js
  budgetHistoricalFunding.local.test.js
  budgetHistoricalMove.local.test.js
  budgetHistoricalMoveObligation.local.test.js
  budgetHistoricalPolicy.local.test.js
  budgetIncomeConfiguration.test.js
  budgetIncomeConfigurationBrowser.local.test.js
  budgetIncomeConfigurationHttp.local.test.js
  budgetIncomeMoveHttp.local.test.js
  budgetIncomeReceiptsBrowser.local.test.js
  budgetIncomeReconciliation.test.js
  budgetIncomeReconciliationHttp.local.test.js
  budgetRecoveryBrowser.local.test.js
  budgetSavingsAttribution.local.test.js
  budgetSavingsAttributionBrowser.local.test.js
  budgetSpendingPlan.test.js
  calReconciliationPostgres.local.test.js
  flowlinkBindingsPostgres.local.test.js
  flowlinkPostgres.local.test.js
  fundedBudgetFoundation.test.js
  fundedBudgetPostgres.local.test.js
  ingestionCorePostgres.local.test.js
  ingestionFx.test.js
  ingestionFxPostgres.local.test.js
  manualRefund.test.js
  reconciliationReviewPostgres.local.test.js
  run-tests.js
  savingsInterestPostgres.local.test.js
  savingsManualPostgres.local.test.js
  savingsMonthlyPostgres.local.test.js
  savingsPostgres.local.test.js
  savingsReleasePostgres.local.test.js
  savingsReportingPostgres.local.test.js
  savingsSurplus.test.js
  savingsSurplusPostgres.local.test.js
  settingsRecurringBudget.test.js
  transactionIngestionPostgres.local.test.js
  unifiedIngestionPostgres.local.test.js
server/test/helpers/
  budgetSavingsAttributionHousehold.js
  historicalIncomeMove.js
  refundEnvironment.js
server/utils/
  money.js
  transactionPricing.js
```

</details>

### Proposed module trees at steady state

```text
client/
  src/
    features/
      budget/
        allocation/
          AddCategoryPanel.jsx
          allocation.css
          AllocationDialogs.test.jsx
          AllocationResolutionDialog.jsx
          CategoryComposition.jsx
          CategoryEditor.jsx
          CategoryList.jsx
          DeleteBudgetDialog.jsx
          ReallocationDialog.jsx
          UnbudgetedExpensesPanel.jsx
        close/
          CarryoverPanel.jsx
          close.css
          MonthClosePanel.jsx
        commands/
          commandRecovery.js
          CommandRecovery.jsx
          commandRecovery.test.js
          CommandRecovery.test.jsx
          registeredTransport.js
        dashboard/
          budget.css
          BudgetOverview.jsx
          BudgetPage.jsx
          BudgetPage.test.jsx
          BudgetSummary.jsx
          Insights.jsx
          LoadStates.jsx
          useBudgetActions.js
          useBudgetMonth.js
        forecast/
          BudgetForecast.jsx
        funding/
          funding.css
          FundingManagement.jsx
          ManualFundingPanel.jsx
        history/
          HistoricalCorrection.jsx
        income/
          IncomeConfigurationDialog.jsx
          IncomeConfigurationDialog.test.jsx
          IncomeReceipts.jsx
          IncomeReceiptSettings.jsx
        navigation/
          budgetOrigin.js
          BudgetOriginNotice.css
          BudgetOriginNotice.jsx
        planning/
          CopyBudgetDialog.jsx
          RecurringPanel.jsx
        presentation/
          BudgetMoneyAmount.jsx
          budgetMonth.js
        savings/
          SavingsAttribution.jsx
          SavingsTransfers.jsx
          SavingsTransfers.test.jsx
        services/
          budgetApi.js
        settings/
          budgetSettings.css
          BudgetSettingsTab.jsx
        index.js
server/
  modules/
    budget/
      allocation/
        commands.js
        expenseResolution.js
        reallocation.js
        reverseResolution.js
      categories/
        commands.js
        composition.js
        lifecycle.js
        settings.js
      close/
        carryover.js
        commands.js
        disposition.js
        preview.js
        reverseClose.js
        review.js
      commands/
        commit.js
        fingerprint.js
        identity.js
        legacyRecovery.js
        registry.js
      forecast/
        approval.js
        calculation.js
        draft.js
        review.js
      funding/
        adjustment.js
        commands.js
        facts.js
        legacySources.js
        reversal.js
        reversalPolicy.js
        settlements.js
        state.js
      history/
        closeCorrection.js
        incomeCorrection.js
      http/
        allocationHandlers.js
        closeHandlers.js
        closeRoutes.js
        commandMiddleware.js
        commandRoutes.js
        forecastHandlers.js
        forecastRoutes.js
        fundingHandlers.js
        historyHandlers.js
        incomeConfigurationHandlers.js
        incomeReviewHandlers.js
        monthHandlers.js
        monthRoutes.js
        planningHandlers.js
        receiptHandlers.js
        reportHandlers.js
        router.js
        validation.js
      income/
        approvalEvidence.js
        configuration.js
        processing.js
        reconciliation.js
        review.js
        worker.js
      integrations/
        savings.js
        savingsCommands.js
        settings.js
      planning/
        commands.js
        copyMonth.js
        initializeRecurring.js
        overrides.js
        spendingPlan.js
      reporting/
        annualSummary.js
        dashboard.js
        legacyRows.js
        monthlyBreakdown.js
        monthState.js
        reportFacts.js
      savings/
        attribution.js
        reserveRetirement.js
        transfer.js
        transferPreview.js
      shared/
        callBudgetRpc.js
        localFundingEnvironment.js
      spending/
        actualSpending.js
      index.js
```

Existing test discovery, shared infrastructure, feature hosts and immutable SQL retain their paths as specified below. The split of the shared client transport adds `client/src/services/httpClient.js` outside the feature. The public server entry exposes only the router, required integration adapters and the worker entry. The client index exports the page plus the small set of host-mounted components. Internal modules import concrete siblings, never their public barrel.

### Current-to-target inventory

B/ denotes `server/modules/budget/` and F/ denotes `client/src/features/budget/`. Multiple destinations indicate a split. Local file links point to the inspected sources. “Retain” preserves the file and its discovery or hosting boundary. For tests, descriptive source case names identify the exercised contract and are examples within the file.

#### Domain files

| Current file | LOC | Responsibility | Destination |
|---|---|---|---|
| [client/src/components/BudgetCommandRecovery.jsx](../../client/src/components/BudgetCommandRecovery.jsx) | 84 | Shell-mounted pending command inquiry, acknowledgement and cancellation. | `F/commands/CommandRecovery.jsx` |
| [client/src/components/BudgetCommandRecovery.test.jsx](../../client/src/components/BudgetCommandRecovery.test.jsx) | 65 | Tests shell recovery interactions and receipt states. | `F/commands/CommandRecovery.test.jsx` |
| [client/src/components/BudgetOriginNotice.css](../../client/src/components/BudgetOriginNotice.css) | 22 | Styles the return-to-Budget navigation notice. | `F/navigation/BudgetOriginNotice.css` |
| [client/src/components/BudgetOriginNotice.jsx](../../client/src/components/BudgetOriginNotice.jsx) | 14 | Return link from transaction routes to the originating Budget review. | `F/navigation/BudgetOriginNotice.jsx` |
| [client/src/components/IncomeConfigurationDialog.jsx](../../client/src/components/IncomeConfigurationDialog.jsx) | 157 | Edits income source settings, coverage and receipt exceptions with versioned evidence. | `F/income/IncomeConfigurationDialog.jsx` |
| [client/src/components/IncomeConfigurationDialog.test.jsx](../../client/src/components/IncomeConfigurationDialog.test.jsx) | 38 | Tests configuration dialog inputs and load/save outcomes. | `F/income/IncomeConfigurationDialog.test.jsx` |
| [client/src/components/IncomeReceiptSettings.jsx](../../client/src/components/IncomeReceiptSettings.jsx) | 39 | Supplies income settings and transaction-row actions to the Transactions page. | `F/income/IncomeReceiptSettings.jsx` |
| [client/src/pages/Budget/Budget.css](../../client/src/pages/Budget/Budget.css) | 1762 | Page-wide layout, panels, responsive rows, dialogs and visual states. Split by owning component while preserving selector order and media overrides. | `F/dashboard/budget.css`, `F/allocation/allocation.css`, `F/close/close.css`, `F/funding/funding.css` |
| [client/src/pages/Budget/Budget.jsx](../../client/src/pages/Budget/Budget.jsx) | 840 | Owns route month, loads data, manages pending intents and orchestrates edits, copy, close and dialogs. | `F/dashboard/BudgetPage.jsx`, `F/dashboard/useBudgetMonth.js`, `F/dashboard/useBudgetActions.js` |
| [client/src/pages/Budget/Budget.test.jsx](../../client/src/pages/Budget/Budget.test.jsx) | 1304 | Monthly page behavior across flows and desktop/mobile rendering. Keep fixtures and interaction expectations intact at the first move. | `F/dashboard/BudgetPage.test.jsx` |
| [client/src/pages/Budget/BudgetAllocation.test.jsx](../../client/src/pages/Budget/BudgetAllocation.test.jsx) | 131 | Asserts deficit and unbudgeted amount, source selection, capacity, cancellation and submissions. | `F/allocation/AllocationDialogs.test.jsx` |
| [client/src/pages/Budget/BudgetDialogs.jsx](../../client/src/pages/Budget/BudgetDialogs.jsx) | 103 | Copy-month review and funded-category removal dialogs. | `F/planning/CopyBudgetDialog.jsx`, `F/allocation/DeleteBudgetDialog.jsx` |
| [client/src/pages/Budget/BudgetForecast.jsx](../../client/src/pages/Budget/BudgetForecast.jsx) | 144 | Forecast calculation, draft editing, replacement preview and approval UI. | `F/forecast/BudgetForecast.jsx` |
| [client/src/pages/Budget/BudgetFundingActions.jsx](../../client/src/pages/Budget/BudgetFundingActions.jsx) | 537 | Shares leg editing across deficit and unbudgeted resolution and also implements the separate reallocation dialog. | `F/allocation/AllocationResolutionDialog.jsx`, `F/allocation/ReallocationDialog.jsx` |
| [client/src/pages/Budget/BudgetFundingManagement.jsx](../../client/src/pages/Budget/BudgetFundingManagement.jsx) | 144 | Provides a funding breakdown, manual adjustment review, confirmation and history. | `F/funding/FundingManagement.jsx` |
| [client/src/pages/Budget/BudgetHistoricalCorrection.jsx](../../client/src/pages/Budget/BudgetHistoricalCorrection.jsx) | 149 | Reviews past close, original effects, correction reasons and replacement, hosting the attribution flow. | `F/history/HistoricalCorrection.jsx` |
| [client/src/pages/Budget/BudgetIncomeReceipts.jsx](../../client/src/pages/Budget/BudgetIncomeReceipts.jsx) | 86 | Reviews matched, unexpected and outstanding income and submits reviewed decisions. | `F/income/IncomeReceipts.jsx` |
| [client/src/pages/Budget/BudgetList.jsx](../../client/src/pages/Budget/BudgetList.jsx) | 510 | Responsive funded rows, editable defaults/overrides, action menus and movement breakdown. | `F/allocation/CategoryList.jsx`, `F/allocation/CategoryEditor.jsx`, `F/allocation/CategoryComposition.jsx` |
| [client/src/pages/Budget/BudgetMoneyAmount.jsx](../../client/src/pages/Budget/BudgetMoneyAmount.jsx) | 7 | Adapts the shared money component for Budget presentation. | `F/presentation/BudgetMoneyAmount.jsx` |
| [client/src/pages/Budget/BudgetOverview.jsx](../../client/src/pages/Budget/BudgetOverview.jsx) | 96 | Displays planning vs funding, obligations and category-level next actions. | `F/dashboard/BudgetOverview.jsx` |
| [client/src/pages/Budget/BudgetSavingsAttribution.jsx](../../client/src/pages/Budget/BudgetSavingsAttribution.jsx) | 79 | Selects a balancing category, previews attribution effects and confirms the reviewed correction. | `F/savings/SavingsAttribution.jsx` |
| [client/src/pages/Budget/BudgetSavingsTransfers.jsx](../../client/src/pages/Budget/BudgetSavingsTransfers.jsx) | 97 | Opens transfer and reversal reviews for category surplus linked to a Savings account. | `F/savings/SavingsTransfers.jsx` |
| [client/src/pages/Budget/BudgetSavingsTransfers.test.jsx](../../client/src/pages/Budget/BudgetSavingsTransfers.test.jsx) | 31 | Exercises exact transfer preview, explicit confirmation, stale review, archived destinations and whole reversal. | `F/savings/SavingsTransfers.test.jsx` |
| [client/src/pages/Budget/BudgetStates.jsx](../../client/src/pages/Budget/BudgetStates.jsx) | 593 | Contains entry, manual funding, recurring, carryover, close and unbudgeted panels alongside loading, empty and insight views. | `F/dashboard/LoadStates.jsx`, `F/dashboard/Insights.jsx`, `F/allocation/AddCategoryPanel.jsx`, `F/allocation/UnbudgetedExpensesPanel.jsx`, `F/funding/ManualFundingPanel.jsx`, `F/planning/RecurringPanel.jsx`, `F/close/CarryoverPanel.jsx`, `F/close/MonthClosePanel.jsx` |
| [client/src/pages/Budget/BudgetSummary.jsx](../../client/src/pages/Budget/BudgetSummary.jsx) | 191 | Shows primary and secondary month metrics and missing-value states. | `F/dashboard/BudgetSummary.jsx` |
| [client/src/pages/Budget/budgetMonth.js](../../client/src/pages/Budget/budgetMonth.js) | 27 | Formats Hebrew month labels and shifts year/month coordinates. | `F/presentation/budgetMonth.js` |
| [client/src/pages/Budget/index.js](../../client/src/pages/Budget/index.js) | 1 | Route component re-export, kept as the feature entry. | `F/index.js` |
| [client/src/pages/Settings/BudgetSettingsTab.jsx](../../client/src/pages/Settings/BudgetSettingsTab.jsx) | 286 | Maintains recurring defaults and unused-balance policies in Settings, including return to close review. | `F/settings/BudgetSettingsTab.jsx` |
| [client/src/pages/Transactions/BudgetNavigation.test.jsx](../../client/src/pages/Transactions/BudgetNavigation.test.jsx) | 173 | Vitest. Budget context on the real Budget / Transactions / editor routes / normal same-route entry clears origin, while Back/Forward restores the actual URL state. | Retain |
| [client/src/services/budgetCommandRecovery.js](../../client/src/services/budgetCommandRecovery.js) | 76 | Stores actor-scoped pending command identifiers and digests, coordinates browser locks and handles registration and execution. | `F/commands/commandRecovery.js` |
| [client/src/services/budgetCommandRecovery.test.js](../../client/src/services/budgetCommandRecovery.test.js) | 70 | Exercises persisted command recovery, browser locking and actor-specific replay. | `F/commands/commandRecovery.test.js` |
| [server/controllers/budgetController.js](../../server/controllers/budgetController.js) | 816 | HTTP request validation and errors plus exported handlers spanning lifecycle, history, reporting, copy, close and compatibility endpoints. | `B/http/monthHandlers.js`, `B/http/allocationHandlers.js`, `B/http/fundingHandlers.js`, `B/http/planningHandlers.js`, `B/http/closeHandlers.js`, `B/http/historyHandlers.js`, `B/http/reportHandlers.js`, `B/http/validation.js` |
| [server/controllers/budgetForecastController.js](../../server/controllers/budgetForecastController.js) | 56 | Dispatches forecast, receipt review, repair and registered writes by action name. | `B/http/forecastHandlers.js`, `B/http/incomeReviewHandlers.js` |
| [server/controllers/budgetIncomeController.js](../../server/controllers/budgetIncomeController.js) | 29 | Reads and revises income configuration for the authenticated scope. | `B/http/incomeConfigurationHandlers.js` |
| [server/middleware/budgetCommand.js](../../server/middleware/budgetCommand.js) | 135 | Authenticates command scope, registers or intercepts execution, handles receipt lookup/fencing and selects linked Savings writes. | `B/http/commandMiddleware.js`, `B/http/receiptHandlers.js`, `B/integrations/savingsCommands.js` |
| [server/routes/budgetRoutes.js](../../server/routes/budgetRoutes.js) | 101 | Express route composition, legacy paths, authority middleware and writer names. | `B/http/router.js`, `B/http/monthRoutes.js`, `B/http/forecastRoutes.js`, `B/http/closeRoutes.js`, `B/http/commandRoutes.js` |
| [server/services/budgetActualSpending.js](../../server/services/budgetActualSpending.js) | 35 | Classifies envelope expenses and sums qualifying actuals in minor units. | `B/spending/actualSpending.js` |
| [server/services/budgetCategoryComposition.js](../../server/services/budgetCategoryComposition.js) | 54 | Reconstructs category balances from individual movement facts. | `B/categories/composition.js` |
| [server/services/budgetCategoryLifecycle.js](../../server/services/budgetCategoryLifecycle.js) | 81 | Prepares establish, adjust, remove and reactivate commands against category facts. | `B/categories/lifecycle.js` |
| [server/services/budgetCategorySettings.js](../../server/services/budgetCategorySettings.js) | 65 | Lists categories with policy, validates policy choices and persists recurring defaults and unused-balance changes. | `B/categories/settings.js` |
| [server/services/budgetCloseReversal.js](../../server/services/budgetCloseReversal.js) | 51 | Validates previous close/carry effects and prepares their reversal. | `B/close/reverseClose.js` |
| [server/services/budgetCloseReview.js](../../server/services/budgetCloseReview.js) | 106 | Builds blockers, final income evidence and the close review summary. | `B/close/review.js` |
| [server/services/budgetCommandIdentity.js](../../server/services/budgetCommandIdentity.js) | 139 | Validates UUIDs and registration nonces, hashes requests, resolves authority, selects preparers and commits or recovers their result. | `B/commands/identity.js`, `B/commands/registry.js`, `B/commands/commit.js` |
| [server/services/budgetDashboard.js](../../server/services/budgetDashboard.js) | 124 | Composes planning, funded capacity, obligations and category information into the monthly dashboard, including the owner-scoped read. | `B/reporting/dashboard.js` |
| [server/services/budgetExpenseResolution.js](../../server/services/budgetExpenseResolution.js) | 127 | Reads and prepares reviewed deficit and unbudgeted expense resolutions. | `B/allocation/expenseResolution.js` |
| [server/services/budgetFingerprint.js](../../server/services/budgetFingerprint.js) | 15 | Serializes evidence for fingerprints, including the existing SQL-compatible representation. | `B/commands/fingerprint.js` |
| [server/services/budgetForecast.js](../../server/services/budgetForecast.js) | 209 | Reads forecast evidence and history, saves drafts and prepares receipt-aware approval or revision. | `B/forecast/review.js`, `B/forecast/draft.js`, `B/forecast/approval.js` |
| [server/services/budgetForecastCalculation.js](../../server/services/budgetForecastCalculation.js) | 136 | Computes historical periods, eligible income and suggested expectations. | `B/forecast/calculation.js` |
| [server/services/budgetFunding.js](../../server/services/budgetFunding.js) | 327 | Reads funding facts, derives posted and supported amounts, calculates changes, settlements and reversal previews. | `B/funding/facts.js`, `B/funding/state.js`, `B/funding/adjustment.js`, `B/funding/settlements.js` |
| [server/services/budgetHistoricalClose.js](../../server/services/budgetHistoricalClose.js) | 178 | Reconstructs the recorded plan, scopes historical facts and prepares a replacement close. | `B/history/closeCorrection.js` |
| [server/services/budgetHistoricalIncome.js](../../server/services/budgetHistoricalIncome.js) | 100 | Reviews historical income and prepares its correction against affected months. | `B/history/incomeCorrection.js` |
| [server/services/budgetIncomeConfiguration.js](../../server/services/budgetIncomeConfiguration.js) | 146 | Reads and presents source revisions, classifications and coverage, validates proposed configuration. | `B/income/configuration.js` |
| [server/services/budgetIncomeProcessing.js](../../server/services/budgetIncomeProcessing.js) | 309 | Combines receipt decisions, approval evidence, monthly generation processing, local publication guards and job scanning. | `B/income/review.js`, `B/income/processing.js`, `B/income/worker.js`, `B/income/approvalEvidence.js`, `B/shared/localFundingEnvironment.js` |
| [server/services/budgetIncomeReconciliation.js](../../server/services/budgetIncomeReconciliation.js) | 144 | Projects receipt matches, expected remainder and exact monthly income including precision residuals. | `B/income/reconciliation.js` |
| [server/services/budgetLegacyFunding.js](../../server/services/budgetLegacyFunding.js) | 39 | Identifies attributable imported funding and its reviewed replacement. | `B/funding/legacySources.js` |
| [server/services/budgetLegacyRecovery.js](../../server/services/budgetLegacyRecovery.js) | 40 | Recovers historical commands through actor-scoped bindings and evidence. | `B/commands/legacyRecovery.js` |
| [server/services/budgetMonthClose.js](../../server/services/budgetMonthClose.js) | 275 | Builds lifecycle, disposition and carryover previews from month facts, then prepares effects and Savings legs. | `B/close/disposition.js`, `B/close/preview.js`, `B/close/carryover.js` |
| [server/services/budgetMonthCopy.js](../../server/services/budgetMonthCopy.js) | 53 | Prepares funded category and spending-plan copy against destination facts. | `B/planning/copyMonth.js` |
| [server/services/budgetMonthState.js](../../server/services/budgetMonthState.js) | 90 | Composes the monthly read model from category, actual, recurring, carryover and close facts. | `B/reporting/monthState.js` |
| [server/services/budgetReallocation.js](../../server/services/budgetReallocation.js) | 84 | Reads reallocation previews and prepares balanced source and destination movements. | `B/allocation/reallocation.js` |
| [server/services/budgetRecurringChanges.js](../../server/services/budgetRecurringChanges.js) | 161 | Reviews month overrides, combined changes to recurring defaults and later propagation. | `B/planning/overrides.js` |
| [server/services/budgetRecurringInitialization.js](../../server/services/budgetRecurringInitialization.js) | 58 | Calculates recurring initialization preview and prepares a reviewed initialization. | `B/planning/initializeRecurring.js` |
| [server/services/budgetReportingService.js](../../server/services/budgetReportingService.js) | 357 | Reads reporting facts and aggregates paid expenses, cash, annual totals and monthly category breakdowns. | `B/reporting/reportFacts.js`, `B/reporting/annualSummary.js`, `B/reporting/monthlyBreakdown.js` |
| [server/services/budgetReserveRetirement.js](../../server/services/budgetReserveRetirement.js) | 35 | Prepares linked reserve retirement for Savings account creation or event correction, including replay. | `B/savings/reserveRetirement.js` |
| [server/services/budgetResolutionReversal.js](../../server/services/budgetResolutionReversal.js) | 54 | Prepares reversal of a funding action or unbudgeted resolution. | `B/allocation/reverseResolution.js` |
| [server/services/budgetReversal.js](../../server/services/budgetReversal.js) | 58 | Decides reversibility and prepares the inverse of a funded operation. | `B/funding/reversal.js`, `B/funding/reversalPolicy.js` |
| [server/services/budgetSavingsAttribution.js](../../server/services/budgetSavingsAttribution.js) | 134 | Derives historical attribution and balancing capacity from owned facts and prepares a linked correction. | `B/savings/attribution.js` |
| [server/services/budgetSavingsTransfer.js](../../server/services/budgetSavingsTransfer.js) | 124 | Captures Savings and close facts, projects transfer balances and prepares transfer or reversal. | `B/savings/transfer.js`, `B/savings/transferPreview.js` |
| [server/services/budgetService.js](../../server/services/budgetService.js) | 369 | Mixed RPC facade for funded reads, reviewed writes and compatibility rows. Distribute wrappers by use case and retain exported names during migration. | `B/funding/commands.js`, `B/categories/commands.js`, `B/allocation/commands.js`, `B/planning/commands.js`, `B/close/commands.js`, `B/reporting/legacyRows.js`, `B/shared/callBudgetRpc.js` |
| [server/services/budgetSpendingPlan.js](../../server/services/budgetSpendingPlan.js) | 121 | Resolves planned spending and copy provenance independently of funded allocation. | `B/planning/spendingPlan.js` |

#### Composition, integration, schema and tooling

| Current file | LOC | Responsibility | Destination |
|---|---|---|---|
| [.dockerignore](../../.dockerignore) | 58 | Runtime allowlist. Add approved Budget runtime leaves and exclude every test, fixture and evidence path. | Retain |
| [Dockerfile.backend](../../Dockerfile.backend) | 10 | Root-context backend image copies server and shared after dependency install. | Retain |
| [client/package.json](../../client/package.json) | 44 | Frontend build and Vitest entry points. | Retain |
| [client/src/App.jsx](../../client/src/App.jsx) | 54 | Owns protected /budget route and surrounding application routes. | Retain |
| [client/src/components/Layout.jsx](../../client/src/components/Layout.jsx) | 222 | Mounts command recovery across authenticated routes. | Retain |
| [client/src/components/shell/navigation.js](../../client/src/components/shell/navigation.js) | 82 | Exposes Budget navigation in the application shell. | Retain |
| [client/src/pages/AddTransaction/AddTransaction.jsx](../../client/src/pages/AddTransaction/AddTransaction.jsx) | 558 | Preserves Budget origin during transaction entry and return. | Retain |
| [client/src/pages/AnnualSummary/AnnualSummary.css](../../client/src/pages/AnnualSummary/AnnualSummary.css) | 298 | Annual report-owned styles for Budget comparison and other sections. | Retain |
| [client/src/pages/AnnualSummary/AnnualSummary.jsx](../../client/src/pages/AnnualSummary/AnnualSummary.jsx) | 185 | Loads annual Budget summary and category breakdown using the shared API. | Retain |
| [client/src/pages/AnnualSummary/AnnualSummarySections.jsx](../../client/src/pages/AnnualSummary/AnnualSummarySections.jsx) | 518 | Renders annual comparisons and reporting metrics. | Retain |
| [client/src/pages/AnnualSummary/MonthlyBreakdownTable.jsx](../../client/src/pages/AnnualSummary/MonthlyBreakdownTable.jsx) | 146 | Renders monthly planned/funded/actual category breakdown rows. | Retain |
| [client/src/pages/Dashboard/Dashboard.css](../../client/src/pages/Dashboard/Dashboard.css) | 699 | Home dashboard-owned styles including Budget presentation. | Retain |
| [client/src/pages/Dashboard/Dashboard.jsx](../../client/src/pages/Dashboard/Dashboard.jsx) | 214 | Loads the current-month compatibility Budget response for the home dashboard. | Retain |
| [client/src/pages/Dashboard/DashboardSections.jsx](../../client/src/pages/Dashboard/DashboardSections.jsx) | 575 | Presents the home dashboard Budget widget alongside other dashboard sections. | Retain |
| [client/src/pages/Savings/SavingsAccountDialog.jsx](../../client/src/pages/Savings/SavingsAccountDialog.jsx) | 88 | Selects the correct intent identity for legacy Budget reserve overlap. | Retain |
| [client/src/pages/Savings/SavingsMonthlyDialog.jsx](../../client/src/pages/Savings/SavingsMonthlyDialog.jsx) | 111 | Filters transaction candidates, excluding existing Budget-surplus deposits from monthly Savings matching. | Retain |
| [client/src/pages/Settings/CategoriesTab.jsx](../../client/src/pages/Settings/CategoriesTab.jsx) | 312 | Launches income source configuration from Settings category administration. | Retain |
| [client/src/pages/Settings/Settings.css](../../client/src/pages/Settings/Settings.css) | 757 | Keep shared Settings layout, extract rules exclusively referenced by Budget settings after checking existing selectors. | `client/src/pages/Settings/Settings.css`, `F/settings/budgetSettings.css` |
| [client/src/pages/Settings/Settings.jsx](../../client/src/pages/Settings/Settings.jsx) | 84 | Hosts Budget settings and restores the originating month, category and focus. | Retain |
| [client/src/pages/Settings/SettingsComponents.jsx](../../client/src/pages/Settings/SettingsComponents.jsx) | 145 | Shared Settings controls used by multiple tabs. Move to the shared components layer and leave the old import path as a transitional re-export. | `client/src/components/settings/SettingsComponents.jsx` |
| [client/src/pages/Transactions/Transactions.jsx](../../client/src/pages/Transactions/Transactions.jsx) | 467 | Owns filtering and navigation, mounts income receipt configuration and Budget return notice. | Retain |
| [client/src/pages/Transactions/TransactionsList.jsx](../../client/src/pages/Transactions/TransactionsList.jsx) | 376 | Hosts income actions in transaction rows. | Retain |
| [client/src/services/api.js](../../client/src/services/api.js) | 341 | Extract the authenticated Axios instance and Budget methods. Keep the existing named API exports and Shopping/Savings callers. | `client/src/services/httpClient.js`, `client/src/services/api.js`, `F/services/budgetApi.js`, `F/commands/registeredTransport.js` |
| [client/src/utils/money.js](../../client/src/utils/money.js) | 114 | Shared exact money parsing and display used by Budget and other features. | Retain |
| [client/src/utils/transactionsNavigation.js](../../client/src/utils/transactionsNavigation.js) | 108 | Owns Budget origin parsing, target and review URLs alongside transaction filters and return destinations. Isolate the Budget contract and preserve named re-exports. | `client/src/utils/transactionsNavigation.js`, `F/navigation/budgetOrigin.js` |
| [client/vercel.json](../../client/vercel.json) | 11 | Frontend production build, dist output and SPA rewrite. | Retain |
| [client/vite.config.js](../../client/vite.config.js) | 17 | React setup, Vitest discovery and Shopping-only preview/proxy options. | Retain |
| [railway.json](../../railway.json) | 13 | Root-context backend build trigger, start command and health-check contracts. | Retain |
| [server/config/supabase.js](../../server/config/supabase.js) | 10 | Constructs shared database client. Inject it through application/domain boundaries. | Retain |
| [server/controllers/savingsController.js](../../server/controllers/savingsController.js) | 34 | Owns Savings HTTP responses and delegates surplus previews, registered execution and linked reserve changes. | `server/controllers/savingsController.js`, `B/integrations/savings.js` |
| [server/controllers/settingsController.js](../../server/controllers/settingsController.js) | 290 | Settings HTTP owns category administration. Delegate Budget policy and recurring-default changes through a narrow module export. | `server/controllers/settingsController.js`, `B/integrations/settings.js` |
| [server/full_schema.sql](../../server/full_schema.sql) | 31602 | Consolidated fresh-install SQL, including immutable migrations, RPC definitions, role privileges and ledger contracts. | Retain |
| [server/index.js](../../server/index.js) | 181 | Express composition root, global authentication, Budget mount and conditional worker startup. Import the module entry and retain process ownership here. | `server/index.js`, `B/index.js` |
| [server/package.json](../../server/package.json) | 38 | Backend start and canonical test entry points. | Retain |
| [server/routes/savingsRoutes.js](../../server/routes/savingsRoutes.js) | 17 | Savings mount chooses Budget registration for surplus and linked reserve commands. Preserve order, selection and paths. | `server/routes/savingsRoutes.js`, `B/integrations/savingsCommands.js` |
| [server/routes/settingsRoutes.js](../../server/routes/settingsRoutes.js) | 32 | Hosts Settings category URLs, recurring budget and unused-balance policy endpoints. | Retain |
| [server/scripts/budgetOwnerRehearsal.js](../../server/scripts/budgetOwnerRehearsal.js) | 265 | Dev-only launcher provisions/seeds disposable scenarios, runs the normal apps and worker, manages manifests and cleans up on stop. Update imports only after approval. | Retain |
| [server/services/ingestion/reconciliation.js](../../server/services/ingestion/reconciliation.js) | 120 | Protects captured cash when reconciliation evidence includes a month close or disposition. | Retain |
| [server/test/helpers/budgetSavingsAttributionHousehold.js](../../server/test/helpers/budgetSavingsAttributionHousehold.js) | 44 | Seeds and checks a closed month, linked Savings deposit, late changed category and balancing source. | Retain |
| [server/test/helpers/historicalIncomeMove.js](../../server/test/helpers/historicalIncomeMove.js) | 68 | Builds historical income-move scenarios against the isolated Auth/PostgREST/database fixture. | Retain |
| [server/test/helpers/refundEnvironment.js](../../server/test/helpers/refundEnvironment.js) | 112 | Shared test-only isolated database/Auth/REST, gateway, Express and optional Vite harness. Retain ownership and data-lifecycle boundary. | Retain |
| [server/test/run-tests.js](../../server/test/run-tests.js) | 42 | Recursively discovers canonical server/test files and excludes explicit local suites. | Retain |
| [server/utils/money.js](../../server/utils/money.js) | 63 | Shared exact conversion between decimal strings and integer minor units. | Retain |
| [server/utils/transactionPricing.js](../../server/utils/transactionPricing.js) | 208 | Transaction-owned decimal ratio and rounding primitives reused in Budget actual spending. | Retain |

#### Numbered database inputs

| Current file | LOC | Responsibility | Destination |
|---|---|---|---|
| [server/migrations/017_funded_budget_foundation.sql](../../server/migrations/017_funded_budget_foundation.sql) | 1579 | Historical schema and financial routines for funded budget foundation. Retain migration identity. | Retain |
| [server/migrations/018_recurring_budget_defaults.sql](../../server/migrations/018_recurring_budget_defaults.sql) | 435 | Historical schema and financial routines for recurring budget defaults. Retain migration identity. | Retain |
| [server/migrations/019_budget_category_carryover.sql](../../server/migrations/019_budget_category_carryover.sql) | 1131 | Historical schema and financial routines for budget category carryover. Retain migration identity. | Retain |
| [server/migrations/020_month_budget_overrides.sql](../../server/migrations/020_month_budget_overrides.sql) | 1360 | Historical schema and financial routines for month budget overrides. Retain migration identity. | Retain |
| [server/migrations/021_unused_budget_disposition.sql](../../server/migrations/021_unused_budget_disposition.sql) | 1160 | Historical schema and financial routines for unused budget disposition. Retain migration identity. | Retain |
| [server/migrations/022_budget_reallocation_deficit_resolution.sql](../../server/migrations/022_budget_reallocation_deficit_resolution.sql) | 966 | Historical schema and financial routines for budget reallocation deficit resolution. Retain migration identity. | Retain |
| [server/migrations/023_unbudgeted_expense_resolution.sql](../../server/migrations/023_unbudgeted_expense_resolution.sql) | 955 | Historical schema and financial routines for unbudgeted expense resolution. Retain migration identity. | Retain |
| [server/migrations/024_budget_schema_consolidation.sql](../../server/migrations/024_budget_schema_consolidation.sql) | 1419 | Historical schema and financial routines for budget schema consolidation. Retain migration identity. | Retain |
| [server/migrations/025_budget_schema_cleanup.sql](../../server/migrations/025_budget_schema_cleanup.sql) | 1963 | Historical schema and financial routines for budget schema cleanup. Retain migration identity. | Retain |
| [server/migrations/026_budget_month_recurring_update.sql](../../server/migrations/026_budget_month_recurring_update.sql) | 391 | Historical schema and financial routines for budget month recurring update. Retain migration identity. | Retain |
| [server/migrations/027_budget_recurring_future_propagation.sql](../../server/migrations/027_budget_recurring_future_propagation.sql) | 602 | Historical schema and financial routines for budget recurring future propagation. Retain migration identity. | Retain |
| [server/migrations/028_unbudgeted_allocation_amount.sql](../../server/migrations/028_unbudgeted_allocation_amount.sql) | 246 | Historical schema and financial routines for unbudgeted allocation amount. Retain migration identity. | Retain |
| [server/migrations/033_savings_funded_surplus.sql](../../server/migrations/033_savings_funded_surplus.sql) | 1874 | Historical schema and financial routines for savings funded surplus. Retain migration identity. | Retain |
| [server/migrations/067_budget_domain_foundations.sql](../../server/migrations/067_budget_domain_foundations.sql) | 97 | Reporting snapshots, category and unused-policy persistence. Retain migration identity. | Retain |
| [server/migrations/068_budget_command_identity.sql](../../server/migrations/068_budget_command_identity.sql) | 2138 | Scoped command registration, recovery and atomic dispatch. Retain migration identity. | Retain |
| [server/migrations/069_budget_funding_management.sql](../../server/migrations/069_budget_funding_management.sql) | 273 | Funding adjustments, supported balances and obligations. Retain migration identity. | Retain |
| [server/migrations/070_budget_income_configuration.sql](../../server/migrations/070_budget_income_configuration.sql) | 75 | Income source, exclusion and coverage revisions. Retain migration identity. | Retain |
| [server/migrations/071_budget_forecast_reviews.sql](../../server/migrations/071_budget_forecast_reviews.sql) | 96 | Forecast draft and approval history. Retain migration identity. | Retain |
| [server/migrations/072_budget_income_reconciliation.sql](../../server/migrations/072_budget_income_reconciliation.sql) | 313 | Income decisions, generation and receipt reconciliation. Retain migration identity. | Retain |
| [server/migrations/073_budget_spending_plan_facts.sql](../../server/migrations/073_budget_spending_plan_facts.sql) | 31 | Spending-plan and copy provenance. Retain migration identity. | Retain |
| [server/migrations/074_budget_final_close_review.sql](../../server/migrations/074_budget_final_close_review.sql) | 89 | Final income, observation evidence and atomic close. Retain migration identity. | Retain |
| [server/migrations/075_budget_historical_funding_facts.sql](../../server/migrations/075_budget_historical_funding_facts.sql) | 37 | Historical funding, baseline and replacement facts. Retain migration identity. | Retain |
| [server/migrations/076_budget_historical_close_evidence.sql](../../server/migrations/076_budget_historical_close_evidence.sql) | 176 | Historical close evidence and correction. Retain migration identity. | Retain |
| [server/migrations/077_budget_savings_attribution.sql](../../server/migrations/077_budget_savings_attribution.sql) | 116 | Owned attribution facts, immutable relationship and atomic movement. Retain migration identity. | Retain |

#### Test files outside the domain tree

| Current file | LOC | Responsibility | Destination |
|---|---|---|---|
| [client/src/components/Layout.test.jsx](../../client/src/components/Layout.test.jsx) | 249 | Vitest. responsive navigation surfaces / renders every standard destination in the desktop navigation. | Retain |
| [client/src/components/shell/navigation.test.js](../../client/src/components/shell/navigation.test.js) | 80 | Vitest. Finance Tracker route metadata / provides a non-blank safe fallback without creating a route. | Retain |
| [client/src/pages/AnnualSummary/AnnualSummary.test.jsx](../../client/src/pages/AnnualSummary/AnnualSummary.test.jsx) | 437 | Vitest. annual year loading and page states / keeps a funded-transfer-only cash year visible when envelope actuals and funding are zero. | Retain |
| [client/src/pages/Dashboard/Dashboard.test.jsx](../../client/src/pages/Dashboard/Dashboard.test.jsx) | 391 | Vitest. data sourcing / gets totals from the aggregate endpoint, not from a transaction list. | Retain |
| [client/src/pages/Settings/Settings.test.jsx](../../client/src/pages/Settings/Settings.test.jsx) | 627 | Vitest. creates and edits a bank account in the existing RTL settings and preserves its returned identity / Settings navigation and categories. | Retain |
| [client/src/pages/Transactions/Transactions.test.jsx](../../client/src/pages/Transactions/Transactions.test.jsx) | 988 | Vitest. displays historical bank account and legacy cash/transfer transactions without reclassifying them / initial load. | Retain |
| [client/src/pages/Transactions/TransactionsRoundTrip.test.jsx](../../client/src/pages/Transactions/TransactionsRoundTrip.test.jsx) | 184 | Vitest. real Transactions / editor route round trip / reloads matching results from scratch when the saved row moves out of the restored month. | Retain |
| [client/src/services/api.test.js](../../client/src/services/api.test.js) | 287 | Vitest. invalidates mounted Shopping suggestions only after successful Shopping mutations / preserves catalog callers and passes cancellation and timeout options for quick entry. | Retain |
| [client/src/utils/transactionsNavigation.test.js](../../client/src/utils/transactionsNavigation.test.js) | 58 | Vitest. explicit Budget context extends the strict #51 contract / retains independent origin through serialization, modified filters and nested editor return. | Retain |
| [server/test/applePayPostgres.local.test.js](../../server/test/applePayPostgres.local.test.js) | 198 | Explicit local integration. Apple HTTP new purchase without provider ID creates one immediately live Budget/report transaction / Apple actual HTTP replay and changed-key payload return stable IDs / deterministic conflict. | Retain |
| [server/test/budgetActualIncomePrecision.local.test.js](../../server/test/budgetActualIncomePrecision.local.test.js) | 34 | Explicit local integration. authenticated forecast review preserves finer receipt precision than the canonical funding ledger. | Retain |
| [server/test/budgetCategorySettingsPostgres.local.test.js](../../server/test/budgetCategorySettingsPostgres.local.test.js) | 1325 | Explicit local integration. legacy and JavaScript decisions agree on fresh and upgraded category settings / stale expected facts reject a second writer and protect the saved setting. | Retain |
| [server/test/budgetCloseEffects.local.test.js](../../server/test/budgetCloseEffects.local.test.js) | 122 | Explicit local integration. 073 upgrade preserves history and binds all four disposition legs and Savings confirmation to one close. | Retain |
| [server/test/budgetCloseObservation.local.test.js](../../server/test/budgetCloseObservation.local.test.js) | 186 | Explicit local integration. an unposted card income observation remains distinct from an excluded approved receipt at final close. | Retain |
| [server/test/budgetClosePolicyBrowser.local.test.js](../../server/test/budgetClosePolicyBrowser.local.test.js) | 67 | Explicit local integration. the owner can resolve a named close blocker in Settings and return to a fresh review. | Retain |
| [server/test/budgetCloseReview.test.js](../../server/test/budgetCloseReview.test.js) | 98 | Canonical Node suite. every reachable month-close reason maps to a Hebrew explanation and an appropriate action / Hebrew summaries count distinct categories and distinguish mixed causes. | Retain |
| [server/test/budgetController.test.js](../../server/test/budgetController.test.js) | 697 | Canonical Node suite. canonical monthly API returns all funded state and actuals / compatibility monthly API derives amount from final funded and omits inactive/no-budget. | Retain |
| [server/test/budgetDashboard.test.js](../../server/test/budgetDashboard.test.js) | 86 | Canonical Node suite. December separates signed carry and returned funding from current-month income and spending plans / unallocated projections, pending and failed processing, and a draft cannot imply completed financial effects. | Retain |
| [server/test/budgetDashboardBrowser.local.test.js](../../server/test/budgetDashboardBrowser.local.test.js) | 121 | Explicit local integration. desktop and mobile show the reviewed monthly dashboard from the scoped API without writing on refresh. | Retain |
| [server/test/budgetDashboardCopy.local.test.js](../../server/test/budgetDashboardCopy.local.test.js) | 108 | Explicit local integration. copy preserves existing, zero and inherited plans across upgrades, retries and subsequent owner changes. | Retain |
| [server/test/budgetDomainHttp.local.test.js](../../server/test/budgetDomainHttp.local.test.js) | 152 | Explicit local integration. Budget and Settings use the forward schema through real HTTP, Auth and PostgREST. | Retain |
| [server/test/budgetFinalClose.local.test.js](../../server/test/budgetFinalClose.local.test.js) | 85 | Explicit local integration. final close reviews 30,000 against exact receipts and atomically records a zero-transfer close. | Retain |
| [server/test/budgetFinalUpgrade.local.test.js](../../server/test/budgetFinalUpgrade.local.test.js) | 53 | Explicit local integration. canonical baseline upgrades through 067â€“077 to the fresh catalog and each forward migration rolls back cleanly. | Retain |
| [server/test/budgetForecast.test.js](../../server/test/budgetForecast.test.js) | 141 | Canonical Node suite. three exact calendar months, completed zero, year crossing and manual treatment of missing or unfinished coverage / exact arithmetic, reconciled category and source residuals, independent identities, unassigned and expiring income. | Retain |
| [server/test/budgetForecastBrowser.local.test.js](../../server/test/budgetForecastBrowser.local.test.js) | 63 | Explicit local integration. owner inspects three months, saves and reopens a one-time forecast, and reviews the gated funding impact in RTL. | Retain |
| [server/test/budgetForecastCarryover.local.test.js](../../server/test/budgetForecastCarryover.local.test.js) | 55 | Explicit local integration. a funded forecast preserves both sides of an executed carryover, earmarked allocation and independent cash. | Retain |
| [server/test/budgetForecastHttp.local.test.js](../../server/test/budgetForecastHttp.local.test.js) | 154 | Explicit local integration. forecast upgrade, scoped drafts, immutable approval and signed revisions share the financial receipt transaction. | Retain |
| [server/test/budgetFunding.test.js](../../server/test/budgetFunding.test.js) | 65 | Canonical Node suite. desired total uses exact posted funding and all retained allocations / preview validates exact input, reason, no-op, closed months and signed reconciliation. | Retain |
| [server/test/budgetFundingManagementBrowser.local.test.js](../../server/test/budgetFundingManagementBrowser.local.test.js) | 91 | Explicit local integration. funding management confirms an exact correction in RTL and retains signed history on mobile. | Retain |
| [server/test/budgetHistoricalClose.test.js](../../server/test/budgetHistoricalClose.test.js) | 49 | Canonical Node suite. historical eligibility uses the recorded root, destination and recomputed exact expenses / missing, ambiguous or incompatible disposition evidence and partial reversals stop historical execution. | Retain |
| [server/test/budgetHistoricalFunding.local.test.js](../../server/test/budgetHistoricalFunding.local.test.js) | 133 | Explicit local integration. source-linked replacement preserves December carryover, allocations and exact ledger conservation. | Retain |
| [server/test/budgetHistoricalMove.local.test.js](../../server/test/budgetHistoricalMove.local.test.js) | 6 | Explicit local integration. historical receipt correction moves both month deltas atomically. | Retain |
| [server/test/budgetHistoricalMoveObligation.local.test.js](../../server/test/budgetHistoricalMoveObligation.local.test.js) | 6 | Explicit local integration. historical receipt correction preserves consumed allocations and records the unsupported amount. | Retain |
| [server/test/budgetHistoricalPolicy.local.test.js](../../server/test/budgetHistoricalPolicy.local.test.js) | 119 | Explicit local integration. a reversed historical return and a later named Savings policy have distinct financial destinations. | Retain |
| [server/test/budgetIncomeConfiguration.test.js](../../server/test/budgetIncomeConfiguration.test.js) | 61 | Canonical Node suite. assigned category is counted once, conservative until opted in, and exclusion leaves the original salary intact / posted principal, ordinary expense refunds and voids remain outside; incomplete provenance blocks a reliable zero. | Retain |
| [server/test/budgetIncomeConfigurationBrowser.local.test.js](../../server/test/budgetIncomeConfigurationBrowser.local.test.js) | 89 | Explicit local integration. income settings and receipt exclusion work in the local application on desktop and mobile. | Retain |
| [server/test/budgetIncomeConfigurationHttp.local.test.js](../../server/test/budgetIncomeConfigurationHttp.local.test.js) | 124 | Explicit local integration. 070 upgrade preserves cash and funding through owner-scoped concurrent income configuration. | Retain |
| [server/test/budgetIncomeMoveHttp.local.test.js](../../server/test/budgetIncomeMoveHttp.local.test.js) | 100 | Explicit local integration. disposable HTTP activation fences old claims, atomically processes moved receipts and protects closed history. | Retain |
| [server/test/budgetIncomeReceiptsBrowser.local.test.js](../../server/test/budgetIncomeReceiptsBrowser.local.test.js) | 48 | Explicit local integration. owner reviews an unexpected exact receipt in the RTL Budget on desktop and mobile. | Retain |
| [server/test/budgetIncomeReconciliation.test.js](../../server/test/budgetIncomeReconciliation.test.js) | 140 | Canonical Node suite. monthly quantization preserves signed remainders and floors once after summing exact values / complete and partial source funding replaces forecast support once. | Retain |
| [server/test/budgetIncomeReconciliationHttp.local.test.js](../../server/test/budgetIncomeReconciliationHttp.local.test.js) | 169 | Explicit local integration. fresh or upgraded Budget resolves registered reviews, exact receipts, claims and recovery on real PostgreSQL. | Retain |
| [server/test/budgetRecoveryBrowser.local.test.js](../../server/test/budgetRecoveryBrowser.local.test.js) | 54 | Explicit local integration. a lost funding response survives browser restart and resolves from the original authorized receipt. | Retain |
| [server/test/budgetSavingsAttribution.local.test.js](../../server/test/budgetSavingsAttribution.local.test.js) | 170 | Explicit local integration. protected Savings close supports only a balanced, registered historical attribution. | Retain |
| [server/test/budgetSavingsAttributionBrowser.local.test.js](../../server/test/budgetSavingsAttributionBrowser.local.test.js) | 44 | Explicit local integration. Hebrew owner confirms a reviewed attribution and can reopen its immutable history. | Retain |
| [server/test/budgetSpendingPlan.test.js](../../server/test/budgetSpendingPlan.test.js) | 65 | Canonical Node suite. copies capture the source recurring plan, override or propagation at the copy operation / an applicable destination recurring plan, including explicit zero, survives repeated allocation copies. | Retain |
| [server/test/calReconciliationPostgres.local.test.js](../../server/test/calReconciliationPostgres.local.test.js) | 436 | Explicit local integration. two legitimate equal purchases remain two cash rows; two CAL keys stay independently pending / CAL-only occurrence suffixes create separate purchases and preserve initial category/notes/tags. | Retain |
| [server/test/flowlinkBindingsPostgres.local.test.js](../../server/test/flowlinkBindingsPostgres.local.test.js) | 348 | Explicit local integration. 037 upgrade, rerun, failed migration rollback and full schema definitions agree / create binds an explicit singleton source and replays the original receipt after later updates. | Retain |
| [server/test/flowlinkPostgres.local.test.js](../../server/test/flowlinkPostgres.local.test.js) | 324 | Explicit local integration. 036 upgrade, clean installation, rerun and rollback preserve financial schema/data/provenance / HTTP creates 10-minute digest-only capability and one enrolled device/credential. | Retain |
| [server/test/fundedBudgetFoundation.test.js](../../server/test/fundedBudgetFoundation.test.js) | 365 | Canonical Node suite. migration 017 and full_schema carry the same funded-budget foundation / migration 018 and full_schema carry the same recurring-budget extension. | Retain |
| [server/test/fundedBudgetPostgres.local.test.js](../../server/test/fundedBudgetPostgres.local.test.js) | 4208 | Explicit local integration. valid legacy rows backfill deterministically and reconcile exactly / full_schema creates the funded foundation cleanly from an empty database. | Retain |
| [server/test/ingestionCorePostgres.local.test.js](../../server/test/ingestionCorePostgres.local.test.js) | 575 | Explicit local integration. 058 fresh schema and upgrade agree; failed migration rolls back and existing identities/fingerprints are unchanged / historical general receipt correction uses JavaScript decisions, retains original evidence and atomically replays. | Retain |
| [server/test/ingestionFx.test.js](../../server/test/ingestionFx.test.js) | 94 | Canonical Node suite. Single/Bulk public schema keeps positive JSON numbers and optional independent FX rate evidence / required original evidence cannot gain separate-post authority through another review reason. | Retain |
| [server/test/ingestionFxPostgres.local.test.js](../../server/test/ingestionFxPostgres.local.test.js) | 280 | Explicit local integration. FX ingestion and explicit links: real HTTP, forward/fresh schema and atomic persistence. | Retain |
| [server/test/manualRefund.test.js](../../server/test/manualRefund.test.js) | 50 | Canonical Node suite. signed owner amount determines classification, exact cents and null installment semantics / ordinary and unmarked negative expenses can be corrected; FX provenance stays exact. | Retain |
| [server/test/reconciliationReviewPostgres.local.test.js](../../server/test/reconciliationReviewPostgres.local.test.js) | 200 | Explicit local integration. two legitimate 6 ILS purchases keep separate candidates; no default choice or identity collapse / stale candidate snapshot and protected history fail closed; separate retries create cash once. | Retain |
| [server/test/savingsInterestPostgres.local.test.js](../../server/test/savingsInterestPostgres.local.test.js) | 189 | Explicit local integration. 032 upgrade preserves all rows, object counts, Loan definitions/grants; clean snapshot agrees / exact numerical contract separates deposits, held Savings, both earnings destinations and withdrawal. | Retain |
| [server/test/savingsManualPostgres.local.test.js](../../server/test/savingsManualPostgres.local.test.js) | 246 | Explicit local integration. owner pre/postflight JSON proves 031 leaves existing foundation/cash history unchanged / 031 clean/upgrade inventory and grants preserve two-table/one-view boundary and Loan definitions. | Retain |
| [server/test/savingsMonthlyPostgres.local.test.js](../../server/test/savingsMonthlyPostgres.local.test.js) | 144 | Explicit local integration. oldest due only, nominal day restored after February, today cash and durable retries / future, disabled, pause/archive/restore and stale requests cannot post. | Retain |
| [server/test/savingsPostgres.local.test.js](../../server/test/savingsPostgres.local.test.js) | 251 | Explicit local integration. clean installation and upgrade add exactly two tables/one view, preserve history and expose only three account RPCs / opening zero/no-goal, exact large money, safe retries, target reached and archive preserve entries. | Retain |
| [server/test/savingsReleasePostgres.local.test.js](../../server/test/savingsReleasePostgres.local.test.js) | 291 | Explicit local integration. issue 47 allocation contracts on complete v1.3.0 schema 035. | Retain |
| [server/test/savingsReportingPostgres.local.test.js](../../server/test/savingsReportingPostgres.local.test.js) | 161 | Explicit local integration. authoritative 1200 + 100 + 300 - 50 + 10 = 1560, payout 5 is earnings/cash only / cross-month funded provenance changes the source envelope but uses cash/event month in reports. | Retain |
| [server/test/savingsSurplus.test.js](../../server/test/savingsSurplus.test.js) | 20 | Canonical Node suite. surplus preview preserves exact IDs/money and validates calendar dates before SQL / apply and reversal use dedicated atomic commands; stale conflicts retain Hebrew and domain code. | Retain |
| [server/test/savingsSurplusPostgres.local.test.js](../../server/test/savingsSurplusPostgres.local.test.js) | 200 | Explicit local integration. same-month exact reconciliation, cash authority and whole-operation reversal / cross-month source funding changes while cash month funding is untouched. | Retain |
| [server/test/settingsRecurringBudget.test.js](../../server/test/settingsRecurringBudget.test.js) | 93 | Canonical Node suite. recurring category setting accepts exact strings, explicit zero, and null disable / recurring category setting rejects numeric and malformed money before PostgreSQL. | Retain |
| [server/test/transactionIngestionPostgres.local.test.js](../../server/test/transactionIngestionPostgres.local.test.js) | 315 | Explicit local integration. 035 upgrade and clean 036 install agree; backfill/rerun preserve historical cash exactly / provider reference absent: new cash is live, receipt immutable, same-key replay adds nothing. | Retain |
| [server/test/unifiedIngestionPostgres.local.test.js](../../server/test/unifiedIngestionPostgres.local.test.js) | 604 | Explicit local integration. 055 atomically extends methods, preserving IDs 8/9 and all existing payment sources and transactions / bank-account CSV observations stay actionable and cannot post or bypass review. | Retain |

### Static dependency evidence

A Babel AST pass parsed 586 source and test files under server, client/src and shared. For Budget and its boundary roots, 226 production-source files were reachable following literal relative imports, re-exports, dynamic imports with literal arguments and CommonJS requires, including requires inside functions. The following are the mutually reachable components of size greater than one (or a self-loop) in that closure. Strings used as RPC names, SQL dispatch, CSS, test mocks, package resolution and constructed paths are outside this graph. A syntactic cycle alone does not demonstrate a failure at runtime.

- `server/config/flowlinkBindings.js` ↔ `server/services/ingestion/core.js` ↔ `server/services/ingestion/readers.js` ↔ `server/services/transactionIngestionService.js`
- `server/services/budgetForecast.js` ↔ `server/services/budgetIncomeProcessing.js`
- `server/services/budgetFunding.js` ↔ `server/services/budgetReversal.js`
- `server/services/budgetMonthClose.js` ↔ `server/services/budgetSavingsTransfer.js`

Direct Budget dependencies below include JS imports into shared and external feature code, so they can be followed during a move. Numbers after filenames are the source import lines. Multiple edges to the same file use its earliest line. Hosts that only call a named function in the shared API are covered by the integration inventory and route catalogue.

| Source | Direct local imports (basename @ source line) |
|---|---|
| `client/src/components/BudgetCommandRecovery.jsx` | `client/src/services/api.js @ 2`, `client/src/services/budgetCommandRecovery.js @ 3` |
| `client/src/components/BudgetOriginNotice.jsx` | `client/src/components/BudgetOriginNotice.css @ 4`, `client/src/pages/Budget/budgetMonth.js @ 3`, `client/src/utils/transactionsNavigation.js @ 2` |
| `client/src/components/IncomeConfigurationDialog.jsx` | `client/src/components/ui/index.js @ 2`, `client/src/services/api.js @ 3` |
| `client/src/components/IncomeReceiptSettings.jsx` | `client/src/components/IncomeConfigurationDialog.jsx @ 2`, `client/src/services/api.js @ 18` |
| `client/src/pages/Budget/Budget.jsx` | `client/src/components/ui/index.js @ 6`, `client/src/context/PageHeaderContext.jsx @ 7`, `client/src/context/auth-context.js @ 2`, `client/src/pages/Budget/Budget.css @ 51`, `client/src/pages/Budget/BudgetDialogs.jsx @ 33`, `client/src/pages/Budget/BudgetForecast.jsx @ 27`, `client/src/pages/Budget/BudgetFundingActions.jsx @ 35`, `client/src/pages/Budget/BudgetFundingManagement.jsx @ 30`, `client/src/pages/Budget/BudgetIncomeReceipts.jsx @ 29`, `client/src/pages/Budget/BudgetList.jsx @ 32`, `client/src/pages/Budget/BudgetOverview.jsx @ 28`, `client/src/pages/Budget/BudgetSavingsTransfers.jsx @ 34`, `client/src/pages/Budget/BudgetStates.jsx @ 40`, `client/src/pages/Budget/BudgetSummary.jsx @ 31`, `client/src/services/api.js @ 13`, `client/src/services/budgetCommandRecovery.js @ 3`, `client/src/utils/money.js @ 8`, `client/src/utils/transactionsNavigation.js @ 5` |
| `client/src/pages/Budget/BudgetDialogs.jsx` | `client/src/components/ui/index.js @ 3`, `client/src/pages/Budget/budgetMonth.js @ 11` |
| `client/src/pages/Budget/BudgetForecast.jsx` | `client/src/components/ui/index.js @ 2`, `client/src/services/api.js @ 3` |
| `client/src/pages/Budget/BudgetFundingActions.jsx` | `client/src/components/ui/index.js @ 3`, `client/src/pages/Budget/BudgetMoneyAmount.jsx @ 26`, `client/src/pages/Budget/budgetMonth.js @ 27`, `client/src/services/api.js @ 11`, `client/src/utils/money.js @ 19` |
| `client/src/pages/Budget/BudgetFundingManagement.jsx` | `client/src/components/ui/index.js @ 2`, `client/src/pages/Budget/BudgetMoneyAmount.jsx @ 4`, `client/src/pages/Budget/budgetMonth.js @ 5`, `client/src/services/api.js @ 3` |
| `client/src/pages/Budget/BudgetHistoricalCorrection.jsx` | `client/src/components/ui/index.js @ 2`, `client/src/pages/Budget/BudgetMoneyAmount.jsx @ 5`, `client/src/pages/Budget/BudgetSavingsAttribution.jsx @ 4`, `client/src/services/api.js @ 3` |
| `client/src/pages/Budget/BudgetIncomeReceipts.jsx` | `client/src/components/ui/index.js @ 3`, `client/src/services/api.js @ 4`, `client/src/utils/money.js @ 2` |
| `client/src/pages/Budget/BudgetList.jsx` | `client/src/components/ui/index.js @ 3`, `client/src/pages/Budget/BudgetMoneyAmount.jsx @ 10`, `client/src/utils/money.js @ 9` |
| `client/src/pages/Budget/BudgetMoneyAmount.jsx` | `client/src/components/ui/index.js @ 1` |
| `client/src/pages/Budget/BudgetOverview.jsx` | `client/src/components/ui/index.js @ 1` |
| `client/src/pages/Budget/BudgetSavingsAttribution.jsx` | `client/src/components/ui/index.js @ 2`, `client/src/pages/Budget/BudgetMoneyAmount.jsx @ 4`, `client/src/services/api.js @ 3` |
| `client/src/pages/Budget/BudgetSavingsTransfers.jsx` | `client/src/components/ui/index.js @ 2`, `client/src/pages/Budget/BudgetMoneyAmount.jsx @ 7`, `client/src/services/api.js @ 3`, `client/src/utils/calendarDate.js @ 4`, `client/src/utils/financeInvalidation.js @ 5`, `client/src/utils/money.js @ 6` |
| `client/src/pages/Budget/BudgetStates.jsx` | `client/src/components/ui/index.js @ 2`, `client/src/pages/Budget/BudgetHistoricalCorrection.jsx @ 17`, `client/src/pages/Budget/BudgetIncomeReceipts.jsx @ 16`, `client/src/pages/Budget/BudgetMoneyAmount.jsx @ 18`, `client/src/pages/Budget/budgetMonth.js @ 14`, `client/src/utils/money.js @ 15` |
| `client/src/pages/Budget/BudgetSummary.jsx` | `client/src/components/ui/index.js @ 2`, `client/src/pages/Budget/BudgetMoneyAmount.jsx @ 11`, `client/src/pages/Budget/budgetMonth.js @ 9`, `client/src/utils/money.js @ 10` |
| `client/src/pages/Budget/budgetMonth.js` | None |
| `client/src/pages/Budget/index.js` | `client/src/pages/Budget/Budget.jsx @ 1` |
| `client/src/pages/Settings/BudgetSettingsTab.jsx` | `client/src/components/ui/index.js @ 3`, `client/src/pages/Settings/SettingsComponents.jsx @ 18`, `client/src/services/api.js @ 12` |
| `client/src/services/budgetCommandRecovery.js` | None |
| `server/controllers/budgetController.js` | `server/config/supabase.js @ 1`, `server/services/budgetCloseReview.js @ 448`, `server/services/budgetDashboard.js @ 166`, `server/services/budgetFunding.js @ 3`, `server/services/budgetHistoricalClose.js @ 501`, `server/services/budgetHistoricalIncome.js @ 466`, `server/services/budgetIncomeProcessing.js @ 164`, `server/services/budgetMonthState.js @ 139`, `server/services/budgetReportingService.js @ 4`, `server/services/budgetSavingsAttribution.js @ 484`, `server/services/budgetService.js @ 2` |
| `server/controllers/budgetForecastController.js` | `server/services/budgetForecast.js @ 3`, `server/services/budgetIncomeProcessing.js @ 18` |
| `server/controllers/budgetIncomeController.js` | `server/services/budgetIncomeConfiguration.js @ 3` |
| `server/middleware/budgetCommand.js` | `server/config/supabase.js @ 16`, `server/services/budgetCommandIdentity.js @ 4`, `server/services/budgetIncomeProcessing.js @ 60`, `server/services/budgetLegacyRecovery.js @ 79`, `server/services/budgetMonthState.js @ 3` |
| `server/routes/budgetRoutes.js` | `server/controllers/budgetController.js @ 44`, `server/controllers/budgetForecastController.js @ 47`, `server/controllers/budgetIncomeController.js @ 46`, `server/middleware/budgetCommand.js @ 3` |
| `server/services/budgetActualSpending.js` | `server/utils/transactionPricing.js @ 3` |
| `server/services/budgetCategoryComposition.js` | `server/utils/money.js @ 3` |
| `server/services/budgetCategoryLifecycle.js` | `server/services/budgetActualSpending.js @ 4`, `server/utils/money.js @ 3` |
| `server/services/budgetCategorySettings.js` | `server/utils/money.js @ 52` |
| `server/services/budgetCloseReversal.js` | `server/services/budgetActualSpending.js @ 4`, `server/utils/money.js @ 3` |
| `server/services/budgetCloseReview.js` | `server/services/budgetFunding.js @ 5`, `server/services/budgetIncomeConfiguration.js @ 6`, `server/services/budgetIncomeReconciliation.js @ 4`, `server/utils/money.js @ 3` |
| `server/services/budgetCommandIdentity.js` | `server/services/budgetActualSpending.js @ 9`, `server/services/budgetCategoryLifecycle.js @ 6`, `server/services/budgetCloseReversal.js @ 11`, `server/services/budgetExpenseResolution.js @ 15`, `server/services/budgetForecast.js @ 102`, `server/services/budgetFunding.js @ 5`, `server/services/budgetHistoricalClose.js @ 108`, `server/services/budgetHistoricalIncome.js @ 106`, `server/services/budgetIncomeProcessing.js @ 102`, `server/services/budgetMonthClose.js @ 12`, `server/services/budgetMonthCopy.js @ 8`, `server/services/budgetReallocation.js @ 18`, `server/services/budgetRecurringChanges.js @ 16`, `server/services/budgetRecurringInitialization.js @ 7`, `server/services/budgetReserveRetirement.js @ 10`, `server/services/budgetResolutionReversal.js @ 14`, `server/services/budgetReversal.js @ 17`, `server/services/budgetSavingsAttribution.js @ 107`, `server/services/budgetSavingsTransfer.js @ 13`, `server/utils/money.js @ 4` |
| `server/services/budgetDashboard.js` | `server/services/budgetActualSpending.js @ 4`, `server/services/budgetFunding.js @ 8`, `server/services/budgetIncomeConfiguration.js @ 6`, `server/services/budgetIncomeProcessing.js @ 7`, `server/services/budgetIncomeReconciliation.js @ 5`, `server/services/budgetMonthState.js @ 9`, `server/services/budgetSpendingPlan.js @ 104`, `server/utils/money.js @ 3` |
| `server/services/budgetExpenseResolution.js` | `server/services/budgetActualSpending.js @ 5`, `server/utils/money.js @ 4` |
| `server/services/budgetFingerprint.js` | None |
| `server/services/budgetForecast.js` | `server/services/budgetForecastCalculation.js @ 3`, `server/services/budgetFunding.js @ 6`, `server/services/budgetIncomeConfiguration.js @ 5`, `server/services/budgetIncomeProcessing.js @ 189`, `server/services/budgetLegacyFunding.js @ 4`, `server/utils/money.js @ 7`, `server/utils/transactionPricing.js @ 8` |
| `server/services/budgetForecastCalculation.js` | `server/services/budgetIncomeConfiguration.js @ 3`, `server/utils/money.js @ 5`, `server/utils/transactionPricing.js @ 4` |
| `server/services/budgetFunding.js` | `server/services/budgetReversal.js @ 148`, `server/utils/money.js @ 3` |
| `server/services/budgetHistoricalClose.js` | `server/services/budgetCloseReversal.js @ 84`, `server/services/budgetCloseReview.js @ 4`, `server/services/budgetFunding.js @ 112`, `server/services/budgetIncomeConfiguration.js @ 5`, `server/services/budgetIncomeProcessing.js @ 6`, `server/services/budgetMonthClose.js @ 3`, `server/services/budgetMonthState.js @ 110`, `server/services/budgetSpendingPlan.js @ 111`, `server/utils/money.js @ 7` |
| `server/services/budgetHistoricalIncome.js` | `server/services/budgetFunding.js @ 5`, `server/services/budgetHistoricalClose.js @ 71`, `server/services/budgetIncomeConfiguration.js @ 6`, `server/services/budgetIncomeProcessing.js @ 3`, `server/services/budgetIncomeReconciliation.js @ 4`, `server/services/budgetMonthClose.js @ 7` |
| `server/services/budgetIncomeConfiguration.js` | None |
| `server/services/budgetIncomeProcessing.js` | `server/services/budgetForecast.js @ 4`, `server/services/budgetForecastCalculation.js @ 8`, `server/services/budgetFunding.js @ 7`, `server/services/budgetIncomeConfiguration.js @ 5`, `server/services/budgetIncomeReconciliation.js @ 6` |
| `server/services/budgetIncomeReconciliation.js` | `server/services/budgetIncomeConfiguration.js @ 5`, `server/utils/money.js @ 4`, `server/utils/transactionPricing.js @ 3` |
| `server/services/budgetLegacyFunding.js` | `server/services/budgetForecastCalculation.js @ 4`, `server/utils/money.js @ 3` |
| `server/services/budgetLegacyRecovery.js` | `server/services/budgetCommandIdentity.js @ 3` |
| `server/services/budgetMonthClose.js` | `server/services/budgetActualSpending.js @ 5`, `server/services/budgetCloseReview.js @ 46`, `server/services/budgetFingerprint.js @ 6`, `server/services/budgetIncomeProcessing.js @ 218`, `server/services/budgetSavingsTransfer.js @ 241`, `server/utils/money.js @ 4` |
| `server/services/budgetMonthCopy.js` | `server/services/budgetActualSpending.js @ 3`, `server/utils/money.js @ 4` |
| `server/services/budgetMonthState.js` | `server/services/budgetActualSpending.js @ 4`, `server/services/budgetCategoryComposition.js @ 7`, `server/services/budgetMonthClose.js @ 6`, `server/services/budgetRecurringInitialization.js @ 5`, `server/services/budgetSavingsTransfer.js @ 69`, `server/utils/money.js @ 3` |
| `server/services/budgetReallocation.js` | `server/services/budgetActualSpending.js @ 5`, `server/utils/money.js @ 4` |
| `server/services/budgetRecurringChanges.js` | `server/services/budgetActualSpending.js @ 5`, `server/services/budgetCategoryComposition.js @ 88`, `server/services/budgetFingerprint.js @ 13`, `server/utils/money.js @ 4` |
| `server/services/budgetRecurringInitialization.js` | `server/utils/money.js @ 3` |
| `server/services/budgetReportingService.js` | `server/services/budgetActualSpending.js @ 3`, `server/utils/money.js @ 4`, `server/utils/transactionPricing.js @ 5` |
| `server/services/budgetReserveRetirement.js` | `server/utils/money.js @ 3` |
| `server/services/budgetResolutionReversal.js` | `server/services/budgetActualSpending.js @ 4`, `server/utils/money.js @ 3` |
| `server/services/budgetReversal.js` | `server/services/budgetActualSpending.js @ 3`, `server/services/budgetFunding.js @ 48`, `server/utils/money.js @ 4` |
| `server/services/budgetSavingsAttribution.js` | `server/services/budgetActualSpending.js @ 4`, `server/services/budgetFunding.js @ 5`, `server/services/budgetIncomeConfiguration.js @ 7`, `server/services/budgetIncomeProcessing.js @ 8`, `server/services/budgetMonthClose.js @ 6`, `server/utils/money.js @ 3` |
| `server/services/budgetSavingsTransfer.js` | `server/services/budgetActualSpending.js @ 5`, `server/services/budgetFingerprint.js @ 7`, `server/services/budgetMonthClose.js @ 6`, `server/utils/money.js @ 4` |
| `server/services/budgetService.js` | `server/services/budgetCommandIdentity.js @ 4`, `server/services/budgetExpenseResolution.js @ 1`, `server/services/budgetMonthClose.js @ 196`, `server/services/budgetMonthState.js @ 6`, `server/services/budgetReallocation.js @ 3`, `server/services/budgetRecurringChanges.js @ 2` |
| `server/services/budgetSpendingPlan.js` | `server/utils/money.js @ 3` |

### Express route surface to preserve

Routes are relative to `/api/budgets`. The middle column reproduces the local middleware and handler binding in mount order, in addition to the global authentication in index.js. Preserve the same HTTP method, path, actor checks, writer identifier and registration behavior when composing subrouters. Adjacent Savings and Settings endpoints stay on their owning routers.

| Method and path | Current binding | Line |
|---|---|---|
| `GET /funded/intents/:nonce` | `getReceipt` | 4 |
| `POST /funded/intents/:nonce/cancel` | `fenceReceipt` | 5 |
| `GET /funded/receipts/:key` | `getReceipt` | 6 |
| `POST /funded/receipts/:key/recover` | `recoverHistorical` | 7 |
| `POST /funded/receipts/:key/cancel` | `fenceReceipt` | 8 |
| `GET /forecasts/:month/receipts` | `requireBudgetAccess, forecast.endpoint('incomeReview')` | 48 |
| `POST /forecasts/:month/receipts/preview` | `requireBudgetAccess, forecast.endpoint('incomePreview')` | 49 |
| `POST /forecasts/:month/receipts/review` | `monetaryCommand('review_budget_income'), forecast.endpoint('incomeDecision')` | 50 |
| `POST /forecasts/:month/receipts/repair` | `requireBudgetAccess, forecast.endpoint('incomeRepair')` | 51 |
| `GET /forecasts/:month` | `requireBudgetAccess, forecast.endpoint('review')` | 52 |
| `GET /forecasts/:month/history` | `requireBudgetAccess, forecast.endpoint('history')` | 53 |
| `PUT /forecasts/:month/draft` | `requireBudgetAccess, forecast.endpoint('draft')` | 54 |
| `POST /forecasts/:month/preview` | `requireBudgetAccess, forecast.endpoint('preview')` | 55 |
| `POST /forecasts/:month/approve` | `monetaryCommand('approve_budget_forecast'), forecast.endpoint('approve')` | 56 |
| `GET /income-configuration` | `requireBudgetAccess, configuration` | 57 |
| `PUT /income-configuration` | `requireBudgetAccess, configuration` | 58 |
| `GET /annual-summary` | `getAnnualSummary` | 60 |
| `GET /monthly-category-breakdown` | `getMonthlyCategoryBreakdown` | 61 |
| `POST /funded/funding/preview` | `requireBudgetAccess, previewFundingAdjustment` | 62 |
| `POST /funded/funding/adjust` | `monetaryCommand('adjust_budget_funding'), applyFundingAdjustment` | 63 |
| `GET /funded/funding` | `requireBudgetAccess, getFundingBreakdown` | 64 |
| `GET /funded/history` | `requireBudgetAccess, getBudgetHistory` | 65 |
| `GET /funded` | `requireBudgetAccess, getFundedBudgetMonth` | 66 |
| `POST /funded/funding` | `monetaryCommand('add_manual_budget_funding'), addManualFunding` | 67 |
| `POST /funded/recurring/initialize` | `monetaryCommand('initialize_budget_recurring_defaults'), initializeRecurringBudgets` | 68 |
| `POST /funded/months/:month/categories/:categoryId/override/with-recurring/preview` | `getMonthAndRecurringDefaultPreview` | 69 |
| `PUT /funded/months/:month/categories/:categoryId/override/with-recurring` | `monetaryCommand('set_budget_month_and_recurring_default'), setMonthAndRecurringDefault` | 70 |
| `PUT /funded/months/:month/categories/:categoryId/override` | `monetaryCommand('set_budget_month_override'), setMonthOverride` | 71 |
| `POST /funded/months/:month/categories/:categoryId/override/remove` | `monetaryCommand('remove_budget_month_override'), removeMonthOverride` | 72 |
| `POST /funded/month-close/historical/income/preview` | `requireBudgetAccess, require('../controllers/budgetController').historicalIncomePreview` | 73 |
| `POST /funded/month-close/historical/income` | `monetaryCommand('correct_budget_historical_income'), require('../controllers/budgetController').historicalIncomeCorrection` | 74 |
| `POST /funded/month-close/historical/savings-attribution/preview` | `requireBudgetAccess, require('../controllers/budgetController').savingsAttributionPreview` | 75 |
| `POST /funded/month-close/historical/savings-attribution` | `monetaryCommand('correct_budget_savings_attribution'), require('../controllers/budgetController').savingsAttributionApply` | 76 |
| `GET /funded/month-close/historical` | `requireBudgetAccess, require('../controllers/budgetController').historicalReview` | 77 |
| `POST /funded/month-close/historical` | `monetaryCommand('correct_budget_historical_close'), require('../controllers/budgetController').historicalCorrection` | 78 |
| `GET /funded/month-close/preview` | `requireBudgetAccess, getMonthDispositionPreview` | 79 |
| `POST /funded/month-close/apply` | `monetaryCommand('apply_budget_month_disposition'), applyMonthDisposition` | 80 |
| `POST /funded/month-close/batches/:id/reverse` | `monetaryCommand('reverse_budget_month_disposition'), reverseMonthDisposition` | 81 |
| `POST /funded/months/:month/reallocations/preview` | `getBudgetReallocationPreview` | 82 |
| `POST /funded/months/:month/reallocations` | `monetaryCommand('apply_budget_reallocation'), applyBudgetReallocation` | 83 |
| `POST /funded/months/:month/categories/:categoryId/deficit-resolution/preview` | `getDeficitResolutionPreview` | 84 |
| `POST /funded/months/:month/categories/:categoryId/deficit-resolution` | `monetaryCommand('apply_budget_deficit_resolution'), applyDeficitResolution` | 85 |
| `POST /funded/funding-actions/:id/reverse` | `monetaryCommand('reverse_budget_funding_action'), reverseBudgetFundingAction` | 86 |
| `POST /funded/months/:month/categories/:categoryId/unbudgeted-resolution/preview` | `getUnbudgetedResolutionPreview` | 87 |
| `POST /funded/months/:month/categories/:categoryId/unbudgeted-resolution` | `monetaryCommand('apply_budget_unbudgeted_resolution'), applyUnbudgetedResolution` | 88 |
| `POST /funded/unbudgeted-resolutions/:id/reverse` | `monetaryCommand('reverse_budget_unbudgeted_resolution'), reverseUnbudgetedResolution` | 89 |
| `POST /funded/carryover/transfers/:id/reverse` | `monetaryCommand('reverse_budget_carryover'), reverseCarryover` | 90 |
| `POST /funded/categories` | `monetaryCommand('establish_funded_budget'), establishBudget` | 91 |
| `PATCH /funded/categories/:id` | `monetaryCommand('set_funded_budget_amount'), adjustBudget` | 92 |
| `POST /funded/categories/:id/remove` | `monetaryCommand('remove_funded_budget'), removeBudget` | 93 |
| `POST /funded/categories/:id/reactivate` | `monetaryCommand('reactivate_funded_budget'), reactivateBudget` | 94 |
| `POST /funded/operations/:id/reverse` | `monetaryCommand('reverse_funded_budget_operation'), reverseOperation` | 95 |
| `GET /` | `requireBudgetAccess, getBudgetsByMonth` | 96 |
| `POST /copy` | `monetaryCommand('copy_funded_budget_month'), copyBudget` | 97 |
| `POST /` | `monetaryCommand('establish_funded_budget', 'set_funded_budget_amount'), upsertBudget` | 98 |
| `DELETE /:id` | `monetaryCommand('remove_funded_budget'), deleteBudget` | 99 |
