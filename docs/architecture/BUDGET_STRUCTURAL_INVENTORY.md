# Budget structural inventory

The comparison starts from the owner’s uncommitted delivery at `e9e1881e44ad909b870e99bd182a942e362fdaca`. Line counts include comments and blank lines. Counts for a shared destination appear once in each relevant origin row. The approved audit records the original inventory.

## Final module trees

```text
server/modules/budget/
  allocation/
    commands.js (86)
    expenseResolution.js (132)
    reallocation.js (90)
    reverseResolution.js (57)
  categories/
    commands.js (56)
    composition.js (55)
    lifecycle.js (85)
    settings.js (65)
  close/
    carryover.js (31)
    commands.js (63)
    disposition.js (95)
    preview.js (176)
    reverseClose.js (52)
    review.js (111)
  commands/
    authority.js (12)
    commit.js (47)
    fingerprint.js (28)
    identity.js (22)
    legacyRecovery.js (40)
    registry.js (81)
  forecast/
    approval.js (36)
    approvalPreview.js (25)
    calculation.js (136)
    draft.js (13)
    draftSnapshot.js (43)
    impact.js (93)
    review.js (56)
  funding/
    adjustment.js (124)
    commands.js (40)
    facts.js (12)
    legacySources.js (39)
    prepareAdjustment.js (19)
    reversal.js (30)
    reversalPolicy.js (36)
    settlements.js (107)
    state.js (96)
  history/
    closeCorrection.js (188)
    incomeCorrection.js (107)
  http/
    allocationHandlers.js (233)
    closeHandlers.js (117)
    commandAccess.js (29)
    commandMiddleware.js (58)
    forecastHandlers.js (41)
    fundingHandlers.js (63)
    historyHandlers.js (75)
    incomeConfigurationHandlers.js (31)
    incomeReviewHandlers.js (17)
    monthHandlers.js (126)
    planningHandlers.js (130)
    receiptHandlers.js (45)
    reportHandlers.js (36)
    router.js (74)
    validation.js (110)
  income/
    approvalEvidence.js (22)
    configuration.js (141)
    configurationStore.js (18)
    processing.js (119)
    reconciliation.js (144)
    review.js (162)
    worker.js (16)
  index.js (6)
  integrations/
    rehearsal.js (10)
    savings.js (10)
    savingsCommands.js (31)
    settings.js (8)
  planning/
    commands.js (81)
    copyMonth.js (53)
    initializeRecurring.js (58)
    overrides.js (169)
    spendingPlan.js (125)
  README.md (43)
  reporting/
    annualSummary.js (164)
    dashboard.js (125)
    fundedMonth.js (9)
    legacyRows.js (34)
    monthlyBreakdown.js (137)
    monthState.js (94)
    reportFacts.js (18)
    reportTotals.js (57)
  savings/
    attribution.js (138)
    reserveRetirement.js (38)
    transfer.js (66)
    transferPreview.js (71)
  shared/
    callBudgetRpc.js (11)
    localFundingEnvironment.js (22)
  spending/
    actualSpending.js (35)
```

```text
client/src/features/budget/
  allocation/
    AddCategoryPanel.jsx (86)
    allocation.css (403)
    AllocationDialogs.test.jsx (131)
    allocationInput.js (54)
    AllocationResolutionDialog.jsx (377)
    CategoryComposition.jsx (119)
    CategoryEditor.jsx (114)
    CategoryList.jsx (284)
    DeleteBudgetDialog.jsx (21)
    editor.css (141)
    ReallocationDialog.jsx (109)
    unbudgeted.css (273)
    UnbudgetedExpensesPanel.jsx (75)
  close/
    carryover.css (46)
    CarryoverPanel.jsx (108)
    close.css (34)
    MonthClosePanel.jsx (140)
  commands/
    commandRecovery.js (79)
    commandRecovery.test.js (70)
    CommandRecovery.test.jsx (65)
    CommandRecoveryNotice.jsx (86)
    registeredTransport.js (10)
  dashboard/
    budget.css (12)
    BudgetOverview.jsx (103)
    BudgetPage.jsx (296)
    BudgetPage.test.jsx (1317)
    BudgetSummary.jsx (185)
    insights.css (102)
    Insights.jsx (49)
    layout.css (11)
    LoadStates.jsx (37)
    overview.css (27)
    responsive.css (256)
    summary.css (269)
    useBudgetActions.js (274)
    useBudgetMonth.js (249)
  forecast/
    BudgetForecast.jsx (145)
  funding/
    funding.css (171)
    FundingManagement.jsx (148)
    ManualFundingPanel.jsx (71)
  history/
    historical.css (19)
    HistoricalCorrection.jsx (153)
  income/
    IncomeConfigurationDialog.jsx (161)
    IncomeConfigurationDialog.test.jsx (38)
    IncomeReceipts.jsx (92)
    IncomeReceiptSettings.jsx (44)
  index.js (6)
  navigation/
    budgetOrigin.js (40)
    BudgetOriginNotice.css (22)
    BudgetOriginNotice.jsx (17)
  planning/
    CopyBudgetDialog.jsx (80)
    RecurringPanel.jsx (53)
  presentation/
    BudgetMoneyAmount.jsx (7)
    budgetMonth.js (47)
  README.md (28)
  savings/
    SavingsAttribution.jsx (81)
    SavingsTransfers.jsx (99)
    SavingsTransfers.test.jsx (31)
  services/
    budgetApi.js (147)
  settings/
    budgetSettings.css (126)
    BudgetSettingsTab.jsx (269)
```

## Original files and resulting responsibilities

`B/` means `server/modules/budget/` and `F/` means `client/src/features/budget/`. The destination names identify the individual responsibilities within each split. The two module READMEs specify the ownership of each directory.

