# Household Inventory API

Inventory shares the Shopping household and uses the existing Express authentication and owner authorization. Send the Supabase session in `Authorization: Bearer <access-token>`. All paths below start with `/api/shopping/inventory`. Writes use JSON and require `X-Shopping-Contract: hierarchy-v1` in the active production application. Keep the session on the authorized client. Responses use `Cache-Control: no-store`.

## Ownership and integration

Inventory owns household counts, eligibility, unit conversion, purchase effects and corrections. Its only backend entry point is `server/modules/inventory/index.js`. Shopping owns catalog visibility, authenticated actors, owner policy, receipt and checkout commands, and HTTP error responses.

`shopping/shared/inventory.js` calls `createInventory` once per workflow with the workflow's Supabase client and six functions. `catalogView(facts)` supplies the category tree, visibility and product lookup. `identity(value)` validates route IDs. `authenticatedActor(request)` reads the verified user and `authorize({ actor, operation })` must return true. `requireRule(condition, code)` and `repositoryError(error, { committing })` preserve Shopping's domain and persistence error handling. Inventory imports no other backend domain. Both domains use the repository's shared unit and merchant helpers.

The returned interface has four operations.

- `createRouter()` builds the Inventory handlers for Shopping to mount after its authentication, contract and body-size checks.
- `eligibleProducts(facts)` returns a product map for receipt validation.
- `confirmedPurchase(facts, operation, decision)` plans a new checkout or reviewed receipt from the same Shopping snapshot. A null plan leaves the ordinary Shopping command in charge.
- `confirm(command, plan)` submits both effects in one RPC. Shopping keeps ownership of replay, response validation and commit error handling.

Within Inventory, `inventoryService.js` plans and validates changes, `inventoryRepository.js` handles RPCs, and `http/inventoryRouter.js` maps HTTP calls to service operations. Callers outside Inventory use the entry point. Tests can exercise individual implementations with injected dependencies.

## Verification and image contents

From `server/`, run `node --test test/inventory.test.js test/inventoryArchitecture.test.js`. The standard server runner discovers both files. They cover planning, authenticated requests with a fake client, error mapping, the dependency graph and the image allowlist. They require no database.

The root `Dockerfile.backend` copies `server/` and `shared/` with their relative paths intact. The root `.dockerignore` allows the four Inventory runtime files above and Shopping's existing shared directory. Documentation, tests, fixtures and migrations stay outside the image. When adding a runtime file, update the allowlist and the image test together.

The standard runner excludes `*.local.test.js`. With Docker available, run `node --test test/inventoryImage.local.test.js` to build the backend image, check its Inventory files and load the Shopping router without network access in the test container. The separate `inventory.local.test.js` exercises database integration.

## Read and count

`GET /` returns `rows`, `types`, `categories` and `purchases`. IDs are decimal strings. Each row represents one catalog product, even if multiple list types include it. The scope is the union of the active, explicitly mapped branches of active list types with Manage inventory enabled. Active descendants and newly added products participate immediately. The implicit neutral category is outside those branches.

| Query parameter | Meaning |
| --- | --- |
| `q` | Case-insensitive product-name substring. A nonempty search includes never-counted products by default. |
| `type` | List-type ID. |
| `category` | Category ID, including its descendants. |
| `status` | `recorded`, `all`, `unset`, `zero` or `available`. Explicit status takes precedence. The default without search is `recorded`. |

For example, a row returned by `GET /?q=מים` can be:

```json
{"id":"42","name":"מים","category_id":"9","category":"משקאות / מים","category_ids":["3","9"],"types":["1","2"],"stock_unit":"unit","quantity":null,"revision":0,"last_manual_count_at":null}
```

`null` means quantity unset. A quantity of `"0"` is an explicit zero and appears in the default view. Non-null quantities are decimal strings. Use the returned stock unit for every count. Inventory initially offers the catalog planning unit, falling back to `unit`. The first balance stores the unit on the product so subsequent edits to the default planning unit cannot reinterpret that balance.

