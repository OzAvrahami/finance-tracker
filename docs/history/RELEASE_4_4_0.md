# Finance Tracker v4.4.0 — Manual stock entry

Prepared on 2026-12-26 from the [v4.3.0 baseline](https://github.com/OzAvrahami/finance-tracker/blob/v4.3.0/docs/history/RELEASE_4_3_0.md). This Minor release includes only [manual stock entry and one-unit adjustments (#122)](https://github.com/OzAvrahami/finance-tracker/issues/122). The owner [accepted the feature in local testing](https://github.com/OzAvrahami/finance-tracker/issues/122#issuecomment-8103124738).

## Manual stock entry

- Open **מלאי ביתי** in Shopping and choose **הוספת מלאי ידנית**. The action is available even when the table is empty. Search covers all eligible products, including those hidden by the current filters.
- Create a missing product in the Shopping catalog by choosing a mapped category and stock unit. The new product is selected for its first count. Enter zero if you have none on hand. Until you record a count, the balance is unknown.
- Preview the result before saving. With five units on hand, adding three brings the balance to eight. Recording a new count of three sets the balance to three.
- Save several products in succession and review the successful entries. Manual stock changes create no shopping list, purchase, receipt or financial transaction.

## One-unit adjustments and retries

On a counted row, use **−** to remove one stock unit or **+** to add one. You cannot subtract a whole unit when less than one remains. In the quantity editor, the buttons change the draft by one unit. You can also type up to three decimal places. For example, increasing 1.125 kg by one unit gives 2.125 kg.

If a response is lost, retry the same addition or adjustment to recover its original result without applying it twice. If the stock or unit has changed, review the refreshed balance before entering a new change. Only a new count moves the time used to reconcile late receipts.

## Compatibility and upgrade

The backend requires [migration 078](https://github.com/OzAvrahami/finance-tracker/blob/6fbf156b02677102e5b0e464be7bd1049ab32e4d/server/migrations/078_inventory_stock_additions.sql) after Household Inventory migration 066. Existing balances, stock units and Shopping permissions carry forward. To enable tracking, turn on **ניהול מלאי** for the relevant list types in Shopping settings.

See the [Inventory API and persistence guide](https://github.com/OzAvrahami/finance-tracker/blob/6fbf156b02677102e5b0e464be7bd1049ab32e4d/server/modules/inventory/README.md) for quantity limits, revision checks and retry behavior.