| Original file | Lines before | Resulting implementation and lines | Original responsibility |
|---|---|---|---|
| `server/services/budgetActualSpending.js` | 35 | `B/spending/actualSpending.js` 35 | Classifies envelope expenses and sums qualifying actuals in minor units. |
| `server/services/budgetCategoryComposition.js` | 54 | `B/categories/composition.js` 55 | Reconstructs category balances from individual movement facts. |
| `server/services/budgetCategoryLifecycle.js` | 81 | `B/categories/lifecycle.js` 85 | Prepares establish, adjust, remove and reactivate commands against category facts. |
| `server/services/budgetCategorySettings.js` | 65 | `B/categories/settings.js` 65 | Lists categories with policy, validates policy choices and persists recurring defaults and unused-balance changes. |
| `server/services/budgetCloseReversal.js` | 51 | `B/close/reverseClose.js` 52 | Validates previous close/carry effects and prepares their reversal. |
| `server/services/budgetCloseReview.js` | 106 | `B/close/review.js` 111 | Builds blockers, final income evidence and the close review summary. |
| `server/services/budgetCommandIdentity.js` | 139 | `B/commands/identity.js` 22, `B/commands/registry.js` 81, `B/commands/commit.js` 47, `B/commands/fingerprint.js` 28, `B/commands/authority.js` 12, `B/funding/adjustment.js` 124 | Validates UUIDs and registration nonces, hashes requests, resolves authority, selects preparers and commits or recovers their result. |
| `server/services/budgetDashboard.js` | 124 | `B/reporting/dashboard.js` 125 | Composes planning, funded capacity, obligations and category information into the monthly dashboard, including the owner-scoped read. |
| `server/services/budgetExpenseResolution.js` | 127 | `B/allocation/expenseResolution.js` 132 | Reads and prepares reviewed deficit and unbudgeted expense resolutions. |
| `server/services/budgetFingerprint.js` | 15 | `B/commands/fingerprint.js` 28 | Serializes evidence for fingerprints, including the existing SQL-compatible representation. |
| `server/services/budgetForecast.js` | 209 | `B/forecast/review.js` 56, `B/forecast/draft.js` 13, `B/forecast/approval.js` 36, `B/forecast/impact.js` 93, `B/forecast/draftSnapshot.js` 43, `B/forecast/approvalPreview.js` 25 | Reads forecast evidence and history, saves drafts and prepares receipt-aware approval or revision. |
| `server/services/budgetForecastCalculation.js` | 136 | `B/forecast/calculation.js` 136 | Computes historical periods, eligible income and suggested expectations. |
| `server/services/budgetFunding.js` | 327 | `B/funding/facts.js` 12, `B/funding/state.js` 96, `B/funding/adjustment.js` 124, `B/funding/settlements.js` 107, `B/funding/prepareAdjustment.js` 19 | Reads funding facts, derives posted and supported amounts, calculates changes, settlements and reversal previews. |
| `server/services/budgetHistoricalClose.js` | 178 | `B/history/closeCorrection.js` 188 | Reconstructs the recorded plan, scopes historical facts and prepares a replacement close. |
| `server/services/budgetHistoricalIncome.js` | 100 | `B/history/incomeCorrection.js` 107 | Reviews historical income and prepares its correction against affected months. |
| `server/services/budgetIncomeConfiguration.js` | 146 | `B/income/configuration.js` 141, `B/income/configurationStore.js` 18 | Reads and presents source revisions, classifications and coverage, validates proposed configuration. |
| `server/services/budgetIncomeProcessing.js` | 309 | `B/income/review.js` 162, `B/income/processing.js` 119, `B/income/worker.js` 16, `B/income/approvalEvidence.js` 22, `B/shared/localFundingEnvironment.js` 22, `B/funding/adjustment.js` 124 | Combines receipt decisions, approval evidence, monthly generation processing, local publication guards and job scanning. |
| `server/services/budgetIncomeReconciliation.js` | 144 | `B/income/reconciliation.js` 144 | Projects receipt matches, expected remainder and exact monthly income including precision residuals. |
| `server/services/budgetLegacyFunding.js` | 39 | `B/funding/legacySources.js` 39 | Identifies attributable imported funding and its reviewed replacement. |
| `server/services/budgetLegacyRecovery.js` | 40 | `B/commands/legacyRecovery.js` 40 | Recovers historical commands through actor-scoped bindings and evidence. |
| `server/services/budgetMonthClose.js` | 275 | `B/close/disposition.js` 95, `B/close/preview.js` 176, `B/close/carryover.js` 31 | Builds lifecycle, disposition and carryover previews from month facts, then prepares effects and Savings legs. |
| `server/services/budgetMonthCopy.js` | 53 | `B/planning/copyMonth.js` 53 | Prepares funded category and spending-plan copy against destination facts. |
| `server/services/budgetMonthState.js` | 90 | `B/reporting/monthState.js` 94 | Composes the monthly read model from category, actual, recurring, carryover and close facts. |
| `server/services/budgetReallocation.js` | 84 | `B/allocation/reallocation.js` 90 | Reads reallocation previews and prepares balanced source and destination movements. |
| `server/services/budgetRecurringChanges.js` | 161 | `B/planning/overrides.js` 169 | Reviews month overrides, combined changes to recurring defaults and later propagation. |
| `server/services/budgetRecurringInitialization.js` | 58 | `B/planning/initializeRecurring.js` 58 | Calculates recurring initialization preview and prepares a reviewed initialization. |
| `server/services/budgetReportingService.js` | 357 | `B/reporting/reportFacts.js` 18, `B/reporting/annualSummary.js` 164, `B/reporting/monthlyBreakdown.js` 137 | Reads reporting facts and aggregates paid expenses, cash, annual totals and monthly category breakdowns. |
| `server/services/budgetReserveRetirement.js` | 35 | `B/savings/reserveRetirement.js` 38 | Prepares linked reserve retirement for Savings account creation or event correction, including replay. |
| `server/services/budgetResolutionReversal.js` | 54 | `B/allocation/reverseResolution.js` 57 | Prepares reversal of a funding action or unbudgeted resolution. |
| `server/services/budgetReversal.js` | 58 | `B/funding/reversal.js` 30, `B/funding/reversalPolicy.js` 36 | Decides reversibility and prepares the inverse of a funded operation. |
| `server/services/budgetSavingsAttribution.js` | 134 | `B/savings/attribution.js` 138 | Derives historical attribution and balancing capacity from owned facts and prepares a linked correction. |
| `server/services/budgetSavingsTransfer.js` | 124 | `B/savings/transfer.js` 66, `B/savings/transferPreview.js` 71 | Captures Savings and close facts, projects transfer balances and prepares transfer or reversal. |
| `server/services/budgetService.js` | 369 | `B/funding/commands.js` 40, `B/categories/commands.js` 56, `B/allocation/commands.js` 86, `B/planning/commands.js` 81, `B/close/commands.js` 63, `B/reporting/legacyRows.js` 34, `B/shared/callBudgetRpc.js` 11, `B/reporting/fundedMonth.js` 9 | Mixed RPC facade for funded reads, reviewed writes and compatibility rows. Distribute wrappers by use case and retain exported names during migration. |
| `server/services/budgetSpendingPlan.js` | 121 | `B/planning/spendingPlan.js` 125 | Resolves planned spending and copy provenance independently of funded allocation. |
| `server/controllers/budgetController.js` | 816 | `B/http/monthHandlers.js` 126, `B/http/allocationHandlers.js` 233, `B/http/fundingHandlers.js` 63, `B/http/planningHandlers.js` 130, `B/http/closeHandlers.js` 117, `B/http/historyHandlers.js` 75, `B/http/reportHandlers.js` 36, `B/http/validation.js` 110 | HTTP request validation and errors plus exported handlers spanning lifecycle, history, reporting, copy, close and compatibility endpoints. |
| `server/controllers/budgetForecastController.js` | 56 | `B/http/forecastHandlers.js` 41, `B/http/incomeReviewHandlers.js` 17, `B/forecast/approvalPreview.js` 25 | Dispatches forecast, receipt review, repair and registered writes by action name. |
| `server/controllers/budgetIncomeController.js` | 29 | `B/http/incomeConfigurationHandlers.js` 31 | Reads and revises income configuration for the authenticated scope. |
| `server/middleware/budgetCommand.js` | 135 | `B/http/commandMiddleware.js` 58, `B/http/receiptHandlers.js` 45, `B/integrations/savingsCommands.js` 31, `B/http/commandAccess.js` 29 | Authenticates command scope, registers or intercepts execution, handles receipt lookup/fencing and selects linked Savings writes. |
| `server/routes/budgetRoutes.js` | 101 | `B/http/router.js` 74 | Express route composition, legacy paths, authority middleware and writer names. |
| `client/src/pages/Budget/Budget.jsx` | 840 | `F/dashboard/BudgetPage.jsx` 296, `F/dashboard/useBudgetMonth.js` 249, `F/dashboard/useBudgetActions.js` 274, `F/presentation/budgetMonth.js` 47 | Owns route month, loads data, manages pending intents and orchestrates edits, copy, close and dialogs. |
| `client/src/pages/Budget/Budget.css` | 1762 | `F/dashboard/budget.css` 12, `F/allocation/allocation.css` 403, `F/close/close.css` 34, `F/funding/funding.css` 171, `F/dashboard/layout.css` 11, `F/close/carryover.css` 46, `F/allocation/unbudgeted.css` 273, `F/dashboard/summary.css` 269, `F/allocation/editor.css` 141, `F/dashboard/insights.css` 102, `F/dashboard/responsive.css` 256, `F/dashboard/overview.css` 27, `F/history/historical.css` 19 | Page-wide layout, panels, responsive rows, dialogs and visual states. Split by owning component while preserving selector order and media overrides. |
| `client/src/pages/Budget/Budget.test.jsx` | 1304 | `F/dashboard/BudgetPage.test.jsx` 1317 | Monthly page behavior across flows and desktop/mobile rendering. Keep fixtures and interaction expectations intact at the first move. |
| `client/src/pages/Budget/BudgetAllocation.test.jsx` | 131 | `F/allocation/AllocationDialogs.test.jsx` 131 | Asserts deficit and unbudgeted amount, source selection, capacity, cancellation and submissions. |
| `client/src/pages/Budget/BudgetDialogs.jsx` | 103 | `F/planning/CopyBudgetDialog.jsx` 80, `F/allocation/DeleteBudgetDialog.jsx` 21 | Copy-month review and funded-category removal dialogs. |
| `client/src/pages/Budget/BudgetForecast.jsx` | 144 | `F/forecast/BudgetForecast.jsx` 145 | Forecast calculation, draft editing, replacement preview and approval UI. |
| `client/src/pages/Budget/BudgetFundingActions.jsx` | 537 | `F/allocation/AllocationResolutionDialog.jsx` 377, `F/allocation/ReallocationDialog.jsx` 109, `F/allocation/allocationInput.js` 54 | Shares leg editing across deficit and unbudgeted resolution and also implements the separate reallocation dialog. |
| `client/src/pages/Budget/BudgetFundingManagement.jsx` | 144 | `F/funding/FundingManagement.jsx` 148 | Provides a funding breakdown, manual adjustment review, confirmation and history. |
| `client/src/pages/Budget/BudgetHistoricalCorrection.jsx` | 149 | `F/history/HistoricalCorrection.jsx` 153 | Reviews past close, original effects, correction reasons and replacement, hosting the attribution flow. |
| `client/src/pages/Budget/BudgetIncomeReceipts.jsx` | 86 | `F/income/IncomeReceipts.jsx` 92 | Reviews matched, unexpected and outstanding income and submits reviewed decisions. |
| `client/src/pages/Budget/BudgetList.jsx` | 510 | `F/allocation/CategoryList.jsx` 284, `F/allocation/CategoryEditor.jsx` 114, `F/allocation/CategoryComposition.jsx` 119 | Responsive funded rows, editable defaults/overrides, action menus and movement breakdown. |
| `client/src/pages/Budget/BudgetMoneyAmount.jsx` | 7 | `F/presentation/BudgetMoneyAmount.jsx` 7 | Adapts the shared money component for Budget presentation. |
| `client/src/pages/Budget/budgetMonth.js` | 27 | `F/presentation/budgetMonth.js` 47 | Formats Hebrew month labels and shifts year/month coordinates. |
| `client/src/pages/Budget/BudgetOverview.jsx` | 96 | `F/dashboard/BudgetOverview.jsx` 103 | Displays planning vs funding, obligations and category-level next actions. |
| `client/src/pages/Budget/BudgetSavingsAttribution.jsx` | 79 | `F/savings/SavingsAttribution.jsx` 81 | Selects a balancing category, previews attribution effects and confirms the reviewed correction. |
| `client/src/pages/Budget/BudgetSavingsTransfers.jsx` | 97 | `F/savings/SavingsTransfers.jsx` 99 | Opens transfer and reversal reviews for category surplus linked to a Savings account. |
| `client/src/pages/Budget/BudgetSavingsTransfers.test.jsx` | 31 | `F/savings/SavingsTransfers.test.jsx` 31 | Exercises exact transfer preview, explicit confirmation, stale review, archived destinations and whole reversal. |
| `client/src/pages/Budget/BudgetStates.jsx` | 593 | `F/dashboard/LoadStates.jsx` 37, `F/dashboard/Insights.jsx` 49, `F/allocation/AddCategoryPanel.jsx` 86, `F/allocation/UnbudgetedExpensesPanel.jsx` 75, `F/funding/ManualFundingPanel.jsx` 71, `F/planning/RecurringPanel.jsx` 53, `F/close/CarryoverPanel.jsx` 108, `F/close/MonthClosePanel.jsx` 140 | Contains entry, manual funding, recurring, carryover, close and unbudgeted panels alongside loading, empty and insight views. |
| `client/src/pages/Budget/BudgetSummary.jsx` | 191 | `F/dashboard/BudgetSummary.jsx` 185 | Shows primary and secondary month metrics and missing-value states. |
| `client/src/pages/Budget/index.js` | 1 | `F/index.js` 6 | Route component re-export, kept as the feature entry. |
| `client/src/components/BudgetCommandRecovery.jsx` | 84 | `F/commands/CommandRecoveryNotice.jsx` 86 | Shell-mounted pending command inquiry, acknowledgement and cancellation. |
| `client/src/components/BudgetCommandRecovery.test.jsx` | 65 | `F/commands/CommandRecovery.test.jsx` 65 | Tests shell recovery interactions and receipt states. |
| `client/src/components/BudgetOriginNotice.jsx` | 14 | `F/navigation/BudgetOriginNotice.jsx` 17 | Return link from transaction routes to the originating Budget review. |
| `client/src/components/BudgetOriginNotice.css` | 22 | `F/navigation/BudgetOriginNotice.css` 22 | Styles the return-to-Budget navigation notice. |
| `client/src/components/IncomeConfigurationDialog.jsx` | 157 | `F/income/IncomeConfigurationDialog.jsx` 161 | Edits income source settings, coverage and receipt exceptions with versioned evidence. |
| `client/src/components/IncomeConfigurationDialog.test.jsx` | 38 | `F/income/IncomeConfigurationDialog.test.jsx` 38 | Tests configuration dialog inputs and load/save outcomes. |
| `client/src/components/IncomeReceiptSettings.jsx` | 39 | `F/income/IncomeReceiptSettings.jsx` 44 | Supplies income settings and transaction-row actions to the Transactions page. |
| `client/src/pages/Settings/BudgetSettingsTab.jsx` | 286 | `F/settings/BudgetSettingsTab.jsx` 269 | Maintains recurring defaults and unused-balance policies in Settings, including return to close review. |
| `client/src/services/budgetCommandRecovery.js` | 76 | `F/commands/commandRecovery.js` 79 | Stores actor-scoped pending command identifiers and digests, coordinates browser locks and handles registration and execution. |
| `client/src/services/budgetCommandRecovery.test.js` | 70 | `F/commands/commandRecovery.test.js` 70 | Exercises persisted command recovery, browser locking and actor-specific replay. |
| `client/src/services/api.js` | 341 | `client/src/services/httpClient.js` 45, `client/src/services/api.js` 285, `F/services/budgetApi.js` 147, `F/commands/registeredTransport.js` 10, `client/src/services/householdReferences.js` 14 | Extract the authenticated Axios instance and Budget methods. Keep the existing named API exports and Shopping/Savings callers. |
| `client/src/utils/transactionsNavigation.js` | 108 | `client/src/utils/transactionsNavigation.js` 91, `F/navigation/budgetOrigin.js` 40 | Owns Budget origin parsing, target and review URLs alongside transaction filters and return destinations. Isolate the Budget contract and preserve named re-exports. |
| `server/index.js` | 181 | `server/index.js` 181, `B/index.js` 6 | Express composition root, global authentication, Budget mount and conditional worker startup. Import the module entry and retain process ownership here. |
| `server/routes/savingsRoutes.js` | 17 | `server/routes/savingsRoutes.js` 17, `B/integrations/savingsCommands.js` 31, `B/integrations/savings.js` 10 | Savings mount chooses Budget registration for surplus and linked reserve commands. Preserve order, selection and paths. |
| `server/controllers/savingsController.js` | 34 | `server/controllers/savingsController.js` 34, `B/integrations/savings.js` 10 | Owns Savings HTTP responses and delegates surplus previews, registered execution and linked reserve changes. |
| `server/controllers/settingsController.js` | 290 | `server/controllers/settingsController.js` 290, `B/integrations/settings.js` 8 | Settings HTTP owns category administration. Delegate Budget policy and recurring-default changes through a narrow module export. |
| `client/src/pages/Settings/SettingsComponents.jsx` | 145 | `client/src/components/settings/SettingsComponents.jsx` 145 | Shared Settings controls used by multiple tabs. Move to the shared components layer and leave the old import path as a transitional re-export. |
| `client/src/pages/Settings/Settings.css` | 757 | `client/src/pages/Settings/Settings.css` 630, `F/settings/budgetSettings.css` 126 | Keep shared Settings layout, extract rules exclusively referenced by Budget settings after checking existing selectors. |
| `server/scripts/budgetOwnerRehearsal.js` | 265 | `server/scripts/budgetOwnerRehearsal.js` 265, `B/integrations/rehearsal.js` 10 | Dev-only launcher provisions/seeds disposable scenarios, runs the normal apps and worker, manages manifests and cleans up on stop. Update imports only after approval. |
| `server/test/helpers/historicalIncomeMove.js` | 68 | `server/test/helpers/historicalIncomeMove.js` 68 | Builds historical income-move scenarios against the isolated Auth/PostgREST/database fixture. |
| `server/test/helpers/budgetSavingsAttributionHousehold.js` | 44 | `server/test/helpers/budgetSavingsAttributionHousehold.js` 44 | Seeds and checks a closed month, linked Savings deposit, late changed category and balancing source. |
| `server/test/helpers/refundEnvironment.js` | 112 | `server/test/helpers/refundEnvironment.js` 112 | Shared test-only isolated database/Auth/REST, gateway, Express and optional Vite harness. Retain ownership and data-lifecycle boundary. |
| `server/routes/settingsRoutes.js` | 32 | `server/routes/settingsRoutes.js` 32 | Hosts Settings category URLs, recurring budget and unused-balance policy endpoints. |
| `client/src/App.jsx` | 54 | `client/src/App.jsx` 54 | Owns protected /budget route and surrounding application routes. |
| `client/src/components/Layout.jsx` | 222 | `client/src/components/Layout.jsx` 222 | Mounts command recovery across authenticated routes. |
| `client/src/components/shell/navigation.js` | 82 | `client/src/components/shell/navigation.js` 82 | Exposes Budget navigation in the application shell. |
| `client/src/pages/Settings/Settings.jsx` | 84 | `client/src/pages/Settings/Settings.jsx` 84 | Hosts Budget settings and restores the originating month, category and focus. |
| `client/src/pages/Settings/CategoriesTab.jsx` | 312 | `client/src/pages/Settings/CategoriesTab.jsx` 312 | Launches income source configuration from Settings category administration. |
| `client/src/pages/AddTransaction/AddTransaction.jsx` | 558 | `client/src/pages/AddTransaction/AddTransaction.jsx` 558 | Preserves Budget origin during transaction entry and return. |
| `client/src/pages/Transactions/Transactions.jsx` | 467 | `client/src/pages/Transactions/Transactions.jsx` 467 | Owns filtering and navigation, mounts income receipt configuration and Budget return notice. |
| `client/src/pages/Transactions/TransactionsList.jsx` | 376 | `client/src/pages/Transactions/TransactionsList.jsx` 376 | Hosts income actions in transaction rows. |
| `client/src/pages/Savings/SavingsAccountDialog.jsx` | 88 | `client/src/pages/Savings/SavingsAccountDialog.jsx` 88 | Selects the correct intent identity for legacy Budget reserve overlap. |
| `client/src/pages/Savings/SavingsMonthlyDialog.jsx` | 111 | `client/src/pages/Savings/SavingsMonthlyDialog.jsx` 111 | Filters transaction candidates, excluding existing Budget-surplus deposits from monthly Savings matching. |
| `client/src/pages/AnnualSummary/AnnualSummary.jsx` | 185 | `client/src/pages/AnnualSummary/AnnualSummary.jsx` 185 | Loads annual Budget summary and category breakdown using the shared API. |
| `client/src/pages/AnnualSummary/AnnualSummarySections.jsx` | 518 | `client/src/pages/AnnualSummary/AnnualSummarySections.jsx` 518 | Renders annual comparisons and reporting metrics. |
| `client/src/pages/AnnualSummary/MonthlyBreakdownTable.jsx` | 146 | `client/src/pages/AnnualSummary/MonthlyBreakdownTable.jsx` 146 | Renders monthly planned/funded/actual category breakdown rows. |
| `client/src/pages/AnnualSummary/AnnualSummary.css` | 298 | `client/src/pages/AnnualSummary/AnnualSummary.css` 298 | Annual report-owned styles for Budget comparison and other sections. |
| `client/src/pages/Dashboard/Dashboard.jsx` | 214 | `client/src/pages/Dashboard/Dashboard.jsx` 214 | Loads home dashboard data and displays links to Budget. |
| `client/src/pages/Dashboard/DashboardSections.jsx` | 575 | `client/src/pages/Dashboard/DashboardSections.jsx` 575 | Renders home dashboard sections and Budget navigation. |
| `client/src/pages/Dashboard/Dashboard.css` | 699 | `client/src/pages/Dashboard/Dashboard.css` 699 | Home dashboard-owned styles including Budget presentation. |
| `client/src/utils/money.js` | 114 | `client/src/utils/money.js` 114 | Shared exact money parsing and display used by Budget and other features. |
| `server/utils/money.js` | 63 | `server/utils/money.js` 63 | Shared exact conversion between decimal strings and integer minor units. |
| `server/utils/transactionPricing.js` | 208 | `server/utils/transactionPricing.js` 208 | Transaction-owned decimal ratio and rounding primitives reused in Budget actual spending. |
| `server/services/ingestion/reconciliation.js` | 120 | `server/services/ingestion/reconciliation.js` 120 | Protects captured cash when reconciliation evidence includes a month close or disposition. |
| `server/config/supabase.js` | 10 | `server/config/supabase.js` 10 | Constructs shared database client. Inject it through application/domain boundaries. |
| `server/full_schema.sql` | 31602 | `server/full_schema.sql` 31602 | Consolidated fresh-install SQL, including immutable migrations, RPC definitions, role privileges and ledger contracts. |
| `server/test/run-tests.js` | 42 | `server/test/run-tests.js` 42 | Recursively discovers canonical server/test files and excludes explicit local suites. |
| `Dockerfile.backend` | 10 | `Dockerfile.backend` 10 | Root-context backend image copies server and shared after dependency install. |
| `.dockerignore` | 58 | `.dockerignore` 127 | Runtime allowlist. Add approved Budget runtime leaves and exclude every test, fixture and evidence path. |
| `railway.json` | 13 | `railway.json` 13 | Root-context backend build trigger, start command and health-check contracts. |
| `client/vercel.json` | 11 | `client/vercel.json` 11 | Frontend production build, dist output and SPA rewrite. |
| `client/vite.config.js` | 17 | `client/vite.config.js` 17 | React setup, Vitest discovery and Shopping-only preview/proxy options. |
| `client/package.json` | 44 | `client/package.json` 44 | Frontend build and Vitest entry points. |
| `server/package.json` | 38 | `server/package.json` 41 | Backend start and canonical test entry points. |