`PUT /products/42` sets an absolute household count. Send the stock unit and revision from the row the user counted. Supply a nonnegative decimal, with at most 12 integral and three fractional digits. Decimal strings preserve the precise value. A successful write returns HTTP 204 and records the database time of the count.

```json
{"quantity":"2","stock_unit":"unit","revision":4}
```

After a stale revision or an interrupted submission, read the row again. Review its quantity, revision and count timestamp before issuing another absolute count. Reusing an old revision cannot overwrite a later edit.

`PUT /list-types/1` accepts `{"enabled":true,"revision":"3"}` and returns 204. Read the type's revision from the existing `GET /api/settings/shopping/list-types` endpoint. Disabling coverage hides products that have no other enabled branch. Saved counts survive changes to branch coverage.

## Manual stock additions and one-unit adjustments

`POST /products/42/additions` adds to a known balance. Send a new UUID in the `Idempotency-Key` header for each intentional addition. Use the current row's stock unit and revision. The quantity is a positive increment with up to 12 integral and three fractional digits.

```json
{"quantity":"3","stock_unit":"unit","revision":4}
```

With five units on hand, this request returns HTTP 200 and the saved result below. The same quantity sent to the absolute count endpoint would set the balance to three.

```json
{"id":"42","quantity":"8","stock_unit":"unit","revision":5}
```

`POST /products/42/adjustments` moves the balance by exactly one stock unit. Send a numeric `delta` of `1` or `-1` with the same revision, unit and idempotency rules. The result has the same shape as an addition. For example, this request reduces eight units to seven.

```json
{"delta":-1,"stock_unit":"unit","revision":5}
```

The server rejects a decrement below zero with HTTP 400 (`inventory_quantity_range`). An unset balance requires an explicit first count, which can be zero. Both operations leave the last manual count timestamp intact so later receipt corrections still use the original count boundary. Neither creates a list, purchase, receipt or financial transaction.

After an uncertain response, retry the identical command with the same key and authenticated account. An exact retry returns the original result even after subsequent changes. Read the current balance again before another entry. A reused key with a different product, quantity, revision or unit returns HTTP 409 (`shopping_key_conflict`). A stale revision or unit also returns 409. Reload and review the new amount before issuing a different command.

## Purchase evidence

Only confirmed manual checkout and reviewed receipt approval submit initial stock evidence. Both use the existing Shopping writer and the Inventory plan in one PostgreSQL transaction. The original confirmed purchase, balance changes and the Inventory application record commit or roll back together. A checkout following a confirmed receipt reuses that purchase. List creation, checkbox changes, uploads and drafts have no stock effect.

Direct metric conversions preserve the dimension, such as 750 g to 0.75 kg. Reviewed package contents and verified commercial mappings can convert one pack to six individual units. Unknown matches and conversions remain pending. An owner can confirm a line's catalog match and its total stock-unit quantity after the purchase. Prices and expense amounts are independent of stock quantities.

`GET /purchases/75` returns the purchase identified by its Shopping list ID. Example after a receipt:

```json
{
  "list_id":"75","basis":"receipt","purchase_date":"2026-12-02","confirmed_at":"2026-12-02T10:00:00+00:00",
  "started_at":"2026-12-02T10:00:00+00:00","closed":true,"receipt_key":null,
  "applied":{"42":"6"},
  "pending":[{"source":"receipt","line":2,"name":"קמח","quantity":"1","unit":"שקית","product_id":null,"amount":null}]
}
```

`applied` is the purchase quantity already accounted for per product. This includes quantities covered by a subsequent absolute count. `started_at` records the purchase time used by Inventory. An earlier receipt date places it no later than the end of that day in Israel. Purchases predating the migration have empty Inventory records until explicitly reconciled. The Inventory overview includes pending lines and closed manual purchase summaries for selecting the intended purchase.

