# Changelog

All notable changes to Finance Tracker will be documented in this file.

Formal release tracking begins with **v0.9.0**, the first formally tracked Finance Tracker baseline. No earlier semantic releases are implied.

This format is inspired by [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and will use semantic-version-style tracking for formal releases.

> [v3.0.0](https://github.com/OzAvrahami/finance-tracker/releases/tag/v3.0.0) was published on 2026-11-22.

> [v4.1.0](https://github.com/OzAvrahami/finance-tracker/releases/tag/v4.1.0) was published on 2026-12-12. Historical preparation entries below retain their original status at preparation.

> [v4.1.1](https://github.com/OzAvrahami/finance-tracker/releases/tag/v4.1.1) was published on 2026-12-13.

## [Unreleased]

### Added

- Classified bank-account credits through the existing single/Bulk API: migration 057 supports verified ordinary income and separate ILS refund credits. Refunds retain positive source evidence and post as explicitly marked contra-expenses, preserving net cash without inflating income or requiring a debit link. Preserve replay/conflict, historical reservations, review guards and legacy evidence fingerprints. Update refund display and coordinated producer release guidance. Local verification only; production migration, deployment and owner acceptance pending.

- Bank account payment sources: add `bank_account` (חשבון בנק) in the existing payment-source settings, with bank/issuer, last four digits, owner and active status. Forward migration 055 extends the method constraint without changing existing source IDs or historical transactions. CSV bank-account observations remain held with `bank_event_semantics_required`; migration 056 below permits ordinary external expenses through existing reconciliation. No bank synchronization is enabled. Requires migration 054 and its unified backend. See [implementation and release prerequisites](docs/history/BANK_ACCOUNT_PAYMENT_SOURCES.md). Owner acceptance pending.

### Changed

- #99 Package 1: move transaction normalization, eligibility, matching, reconciliation, owner review and historical receipt-correction decisions into shared JavaScript services. Migration 058 replaces the active SQL decision engines with private atomic persistence, locked snapshot checks and unchanged durable identities. Persistence binds financial fields and nested receipt corrections to frozen evidence, rejects protected links, and preserves sticky owner charge-date decisions. Pin the historical merchant Unicode repertoire so runtime ICU updates do not change matching evidence. Requires a coordinated writer pause and backend/database cutover; no mixed-version write window. Existing v1 single/Bulk, manual/CSV domain boundaries and paused Wallet compatibility remain. Evidence-backed ILS refunds now work across payment-source methods as negative expenses; income policy remains separate. No producer activation or historical refund recovery. See [package design, verification and cutover requirements](docs/architecture/INGESTION_PACKAGE_1.md). Package 1 local owner acceptance completed; production cutover prerequisites and authorization remain outstanding. Issue #99 stays open for the remaining domain packages.

- Unified ingestion: retain the existing single/Bulk transaction endpoint while moving external, manual and CSV intake decisions onto the observation/reconciliation foundation. Add atomic replay/conflict and historical identity reservations, issuer-independent payment-source resolution, conservative cross-source review, exact charged/original currency values and observed-installment protection. Preserve manual domain writers and paused FlowLink compatibility. Forward migration 054 replaces card-specific posting guards without deleting historical receipts or financial data. Retire CAL/general-envelope intake (related #96); those obsolete envelopes are incompatible and require a coordinated upgrade. Missing refund, transfer and purchase-series semantics remain review-only. See [design, limitations and migration boundary](docs/architecture/UNIFIED_TRANSACTION_INGESTION.md). Local implementation only; owner acceptance and production authorization pending.

### Fixed

- Accept ordinary bank income through the single and bulk APIs when unrelated purchase installments exist on the same account and there is no matching cash candidate.

- #99 Package 1 CSV acceptance: preserve day/month date text during CSV parsing instead of allowing spreadsheet auto-inference to turn it into a numeric serial. Normalize typed spreadsheet dates using the workbook epoch, validate purchase and billing dates without rollover, and reject invalid date cells. Existing import profiles, source-byte identities and save/ingestion behavior remain unchanged.

- Transaction editing: allow an existing classified refund to retain its negative amount when saving category or other metadata changes. Normalize valid loaded monetary values and the save summary with exact minor-unit utilities, so trailing-zero API strings such as `-557.5500000000000000` display as `-557.55`. Preserve raw typing and reject nonzero extra precision rather than rounding it. Use payment-method-neutral refund guidance. Preserve the null installment count instead of submitting the form's default of one. Keep its expense classification fixed in the form and preserve normal expense/new-transaction validation, source identity and ingestion evidence. No database migration required.

- External ingestion: migration 056 removes the method-only hold for ordinary `bank_account` expenses through the existing unified pipeline (related #96). Preserve CSV behavior, income/refund and bank-transfer/check holds, identity conflicts, historical reservations and reconciliation review. No historical rows are rewritten; existing held observations retain their outcome on replay. Production migration and owner acceptance remain pending.

- FlowLink: show the installed bundle's actual version/build and compiled Debug/Release configuration in Diagnostics instead of the hard-coded `0.1.0 (1)`. Release build 4 is installed and verified on the owner's iPhone. Authenticated credential replacement restored the original device connection and binding after the Debug-origin namespace change; original captures remain preserved but isolated in their previous namespace, with no delivery attempted.

- #90: Replace the Wallet Amount App Intent boundary with directly mapped String and strict, explicit ILS parsing. Unsupported formats produce bounded local structural diagnostics without retaining monetary text. Remove temporary probes; preserve local-first capture and disabled-ingestion holds. Owner configuration mapping is confirmed; permanent-action synthetic and real Wallet runtime verification remain pending.

- #90: Make FlowLink configured Wallet capture local-first: resolve saved card metadata locally, persist immutable receipts before credential/network access, and show cached cards during refresh. Add bounded local diagnostics and a non-deliverable synthetic-test marker. Mac native builds and automated tests verified, with hardware-only Data Protection verification explicitly deferred. Keep diagnostics refresh accessible above populated history. Owner synthetic execution verified local persistence before disabled delivery on hardware. Recognize the explicit synthetic-test marker case-insensitively after outer whitespace trimming, preserving strict eligibility and confirmation without rewriting receipt evidence. Owner synthetic cleanup is accepted; real Wallet/locked-device acceptance remains pending.

## [4.4.0] - Manual stock entry

Prepared on 2026-12-26. The owner accepted manual stock entry in local testing.

### Added

- Open **הוספת מלאי ידנית** in Household Inventory to find an eligible Shopping product, create a missing one and record several products in succession ([#122](https://github.com/OzAvrahami/finance-tracker/issues/122)).
- Preview the new balance before adding stock or recording a count. A first count can be zero. Enter fractions to three decimal places or use the editor buttons to change the draft by one unit.
- Use **−** and **+** on a counted row to adjust stock by one unit without going below zero. Additions and adjustments preserve the last count time and return the original result on retry.

The backend requires [migration 078](server/migrations/078_inventory_stock_additions.sql) after Household Inventory migration 066.

[Minor release notes](docs/history/RELEASE_4_4_0.md)

## [4.3.0] - Household Inventory

Prepared on 2026-12-26. The owner accepted Household Inventory in local testing.

### Added

- Household inventory in Shopping tracks shared product balances, manual counts, confirmed purchases and late receipt corrections ([#109](https://github.com/OzAvrahami/finance-tracker/issues/109)).
- Enable tracking by list type in Shopping settings. Products shared across lists have one balance. Search and filter by category, list type or stock status.
- Review unmatched receipt lines and correct closed manual purchases without changing linked expenses. Later counts take precedence over earlier purchases.

The backend requires [migration 066](server/migrations/066_household_inventory.sql) after Shopping migration 065. Tracking starts disabled for every list type.

[Minor release notes](docs/history/RELEASE_4_3_0.md)

## [4.2.0] - Prepared (unpublished)

Prepared on 2026-12-21. The owner accepted the Monthly Budget redesign.

### Added

- Search, filter and sort categories in the Monthly Budget dashboard. Review categories with missing planning details from a single action.

### Changed

- Compare actual and projected balances in separate cards. Move between months with the arrows, month picker or shortcut to the current month.
- See funding shortfalls, blocked status and available review actions in a compact banner. Expand it for the full funding breakdown.
- Review unbudgeted expenses alongside category allocations, with the existing total and actions to allocate funds or inspect transactions.
- Use more of the available space on desktop and ultrawide displays, with stacked cards on mobile. The layout supports Hebrew RTL and light and dark modes.
- Scan amounts more easily with clearer visual hierarchy, signed deficits and two decimal places for fractional shekel amounts. Whole amounts remain compact.

[Minor release notes](docs/history/RELEASE_4_2_0.md)

## [4.1.1] - Prepared (unpublished)

### Fixed

- Fix false installment reviews for standalone bank debits and explicit refunds in single and bulk ingestion. Unrelated loan or installment history no longer blocks posting. Existing review decisions remain unchanged.

[Patch release notes](docs/history/RELEASE_4_1_1.md)

## [4.1.0] - Prepared (unpublished)

Prepared on 2026-12-12 as the incremental #110 follow-up to deployed v4.0.0. Production activation and owner verification remain pending.

### Added

- Budget [#110](https://github.com/OzAvrahami/finance-tracker/issues/110) adds disabled-by-default production support for owner-approved forecast publication, automatic actual-income reconciliation and separately authorized, month-specific legacy replacement. The dashboard and review screens show effective availability. No migration or automatic conversion of existing funding. [Activation contract](server/modules/budget/README.md#production-activation)
- Separate month-specific permissions for historical income correction, reviewed re-close and balanced Savings attribution. These stay disabled during ordinary forecast activation.

## [4.0.0] - Prepared (unpublished)

Prepared on 2026-12-10 against the published v3.0.0 release. The owner accepted the local Budget architecture and functionality and selected this coordinated Major candidate. Production acceptance and publication are pending. [Release notes](docs/history/RELEASE_4_0_0.md)

### Breaking change

- Budget monetary commands require authenticated intent registration before the first financial submission, including for clients that already sent UUIDs. The same registration recovers a lost reply. A recorded historical operation requires verified ownership, its original command type and its original fingerprint. Shared historical UUIDs can recover each uniquely identified operation without posting money. Budget funding, category lifecycle, reallocation, generic reversal, month copy and recurring initialization use backend JavaScript decisions with guarded persistence. Allocation reductions check exact net spending after refunds. A fractional agora blocks the whole recurring reduction and identifies the affected month and category. Ordinary month close is blocked after a prior close, including a fully reversed one. Authorized replay preserves the original result. A subsequent close requires historical correction and review. This breaking contract requires a coordinated client, backend and schema cutover (#110, #94, #103, Budget portion of #99).

### Added and changed

- Historical Budget review can redistribute the attribution of a verified Savings deposit within its source month. The owner previews and confirms a balanced allocation movement, with linked account, original cash amount, funding capacity and recovery evidence. Unfunded variances and undeposited amounts stay visible. The disposable rehearsal retains the existing cash-linked reversal protection (#110 AC28, Budget portion of #99).

- Budget close previews now use server-calculated cumulative balances when several categories transfer to the same Savings account. The close error identifies the outstanding funding amount and month. Budget category summaries use the server’s reviewed balances and release capacities. Copying a verified carryover-only category now preserves the absence of a spending plan, so the destination can still show its known monthly total. A loopback-only owner rehearsal covers the December replacement, final income and protected re-close in the normal app (#110, #94, #103; Budget portion of #99).

- Historical Budget reviews show the original close, corrected receipts and expenses, and affected destination months. In a disposable rehearsal, a registered correction can compensate income funding or re-close a fully reversed month using its recorded disposition and destination. A change to current category settings leaves the historical destination intact (#110, #94, #103).

- In the local Budget rehearsal, a verified owner can replace specific imported funding entries while approving a monthly income forecast. The preview shows the net change, safe debit, retained allocations and outstanding funding gap. The approval preserves the original imports and links them to the signed adjustment (#110, #94).

- Budget month-close review (#103, #110). The local review identifies the category and setting that block closure, distinguishes projected transfers from completed history, and preserves exact final income evidence in the registered close receipt. Owners can acknowledge or revoke a specific unposted provider observation for the selected month. Changed evidence requires renewed review. Proposed migration 074 reuses the existing operation history. Forecast-funded execution remains restricted to disposable rehearsals.

- The monthly Budget dashboard separates financial income and expenses from posted funding, incoming carryover, supported allocation capacity and funding gaps. Owners can inspect source-level receipts and open the existing review and funding workflows. Copied categories preserve an established destination spending plan, including zero, or inherit the verified source plan as of the copy. The dashboard identifies categories whose historical evidence needs review. Proposed migration 073 exposes existing operation facts for this read (#110, #94, Budget scope of #99).

- Budget income receipt reconciliation (#110, Budget scope of #99). Review partial and final receipts, unexpected income, outstanding expectations and linked advances in Hebrew. The backend floors the exact monthly income once, retains the fractional remainder and posts signed changes through the canonical funding ledger. Proposed migration 072 captures changes with their originating writes and stores review, recovery and closed-month evidence. Funded publication is available only in the isolated test rehearsal. The coordinated release retains its Major API impact.

- Monthly Budget income forecasts (#110). Review the three preceding calendar months, their coverage, exclusions and source averages. Save a draft, compare it with the original suggestion and preview the impact of approval or revision. Funded publication remains gated in the normal application. Proposed migration 071 preserves reviewed snapshots and uses the existing registered funding command transaction.

- Budget income configuration (#110, Budget portion of #99). Owners can opt income categories into historical forecasts, exclude or restore an individual posted receipt, identify multiple sources in one category, and explicitly attest historical coverage. Settings have actor-attributed history and preserve reported income, account balances, and Budget funding. Requires proposed migration 070 and its matching backend.

- Monthly Budget funding management (#94, #110). The Hebrew Budget screen shows signed funding history, legacy provenance, transfers, reversals and retained allocations. Owners can add funding, deduct an amount or confirm a new total against a fresh preview. Adjustments keep the canonical ledger and authenticated receipt. The backend tracks a signed funding target and settles an outstanding reduction inside the same transaction as new funding or released allocations. A funding gap blocks month close. Requires proposed migration 069 after 067 and 068. The coordinated Budget API retains its Major release impact. Owner verification is pending.

- Budget annual and monthly category reports now read one consistent snapshot and include every eligible row in the requested year. Category settings validate unused-balance choices in the backend and reject a save if its inputs changed. Retrying an unchanged manual funding addition in the open form reuses its operation identity. These coordinated changes for #110, #94, #103 and the Budget portion of #99 require the matching backend and proposed migration 067.

### Fixed

- Shopping migration 063 integrity verification now requires the exact locally requalified canonical LF source in both offline guards. The generator also checks the retained SQL body digest. [Qualification](docs/architecture/SHOPPING_063_REQUALIFICATION.md)

## [3.0.0] - Prepared (unpublished)

Prepared on 2026-11-22 against v2.2.0. This candidate includes #106 and #107, merged in [PR #108](https://github.com/OzAvrahami/finance-tracker/pull/108). Owner functional acceptance is pending.

### Changed

- Shopping receipt review now uses the normal app navigation. Filter planned items awaiting match approval, add multiple receipt lines and approve or undo each match independently (#106).
- **Breaking — Shopping checkout** now closes the list with an explicitly selected existing expense or without a financial link. Both choices retain purchase history and leave transactions untouched. A later permitted hard delete clears only the checkout transaction reference. The expense-creation contract for `POST /api/shopping/lists/:id/checkout` is retired. The endpoint now requires an explicit `linked` or `unlinked` mode and rejects legacy creation requests (#107).

**Upgrade.** Apply `065_shopping_checkout_links.sql` before deploying the matching backend and frontend. Reload any open Finance Tracker client before checking out. The [production rollout record](https://github.com/OzAvrahami/finance-tracker/issues/107) confirms migration 065 was already applied in production.

## [2.2.0] - 2026-11-20

[Published release](https://github.com/OzAvrahami/finance-tracker/releases/tag/v2.2.0). This release covers the dedicated Shopping receipt review page for [#95](https://github.com/OzAvrahami/finance-tracker/issues/95), merged in [PR #105](https://github.com/OzAvrahami/finance-tracker/pull/105). Owner review with the original Osher Ad receipt and live-provider OCR remain unverified.

### Changed

- Shopping receipt review opens on its own page. Review flagged lines beside their receipt evidence, including the gross amount, line discount and supported net total. Search between planned and purchased items and save corrections back to the same list. History approval shows a single final amount when the totals match, alongside any outstanding checks. Financial checkout remains a separate action.

- Shopping receipt review (#95, PR #105) shows suggested substitutes in the issue queue. Choosing a substitute previews and replaces the planned item's unconfirmed links. Both receipt lines stay visible and the new link can be approved. Use the replacement editor's checkbox to keep multiple links, or leave a purchase unlinked. Ordinary off-list purchases stay out of the queue.

## [2.1.0] - 2026-11-19

[Published release](https://github.com/OzAvrahami/finance-tracker/releases/tag/v2.1.0). This release includes [Shopping receipt review (#95, PR #104)](https://github.com/OzAvrahami/finance-tracker/pull/104) and the FX changes from `9e9222f`, `ba3d6ac` and `53699f7` in [#99](https://github.com/OzAvrahami/finance-tracker/issues/99).

### Added

- Review Shopping receipts in three views: issues, planned items and receipt lines. Find replacement lines by name, product code or row number, with suggestions first. Approved matches stay visible in both item and receipt views. Undoing approval makes the line available for replacement again.
- Receipt drafts retain match approvals and exact line-total edits. Approval into shopping history checks the sum against the printed total when available. Financial checkout remains a separate action.
- Single and Bulk ingestion support FX refunds. The actual ILS credit posts as a negative expense, preserving the original foreign amount, currency and optional provider rate. Owners can explicitly link eligible FX transactions to source observations while preserving the transaction and its billing date. Conflicting currency evidence stays under review.
- The external API accepts optional `charged_amount`, `charged_currency` and `accounting_reference` settlement evidence. It validates currency and precision, and holds foreign settlements for review when ILS reporting evidence is missing. Existing replay and conflict rules apply.

### Compatibility and verification

- Corrected migration 064 preserves existing CAL owner-link commands during the backend transition. It has already been applied in production and must not be rerun for this release. Receipt review and settlement validation require no additional migration.
- Automated checks cover receipt replacement, draft reload, purchase approval and checkout separation. Owner visual review of the Osher Ad receipt, live-provider OCR and owner acceptance of the FX changes remain pending. Broader #99 work remains open.

## [2.0.0] - 2026-11-14

[Published release](https://github.com/OzAvrahami/finance-tracker/releases/tag/v2.0.0). The following notes describe its preparation checkpoint.

Prepared on 2026-11-14 from production-activation checkpoint `a8691382e98704ed470f678f7f8181234c06fa74`. Published baseline: v1.8.0. Candidate scope is #102 plus the integrated #99 manual-refund entry correction; other Unreleased entries retain their existing scope and acceptance status. All seven application-version fields are synchronized to 2.0.0 locally. This preparation is not a commit, deployment, tag or publication. See [release notes, verification and publication prerequisites](docs/history/RELEASE_2_0_0.md).

### Added

- Shopping hierarchy and catalog administration for [#102](https://github.com/OzAvrahami/finance-tracker/issues/102), with JavaScript-owned visibility and isolated HTTP/UI integration. JavaScript workflow replacements cover lists, items, purchase marking, receipts, commercial mappings and checkout through scoped atomic persistence. Migrations 060–063 retire the legacy SQL business engines and require coordinated writer, permission and application cutover. Owner-authorized production activation uses a pinned, bounded migration bundle, a temporary Shopping-only write fence, backend-only owner authorization, and matching Railway/Vercel deployments. Original product identities, historical list rows, purchase states and financial evidence are preserved. The owner waived a pre-migration backup; final owner production acceptance remains pending.

### Fixed

- Shopping category labels omit only the top-level root in shopper-facing paths, while keeping intermediate categories, neutral labels and full administration paths intact ([#102](https://github.com/OzAvrahami/finance-tracker/issues/102)). Hierarchy identities and stored values are unchanged.
- #99 manual refund entry: the ordinary expense form accepts negative amounts for new refunds and owner-editable existing expenses, including rows without a prior refund marker. Authenticated JavaScript commands derive the classification, retain exact negative expense amounts and null installments, and save through the existing atomic boundary without changing imported evidence or inflating income. Unrelated card installment schedules no longer block manual refunds; protected linked history and duplicate-review rules remain guarded. Requires forward migration 059 before the backend/frontend update; deployed 058 is unchanged. See [verification and owner handoff](docs/architecture/INGESTION_PACKAGE_1.md#manual-refund-entry-correction-2026-11-09).

### Breaking changes and operational limitations

- Shopping hierarchy schema, retired SQL functions, direct-table permissions and HTTP contracts require a coordinated database/backend/frontend upgrade. Use the production-compatible execution bundle and Shopping-only writer fence; never run disposable-only migration guards unchanged on a hosted database or roll back to an incompatible legacy backend. Production migration and application verification were recorded on 2026-11-14; this metadata preparation performs no migrations or deployment.
- Production retained 173 product identities, 85 historical list rows and purchase states, with 99 categories (74 active / 25 historical inactive), 21 list-type links, and unchanged receipt, purchase-plan and financial evidence. Initial ordinary Shopping and administrative access uses the configured owner account.
- The owner waived a verified pre-migration backup; hosted backup/restore remains unverified. No real-provider/OCR flow or irreversible real financial checkout/refund was performed for production smoke testing. Final owner production acceptance is pending.
- Settings/About will show v2.0.0 only in a frontend rebuilt and separately deployed from these metadata changes. The previously verified production artifacts still carry 1.8.0 metadata.

## [1.8.0] - Prepared (unpublished)

Prepared on 2026-10-29 under owner-authorized Strategy A on current main. This candidate includes every incremental change since published v1.7.0, including deployed #96 with full acceptance and producer activation still pending. Seven application-version fields are synchronized to 1.8.0 locally; this preparation has not been committed, deployed, tagged or published. See [scope, evidence, limitations and owner handoff](docs/history/RELEASE_1_8_0.md).

### Added

- #101: After saving a new LEGO purchase, offer an explicit Return to Collection for an existing Sold set. Confirmation reuses its UUID, replaces acquisition details from the saved receipt (including discounts/Gift/GWP rules), and atomically replaces the old transaction link. Historical edits never offer or perform a Return. Short-lived, user-bound confirmations reject stale changes and allow safe retries without saving another transaction. Confirmations expire after 15 minutes or an API restart; manual Return remains available. The confirmation store/locks require the current single API process; multiple workers require shared coordination before enabling this flow. No schema changes. Owner accepted; grouped with #100 for v1.8.0.

- #100: Add a separate Sold action and Active/Sold/All collection views. LEGO counts, collectible-minifigure counts and all price summaries now describe the active collection only. Explicit manual Return reuses the record, collects fresh acquisition details and clears the obsolete transaction link atomically, with guarded status transitions. No sale proceeds, ownership history, schema changes or transaction-based repurchase detection are introduced. Owner accepted for v1.8.0.

- #96: Add an explicit general single/batch evidence contract on `POST /api/v1/transactions`, preserving legacy and registered CAL callers. Bound requests, validate exact money and distinct date/status evidence, resolve trusted account registrations, and persist repeat-safe per-item receipts through existing atomic reconciliation. Use owner-selected confirmed billing dates for observed installments without expanding future payments or double-posting whole purchases. Migrations 052 and 053 are required; registrations remain disabled by default and explicit account cutover blocks legacy external-write bypass. Refunds, uncertain identities/mappings and unsupported evidence retain explicit review outcomes. Owner-only receipt resolution now records immutable evidence revisions, revalidates mapping/review state and safely promotes eligible pending or incomplete evidence exactly once. Changed provider references require an explicit investigated relationship; ordinary changed-content delivery still conflicts. The recorded producer inspection found missing separate original-purchase evidence for installments; producer agreement and full owner acceptance remain pending. The owner reports deployment at d610a31, matching key 052/053 functions and verified RLS/trigger/privilege boundaries, with zero general API registrations, receipts and resolutions. No general API account is enabled and no new producer activation is authorized. #96 remains open; deployment does not establish complete live CAL/Apple Pay acceptance.

### Fixed

- Authentication: replace an indefinite startup spinner when session restoration fails or stalls with a bounded Hebrew error/retry state. Preserve stored sessions and access controls, and ignore stale bootstrap results after retry, sign-in or sign-out.

- Shopping: prevent category and item suggestions from being clipped by the entry card, keep popups within the viewport and right-align the empty Hebrew category placeholder. Show matching cached catalog items immediately while bounded, scoped searches refresh in the background; preserve free-text entry, catalog identities and existing receipt/financial behavior.

Shopping/Auth acceptance covers the reviewed local loading and Shopping behavior; broader device, theme, keyboard and performance acceptance is not inferred.

### Maintenance

- Exclude SQL migration history and the full schema from GitHub language statistics; no product behavior change.

### Operational limitations

- #101 uses process-local confirmations and locks. The owner reports one Railway replica with standard Node startup; multi-worker coordination and rolling-deployment overlap are not established by that snapshot. Offers expire after 15 minutes or API restart; manual Return remains available.
- Backup unavailable — owner elected to proceed with release preparation despite the risk. Backup and recovery verification are not Passed. This decision authorizes no future destructive database operation or new migration.
- Historical unresolved FlowLink work remains under Unreleased; no native version/build change or new ingestion activation is included.

## [1.7.0] - Prepared (unpublished)

Prepared on 2026-10-16 with explicit owner approval for the reviewed Shopping UX and Settings version-display bundle. All seven application-version fields are synchronized at 1.7.0. The owner accepted only the specific Hebrew placeholder/RTL visual correction; broader functional and Settings acceptance remain pending. Code, migrations and deployment are not claimed as shipped. Prior v1.6.0 membership/history and unrelated Unreleased entries remain unchanged. See [candidate scope and evidence](docs/history/RELEASE_1_7_0.md) and [owner commit/migration handoff](docs/operations/SHOPPING_UX.md).

### Added

- Settings: a secondary “אודות המערכת” section displays the loaded frontend's version, embedded from `client/package.json` during the build. This is build metadata, not a claim that pending changes have been released.

- Shopping: compact name-first entry for every list type, scoped catalog suggestions, new items saved for future suggestions by default with an explicit list-only opt-out. Empty item-name and notes fields explicitly right-align their Hebrew placeholders; notes use general preferences copy. Optional details include editable category suggestions with atomic creation on item submission, price estimates and requirements. A shared closed unit selector beside quantity and in row editing preserves fractions and legacy units without automatic conversion; list-specific name corrections preserve catalog identity. Receipt access is secondary and remains separate from checkmarks and financial checkout. Requires forward migrations 050 then 051; implementation acceptance is pending owner review.

## [1.6.0] - Prepared (unpublished)

Prepared on 2026-10-01; candidate expanded on 2026-10-16 to #82/#83, the #84 billing-contract correction, existing #93 web changes and #95. The owner accepted shipping #95's current scope with the recorded verification limits; manual checks not performed remain unperformed. This is not formal publication. Deployment and CAL/phone activation remain separate. See [release notes and cutover prerequisites](docs/history/RELEASE_1_6_0.md).

### Added

- #95: Expand Shopping receipt review to ordered JPEG/PNG sets and multipage PDFs with configurable resource limits and progress. Require a non-empty planned list, validate the receipt merchant, suggest generic-item matches, and atomically remember accepted product mappings and check fulfilled quantities. Preserve repeated purchases, page provenance, draft corrections and separate financial checkout. Requires forward migration 049 and updated server dependencies.
- #93: Add separate summary counts for regular sets and individually catalogued collectible minifigures, full/partial set-number filtering, and a Disassembled status.
- #93: Store parent theme and optional subtheme names and display them together on collection cards.
- #84 compatibility: opt-in CAL v2 carries exact billed ILS and original FX evidence through the shared atomic ingestion path, with old/new retry compatibility and immutable provenance (Migration 047 after 045/046). Coordinated Bridge selection is scoped to exact producer/account/payment-source streams, preserving other streams' legacy delivery and frozen retries. Activation still requires matching consumer registration and explicit unsupported-event handling; real installment coverage remains unverified.
- Transactions now show compact Apple Pay/CAL source status and an owner-only pending-evidence review dialog. Explicit linking adds provenance without another expense; separate-purchase decisions reuse atomic APY commands with revision checks and durable retry identity. Safe source details preserve provider merchant text and owner descriptions (#83). Requires additive Migration 046 after 045 and the existing owner allowlist; ingestion activation remains separate.
- Opt-in CAL/Card-site ingestion on the existing external API now shares FlowLink's atomic APY reconciliation, with durable external-ID retries, conservative review of differing merchant names, preserved owner fields, and duplicate-expense protection across arrival orders (#82). Requires Migration 045 and explicit server-side account registration; unsupported accounting cases fail safely and production activation remains separate.

### Fixed

- #93: Allow refreshing set details while editing existing collection records. Ignore outdated lookup responses after changing the set number or closing the dialog.
- #83: Format Transactions amounts consistently to two decimal places in desktop/mobile rows without leaking PostgreSQL numeric scale or treating missing amounts as zero. Refine reconciliation into a compact Hebrew queue and structured purchase comparison with localized metadata and explicit financial-effect actions; preserve existing review decisions and retry safeguards.

## [1.5.0] - Prepared (unpublished)

Prepared on 2026-09-30 from #92 feature commit `13c425baec91684974ab2893407159a0b5633400`, relative to published v1.4.0. The coordinated scope is #92; unrelated experimental #90 entries remain tracked under Unreleased even though that code is present in the candidate tree. All seven product-version fields are prepared at 1.5.0. Owner acceptance covers name approval, personal-item mapping and draft persistence; it does not establish complete OCR or production verification. Integration, production migration/deployment, final release commit, tag and publication remain pending. See [release scope, notes and evidence](docs/history/RELEASE_1_5_0.md).

### Added

- #92: Separate personal shopping needs from exact commercial products. Explicit, revisioned mappings let compatible quantities from several brands fulfill one personal item while preserving every receipt occurrence and historical mapping. Name approval, personal-item linking and purchase confirmation are separate actions. Add compact bulk name proposals and linked-product management; confirmed trips drive personal-item suggestions. Forward migration 044 retains existing catalog IDs, drafts, prices and history.

- #92: Preserve receipt product codes and raw price evidence, resolve exact barcodes through the approved local catalog or cached Open Food Facts lookup, and explicitly approve full names for future lists. The compact review table now separates original unit price, whole-row discount, net unit price and final total. Durable revision-checked drafts preserve corrections and removed rows across reloads and reprocessing archives (forward migrations 042–043); lookup and draft saving do not confirm purchases or create expenses.

- #92: Shopping regular products/usual quantities and explained suggestions based only on confirmed purchases. Added optional receipt-image extraction and editable reconciliation against a preserved plan; confirmation updates purchase history without posting cash. Checkout now atomically records one expense per list under retries. Extraction requires server-side provider configuration and owner validation on real receipts. Printed receipt references now surface cross-list duplicate warnings before history confirmation and checkout, with transactional rechecks; missing identifiers remain an explicit detection limitation. Added an ordered multi-photo receipt dialog with previews, overlap review and extraction-revision safeguards (forward migration 040).

### Fixed

- #92: Normalize equivalent receipt-unit spellings without converting weight/volume/package units. Recompute unit-only conflicts for saved unconfirmed reviews without rescanning, retain raw evidence/owner corrections, and restore only exactly supported net prices.

- #92 / v1.5.0 preparation: Package the backend from repository-root context with locked server dependencies and shared calculations; make frontend installation/build settings explicit. Add clean Linux artifact validation and a controlled provider/migration cutover runbook. Live provider settings and deployment remain owner-operated prerequisites.

- #92: Add explicit same-photo reprocessing with atomic request replay, preserved correction/extraction backups and unchanged five-attempt/financial safeguards (forward migration 041). Record complete provider usage metadata and expose draft recovery in receipt details.

- #92: Make receipt review a compact RTL editable table with on-demand plan/matching details and explicit total discrepancies. Transcribe photos separately and resolve confident adjacent printed-code overlaps while preserving repeated purchases, conflicting readings and uncertain clipped lines for review.

- #92: Keep missing receipt quantities/units reviewable instead of rejecting the whole scan; require completion before confirmation. Distinguish provider/format/validation failures, clarify RTL photo ordering and selected count, and label retained draft totals after failed scans.

## [1.4.0] - Prepared (unpublished)

Prepared on 2026-09-28 from main `0bd74dc35d8d91440059acd1a460229c121fd4bd`, compared with published v1.3.1 (`c600dc036b03f5ae3f9266eb1b9de935b8683d38`). This is one Minor release of the actual repository tree, coordinated on #50; it is not completion of APY or FlowLink. All seven product-version fields are prepared at 1.4.0; FlowLink remains independently 0.1.0 / build 1. The final preparation commit, owner integration/push, deployment verification, annotated tag and publication remain pending. See [release notes and scope/evidence](docs/history/RELEASE_1_4_0.md). Older preparation records below remain historical; GitHub Releases is authoritative for publication.

### Added - accepted capabilities

- #50: Preserve Monthly Budget origin through reviewing and editing unbudgeted transactions, with a Hebrew return action to the original month and safe category/section restoration. Ordinary Transactions navigation and existing edit-return filters remain intact.
- #80 (APY-02): Add private atomic source ingestion, auditable provenance, source-scoped retry protection and conservative reconciliation/review/cancellation foundations while preserving legacy external-ID API behavior. This foundation does not complete CAL producer integration or reconciliation UI.
- #87 (FLI-02): Add owner-authorized device enrollment, single-use pairing with lost-response recovery, independently revocable digest-only credentials and restricted device status APIs.
- #88 (FLI-03): Add owner-managed multi-card bindings, stable per-binding APY sources, atomic device-authorized ingestion and Settings management. Financial ingestion remains disabled pending separately authorized verification/enablement.
- #89 (FLI-04): Add the native FlowLink foundation (0.1.0 / build 1), protected pairing recovery, device-only Keychain storage, safe device status and approved binding discovery. App distribution and full Wallet acceptance are not included.

### Included implementation - experimental / not owner-accepted

- #81 (APY-03): The dedicated Apple Shortcut HTTP adapter remains in the tree, with scoped authentication, selected-card mapping, exact ILS normalization, bounded requests and APY retry protection. Its complex Shortcut client UX was superseded by FlowLink; #81 remains Open / Verify, not owner-accepted. Keep `APPLE_PAY_INGESTION_ENABLED=false`.
- #90 (FLI-05): Include the native Wallet App Intent, approved binding selection, exact ILS normalization, protected SQLite receipts, same-payload retries and capture-status UI. Ingestion-disabled responses are held for owner review; later server enablement or app launch does not automatically submit them. Include the QR onboarding correction: local owner-web QR, friendly device labels, native scanner/confirmation and manual-code fallback.
- #90 remains Open / Verify with acceptance Pending. Configuration-time Amount/Merchant/Name mapping is owner-verified; actual Wallet-event values, real-charge posting, locked/background behavior and optical QR/enrollment review remain outstanding. Keep `FLOWLINK_INGESTION_ENABLED=false`; this release does not enable ingestion, distribute an iOS app or establish device-to-production E2E acceptance.

### Scope and operational limits

- Includes additive migrations 036-038 and architecture/rollout documentation already on main. Existing installations follow their recorded migration state; do not rerun migrations merely to change version metadata. This preparation runs no migration or deployment and changes no flag/credential/configuration.
- APY #82 CAL integration, #83 review UI and #84 integrated verification, plus FlowLink #91 E2E verification, remain unfinished. Parents #78/#85 are not completed by this release. #84 must select the appropriate later release for remaining scope; its earlier proposed v1.4.0 did not reserve the number.
- Uncommitted #64 multi-user architecture documents and all MTU implementation are excluded. Existing implementation evidence and four independently reproduced baseline Import test failures remain disclosed in the release notes; no additional test/device coverage is implied.

## [1.3.1] - Prepared (unpublished)

Prepared on 2026-09-18 after explicit owner acceptance of #49, #51 and #47. One Patch candidate, coordinated by #49, including the #51 bigint Savings-ID correction. All seven application-version fields are synchronized to 1.3.1. Commit, push, deployment, annotated tag and GitHub Release publication remain pending; this preparation date is not a publication date. Temporary preview-harness repairs are excluded. See [release notes](docs/history/RELEASE_1_3_1.md) and [verification evidence](docs/history/PATCH_1_3_1_REVIEW.md).

### Fixed

- #49: Keep long category dropdowns bounded above or below the field, with internal wheel/touch scrolling and visible keyboard selection in Add Transaction.
- #51: Restore the originating Transactions date range, filters (including bigint Savings account IDs), visible search and sorting after Save, Cancel or Back from editing, while loading fresh results.
- #47: Use the compact, contextual allocation interface for Budget deficits, preserving full/partial coverage and the separate deficit-resolution accounting operation.

## [1.3.0] - Prepared (unpublished)

Version metadata and release content prepared on 2026-09-15; this is a preparation date, not a publication date. The owner accepted SAV-01–08 and #37–#44 are completed / Done. The branch is prepared for an owner-operated commit; production migrations030–035, deployment, tagging and publication remain pending. Parent #36 and milestone v1.3.0 remain open. [GitHub Releases](https://github.com/OzAvrahami/finance-tracker/releases) is authoritative for publication state.

### Added

- SAV-08 (#44): Integrated final-schema accounting/concurrency matrix, representative029→030–035 upgrade and clean-install comparison, binary backup/restore rehearsal, one-result final SQL audit, canonical production/recovery runbook and reviewed v1.3.0 release-note draft. No new runtime behavior or migration was needed for integrated verification. SAV-07 preview and SAV-08 handoff acceptance are recorded; the separate seven-field 1.3.0 version step is now prepared. Production/publication remain unexecuted.

- SAV-07 (#43): Dashboard, Savings monthly reports and Annual Summary now separate current held Savings from period deposits, withdrawals and realized interest. Cash reconciliation distinguishes ordinary expenses, Savings deposits, returned funds and paid-out interest, with authoritative transaction filters and account navigation. Migration 035 adds one read-only aggregate RPC and extends two existing reader signatures; no new tables/views or financial write changes. Archived accounts and corrected history remain included; opening balances and capitalized interest never inflate period cash. SAV-04–06 owner acceptance is recorded; SAV-07 subsequently received owner appearance/preview acceptance; production rollout is still pending.

- SAV-06 (#42): Monthly Savings plans now support explicit automation enable/pause, due-only processing, one permanent account/nominal-month claim, manual/imported fulfillment, audited skips and restoration. Migration 034 replaces five existing functions without new relations or backfill. Cash uses the actual Jerusalem processing date; short months retain the nominal day and each invocation handles only the oldest outstanding month. The separately protected scheduler is disabled by default; no production activation or bank transfer is performed. The owner subsequently accepted SAV-04–06 on 2026-09-14; production rollout remains pending.

- SAV-05 (#41): Added named Savings destinations to Budget policies, exact funded-surplus preview/apply and explicitly confirmed month-close deposits. Migration 033 atomically records source funding/allocation out, one expense and one Savings deposit per candidate; provenance-only Budget exclusion prevents double consumption. Protected whole-transfer reversal, stale-preview/idempotency/locking checks, a cash/envelope bridge in Budget and Annual, and explicit legacy-reserve terminology preserve existing accounting. No new tables/views, automation, version bump or deployment. The owner subsequently accepted SAV-04–06; production execution remains pending.

- SAV-04 (#40): Record actual net interest inside Savings or as one new/explicitly linked checking income. Audited amount/date/account/destination corrections, all four cash/noncash conversions, cancellation and explicit restoration preserve exact earnings and historical solvency. Migration 032 replaces only the existing event engine and history reader; no new tables/views or estimated-interest execution. Savings uses the accepted Finance v3 controls; ordinary entry retains its released design. Local verification and subsequent owner appearance confirmation are recorded separately from pending production deployment.

- SAV-03 (#39): Added manual Savings deposits/withdrawals through the normal transaction form and Savings page, explicit existing-cash linkage, audited corrections/detach/reinstatement and idempotent linked/detached cancellation. Migration 031 preserves the two-table/one-view boundary; live paging/totals, account filters and basic financial refetch support the commands. SAV-02 owner acceptance is recorded separately from local automated checks. Realized interest is added by SAV-04 above; funded transfers are added by SAV-05 above; automation is added by SAV-06 above.

- SAV-01 (#37): Completed design review and integrated the canonical Savings v1.3.0 specification: two tables/one view, ten public RPCs, explicit Budget read privileges, stable correction ordering, Loan-side link protection, idempotent detached-cash cancellation, interest-conversion rules, recurrence and reserve/funded-transfer reconciliation. This SAV-01 entry records design work only; its foundation implementation is recorded separately below.

- SAV-02 (#38): Added Savings account setup, exact-money opening/summary/history APIs, Loans-based active/archive management and stored monthly settings. Migration 030 adds exactly two tables and one summary view, protected immutable history/void receipts, original-post correction ordering, Loan link integrity and explicit atomic legacy-reserve overlap retirement. Cash commands, realized-interest actions, transfers and automation remain with their later issue owners; no version bump or deployment is included.

### Changed

- SAV-02 (#38): Delivered baseline live-transaction and Budget/Annual reader filtering, service-only Budget helper privileges, read-only cancelled details and retained external-ID conflicts before cancellation commands can be enabled. Ordinary Loan/transaction accounting and historical migrations remain unchanged.

### Fixed

- SAV-03 (#39) visual review: ordinary transaction creation retains the released expense/category/charge-date defaults when category Savings roles are null. Savings actions now use shared Finance v3 controls with real navigation links; account-card spacing and typography follow Loans. The isolated full-app preview now reuses the application's HTML/font loading. Ordinary form styling, global backgrounds and the accepted Dashboard treatment are preserved. The owner subsequently accepted the corrected appearance; SAV-03 completion uses this confirmation and its existing implementation/verification evidence.

### Removed

## [1.2.0] - 2026-09-07

Application commit [c7129c5cbe016177b5c0ccac0d93d72d8fd54b4a](https://github.com/OzAvrahami/finance-tracker/commit/c7129c5cbe016177b5c0ccac0d93d72d8fd54b4a) was committed and pushed by the user; GitHub readback confirmed remote main at that SHA and successful Vercel and Railway deployment statuses. The user accepted #2 with “2 סבבה” and accepted the final #10/#27 corrections with “אושר”. All three issues are CLOSED / COMPLETED, their existing Project items are Done with P3 preserved, and milestone v1.2.0 is closed. Acceptance is user-performed, not agent browser testing. Migration 029 was separately installed and verified by the user through Supabase SQL Editor; passing preflight/postflight evidence is recorded in [the release handoff](docs/history/RELEASE_1_2_0.md). Annotated tagging and GitHub Release publication follow the user-owned workflow after this final documentation commit is pushed and its remote SHA verified. [GitHub Releases](https://github.com/OzAvrahami/finance-tracker/releases) is authoritative for publication state; this acceptance record does not require another documentation-only commit after publication.

### Added

- #2 — Added optional shopping-list store, HTTP(S) link, and calendar target date in create/edit and details, with nullable header columns in Migration 029, Hebrew validation, and omission-preserving partial updates.
- #10 — Added the nearest-ending active loan in a compact information row below the original four Loans summary cards, excluding paid loans and invalid or past end dates, using Jerusalem business dates and a stable tie-break.

### Fixed

- #27 — Removed the fixed-size violet corner bloom across Dashboard glass cards, including the monthly summary, Tasks, and Income/Expenses, preserving the sheen, semantic colors, and shared glass styling outside Dashboard.

## [1.1.1] - 2026-09-07

Finance Tracker 1.1.1 corrects the unbudgeted-expense allocation workflow so the recorded expense is a useful starting suggestion rather than a ceiling on the monthly category budget.

### Changed

- #22 — Reworked allocation around the selected category and one requested monthly amount, with an automatic proposal from available unallocated funding and progressive, explicitly selected category or Savings alternatives instead of the previous all-category input grid.

### Fixed

- #22 — Removed the expense-derived allocation ceiling. A user may now create a selected-month category budget above recorded spending when the chosen sources provide sufficient authoritative capacity; preview reports the amount needed to cover spending separately, and validation errors use actionable Hebrew copy.
- Migration 028 was applied by the user through Supabase SQL Editor on 2026-09-07. User-supplied preflight and postflight results both passed with 12 reconciled months, zero maximum delta, the corrected preview contract present, the old cap/field absent, and the consolidated 11-table/9-view boundary intact. Separately, application commit `968c6d0` deployed successfully through Vercel and Railway, and the user accepted the production behavior with “עובד נהדר”; this functional acceptance was user-performed rather than automated browser testing.

### Removed

- Removed the misleading `maximum_allocation` response field and `UNBUDGETED_RESOLUTION_EXCEEDS_ACTUAL` constraint from the current unbudgeted-allocation contract.

## [1.1.0] - 2026-09-06

Finance Tracker 1.1.0 delivers the funded-budget initiative as one coherent, exact-money monthly planning and close workflow. It adds funded envelopes, recurring and month-specific planning, carryover, Savings disposition, reallocation, deficit and unbudgeted-expense resolution, and a consolidated auditable Budget model and presentation.

### Added

- #30 — Migration 026 adds one bounded, fingerprinted command for atomically applying the current-month base override and the same recurring default through the consolidated operation/item model.

- Budget Schema Consolidation — Migration 024 adds universal root/child operation grouping, typed append-only `budget_operation_items`, a direct `budget_category_composition` read model, and operation history without changing funded balances.

- #22 — Migration 023 explicit resolution of transaction-authoritative unbudgeted expenses through zero-opening late snapshots or explicit inactive-snapshot reactivation.
- Atomic partial/full multi-source allocation from unallocated funds, eligible categories, and Savings, plus Budget-to-Transactions correction deep links.
- #23 — Migration 022 provenance-aware current-month reallocation and atomic multi-source deficit resolution, including bounded Savings withdrawals and close-preparation support for the immediately completed unclosed month.
- Budget actions for moving funded money and resolving deficits fully or partially without rewriting opening, override, carryover, disposition, or transaction history.
- #21 — Migration 021 unified unused-balance policies, explicit atomic month close, cross-month return-to-unallocated transfers, and one application-wide retained Savings reserve.
- A bounded Budget month-close panel with read-only review, deficit/unbudgeted blockers, exact per-policy totals, explicit apply, and immutable disposition history.
- #19 — Migration 020 month-specific base overrides with mutable planning configuration, immutable funded provenance, override-aware initialization, exact release safety, and current/future Asia/Jerusalem policy.
- Budget month-base editing that keeps recurring defaults, incoming carryover, other adjustments, and final funded amounts visibly separate.
- #20 — Migration 019 balanced category carryover: explicit current-month application, immutable linked source/destination provenance, exact read-only preview, bounded compensating reversal, and centralized Settings → Budget configuration.
- Budget carryover presentation that keeps the immutable base separate from incoming prior-month funds and reports blocked categories without mutating on read.
- #18 — Migration 018 recurring monthly budget defaults, a dedicated Settings → Budget configuration area, exact read-only month previews, and explicit idempotent funded initialization.
- Budget UI guidance for pending recurring defaults, exact required/unallocated/shortfall values, and a user-invoked “Apply recurring budgets” action; loading a month never applies them.

- #17 / #26 — Migration 017 funded-budget foundation: canonical ILS months, immutable category opening snapshots, append-only funding/movement/lifecycle provenance, reconciled reads, and atomic idempotent RPC commands.
- Minimum funded-budget API and client compatibility showing available, allocated, unallocated, all actual spending, and category deficits.
- Disposable PostgreSQL migration/RPC verification and a production migration review runbook.

### Changed

- #25 — Redesigned the monthly Budget presentation around four funded summary metrics, separate non-netted balances/deficits/Savings, readable category rows, and an accessible on-demand composition breakdown without changing financial contracts. The financial summary precedes the actionable unbudgeted-expense panel on desktop and mobile.
- Budget schema cleanup — Migration 025 rewrites all funded-Budget commands against consolidated operations/items and removes the eight feature-table compatibility views plus five obsolete intermediate read views. The final read layer is nine canonical views; public RPC behavior and financial values are unchanged.
- Consolidated override, carryover, month-close, reallocation, deficit-resolution, and unbudgeted-resolution provenance onto `budget_operations` and typed operation items while keeping funding, allocation, Savings, lifecycle, configuration, and transactions as separate authorities.
- Flattened `get_funded_budget_month(text)` onto the consolidated composition layer and made residual adjustments a direct classification of otherwise-unclassified movements.
- Adopted the repository's structured GitHub issue templates, release-note categories, and development workflow guidance.

- Canonical funded reads distinguish incoming/outgoing unbudgeted-resolution funding from base, carryover, reallocation/deficit resolution, and residual adjustments.
- Canonical funded reads now expose incoming/outgoing reallocation and resolution separately from base, carryover, and residual adjustments.
- Replaced the overlapping carryover toggle with one Settings → Budget policy: carry forward, move to Savings, return to next-month unallocated funds, or unconfigured. Existing enabled carryover settings migrate deterministically to carry forward.
- Carry-forward now participates in the unified close workflow while retaining Migration 019 transfer mechanics and historical provenance.
- Copy preserves destination month overrides, recurring initialization gives an exact override precedence, and pending overrides block carryover-only snapshot creation.
- The dedicated Budget settings tab lets expense categories enable, update, explicitly set to zero, or disable a recurring monthly opening amount without mixing budget controls into category metadata or rewriting established months.

- Budget compatibility `amount` and annual planned totals now represent derived final funded amounts.
- Budget removal and copy routes now preserve provenance and require destination funding rather than deleting history or inventing money.
- Funded-budget money crosses PostgreSQL, JSON, Node, and React as canonical decimal strings; authoritative mutation requests reject JSON numbers and annual compatibility aggregation uses exact minor-unit arithmetic.

### Fixed

- #30 — Migration 027 makes “this month and future” propagate through existing inherited/default future snapshots while preserving explicit month overrides and immutable openings.
- Budget inline editing now distinguishes “this month only” from “this month and future”; the latter changes both states atomically and no longer reports a recurring-only update as a changed current month.
- Restored the mobile “More” sheet above the application shell so its navigation remains visible and usable.

- #20 — Serialize carryover application against transaction writes, reject stale approved previews atomically, and preserve distinct raw and effective actual-spending provenance.
- #17 / #26 — Reject non-finite funded values and transaction actuals, reserve idempotency keys for no-op adjustments, use rollback-safe sequence restart, standardize month-first locks, and narrow legacy budget privileges.

### Removed

- Retired the eight empty feature-specific Budget write tables and the five historical canonical-reader wrapper generations. Runtime compatibility adapters preserve deployed RPC contracts without restoring independent physical ledgers.

## [1.0.0] - 2026-08-15

Finance Tracker's first stable release. It promotes the fully verified v0.9.0 baseline to stable status without introducing new product functionality solely for this release. Core personal-finance workflows are considered stable for regular use.

### Stable product surface

- Dashboard reporting, transactions, categories, payment sources, monthly budgets, and annual summaries.
- Loans and authoritative loan-payment accounting, including manual and scheduled due-loan processing.
- Spreadsheet import, the protected external transaction API, tasks, shopping lists, and Settings.
- LEGO collection and acquisition accounting with transaction synchronization and Rebrickable metadata.
- The Finance v3 RTL interface, Supabase authentication, and the verified Vercel/Railway production deployment contract.

### Changed

- Promoted the verified v0.9.0 baseline to the stable `1.0.0` product and package version.

## [0.9.0] - 2026-08-15

Finance Tracker's first formally tracked baseline, consolidating the mature pre-versioning application and its release-readiness work.

### Added

- Canonical project documentation for architecture, current status, roadmap, decisions, and release history.
- Migration 016 to canonicalize the external transaction API's `external_id` column, partial unique index, and tag-autocomplete function in repository schema history.
- Focused external-ingestion regression coverage for tag serialization, dry runs, and external-ID duplicate handling.
- Portable server test discovery and test-only non-secret environment bootstrap.
- Complete client and server example environment files.

### Changed

- External v1 tag arrays are explicitly serialized to the application's comma-separated TEXT representation before persistence.
- The canonical `get_unique_tags()` privilege boundary is service-role only rather than broadly executable through the exposed schema.
- Root, client, and server package metadata now share the `0.9.0` baseline version and the Node.js `^20.19.0 || >=22.12.0` engine contract.
- Deployment documentation now distinguishes the Vercel client configuration, provider-neutral backend hosting, and GitHub scheduler secrets.

### Fixed

- Added previously unversioned production prerequisites for the external transaction API to `full_schema.sql` and ordered migration history.
- Canonical server tests no longer discover ignored `*.local.test.js` files or require private environment secrets.
- External v1 request logging no longer emits complete financial request bodies or raw external IDs.

### Removed

- No recorded removals yet.

## Pre-versioning development history

These milestones are reconstructed from Git history and migrations. They are not releases and do not have semantic version numbers.

- **January 2026 — Application foundation.** Initial server and client foundations were established (`128dcb9`, `3646122`).
- **January–February 2026 — Transactions, import, and early LEGO support.** Core transaction entry, initial collection tracking, Rebrickable lookup, and spreadsheet import were introduced.
- **February 2026 — Major personal-finance modules.** Initial loans, Supabase authentication, budgeting, payment sources, and shopping workflows were added.
- **March 2026 — Filtering and schema evolution.** Current-month transaction filtering, loan schedule fields, future installment behavior, and broader schema references evolved.
- **May–June 2026 — Product breadth and administration.** Tasks, an external transaction API, Settings, annual summaries, shopping improvements, and richer LEGO acquisition metadata were added. Migrations 001–002 formalized category state and initial LEGO acquisition types.
- **July 2026 — Finance v2 shell.** A responsive application shell and navigation redesign became the intermediate UI architecture.
- **August 5, 2026 — Pagination and aggregation.** Migration 003 and `0887b27` introduced database-backed keyset transaction pagination and dashboard summaries.
- **August 6–10, 2026 — Finance v3 rollout.** Routed pages moved to the current tokenized glass/RTL design system.
- **August 10–11, 2026 — LEGO accounting and synchronization.** Migrations 004–007 added purchase-cost allocation, canonical Purchase/Gift/GWP semantics, images, item metadata, and transaction-to-collection synchronization.
- **August 13, 2026 — Principal-aware loan accounting.** Migrations 008–011 separated the cash ledger from authoritative loan accounting and added atomic RPCs, automatic due payments, early payoff, and corrected component reconciliation.
- **August 14, 2026 — Irregular and indexed loan history.** Migrations 012–014 added catch-up payments, provider balance snapshots, CPI metadata, and irregular historical cash events.
- **August 15, 2026 — Manual repayment workflow.** Migration 015 and `c34209a` added manual transaction-based loan repayments with reversible schedule transitions; `657e22a` prevented paid loans from appearing as new-activity options while preserving historical edit links.