## Legacy paths and compatibility

The following paths were present in the working-tree freeze and retired during migration. Implementations and test destinations appear above.

```text
server/services/budgetActualSpending.js
server/services/budgetCategoryComposition.js
server/services/budgetCategoryLifecycle.js
server/services/budgetCategorySettings.js
server/services/budgetCloseReversal.js
server/services/budgetCloseReview.js
server/services/budgetCommandIdentity.js
server/services/budgetDashboard.js
server/services/budgetExpenseResolution.js
server/services/budgetFingerprint.js
server/services/budgetForecast.js
server/services/budgetForecastCalculation.js
server/services/budgetFunding.js
server/services/budgetHistoricalClose.js
server/services/budgetHistoricalIncome.js
server/services/budgetIncomeConfiguration.js
server/services/budgetIncomeProcessing.js
server/services/budgetIncomeReconciliation.js
server/services/budgetLegacyFunding.js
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
server/services/budgetSavingsAttribution.js
server/services/budgetSavingsTransfer.js
server/services/budgetService.js
server/services/budgetSpendingPlan.js
server/controllers/budgetController.js
server/controllers/budgetForecastController.js
server/controllers/budgetIncomeController.js
server/middleware/budgetCommand.js
server/routes/budgetRoutes.js
client/src/pages/Budget/Budget.jsx
client/src/pages/Budget/Budget.css
client/src/pages/Budget/Budget.test.jsx
client/src/pages/Budget/BudgetAllocation.test.jsx
client/src/pages/Budget/BudgetDialogs.jsx
client/src/pages/Budget/BudgetForecast.jsx
client/src/pages/Budget/BudgetFundingActions.jsx
client/src/pages/Budget/BudgetFundingManagement.jsx
client/src/pages/Budget/BudgetHistoricalCorrection.jsx
client/src/pages/Budget/BudgetIncomeReceipts.jsx
client/src/pages/Budget/BudgetList.jsx
client/src/pages/Budget/BudgetMoneyAmount.jsx
client/src/pages/Budget/budgetMonth.js
client/src/pages/Budget/BudgetOverview.jsx
client/src/pages/Budget/BudgetSavingsAttribution.jsx
client/src/pages/Budget/BudgetSavingsTransfers.jsx
client/src/pages/Budget/BudgetSavingsTransfers.test.jsx
client/src/pages/Budget/BudgetStates.jsx
client/src/pages/Budget/BudgetSummary.jsx
client/src/pages/Budget/index.js
client/src/components/BudgetCommandRecovery.jsx
client/src/components/BudgetCommandRecovery.test.jsx
client/src/components/BudgetOriginNotice.jsx
client/src/components/BudgetOriginNotice.css
client/src/components/IncomeConfigurationDialog.jsx
client/src/components/IncomeConfigurationDialog.test.jsx
client/src/components/IncomeReceiptSettings.jsx
client/src/pages/Settings/BudgetSettingsTab.jsx
client/src/services/budgetCommandRecovery.js
client/src/services/budgetCommandRecovery.test.js
client/src/pages/Settings/SettingsComponents.jsx
```

| Owner / boundary | Purpose | Retirement criterion |
|---|---|---|
| Application services, `client/src/services/api.js` | Preserve all 153 existing named/default API exports across domains. Budget calls are one-way re-exports from the feature. | Retire an export only when its external contract is explicitly retired and hosts have migrated. |
| Transactions, `client/src/utils/transactionsNavigation.js` | Preserve existing Budget-origin navigation export names and transaction return URLs. | Retire forwarding exports after coordinated external navigation migration. |
| Express and feature indexes | Public composition contracts consumed by the application. | Permanent while the application mounts Budget. |
| Savings and Settings integration interfaces | Expose only the authorized caller-specific operations described in the server README. | Retire after the corresponding host integration is replaced. |
| Local rehearsal integration | Permit the local fixture to invoke the existing scan and date operations. | Retire with that fixture dependency. |
| Server test helpers `budgetHandlers.js` and `budgetOperations.js` | Group test doubles for legacy computed names and preserve original suite discovery. | Retire when those tests use per-capability fixtures. Excluded from production. |

## Design adjustments

- The ordered HTTP binding table stays in `http/router.js`. Separate handler modules provide the responsibility boundaries. This preserves a single source for the middleware order of all 56 routes.
- `commands/CommandRecoveryNotice.jsx` distinguishes the notice from the browser storage implementation on filesystems with case-insensitive resolution.
- `services/householdReferences.js` supplies the existing shared household reads to the facade and Budget without an import back into the facade. Settings controls used by Budget live in `client/src/components/settings/`.
- The original cascade required twelve ordered CSS fragments, including responsive, overview, history and editor rules. The stylesheet entry point retains the exact selector order.
- Named fact, preview and local-capability modules below orchestration serve multiple original files. The mapping and final trees above record these finer splits. The normal backend startup also requires the existing ingestion services and v1 controllers/routes in the Docker context.

