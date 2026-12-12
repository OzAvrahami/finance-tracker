# Phase 9 local checkpoint · legacy baseline replacement and historical disposition review

Branch `feat/budget-income-funding` in `D:\code\finance-tracker-worktree\budget-income-funding` remains at `e9e1881e44ad909b870e99bd182a942e362fdaca`. At entry, all 41 modified tracked and 110 untracked paths in the accepted Phase 8 handoff were present. The owner accepted Phase 8 locally. Phase 9 remains in progress.

## Verified source-linked replacement

The existing forecast review exposes the designated owner's explicitly assigned import operations. Select the original funding entry, enter a reason, inspect the net effect and explicitly approve the forecast. Under the existing gate this financial command is executable only in a disposable rehearsal. Unassigned provenance, foreign/unrecognized entries, duplicate selections, an already replaced entry, unresolved legacy overlap, unresolved receipt decisions or a changed forecast block execution. A normal manual addition never acquires legacy status through its description.

`server/services/budgetLegacyFunding.js` resolves original entries and checks their verified operation bindings. `budgetForecast.js` verifies the draft, receipt evidence, scope and reason. `budgetFunding.js` calculates one change against both the retired support and the previously recorded income target. The existing registered forecast write atomically persists the immutable approval, verified import IDs and amounts, the new source target, signed posted delta, obligation and receipt. Reconciliation subsequently compares actual income with the full income target already recorded.

Proposed migration 075 extends two existing fact readers to return assigned import bindings, approved replacement history and source links. Existing function grants, signatures, RLS, locks and persistence transactions are retained. The original legacy opening is preserved. A coordinated application/schema change and writer fence will require separate deployment authorization. Pre-075 evidence is insufficient to select and execute an import replacement. A post-write rollback must preserve the replacement snapshots and receipts and keep all affected writers fenced until their ability to interpret the replacement has been verified.

| December rehearsal | Verified ILS |
|---|---:|
| Original import | 40,172.00 |
| Replacement approved income | 28,297.00 |
| Incoming category carryover / return to free funding | 25,802.12 / 1,961.05 |
| Original posted / allocated / free | 67,935.17 / 65,474.12 / 2,461.05 |
| Net support change / safe posted debit | −11,875.00 / −2,461.05 |
| Final posted / supported | 65,474.12 / 56,060.17 |
| Outstanding / spendable | 9,413.95 / 0.00 |

The disposable integration test created the carryover and return through an authenticated prior-month close. It checked the original entry, transfer amounts and financial record counts after the replacement. Saving a fresh draft invalidated a previously registered confirmation against the older review. The rejected command left the import and funding intact. An injected receipt failure rolled back approval and funding. Identical concurrent commands recovered the same approval. The reconciliation worker did not post that source a second time. A subsequent independent ₪9,000 reduced the obligation to ₪413.95 with zero spendable capacity. A further ₪500 cleared it and left ₪86.05 spendable. Allocation stayed at ₪65,474.12. A subsequent approved revision to ₪28,500 posted only the ₪203 income-source change; the original import remained replaced exactly once and spendable capacity became ₪289.05. A separate domain fixture verified that retiring ₪100 against ₪20 posted and a preserved independent ₪80 deduction produces a signed target of −₪80, zero posted and spendable funding, and an ₪80 Budget obligation.

For local owner review, open the selected month's **תחזית הכנסות**, then **תיקון מימון היסטורי**. Inspect the operation and entry IDs, select the verified source, enter a reason, and open **סקירת השפעה**. Compare the supported target, safe ledger change, allocations and funding gap before considering the separate confirmation. [Desktop](evidence/budget-phase-9/legacy-light-1366.png) · [Mobile](evidence/budget-phase-9/legacy-dark-390.png).

## Historical correction decision

The first historical policy test creates a canonical ₪100 close returning unused funding to the next month's unallocated Budget and then fully reverses it. The owner changes the category's global policy to a named Savings account. A ₪30 late expense retains its original source-month date. The original immutable operation item names the return-to-unallocated policy. The current close facts name the Savings account. Both paths now identify exactly ₪70 eligible, but one affects Budget funding alone and the other would require a real Savings deposit, transaction link, payment details and fresh confirmation. Ordinary re-close stayed blocked and the test recorded zero Savings deposits.

The authorization requires preserving intervening owner decisions. It does not establish the effective date of the new category policy for re-closing this earlier month. The owner was asked whether to retain the original destination, expressly select between original and current, or apply current policy with explicit review. The recommended rule is to retain the recorded historical destination, check that it is still available, and block an invalid destination. No new re-close or compensating-write endpoint has been activated.

The dependent work includes review of closed-month changes and approved receipt decisions, downstream dependency and Savings impact, guarded compensating operations, linked atomic re-close (including zero-transfer), replay and rollback, the historical review UI, and complete Phase 9 regression and owner evidence. The accepted Phase 8 blocker workflow and forecast publication gate remain in place.

