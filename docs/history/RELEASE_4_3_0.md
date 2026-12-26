# Finance Tracker v4.3.0 — Household Inventory

Prepared on 2026-12-26 from the [v4.2.0 baseline](https://github.com/OzAvrahami/finance-tracker/blob/v4.2.0/docs/history/RELEASE_4_2_0.md). This Minor release includes only [Household Inventory (#109)](https://github.com/OzAvrahami/finance-tracker/issues/109). The owner accepted the feature in local testing.

## Household Inventory

- In Shopping settings, turn on **ניהול מלאי** for the list types you want to track. A product shared by several list types has one household balance.
- Open **מלאי ביתי** in Shopping to search by product name or filter by list type, category and stock status. An uncounted product stays distinct from one you counted as zero.
- Enter the quantity on hand in the product’s stock unit. Confirmed checkouts and approved receipts update the balance. Checking off an item or saving a receipt draft leaves stock unchanged.
- Review unmatched products and uncertain unit conversions before adding them to stock. For example, a receipt for 750 g of flour adds 0.75 kg when the product is tracked in kilograms.

## Late receipts

Attach a reviewed receipt to a closed manual purchase to correct its quantities without changing the linked expense. If checkout recorded two units and the receipt shows three, only one more unit is added when both events follow the last count.

A receipt dated before the latest count contributes no additional stock. If checkout added those units after the count, approval reverses that addition once. Resolving a pending line or retrying the same approval preserves the count. Receipt dates use the Israeli calendar day in `Asia/Jerusalem`.

## Compatibility and upgrade

The backend requires [migration 066](https://github.com/OzAvrahami/finance-tracker/blob/b9fcf2b4e040c561da464c42e1c2e3a3dd70972c/server/migrations/066_household_inventory.sql) after Shopping migration 065. Tracking starts disabled for every list type and existing products start without a count. Disabling tracking preserves saved counts. Inventory uses the existing Shopping authentication and household permissions.

See the [Inventory API and persistence guide](https://github.com/OzAvrahami/finance-tracker/blob/b9fcf2b4e040c561da464c42e1c2e3a3dd70972c/server/modules/inventory/README.md) for coverage, stock units, retries and conflict handling.