## Dependency graph

Static local imports, re-exports and literal requires include deferred handler imports. Runtime image loading and browser verification supplement static reachability.

**Before** · 354 JavaScript modules and 1027 unique outgoing edges summed across modules.

- `server/config/flowlinkBindings.js`, `server/services/ingestion/core.js`, `server/services/ingestion/readers.js`, `server/services/transactionIngestionService.js`
- `server/services/budgetForecast.js`, `server/services/budgetIncomeProcessing.js`
- `server/services/budgetFunding.js`, `server/services/budgetReversal.js`
- `server/services/budgetMonthClose.js`, `server/services/budgetSavingsTransfer.js`

**After** · 419 JavaScript modules and 1222 unique outgoing edges summed across modules.

- `server/config/flowlinkBindings.js`, `server/services/ingestion/core.js`, `server/services/ingestion/readers.js`, `server/services/transactionIngestionService.js`

Budget forecast approval consumes evidence from income below both orchestrators. Funding state and reversal consume one pure reversal policy. Savings transfer consumes close previews below both executors. The FlowLink/ingestion cycle remains outside the refactor.

### Final Budget adjacency

Each row lists direct local runtime dependencies. The canonical architecture check follows these edges through other modules.

| Budget file | Imports |
|---|---|
| `F/allocation/AddCategoryPanel.jsx` | `client/src/components/ui/index.js`, `F/presentation/budgetMonth.js` |
| `F/allocation/AllocationResolutionDialog.jsx` | `client/src/components/ui/index.js`, `F/allocation/allocationInput.js`, `F/presentation/BudgetMoneyAmount.jsx`, `F/presentation/budgetMonth.js`, `F/services/budgetApi.js`, `client/src/utils/money.js` |
| `F/allocation/CategoryComposition.jsx` | `F/presentation/BudgetMoneyAmount.jsx`, `client/src/utils/money.js` |
| `F/allocation/CategoryEditor.jsx` | `client/src/components/ui/index.js`, `F/presentation/BudgetMoneyAmount.jsx` |
| `F/allocation/CategoryList.jsx` | `client/src/components/ui/index.js`, `F/allocation/CategoryComposition.jsx`, `F/allocation/CategoryEditor.jsx`, `F/presentation/BudgetMoneyAmount.jsx` |
| `F/allocation/DeleteBudgetDialog.jsx` | `client/src/components/ui/index.js` |
| `F/allocation/ReallocationDialog.jsx` | `client/src/components/ui/index.js`, `F/allocation/allocationInput.js`, `F/presentation/BudgetMoneyAmount.jsx`, `F/services/budgetApi.js`, `client/src/utils/money.js` |
| `F/allocation/UnbudgetedExpensesPanel.jsx` | `client/src/components/ui/index.js`, `F/presentation/BudgetMoneyAmount.jsx` |
| `F/allocation/allocationInput.js` | `client/src/utils/money.js` |
| `F/close/CarryoverPanel.jsx` | `client/src/components/ui/index.js`, `F/presentation/BudgetMoneyAmount.jsx`, `F/presentation/budgetMonth.js` |
| `F/close/MonthClosePanel.jsx` | `client/src/components/ui/index.js`, `F/history/HistoricalCorrection.jsx`, `F/income/IncomeReceipts.jsx`, `F/presentation/BudgetMoneyAmount.jsx` |
| `F/commands/CommandRecoveryNotice.jsx` | `F/commands/commandRecovery.js`, `F/services/budgetApi.js` |
| `F/commands/commandRecovery.js` |  |
| `F/commands/registeredTransport.js` | `client/src/config/supabase.js`, `F/commands/commandRecovery.js`, `client/src/services/httpClient.js` |
| `F/dashboard/BudgetOverview.jsx` | `client/src/components/ui/index.js` |
| `F/dashboard/BudgetPage.jsx` | `client/src/components/ui/index.js`, `client/src/context/PageHeaderContext.jsx`, `F/allocation/AddCategoryPanel.jsx`, `F/allocation/AllocationResolutionDialog.jsx`, `F/allocation/CategoryList.jsx`, `F/allocation/DeleteBudgetDialog.jsx`, `F/allocation/ReallocationDialog.jsx`, `F/allocation/UnbudgetedExpensesPanel.jsx`, `F/close/CarryoverPanel.jsx`, `F/close/MonthClosePanel.jsx`, `F/dashboard/BudgetOverview.jsx`, `F/dashboard/BudgetSummary.jsx`, `F/dashboard/Insights.jsx`, `F/dashboard/LoadStates.jsx`, `F/dashboard/budget.css`, `F/dashboard/useBudgetActions.js`, `F/dashboard/useBudgetMonth.js`, `F/forecast/BudgetForecast.jsx`, `F/funding/FundingManagement.jsx`, `F/funding/ManualFundingPanel.jsx`, `F/income/IncomeReceipts.jsx`, `F/navigation/budgetOrigin.js`, `F/planning/CopyBudgetDialog.jsx`, `F/planning/RecurringPanel.jsx`, `F/presentation/budgetMonth.js`, `F/savings/SavingsTransfers.jsx` |
| `F/dashboard/BudgetSummary.jsx` | `client/src/components/ui/index.js`, `F/presentation/BudgetMoneyAmount.jsx`, `F/presentation/budgetMonth.js`, `client/src/utils/money.js` |
| `F/dashboard/Insights.jsx` | `client/src/components/ui/index.js`, `F/presentation/BudgetMoneyAmount.jsx`, `client/src/utils/money.js` |
| `F/dashboard/LoadStates.jsx` | `client/src/components/ui/index.js`, `F/presentation/budgetMonth.js` |
| `F/dashboard/useBudgetActions.js` | `F/navigation/budgetOrigin.js`, `F/services/budgetApi.js` |
| `F/dashboard/useBudgetMonth.js` | `client/src/context/auth-context.js`, `F/commands/commandRecovery.js`, `F/presentation/budgetMonth.js`, `F/services/budgetApi.js`, `client/src/utils/money.js` |
| `F/forecast/BudgetForecast.jsx` | `client/src/components/ui/index.js`, `F/services/budgetApi.js` |
| `F/funding/FundingManagement.jsx` | `client/src/components/ui/index.js`, `F/presentation/BudgetMoneyAmount.jsx`, `F/presentation/budgetMonth.js`, `F/services/budgetApi.js` |
| `F/funding/ManualFundingPanel.jsx` | `client/src/components/ui/index.js` |
| `F/history/HistoricalCorrection.jsx` | `client/src/components/ui/index.js`, `F/presentation/BudgetMoneyAmount.jsx`, `F/savings/SavingsAttribution.jsx`, `F/services/budgetApi.js` |
| `F/income/IncomeConfigurationDialog.jsx` | `client/src/components/ui/index.js`, `F/services/budgetApi.js` |
| `F/income/IncomeReceiptSettings.jsx` | `F/income/IncomeConfigurationDialog.jsx`, `F/services/budgetApi.js` |
| `F/income/IncomeReceipts.jsx` | `client/src/components/ui/index.js`, `F/services/budgetApi.js`, `client/src/utils/money.js` |
| `F/index.js` | `F/commands/CommandRecoveryNotice.jsx`, `F/dashboard/BudgetPage.jsx`, `F/income/IncomeConfigurationDialog.jsx`, `F/income/IncomeReceiptSettings.jsx`, `F/navigation/BudgetOriginNotice.jsx`, `F/settings/BudgetSettingsTab.jsx` |
| `F/navigation/BudgetOriginNotice.jsx` | `F/navigation/BudgetOriginNotice.css`, `F/navigation/budgetOrigin.js`, `F/presentation/budgetMonth.js` |
| `F/navigation/budgetOrigin.js` | `client/src/utils/calendarDate.js` |
| `F/planning/CopyBudgetDialog.jsx` | `client/src/components/ui/index.js`, `F/presentation/budgetMonth.js` |
| `F/planning/RecurringPanel.jsx` | `client/src/components/ui/index.js`, `F/presentation/BudgetMoneyAmount.jsx`, `client/src/utils/money.js` |
| `F/presentation/BudgetMoneyAmount.jsx` | `client/src/components/ui/index.js` |
| `F/presentation/budgetMonth.js` |  |
| `F/savings/SavingsAttribution.jsx` | `client/src/components/ui/index.js`, `F/presentation/BudgetMoneyAmount.jsx`, `F/services/budgetApi.js` |
| `F/savings/SavingsTransfers.jsx` | `client/src/components/ui/index.js`, `F/presentation/BudgetMoneyAmount.jsx`, `F/services/budgetApi.js`, `client/src/utils/calendarDate.js`, `client/src/utils/financeInvalidation.js`, `client/src/utils/money.js` |
| `F/services/budgetApi.js` | `F/commands/registeredTransport.js`, `client/src/services/householdReferences.js`, `client/src/services/httpClient.js` |
| `F/settings/BudgetSettingsTab.jsx` | `client/src/components/settings/SettingsComponents.jsx`, `client/src/components/ui/index.js`, `F/services/budgetApi.js`, `F/settings/budgetSettings.css` |
| `B/allocation/commands.js` | `B/allocation/expenseResolution.js`, `B/allocation/reallocation.js`, `B/commands/identity.js`, `B/shared/callBudgetRpc.js` |
| `B/allocation/expenseResolution.js` | `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/allocation/reallocation.js` | `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/allocation/reverseResolution.js` | `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/categories/commands.js` | `B/commands/identity.js`, `B/shared/callBudgetRpc.js` |
| `B/categories/composition.js` | `server/utils/money.js` |
| `B/categories/lifecycle.js` | `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/categories/settings.js` | `server/utils/money.js` |
| `B/close/carryover.js` | `B/close/disposition.js`, `B/close/preview.js` |
| `B/close/commands.js` | `B/close/disposition.js`, `B/commands/identity.js`, `B/reporting/fundedMonth.js`, `B/shared/callBudgetRpc.js` |
| `B/close/disposition.js` | `B/close/preview.js`, `B/close/review.js`, `B/commands/fingerprint.js`, `B/savings/transfer.js`, `B/shared/localFundingEnvironment.js` |
| `B/close/preview.js` | `B/close/review.js`, `B/commands/fingerprint.js`, `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/close/reverseClose.js` | `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/close/review.js` | `B/funding/state.js`, `B/income/configuration.js`, `B/income/reconciliation.js`, `server/utils/money.js` |
| `B/commands/authority.js` | `B/commands/identity.js` |
| `B/commands/commit.js` | `B/funding/settlements.js`, `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/commands/fingerprint.js` |  |
| `B/commands/identity.js` |  |
| `B/commands/legacyRecovery.js` | `B/commands/identity.js` |
| `B/commands/registry.js` | `B/allocation/expenseResolution.js`, `B/allocation/reallocation.js`, `B/allocation/reverseResolution.js`, `B/categories/lifecycle.js`, `B/close/carryover.js`, `B/close/disposition.js`, `B/close/reverseClose.js`, `B/commands/commit.js`, `B/commands/identity.js`, `B/forecast/approval.js`, `B/funding/adjustment.js`, `B/funding/prepareAdjustment.js`, `B/funding/reversal.js`, `B/history/closeCorrection.js`, `B/history/incomeCorrection.js`, `B/income/processing.js`, `B/planning/copyMonth.js`, `B/planning/initializeRecurring.js`, `B/planning/overrides.js`, `B/savings/attribution.js`, `B/savings/reserveRetirement.js`, `B/savings/transfer.js` |
| `B/forecast/approval.js` | `B/forecast/calculation.js`, `B/forecast/impact.js`, `B/forecast/review.js`, `B/income/approvalEvidence.js`, `B/shared/localFundingEnvironment.js` |
| `B/forecast/approvalPreview.js` | `B/forecast/impact.js`, `B/income/approvalEvidence.js` |
| `B/forecast/calculation.js` | `B/income/configuration.js`, `server/utils/money.js`, `server/utils/transactionPricing.js` |
| `B/forecast/draft.js` | `B/forecast/calculation.js`, `B/forecast/draftSnapshot.js`, `B/forecast/review.js` |
| `B/forecast/draftSnapshot.js` | `B/forecast/calculation.js`, `server/utils/money.js` |
| `B/forecast/impact.js` | `B/forecast/calculation.js`, `B/forecast/draftSnapshot.js`, `B/funding/adjustment.js`, `B/funding/legacySources.js`, `server/utils/money.js`, `server/utils/transactionPricing.js` |
| `B/forecast/review.js` | `B/forecast/calculation.js`, `B/funding/legacySources.js`, `B/funding/state.js`, `B/income/configuration.js`, `server/utils/money.js` |
| `B/funding/adjustment.js` | `B/funding/reversalPolicy.js`, `B/funding/state.js`, `server/utils/money.js` |
| `B/funding/commands.js` | `B/commands/identity.js`, `B/shared/callBudgetRpc.js` |
| `B/funding/facts.js` | `B/funding/state.js` |
| `B/funding/legacySources.js` | `B/forecast/calculation.js`, `server/utils/money.js` |
| `B/funding/prepareAdjustment.js` | `B/funding/adjustment.js`, `B/funding/facts.js`, `B/funding/state.js` |
| `B/funding/reversal.js` | `B/funding/adjustment.js`, `B/funding/facts.js`, `B/funding/reversalPolicy.js` |
| `B/funding/reversalPolicy.js` | `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/funding/settlements.js` | `B/funding/state.js`, `server/utils/money.js` |
| `B/funding/state.js` | `server/utils/money.js` |
| `B/history/closeCorrection.js` | `B/close/disposition.js`, `B/close/preview.js`, `B/close/reverseClose.js`, `B/close/review.js`, `B/funding/state.js`, `B/income/configuration.js`, `B/income/review.js`, `B/planning/spendingPlan.js`, `B/reporting/monthState.js`, `B/shared/localFundingEnvironment.js`, `server/utils/money.js` |
| `B/history/incomeCorrection.js` | `B/close/disposition.js`, `B/close/preview.js`, `B/funding/adjustment.js`, `B/funding/state.js`, `B/history/closeCorrection.js`, `B/income/configuration.js`, `B/income/reconciliation.js`, `B/income/review.js`, `B/shared/localFundingEnvironment.js` |
| `B/http/allocationHandlers.js` | `server/config/supabase.js`, `B/allocation/commands.js`, `B/categories/commands.js`, `B/funding/commands.js`, `B/http/validation.js` |
| `B/http/closeHandlers.js` | `server/config/supabase.js`, `B/close/commands.js`, `B/close/review.js`, `B/http/validation.js`, `B/shared/localFundingEnvironment.js` |
| `B/http/commandAccess.js` | `server/config/supabase.js`, `B/commands/authority.js` |
| `B/http/commandMiddleware.js` | `B/commands/fingerprint.js`, `B/commands/identity.js`, `B/commands/registry.js`, `B/http/commandAccess.js`, `B/income/approvalEvidence.js`, `B/reporting/monthState.js`, `B/shared/localFundingEnvironment.js` |
| `B/http/forecastHandlers.js` | `B/forecast/approvalPreview.js`, `B/forecast/draft.js`, `B/forecast/review.js`, `B/http/incomeReviewHandlers.js`, `B/shared/localFundingEnvironment.js` |
| `B/http/fundingHandlers.js` | `server/config/supabase.js`, `B/funding/adjustment.js`, `B/funding/commands.js`, `B/funding/facts.js`, `B/funding/state.js`, `B/http/validation.js`, `B/reporting/monthState.js` |
| `B/http/historyHandlers.js` | `B/history/closeCorrection.js`, `B/history/incomeCorrection.js`, `B/http/validation.js`, `B/reporting/monthState.js`, `B/savings/attribution.js`, `B/shared/localFundingEnvironment.js` |
| `B/http/incomeConfigurationHandlers.js` | `B/income/configurationStore.js` |
| `B/http/incomeReviewHandlers.js` | `B/income/processing.js`, `B/income/review.js`, `B/shared/localFundingEnvironment.js` |
| `B/http/monthHandlers.js` | `server/config/supabase.js`, `B/categories/commands.js`, `B/http/validation.js`, `B/reporting/dashboard.js`, `B/reporting/fundedMonth.js`, `B/reporting/legacyRows.js`, `B/shared/localFundingEnvironment.js` |
| `B/http/planningHandlers.js` | `server/config/supabase.js`, `B/http/validation.js`, `B/planning/commands.js`, `B/reporting/legacyRows.js` |
| `B/http/receiptHandlers.js` | `B/commands/identity.js`, `B/commands/legacyRecovery.js`, `B/http/commandAccess.js`, `B/reporting/monthState.js` |
| `B/http/reportHandlers.js` | `server/config/supabase.js`, `B/reporting/annualSummary.js`, `B/reporting/monthlyBreakdown.js` |
| `B/http/router.js` | `B/http/allocationHandlers.js`, `B/http/closeHandlers.js`, `B/http/commandAccess.js`, `B/http/commandMiddleware.js`, `B/http/forecastHandlers.js`, `B/http/fundingHandlers.js`, `B/http/historyHandlers.js`, `B/http/incomeConfigurationHandlers.js`, `B/http/monthHandlers.js`, `B/http/planningHandlers.js`, `B/http/receiptHandlers.js`, `B/http/reportHandlers.js` |
| `B/http/validation.js` |  |
| `B/income/approvalEvidence.js` | `B/forecast/calculation.js`, `B/income/configuration.js`, `B/income/reconciliation.js`, `B/income/review.js` |
| `B/income/configuration.js` |  |
| `B/income/configurationStore.js` | `B/income/configuration.js` |
| `B/income/processing.js` | `B/forecast/calculation.js`, `B/funding/adjustment.js`, `B/funding/facts.js`, `B/income/configuration.js`, `B/income/review.js`, `B/shared/localFundingEnvironment.js` |
| `B/income/reconciliation.js` | `B/income/configuration.js`, `server/utils/money.js`, `server/utils/transactionPricing.js` |
| `B/income/review.js` | `B/forecast/calculation.js`, `B/forecast/review.js`, `B/funding/adjustment.js`, `B/funding/state.js`, `B/income/configuration.js`, `B/income/reconciliation.js` |
| `B/income/worker.js` | `B/income/processing.js`, `B/income/review.js` |
| `B/index.js` | `B/http/router.js`, `B/income/worker.js` |
| `B/integrations/rehearsal.js` | `B/forecast/calculation.js`, `B/income/processing.js`, `B/income/worker.js` |
| `B/integrations/savings.js` | `B/http/commandMiddleware.js`, `B/integrations/savingsCommands.js`, `B/savings/transfer.js` |
| `B/integrations/savingsCommands.js` | `server/config/supabase.js`, `B/commands/identity.js`, `B/http/commandAccess.js`, `B/http/commandMiddleware.js` |
| `B/integrations/settings.js` | `B/categories/settings.js` |
| `B/planning/commands.js` | `B/commands/identity.js`, `B/planning/overrides.js`, `B/shared/callBudgetRpc.js` |
| `B/planning/copyMonth.js` | `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/planning/initializeRecurring.js` | `server/utils/money.js` |
| `B/planning/overrides.js` | `B/categories/composition.js`, `B/commands/fingerprint.js`, `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/planning/spendingPlan.js` | `server/utils/money.js` |
| `B/reporting/annualSummary.js` | `B/reporting/reportFacts.js`, `B/reporting/reportTotals.js`, `server/utils/money.js` |
| `B/reporting/dashboard.js` | `B/funding/state.js`, `B/income/configuration.js`, `B/income/reconciliation.js`, `B/income/review.js`, `B/planning/spendingPlan.js`, `B/reporting/monthState.js`, `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/reporting/fundedMonth.js` | `B/shared/callBudgetRpc.js` |
| `B/reporting/legacyRows.js` |  |
| `B/reporting/monthState.js` | `B/categories/composition.js`, `B/close/preview.js`, `B/planning/initializeRecurring.js`, `B/savings/transferPreview.js`, `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/reporting/monthlyBreakdown.js` | `B/reporting/reportFacts.js`, `B/reporting/reportTotals.js`, `server/utils/money.js` |
| `B/reporting/reportFacts.js` | `B/reporting/reportTotals.js`, `B/spending/actualSpending.js` |
| `B/reporting/reportTotals.js` | `server/utils/money.js`, `server/utils/transactionPricing.js` |
| `B/savings/attribution.js` | `B/close/preview.js`, `B/funding/state.js`, `B/income/configuration.js`, `B/shared/localFundingEnvironment.js`, `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/savings/reserveRetirement.js` | `server/utils/money.js` |
| `B/savings/transfer.js` | `B/commands/fingerprint.js`, `B/savings/transferPreview.js` |
| `B/savings/transferPreview.js` | `B/close/preview.js`, `B/commands/fingerprint.js`, `B/spending/actualSpending.js`, `server/utils/money.js` |
| `B/shared/callBudgetRpc.js` | `B/reporting/monthState.js` |
| `B/shared/localFundingEnvironment.js` | `B/forecast/calculation.js` |
| `B/spending/actualSpending.js` | `server/utils/transactionPricing.js` |

