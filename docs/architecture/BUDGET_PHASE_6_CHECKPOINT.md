# Phase 6 development checkpoint

## Actual receipts and whole-agora funding

The authenticated monthly forecast review served two synthetic December income transactions at exactly ₪10.005 each. The disposable database stored their sum as ₪20.010. Reading them created zero funding entries. The existing JavaScript funding planner rejected a source target of ₪10.005 with code `22023` and accepted ₪20.01. These checks characterize the accepted Phase 5 inputs and Phase 3 posting boundary. They exercise neither matching nor funded execution.

Once the first source is confirmed complete, posting the nearest agora would give the month ₪10.01 while posting only whole supported agorot would give it ₪10.00. Two completed sources at ₪10.005 each support exactly ₪20.01 in aggregate. Rounding each independently to the nearest agora would give ₪20.02. Corrections and retries must recompute from the original values, preserving each source and receipt.

The existing rounding decision concerns a historical three-month average. The strict actual-spending precision guard concerns allocation reductions. The owner subsequently approved a separate rule governing the amount that becomes spendable from realized income. Aggregate exact actual and remaining income for the reporting month, then take the mathematical floor in agorot, including for a negative signed target. Retain the exact remainder in that month. A positive remainder alone permits finalization when all other guards pass. The original transactions, spending precision guard and three-month forecast rounding keep their existing semantics.

## Reproduction

Run the following from the feature worktree with the disposable Budget test environment. The fixture launches PostgreSQL 17, Auth and PostgREST with synthetic records.

```powershell
node --test server/test/budgetActualIncomePrecision.local.test.js server/test/budgetForecast.test.js server/test/budgetFunding.test.js
```

The focused run passed 11 of 11 tests with zero skips. The previously accepted Phase 5 combined result was 154/154 after configuring the synthetic owner. Earlier limitations remain recorded in the Phase 5 handoff. At this checkpoint financial posting and the broader regression and activation checks were still pending. See the [Phase 6 handoff](BUDGET_PHASE_6_HANDOFF.md) for the subsequent implementation, full evidence and publication gate.

## Approved advance coverage

The owner confirmed that cancelling the only receipt behind a linked ₪80 advance and confirming zero remaining income removes its support. With ₪100 initially received, the month contains the original ₪80 entry and ₪20 of additional income funding. Reconciliation reduces the signed income component from +₪20 to −₪80. This preserves the manual entry and removes ₪100 of support. If allocations prevent posting the full reduction, the canonical service records the outstanding obligation.

Coverage uses the receipts and remaining expectations of the designated source. The same receipts cannot support two advance portions. A replacement receipt or reinstatement recomputes support. A separate owner decision identifies and documents a legitimate independent source before releasing an offset. The historical manual entry retains its identity.