`PUT /purchases/75/lines/2` resolves a pending line. Use its stored zero-based line number and source (`receipt`, `checkout` or `late`). Send the **total purchased quantity for this line** in the product's stock unit. Success and exact replay return 204. Competing resolutions require a fresh read. Before changing a line, Inventory checks the selected product and all known products in the saved lines, pending matches and previous contributions. If any have lost coverage, the request returns HTTP 409 (`shopping_revision_stale`) without changing the purchase or balances. Restore coverage and retry the same resolution.

```json
{"source":"receipt","product_id":"53","stock_unit":"kg","stock_quantity":"0.75"}
```

`PUT /purchases/75/receipt` approves a late, transcribed receipt for the specified **closed manual purchase**. The owner reviews the complete receipt, including off-list and unmatched lines. Quantities are positive and each unit describes the receipt line. Use `null` for an unresolved catalog match. Include merchant, printed number and date to identify the receipt. Success returns 204.

```json
{
  "reviewed":true,"merchant":"חנות לדוגמה","receipt_number":"10292","purchase_date":"2026-12-02",
  "lines":[{"name":"מים","catalog_item_id":"42","quantity":"3","unit":"unit"}]
}
```

A new late receipt requires current Inventory coverage. Every selected product and every previously applied or pending product with a known ID must still be covered, even if the receipt omits it. An unrelated enabled type cannot supply that coverage. A failed check returns HTTP 409 (`shopping_revision_stale`) before saving any line or reserving the receipt number. Restore coverage or correct the selection and retry. Unmatched lines and uncertain conversions stay pending. An exact retry of an approved receipt returns 204 even if coverage has since changed.

When both purchase times follow the last count, two units previously applied and three units on the late receipt produce a delta of one. A complete replacement can also reduce a previous contribution. While unresolved lines might explain an earlier manual quantity, that quantity is retained until resolution. A newer count covers the earlier purchase's delta and its application record advances without changing on-hand stock. If a receipt predates a count but checkout added stock after that count, approval removes only the checkout addition. The receipt contributes no new stock for that product. Pending resolutions reuse the saved receipt date, so they neither repeat the reversal nor add stock already covered by a count. Same-day receipts use the earlier of checkout time and the end of the printed day in Asia/Jerusalem. A repeat of the same receipt is idempotent. The closed checkout and its optional transaction reference retain their original values.

## Errors

Failures use the Shopping JSON error contract, for example `{"code":"shopping_revision_stale","error":"shopping_revision_stale"}`.

| HTTP | Meaning and client action |
| --- | --- |
| 400 | Malformed ID, invalid quantity, key, unit, filter or payload. For `inventory_count_required`, record an opening count first. |
| 401 / 403 | Missing/invalid session or authenticated caller outside the authorized household. |
| 404 | Unknown purchase, list type or product outside Inventory coverage. |
| 409 | Stale revision or stock unit, conflicting receipt evidence, duplicate identity, or a target other than a closed manual purchase. Read the product or purchase before retrying. |
| 413 / 426 | Request exceeds the Shopping body limit or requires the current Shopping contract header. |
| 428 | A stock addition or adjustment requires an `Idempotency-Key` header. |
| 503 | Maintenance, temporary database contention or uncertain commit outcome. Read the affected record, then retry the identical purchase operation if needed. |

## Persistence

Apply `server/migrations/066_household_inventory.sql` after migration 065. Existing products begin unset, and every list type starts with Manage inventory disabled. The migration adds columns to the three existing Shopping tables. The service-role RPCs persist JavaScript plans. They serialize Inventory writers and validate the Shopping snapshot or Inventory token under lock. Database uniqueness protects reviewed receipt identities and image hashes. Public browser roles have no execute grant on the Inventory RPCs.

Manual additions and adjustments require [migration 078](../../migrations/078_inventory_stock_additions.sql) after 066. The service checks current catalog coverage. The database serializes stock changes with Inventory writers, verifies the snapshot, unit and revision, then saves the change and the actor's replay record in one transaction. Only the service role can invoke the addition RPCs. The local integration suite covers concurrent delivery, rollback, replay after a newer count and late receipt reconciliation.