## Contract and schema freeze

56 ordered route bindings match their original source after normalizing the previous controller lookup. Normalized binding SHA-256 is `7cf0d0eaa7827e8b27493fe67930c67ba711e9842b24f2d86aecbfa7681301a2`. The global client facade matches all 153 public export names.

Budget route writer names (25)

```text
add_manual_budget_funding
adjust_budget_funding
apply_budget_deficit_resolution
apply_budget_month_disposition
apply_budget_reallocation
apply_budget_unbudgeted_resolution
approve_budget_forecast
copy_funded_budget_month
correct_budget_historical_close
correct_budget_historical_income
correct_budget_savings_attribution
establish_funded_budget
initialize_budget_recurring_defaults
reactivate_funded_budget
remove_budget_month_override
remove_funded_budget
reverse_budget_carryover
reverse_budget_funding_action
reverse_budget_month_disposition
reverse_budget_unbudgeted_resolution
reverse_funded_budget_operation
review_budget_income
set_budget_month_and_recurring_default
set_budget_month_override
set_funded_budget_amount
```

The explicit registry preparer identifiers match the original dispatch table. Category lifecycle, recurring override and manual funding dispatch retain their separate entries and fallbacks.

```text
adjust_budget_funding
apply_budget_carryover
apply_budget_deficit_resolution
apply_budget_month_disposition
apply_budget_reallocation
apply_budget_unbudgeted_resolution
apply_savings_surplus
approve_budget_forecast
copy_funded_budget_month
correct_budget_historical_close
correct_budget_historical_income
correct_budget_savings_attribution
correct_savings_event
create_savings_account
initialize_budget_recurring_defaults
reverse_budget_carryover
reverse_budget_funding_action
reverse_budget_month_disposition
reverse_budget_unbudgeted_resolution
reverse_funded_budget_operation
reverse_savings_surplus
review_budget_income
```

Identical original and resulting implementation hashes cover the following key and fingerprint functions.

| Function | SHA-256 |
|---|---|
| `ordered` | `932c6e34b6f5e94ab81dd1bf36d781a7cbadff0bdb8a46008df73f052d6736fb` |
| `signature` | `ab059d234ad1176fae640dec2b68d74f98917d6c8cdb833070e63622268af6d6` |
| `wireIdentity` | `3691e5c0419e4ae72b1e12f7bb3a3a7c740709e3b7fe381f6138c57e0cacff52` |
| `requestKey` | `92a047e6d28818c0f589d966a9c12bab09b2d8701b5963a72862e19ebb123804` |
| `registrationNonce` | `b7378f9825da75dac5afe7c68e0dda3570ad241ce7cab57d986e03fa8bde85fc` |

