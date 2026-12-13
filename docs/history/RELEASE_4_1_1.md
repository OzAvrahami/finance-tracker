# Finance Tracker v4.1.1 — Bank installment review

Prepared on 2026-12-13 from [v4.1.0](https://github.com/OzAvrahami/finance-tracker/releases/tag/v4.1.0). Unpublished. Owner acceptance is pending.

## Fixed

Standalone bank expenses, direct debits, cheques, fees and explicit refunds can post through the single and bulk transaction API when their normal checks pass. A previous loan repayment or unrelated installment on the account no longer sends them to series review. Classified bank income remains supported.

## Safeguards and upgrade

Explicit installments and possible overlapping purchases still require review. The [matching rules](../architecture/UNIFIED_TRANSACTION_INGESTION.md) require evidence connecting the purchases. A fee equal to the calculated whole of an unrelated installment series can post. Normalized merchant identities, scoped aliases and verified references preserve review for possible overlaps, including legacy observations without a count. The current API has no independent purchase-series identifier. Duplicate checks and protected transactions still apply.

This patch changes the server decision for new submissions. No migration, producer change or new configuration is required. Do not resubmit previous movements to apply the fix. Replays retain their recorded decisions. Review any outstanding observations separately with their original identities.

## Local verification

Synthetic single and bulk HTTP submissions against disposable PostgreSQL included a debit, a reversing expense credit and a fee. Only the fee remained in net expenses. Retries added no cash and the historical loan records were unchanged. The backend and frontend suites and production build passed locally. No production rollout is included.