## Local verification

- `budgetHistoricalFunding.local.test.js` exercises the normal authenticated API, Chromium, service scope, synthetic PostgreSQL upgrade/rollback, and settlement. `budgetHistoricalPolicy.local.test.js` reproduces the financial decision described above.
- The selected Budget blocker, four-disposition upgrade, forecast HTTP, forecast browser and browser recovery group passed 10/10. The full #103 acceptance matrix and prior evidence remain in the [Phase 8 handoff](BUDGET_PHASE_8_HANDOFF.md).
- Shopping 066 before and after Budget 067–075 produced the same disposable schema catalog digest `7e2969bccf8729756a68a206faa2a1d0`. Both possible migration orders used the unchanged Shopping proposal.
- Historical results remain on record, including migration 064 Windows CRLF, the unexplained ingestion failure, the archived FX adapter mismatch, intermittent Shopping/mixed-suite failures, the Phase 7 connection reset and the initial Phase 8 close result of 10/11. Disposable results provide no information about actual production state.

## GitHub and release / version gate

[Verified local progress on #110](https://github.com/OzAvrahami/finance-tracker/issues/110#issuecomment-7526675835). #94 retains separate signed-funding evidence and #103 retains the eight independent UX criteria. The broader #99 remains outside local phase acceptance.

- Release impact — Yes, coordinated Budget funding and historical correction.
- SemVer impact — Major due to the authenticated monetary command API.
- Candidate release — Pending (TBD) under #110.
- Grouping / included release candidate — Pending (TBD) under #110 with #94, #103 and the Budget portion of #99.
- CHANGELOG status — Updated under Unreleased.
- Version-bump status — Deferred to separate owner-led release preparation.
- Publication status — Out of scope.
- Owner verification / acceptance status — Pending Phase 9 and individual Issue review.

Phase 10 remains unauthorized. Production ownership, migration ledger/definitions, external writers, client cutover, recovery rehearsal and any individual production financial correction require separate verification and authorization.

## Checkpoint inventory

The inventory contains 41 modified tracked files and 117 untracked files. All 151 Phase 8 paths remain, and the index is empty. The seven additional paths are this checkpoint, the desktop and mobile screenshots, `server/migrations/075_budget_historical_funding_facts.sql`, `server/services/budgetLegacyFunding.js`, `server/test/budgetHistoricalFunding.local.test.js` and `server/test/budgetHistoricalPolicy.local.test.js`.

Previously modified paths updated during this slice are `CHANGELOG.md`, `docs/architecture/BUDGET_PHASE_1_CATALOG.json`, `server/full_schema.sql`, `server/services/budgetForecast.js`, `server/services/budgetFunding.js`, `server/test/budgetCloseEffects.local.test.js`, `server/test/budgetFunding.test.js`, `client/src/pages/Budget/BudgetForecast.jsx`, `client/src/pages/Budget/BudgetFundingManagement.jsx` and `client/src/pages/Budget/BudgetOverview.jsx`. The Phase 8 upgrade assertion still checks the complete 074 SQL at its exact schema boundary.

The canonical server runner initially recorded 765 passing checks and one process failure in `shoppingReceiptWorkflow.test.js`. A second run reproduced the process failure, and the first isolated invocation also exited early. The subsequent TAP diagnostic completed all 10 Shopping checks; the final canonical suite passed 774/774. The original process failure remains unexplained. The first frontend run had 871/876 passing, with four 5-second timeouts and one Settings spy assertion. No assertions or application timeout limits were changed to rerun these suites.

The final canonical server invocation including the added negative-target regression passed **775/775**. The single-worker full frontend rerun passed **876/876** across 64 files with the original timeouts and assertions. A preliminary desktop/mobile rehearsal stopped at the mobile checkbox; the verified keyboard path exercises the checkbox, required reason, impact review and RTL layout at both widths. The latest December run additionally verified stale draft rejection and a later forecast revision. Fresh-schema historical-policy reproduction and the 074-to-075 financial upgrade both passed. The remaining full Phase 9 end-to-end suites, including the multi-month historical correction and controlled re-close tests, are pending the disposition decision and implementation.

Verified #110, #94 and #103 remain Open / In Progress and #99 remains Open / Verify, P1 — High. No production inspection, production correction, staging, commit, push, merge, deployment or version change occurred.

## Continuation after the owner disposition decision

The owner approved preserving the recorded historical disposition and destination. The accepted local legacy replacement slice remains the baseline. The [Phase 9 handoff](BUDGET_PHASE_9_HANDOFF.md) records the resulting historical re-close, cross-month compensation, downstream and Savings safeguards, migration 076 and the verification runs. Phase 9 owner review remains pending.