The raw SHA-256 for each file below matched before and after. Numbered migrations and the consolidated schema retain their original bytes.

| File | Before and after SHA-256 |
|---|---|
| `server/full_schema.sql` | `9c30857a43bae45f5337305aead4faf31263396bf378a581f6f199ef9c73445e` |
| `server/migrations/001_add_is_active_updated_at_to_categories.sql` | `fb4afa20ab47bece426c2b81daf5974401af9dccffae82fdb792eb691370bc2a` |
| `server/migrations/002_add_acquisition_type_to_lego_sets.sql` | `968e733f971e4a7db70a75f18b668a347c61232c67d033488e2986a97167f90a` |
| `server/migrations/003_transaction_pagination_and_aggregates.sql` | `1979f8983d3da1156139b055a4a8fbf9bc396ac3871a5e0a5a7f3465b79952be` |
| `server/migrations/004_lego_purchase_cost_allocation.sql` | `ed9a643ef60607e365a5af2a0ffce420cfddc34ff7048db41c2aa245d73e604a` |
| `server/migrations/005_lego_acquisition_method.sql` | `a4577585a0999fccd880928a5184caa753aaa42bba52144299457a3360dc40a2` |
| `server/migrations/006_lego_set_image_url.sql` | `7ad2e8261f7a03f4350e7a13fdf62996cdccce4b82587ace18ada196ad947be3` |
| `server/migrations/007_transaction_item_lego_metadata.sql` | `a7c402393488286a729f6fbfc4c41a2b8201931d36cb1be47b13b513eafa4ff2` |
| `server/migrations/008_loan_payment_accounting.sql` | `af2bb39a8e06ab6d9466b389019d7a123831652b42e6469c8db3948b489d0d84` |
| `server/migrations/009_automatic_due_loan_payments.sql` | `51d59fb83f1bb6d00a4932e9e202e2b983059d7260a70b6b3967e3b57ab6313c` |
| `server/migrations/010_loan_early_payoff_accounting.sql` | `9f3974ae545ceefce57ca2e12dd5084551d62b78b7afd75476454f78a802b372` |
| `server/migrations/011_fix_loan_payment_component_reconciliation.sql` | `6badaa2db7768b48f20a2ca592ccf22ac663da0bf4d3f007b36107790fdfa817` |
| `server/migrations/012_irregular_loan_payment_accounting.sql` | `161346df78602dec65ef40f38664f23ed8c8f75fc229548fc0011c754a37401b` |
| `server/migrations/013_loan_indexation.sql` | `40923c82903e405fc8ae37a41de744bdf0d59227b4ad0bce48bcccaad806f7ca` |
| `server/migrations/014_irregular_loan_payments.sql` | `fe23041377c87d13f2c916e8ef2999723d44fffb1e9e0d0254847d3fbc10a932` |
| `server/migrations/015_manual_loan_repayments.sql` | `2c2083049116ce9d1c062082dd904868a2bfc037db5081210c24bf87b11d0a37` |
| `server/migrations/016_external_transaction_contract.sql` | `aacb77e9706395e6b00484ec29e34e0db920c8f7ecda435741a36c61e6ccc70f` |
| `server/migrations/017_funded_budget_foundation.sql` | `d664279b129904ef028acb3bdd12cd2883880c62a8c530ce2dfe62c19b49341a` |
| `server/migrations/018_recurring_budget_defaults.sql` | `76d95699108d8702724b815d8fe19e20833d86d99d265a32aa6f22b793de62a0` |
| `server/migrations/019_budget_category_carryover.sql` | `2cf74f315c3ddeb04acdc56d0dff4933cd0ab66c37c20d5a069de4f81aa440f7` |
| `server/migrations/020_month_budget_overrides.sql` | `0d3c488a71605bf28fcfffd8b458a162cd484fd593006dcee19f135ae8a327c3` |
| `server/migrations/021_unused_budget_disposition.sql` | `136828030d1fd0ab096b94f8f49264d461dccb34c149608698d2bc7a525d306a` |
| `server/migrations/022_budget_reallocation_deficit_resolution.sql` | `99b595f98fbdac519404a9e2c519b80b267d5b43a21bf11184964ecb98a5ab3d` |
| `server/migrations/023_unbudgeted_expense_resolution.sql` | `868b6be223c9a6b8d025a3ed574915f94f8194534c50c4a67b09fb28f359be35` |
| `server/migrations/024_budget_schema_consolidation.sql` | `e8d42eba1d7072c6f6407e8563d3b2a4ecddbeb4a86a888ec1bd5c1e34150779` |
| `server/migrations/025_budget_schema_cleanup.sql` | `48b30a7feb15893e06356b56356052edd1c228cc5980af133533eaac472c1c0f` |
| `server/migrations/026_budget_month_recurring_update.sql` | `9b07da249cadab7cc896917438a58c9cd3dafaf12e4eaf86d705538698f24458` |
| `server/migrations/027_budget_recurring_future_propagation.sql` | `43478765007afc10c9d884f7967e835d75b674aada8b7d8b8c04df49bf4571d8` |
| `server/migrations/028_unbudgeted_allocation_amount.sql` | `b2b1c9f95ec1f7e009ad3c22c4342e4d8ecc1a9a2f4875675014c81dc3fcda2b` |
| `server/migrations/029_shopping_list_optional_fields.sql` | `00f176acb912175d43056f29bb0c0b979a3e9c28a654c75b683ea0a1c6beefef` |
| `server/migrations/030_savings_foundation.sql` | `10ecd4af2b681542d1e1cb4099c7c038dd89ec8234ea4ca18bfa23b939b9cff9` |
| `server/migrations/031_savings_manual_transactions.sql` | `b56234cc0bb75964fbdfacdca67af9e8e8f85e4010bddcdb004faba7f9dab4ee` |
| `server/migrations/032_savings_realized_interest.sql` | `b54208682df21057cf636af93809e76fe6b099b611925511532bd1cacbe8ae43` |
| `server/migrations/033_savings_funded_surplus.sql` | `16e4f54d7dcce442c07d7d2dae788e2ab445b7eb3cf9661b621a832275117118` |
| `server/migrations/034_savings_monthly_deposits.sql` | `fbbc025c195b1a2ef4dc5161d41768f89da3293c7f10c76b9858fc2a2f884bf6` |
| `server/migrations/035_savings_reporting.sql` | `059a8d8628d349cb607953fdfabaaacd2a00e0c29ed0a7f4413bf076f192b75f` |
| `server/migrations/036_transaction_ingestion_foundation.sql` | `1eb7d7382812ddc46d67f607ab58b89a822d10922ffdc0aa49845b9bd134bb81` |
| `server/migrations/037_flowlink_device_enrollment.sql` | `872da901d1038dc50f1a217aa151a60a0c2aacce795fee2f4a8300ca371230f1` |
| `server/migrations/038_flowlink_card_bindings.sql` | `26a2cbe8395b1faef6389cd5bdb19f9be66b8c7791bf83cc67751368e6d03646` |
| `server/migrations/039_shopping_purchase_receipts.sql` | `03af2b98295b2c8a12bfcdd17dc7724831c8d597b9c78dbe9bf3259493de8666` |
| `server/migrations/040_shopping_receipt_photos.sql` | `e345f025f3e84ed9d904100950bf03859a8d2cc2d49380d2f7301c64c8c443e3` |
| `server/migrations/041_shopping_receipt_reprocessing.sql` | `bfe95dc0d0948592a370cccc0e2f478718b78438e3c751af5361ef6d79269e2e` |
| `server/migrations/042_shopping_product_identity_prices.sql` | `daffa073b545c7b29ed2eecb3e752d3854fc893e7a69392d9a316ec5d00dcd80` |
| `server/migrations/043_shopping_draft_archive.sql` | `92443a24a41a391ca722ffcedc1c5fc06b9a398d429a08f6cb6d01beb38c37f6` |
| `server/migrations/044_shopping_personal_commercial.sql` | `e0a5756b371ce709b4a9f1a48897bd3ec86fa87dcafdc2c4aaadd352fd31c1c2` |
| `server/migrations/045_cal_reconciliation.sql` | `e3aeec88b87215763db79e85830b50816276a527d1b86c5c212323971db13a45` |
| `server/migrations/046_reconciliation_review.sql` | `f37aa910a495d00d9adeb9ea8498f8c5c3840c53b9340c09fa9bc1d7c1e1216f` |
| `server/migrations/047_cal_billing_contract.sql` | `04953a08ff3d93b1aef1b4c20f9e2322654b18c6550d56a29e5fbc1fad44cf07` |
| `server/migrations/048_lego_set_subtheme.sql` | `f14e681fd296705a9e2c97e8722b29ea25384020498ee62ad91e024708481982` |
| `server/migrations/049_shopping_receipt_workflow.sql` | `ddd8a7cf942139cf6e2ba5ebfac47c4ded7139608a94036799bf06d0c65271e5` |
| `server/migrations/050_shopping_quick_entry.sql` | `18445b2534ff8e88655ca4fdf4a8dd1dfb927c210cae4e47e7bf52db94108ab0` |
| `server/migrations/051_shopping_entry_categories.sql` | `ad9c3df962d9f3731dd5570e1b7fcf5f3f7785b4f619f1af3452c175cf0167f3` |
| `server/migrations/052_general_transaction_contract.sql` | `0594ffa8d58c6bb2ae842e1ed46d46a04934d6a5e38d3bc95b1f785c28be9397` |
| `server/migrations/053_general_receipt_resolution.sql` | `2b0bccaeb0858c4bd41c87531e0ca64f99aa3a606c0c3e0b4edb761ebf015e25` |
| `server/migrations/054_unified_transaction_ingestion.sql` | `fc58a9a9520cb9be77e6cfff49def16781e5d76e831885f862f3ac8e0ad42fbf` |
| `server/migrations/055_bank_account_payment_sources.sql` | `baefde89ef7d1ce389f7aea795d7166e2b695cecd83df8f6df3a4c313abf20eb` |
| `server/migrations/056_external_bank_account_expenses.sql` | `ba2f0c97af877ad966f6be0975b64d4c67d5756fb46f9a0ac1a2d95debad2fcf` |
| `server/migrations/057_classified_bank_movements.sql` | `8d13995889d1ceb5d3b98ae7fd0a5667678d8582504239911839a4307ad34383` |
| `server/migrations/058_ingestion_application_boundary.sql` | `5c8a76b105a2f5fe233e0d0eb2dcb97b4a25fc3cf79fe9650370a437f6e527c7` |
| `server/migrations/059_manual_owner_refunds.sql` | `c37fd90b605ed24ada4489e7bb2df04e18acf183477b12160d0acca99cf3ebc8` |
| `server/migrations/060_shopping_hierarchy_persistence.sql` | `f2e7a45b64af2ef44bfe319cd1a5f15ed7c4614a8e85174d534ca4e2816ae841` |
| `server/migrations/061_shopping_category_contract.sql` | `a15c12918ce41b8a0e2dc92ab06d09d9a303dfcdebe5fb67206f1b1c176e6c91` |
| `server/migrations/062_shopping_administration_contract.sql` | `c90f08a08979ec8ba8a51ae43bbb2cef4c430be1c3164855643eba32550a863e` |
| `server/migrations/063_shopping_workflow_persistence.sql` | `312a3f41ddfe9978a4193a068dff62263d6049f06217f5248b8000be5b629c37` |
| `server/migrations/064_fx_owner_links.sql` | `b49be5a1e74cad490e32a33156839d3e0a90dc4372ffcb06179708f59f9837b6` |
| `server/migrations/065_shopping_checkout_links.sql` | `8df28c3a30f7d9a54e4e67ab38891c07ec013e91aba0fab2e03591e29bbd5638` |
| `server/migrations/067_budget_domain_foundations.sql` | `43133b75587cd1110d168ff4fe8d911e6ebd30e4515bddbd464f057ffb7e97ce` |
| `server/migrations/068_budget_command_identity.sql` | `98b5f9b93e2e91aa40059f8a6bfd4c7171337e7acda6004dda814621f1e4defc` |
| `server/migrations/069_budget_funding_management.sql` | `af20d09f442e797d85789de7526402c74e444b05d52c3f2f60ce6a844e0c0548` |
| `server/migrations/070_budget_income_configuration.sql` | `c200fef991cd38abe64a690d746e8bcd5e59a559714c81f628ec6be0782c30df` |
| `server/migrations/071_budget_forecast_reviews.sql` | `311a56dfdbbb87dc08d91b6c50bb3365d23013e70346271a8d6805bd6457586e` |
| `server/migrations/072_budget_income_reconciliation.sql` | `3248c6fddbe8928a4a5b5ffb8508dcb55f6dc2c52c8b8eed0a6446ca2eced8c6` |
| `server/migrations/073_budget_spending_plan_facts.sql` | `1b8ba3edd152f12f6db88c491ef7b3f63557f623e7a37cd894bc1f3580a91a8a` |
| `server/migrations/074_budget_final_close_review.sql` | `97f9b6ddb52b2acef80928116ec1401c46ab23295ef9f1332576b1294f8b55ac` |
| `server/migrations/075_budget_historical_funding_facts.sql` | `1aa62c10cf2e0645b24ebd9241b9f8c7900513b337424a6a5a55d256b272f2ec` |
| `server/migrations/076_budget_historical_close_evidence.sql` | `38559d91fdfbff68ec598265d784fdcb292b6f4ab5b8691c07d50a066be4b5a0` |
| `server/migrations/077_budget_savings_attribution.sql` | `a1a82cc8004e326763fd0cda904b08842ffd76fd31d3a7b4e85cfbe0e07be91e` |
| `server/migrations/20261114152838_shopping_owner_http_read_boundary.sql` | `904a552604feafcc351ff759b54adcb6bf05cd431d1c3077af79bbd2a1af7fdb` |

