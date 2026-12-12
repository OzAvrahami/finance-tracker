# Finance Tracker v4.0.0 — prepared, unpublished

Prepared 10 December 2026. The owner accepted the local Budget architecture and functional review and selected v4.0.0 as the coordinated Major candidate. v3.0.0 remains the latest published release. The owner reported acceptance at the delivery level. The individual acceptance-matrix rows retain their recorded local verification evidence.

## Breaking monetary API change

Budget monetary clients must authenticate, register intent before the first financial submission, and use the registered actor, command identity and canonical request fingerprint for execution and recovery. A UUID from an older client alone cannot authorize a new operation. Upgrade the API and client as a coordinated pair, account for open tabs and pending commands, and reconcile legacy bindings before reopening monetary writes.

## Included changes

- **Income-based funding and forecasts (#110).** Configure eligible income, review a three-month forecast, approve a monthly funding plan, and reconcile actual receipts. The dashboard separates posted funding, actual cash, obligations, available capacity and spending plans.
- **Funding management (#94).** Review source-linked movements, safe release amounts, adjustments, reversals and outstanding funding obligations without losing their original attribution.
- **Month close (#103).** Review income observations, blockers, carryover and Savings dispositions before close. Historical corrections retain their evidence, including the protected Savings cash leg and append-only attribution correction.
- **Budget portion of #99.** The backend and frontend now have Budget-owned module roots, narrow cross-domain contracts and enforced dependency boundaries. The shared authenticated transport preserves monetary command recovery. Includes the associated tests, architecture rule, packaging and documentation.
- **Shopping migration 063.** Rehearsal and offline generation share one exact-source verifier. The published LF source was independently requalified locally. The generator also verifies the SQL body digest. The historical raw pin and retained bundle remain evidence for the original review.

#109 and the remainder of #99 are outside this candidate. Issue #99 remains open at Verify, P1 — High. #110, #94 and #103 remain open pending production acceptance and final delivery.

## Operator and verification notes

Use the ordered 067–077 upgrade only after the deployed predecessor, writer inventory, owner bindings and restorable backup have been verified. Production forecast-funded activation and any historical production funding adjustment require distinct owner decisions. The locally qualified Shopping source does not establish the bytes historically executed in production. The independent FlowLink/ingestion cycle, intermittent Windows receipt-process failure and historical loopback transport failures remain documented.

Accepted local runs were backend 786/786, frontend 876/876, Budget and FX 42/42, Budget 7/7, Budget/Savings/ingestion 164/164, supplemental Shopping 147/147 and architecture 5/5. The initial Shopping 140/147 result remains preserved. [Acceptance matrix](../architecture/BUDGET_PHASE_10_ACCEPTANCE.md) · [Verification register](../architecture/BUDGET_STRUCTURAL_VERIFICATION.md) · [Release preparation, owner Git steps and production gates](../architecture/BUDGET_V4_RELEASE_PREPARATION.md) · [Changelog](../../CHANGELOG.md#400---prepared-unpublished)