## Test discovery

Canonical backend tests retain their filenames. Explicit integration remains opt-in. Six frontend test files move with Budget. The per-file comparison preserves the old ordered list of literal test titles and includes parameterized tests through their original discovery files. The final execution register reports the expanded runtime counts.

| Discovery group | Before | After | Added |
|---|---|---|---|
| canonical | 66 | 67 | `server/test/budgetArchitecture.test.js` |
| local | 61 | 62 | `server/test/budgetImage.local.test.js` |
| vitest | 64 | 64 | None |

## Complete working-tree inventory

The baseline contained 43 modified tracked files and 153 untracked files. Below is the full final porcelain inventory versus HEAD, including the pre-existing delivery. Removed untracked implementation paths appear in the legacy ledger above.

```text
 M .dockerignore
 M AGENTS.md
 M CHANGELOG.md
 M client/src/App.jsx
 D client/src/components/BudgetOriginNotice.css
 D client/src/components/BudgetOriginNotice.jsx
 M client/src/components/Layout.jsx
 M client/src/pages/AddTransaction/AddTransaction.jsx
 M client/src/pages/AnnualSummary/AnnualSummary.test.jsx
 D client/src/pages/Budget/Budget.css
 D client/src/pages/Budget/Budget.jsx
 D client/src/pages/Budget/Budget.test.jsx
 D client/src/pages/Budget/BudgetAllocation.test.jsx
 D client/src/pages/Budget/BudgetDialogs.jsx
 D client/src/pages/Budget/BudgetFundingActions.jsx
 D client/src/pages/Budget/BudgetList.jsx
 D client/src/pages/Budget/BudgetMoneyAmount.jsx
 D client/src/pages/Budget/BudgetSavingsTransfers.jsx
 D client/src/pages/Budget/BudgetSavingsTransfers.test.jsx
 D client/src/pages/Budget/BudgetStates.jsx
 D client/src/pages/Budget/BudgetSummary.jsx
 D client/src/pages/Budget/budgetMonth.js
 D client/src/pages/Budget/index.js
 M client/src/pages/Savings/SavingsAccountDialog.jsx
 D client/src/pages/Settings/BudgetSettingsTab.jsx
 M client/src/pages/Settings/CategoriesTab.jsx
 M client/src/pages/Settings/FlowlinkBindingsTab.jsx
 M client/src/pages/Settings/PaymentSourcesTab.jsx
 M client/src/pages/Settings/Settings.css
 M client/src/pages/Settings/Settings.jsx
 M client/src/pages/Settings/Settings.test.jsx
 D client/src/pages/Settings/SettingsComponents.jsx
 M client/src/pages/Settings/ShoppingSettingsTab.jsx
 M client/src/pages/Transactions/BudgetNavigation.test.jsx
 M client/src/pages/Transactions/Transactions.jsx
 M client/src/pages/Transactions/TransactionsList.jsx
 M client/src/services/api.js
 M client/src/services/api.test.js
 M client/src/utils/transactionsNavigation.js
 M docs/architecture/ARCHITECTURE.md
 M docs/architecture/DECISIONS.md
 D server/controllers/budgetController.js
 M server/controllers/savingsController.js
 M server/controllers/settingsController.js
 M server/full_schema.sql
 M server/index.js
 M server/package-lock.json
 M server/package.json
 D server/routes/budgetRoutes.js
 M server/routes/savingsRoutes.js
 D server/services/budgetService.js
 M server/test/budgetController.test.js
 M server/test/fundedBudgetFoundation.test.js
 M server/test/fundedBudgetPostgres.local.test.js
 M server/test/helpers/fakeSupabase.js
 M server/test/helpers/refundEnvironment.js
 M server/test/ingestionCorePostgres.local.test.js
 M server/test/savingsMonthlyPostgres.local.test.js
 M server/test/savingsPostgres.local.test.js
 M server/test/savingsReleasePostgres.local.test.js
 M server/test/savingsReportingPostgres.local.test.js
 M server/test/savingsSurplus.test.js
 M server/test/settingsRecurringBudget.test.js
 M server/test/shoppingListPostgres.local.test.js
 M server/test/shoppingPurchasePostgres.local.test.js
 M server/test/shoppingQuickEntryPostgres.local.test.js
 M server/test/shoppingReceiptWorkflowPostgres.local.test.js
?? client/src/components/settings/SettingsComponents.jsx
?? client/src/features/budget/README.md
?? client/src/features/budget/allocation/AddCategoryPanel.jsx
?? client/src/features/budget/allocation/AllocationDialogs.test.jsx
?? client/src/features/budget/allocation/AllocationResolutionDialog.jsx
?? client/src/features/budget/allocation/CategoryComposition.jsx
?? client/src/features/budget/allocation/CategoryEditor.jsx
?? client/src/features/budget/allocation/CategoryList.jsx
?? client/src/features/budget/allocation/DeleteBudgetDialog.jsx
?? client/src/features/budget/allocation/ReallocationDialog.jsx
?? client/src/features/budget/allocation/UnbudgetedExpensesPanel.jsx
?? client/src/features/budget/allocation/allocation.css
?? client/src/features/budget/allocation/allocationInput.js
?? client/src/features/budget/allocation/editor.css
?? client/src/features/budget/allocation/unbudgeted.css
?? client/src/features/budget/close/CarryoverPanel.jsx
?? client/src/features/budget/close/MonthClosePanel.jsx
?? client/src/features/budget/close/carryover.css
?? client/src/features/budget/close/close.css
?? client/src/features/budget/commands/CommandRecovery.test.jsx
?? client/src/features/budget/commands/CommandRecoveryNotice.jsx
?? client/src/features/budget/commands/commandRecovery.js
?? client/src/features/budget/commands/commandRecovery.test.js
?? client/src/features/budget/commands/registeredTransport.js
?? client/src/features/budget/dashboard/BudgetOverview.jsx
?? client/src/features/budget/dashboard/BudgetPage.jsx
?? client/src/features/budget/dashboard/BudgetPage.test.jsx
?? client/src/features/budget/dashboard/BudgetSummary.jsx
?? client/src/features/budget/dashboard/Insights.jsx
?? client/src/features/budget/dashboard/LoadStates.jsx
?? client/src/features/budget/dashboard/budget.css
?? client/src/features/budget/dashboard/insights.css
?? client/src/features/budget/dashboard/layout.css
?? client/src/features/budget/dashboard/overview.css
?? client/src/features/budget/dashboard/responsive.css
?? client/src/features/budget/dashboard/summary.css
?? client/src/features/budget/dashboard/useBudgetActions.js
?? client/src/features/budget/dashboard/useBudgetMonth.js
?? client/src/features/budget/forecast/BudgetForecast.jsx
?? client/src/features/budget/funding/FundingManagement.jsx
?? client/src/features/budget/funding/ManualFundingPanel.jsx
?? client/src/features/budget/funding/funding.css
?? client/src/features/budget/history/HistoricalCorrection.jsx
?? client/src/features/budget/history/historical.css
?? client/src/features/budget/income/IncomeConfigurationDialog.jsx
?? client/src/features/budget/income/IncomeConfigurationDialog.test.jsx
?? client/src/features/budget/income/IncomeReceiptSettings.jsx
?? client/src/features/budget/income/IncomeReceipts.jsx
?? client/src/features/budget/index.js
?? client/src/features/budget/navigation/BudgetOriginNotice.css
?? client/src/features/budget/navigation/BudgetOriginNotice.jsx
?? client/src/features/budget/navigation/budgetOrigin.js
?? client/src/features/budget/planning/CopyBudgetDialog.jsx
?? client/src/features/budget/planning/RecurringPanel.jsx
?? client/src/features/budget/presentation/BudgetMoneyAmount.jsx
?? client/src/features/budget/presentation/budgetMonth.js
?? client/src/features/budget/savings/SavingsAttribution.jsx
?? client/src/features/budget/savings/SavingsTransfers.jsx
?? client/src/features/budget/savings/SavingsTransfers.test.jsx
?? client/src/features/budget/services/budgetApi.js
?? client/src/features/budget/settings/BudgetSettingsTab.jsx
?? client/src/features/budget/settings/budgetSettings.css
?? client/src/services/householdReferences.js
?? client/src/services/httpClient.js
?? docs/architecture/BUDGET_CUTOVER_REHEARSAL.md
?? docs/architecture/BUDGET_FILE_ARCHITECTURE_AUDIT.md
?? docs/architecture/BUDGET_OWNER_RECOVERY_2026_12_09.md
?? docs/architecture/BUDGET_OWNER_REHEARSAL_HE.md
?? docs/architecture/BUDGET_PHASE_10_ACCEPTANCE.md
?? docs/architecture/BUDGET_PHASE_10_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_10_INVENTORY.md
?? docs/architecture/BUDGET_PHASE_10_OBJECTS.md
?? docs/architecture/BUDGET_PHASE_10_VERIFICATION.md
?? docs/architecture/BUDGET_PHASE_1_CATALOG.json
?? docs/architecture/BUDGET_PHASE_1_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_2_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_3_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_4_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_5_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_6_CHECKPOINT.md
?? docs/architecture/BUDGET_PHASE_6_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_7_CHECKPOINT.md
?? docs/architecture/BUDGET_PHASE_7_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_8_HANDOFF.md
?? docs/architecture/BUDGET_PHASE_9_CHECKPOINT.md
?? docs/architecture/BUDGET_PHASE_9_HANDOFF.md
?? docs/architecture/BUDGET_STRUCTURAL_INVENTORY.md
?? docs/architecture/BUDGET_STRUCTURAL_VERIFICATION.md
?? docs/architecture/evidence/budget-phase-10/december-dark-390.png
?? docs/architecture/evidence/budget-phase-10/december-light-1366.png
?? docs/architecture/evidence/budget-phase-10/historical-dark-390.png
?? docs/architecture/evidence/budget-phase-10/historical-light-1366.png
?? docs/architecture/evidence/budget-phase-10/income-review-dark-390.png
?? docs/architecture/evidence/budget-phase-10/income-review-light-1366.png
?? docs/architecture/evidence/budget-phase-10/savings-attribution-dark-390.png
?? docs/architecture/evidence/budget-phase-10/savings-attribution-light-1366.png
?? docs/architecture/evidence/budget-phase-3/funding-history-mobile.png
?? docs/architecture/evidence/budget-phase-3/funding-preview-desktop.png
?? docs/architecture/evidence/budget-phase-4/attested-month-desktop.png
?? docs/architecture/evidence/budget-phase-4/excluded-income-mobile.png
?? docs/architecture/evidence/budget-phase-4/income-source-desktop.png
?? docs/architecture/evidence/budget-phase-5/forecast-calculation-desktop.png
?? docs/architecture/evidence/budget-phase-5/forecast-impact-mobile.png
?? docs/architecture/evidence/budget-phase-6/desktop.png
?? docs/architecture/evidence/budget-phase-6/mobile.png
?? docs/architecture/evidence/budget-phase-7/copied-plan-desktop.png
?? docs/architecture/evidence/budget-phase-7/copied-plan-mobile.png
?? docs/architecture/evidence/budget-phase-7/desktop-dark.png
?? docs/architecture/evidence/budget-phase-7/desktop-light.png
?? docs/architecture/evidence/budget-phase-7/mobile-dark.png
?? docs/architecture/evidence/budget-phase-7/mobile-light.png
?? docs/architecture/evidence/budget-phase-8/completed-mobile.png
?? docs/architecture/evidence/budget-phase-8/dark-1366.png
?? docs/architecture/evidence/budget-phase-8/dark-390.png
?? docs/architecture/evidence/budget-phase-8/light-1366.png
?? docs/architecture/evidence/budget-phase-8/light-390.png
?? docs/architecture/evidence/budget-phase-8/observation-review.png
?? docs/architecture/evidence/budget-phase-8/ready-mobile.png
?? docs/architecture/evidence/budget-phase-9/legacy-dark-390.png
?? docs/architecture/evidence/budget-phase-9/legacy-light-1366.png
?? docs/architecture/evidence/budget-phase-9/reclose-dark-390.png
?? docs/architecture/evidence/budget-phase-9/reclose-light-1366.png
?? server/migrations/067_budget_domain_foundations.sql
?? server/migrations/068_budget_command_identity.sql
?? server/migrations/069_budget_funding_management.sql
?? server/migrations/070_budget_income_configuration.sql
?? server/migrations/071_budget_forecast_reviews.sql
?? server/migrations/072_budget_income_reconciliation.sql
?? server/migrations/073_budget_spending_plan_facts.sql
?? server/migrations/074_budget_final_close_review.sql
?? server/migrations/075_budget_historical_funding_facts.sql
?? server/migrations/076_budget_historical_close_evidence.sql
?? server/migrations/077_budget_savings_attribution.sql
?? server/modules/budget/README.md
?? server/modules/budget/allocation/commands.js
?? server/modules/budget/allocation/expenseResolution.js
?? server/modules/budget/allocation/reallocation.js
?? server/modules/budget/allocation/reverseResolution.js
?? server/modules/budget/categories/commands.js
?? server/modules/budget/categories/composition.js
?? server/modules/budget/categories/lifecycle.js
?? server/modules/budget/categories/settings.js
?? server/modules/budget/close/carryover.js
?? server/modules/budget/close/commands.js
?? server/modules/budget/close/disposition.js
?? server/modules/budget/close/preview.js
?? server/modules/budget/close/reverseClose.js
?? server/modules/budget/close/review.js
?? server/modules/budget/commands/authority.js
?? server/modules/budget/commands/commit.js
?? server/modules/budget/commands/fingerprint.js
?? server/modules/budget/commands/identity.js
?? server/modules/budget/commands/legacyRecovery.js
?? server/modules/budget/commands/registry.js
?? server/modules/budget/forecast/approval.js
?? server/modules/budget/forecast/approvalPreview.js
?? server/modules/budget/forecast/calculation.js
?? server/modules/budget/forecast/draft.js
?? server/modules/budget/forecast/draftSnapshot.js
?? server/modules/budget/forecast/impact.js
?? server/modules/budget/forecast/review.js
?? server/modules/budget/funding/adjustment.js
?? server/modules/budget/funding/commands.js
?? server/modules/budget/funding/facts.js
?? server/modules/budget/funding/legacySources.js
?? server/modules/budget/funding/prepareAdjustment.js
?? server/modules/budget/funding/reversal.js
?? server/modules/budget/funding/reversalPolicy.js
?? server/modules/budget/funding/settlements.js
?? server/modules/budget/funding/state.js
?? server/modules/budget/history/closeCorrection.js
?? server/modules/budget/history/incomeCorrection.js
?? server/modules/budget/http/allocationHandlers.js
?? server/modules/budget/http/closeHandlers.js
?? server/modules/budget/http/commandAccess.js
?? server/modules/budget/http/commandMiddleware.js
?? server/modules/budget/http/forecastHandlers.js
?? server/modules/budget/http/fundingHandlers.js
?? server/modules/budget/http/historyHandlers.js
?? server/modules/budget/http/incomeConfigurationHandlers.js
?? server/modules/budget/http/incomeReviewHandlers.js
?? server/modules/budget/http/monthHandlers.js
?? server/modules/budget/http/planningHandlers.js
?? server/modules/budget/http/receiptHandlers.js
?? server/modules/budget/http/reportHandlers.js
?? server/modules/budget/http/router.js
?? server/modules/budget/http/validation.js
?? server/modules/budget/income/approvalEvidence.js
?? server/modules/budget/income/configuration.js
?? server/modules/budget/income/configurationStore.js
?? server/modules/budget/income/processing.js
?? server/modules/budget/income/reconciliation.js
?? server/modules/budget/income/review.js
?? server/modules/budget/income/worker.js
?? server/modules/budget/index.js
?? server/modules/budget/integrations/rehearsal.js
?? server/modules/budget/integrations/savings.js
?? server/modules/budget/integrations/savingsCommands.js
?? server/modules/budget/integrations/settings.js
?? server/modules/budget/planning/commands.js
?? server/modules/budget/planning/copyMonth.js
?? server/modules/budget/planning/initializeRecurring.js
?? server/modules/budget/planning/overrides.js
?? server/modules/budget/planning/spendingPlan.js
?? server/modules/budget/reporting/annualSummary.js
?? server/modules/budget/reporting/dashboard.js
?? server/modules/budget/reporting/fundedMonth.js
?? server/modules/budget/reporting/legacyRows.js
?? server/modules/budget/reporting/monthState.js
?? server/modules/budget/reporting/monthlyBreakdown.js
?? server/modules/budget/reporting/reportFacts.js
?? server/modules/budget/reporting/reportTotals.js
?? server/modules/budget/savings/attribution.js
?? server/modules/budget/savings/reserveRetirement.js
?? server/modules/budget/savings/transfer.js
?? server/modules/budget/savings/transferPreview.js
?? server/modules/budget/shared/callBudgetRpc.js
?? server/modules/budget/shared/localFundingEnvironment.js
?? server/modules/budget/spending/actualSpending.js
?? server/scripts/budgetOwnerRehearsal.js
?? server/test/budgetActualIncomePrecision.local.test.js
?? server/test/budgetArchitecture.test.js
?? server/test/budgetCategorySettingsPostgres.local.test.js
?? server/test/budgetCloseEffects.local.test.js
?? server/test/budgetCloseObservation.local.test.js
?? server/test/budgetClosePolicyBrowser.local.test.js
?? server/test/budgetCloseReview.test.js
?? server/test/budgetDashboard.test.js
?? server/test/budgetDashboardBrowser.local.test.js
?? server/test/budgetDashboardCopy.local.test.js
?? server/test/budgetDomainHttp.local.test.js
?? server/test/budgetFinalClose.local.test.js
?? server/test/budgetFinalUpgrade.local.test.js
?? server/test/budgetForecast.test.js
?? server/test/budgetForecastBrowser.local.test.js
?? server/test/budgetForecastCarryover.local.test.js
?? server/test/budgetForecastHttp.local.test.js
?? server/test/budgetFunding.test.js
?? server/test/budgetFundingManagementBrowser.local.test.js
?? server/test/budgetHistoricalClose.test.js
?? server/test/budgetHistoricalFunding.local.test.js
?? server/test/budgetHistoricalMove.local.test.js
?? server/test/budgetHistoricalMoveObligation.local.test.js
?? server/test/budgetHistoricalPolicy.local.test.js
?? server/test/budgetImage.local.test.js
?? server/test/budgetIncomeConfiguration.test.js
?? server/test/budgetIncomeConfigurationBrowser.local.test.js
?? server/test/budgetIncomeConfigurationHttp.local.test.js
?? server/test/budgetIncomeMoveHttp.local.test.js
?? server/test/budgetIncomeReceiptsBrowser.local.test.js
?? server/test/budgetIncomeReconciliation.test.js
?? server/test/budgetIncomeReconciliationHttp.local.test.js
?? server/test/budgetRecoveryBrowser.local.test.js
?? server/test/budgetSavingsAttribution.local.test.js
?? server/test/budgetSavingsAttributionBrowser.local.test.js
?? server/test/budgetSpendingPlan.test.js
?? server/test/fixtures/budgetRoutes.json
?? server/test/helpers/budgetArchitecture.js
?? server/test/helpers/budgetHandlers.js
?? server/test/helpers/budgetOperations.js
?? server/test/helpers/budgetSavingsAttributionHousehold.js
?? server/test/helpers/historicalIncomeMove.js
```

## 10 December 2026 requalification inventory delta

Add `?? docs/architecture/SHOPPING_063_REQUALIFICATION.md` to the full working-tree inventory above. Three paths already listed received appended documentation: `BUDGET_STRUCTURAL_VERIFICATION.md`, `BUDGET_PHASE_10_ACCEPTANCE.md` and this inventory, all under `docs/architecture/`. Final inventory against the approved baseline: 46 modified tracked files, 21 tracked deletions and 263 untracked files. The index is empty. The requalification pass changed four documentation files.

## Final Shopping qualification inventory delta

Add the following five entries to the preceding inventory. The three tracked modifications implement the shared verifier in both offline tools and extend the existing disposable regression. The two additions are the offline registry and its canonical integrity test.

```text
 M server/scripts/shoppingProductionBundle.js
 M server/test/helpers/shoppingCutoverRehearsal.js
 M server/test/shoppingProductionCutover.local.test.js
?? server/modules/shopping/cutover/migrationSources.js
?? server/test/shoppingMigrationQualification.test.js
```

Four already-inventoried documents also changed in this round: `SHOPPING_063_REQUALIFICATION.md`, `BUDGET_STRUCTURAL_VERIFICATION.md`, `BUDGET_PHASE_10_ACCEPTANCE.md` and this inventory, under `docs/architecture/`. This gives nine files changed in this round. Cumulative porcelain inventory against the approved baseline: **49 modified tracked, 21 tracked deletions, 265 untracked**. The index is empty. Local disposable fixture copies and logs use the existing ignored cache convention.
