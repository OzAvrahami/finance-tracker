'use strict';
const { createHash } = require('node:crypto');
const { merchantKey } = require('../../../shared/shoppingMerchant.mjs');
const { isDeepStrictEqual } = require('node:util');
const { z } = require('zod');
const { planningUnit } = require('../../../shared/shoppingEntryOptions.mjs');
const { convertQuantity, mappedQuantity, unitCode } = require('../../../shared/shoppingQuantities.mjs');

const id = z.string().regex(/^[1-9]\d{0,18}$/);
const quantityText = z.string().regex(/^\d{1,12}(?:\.\d{1,3})?$/);
const quantity = z.union([z.number(), z.string()]).transform(String).pipe(quantityText);
const unit = z.string().min(1).max(200);
const countInput = z
  .object({ quantity, stock_unit: unit, revision: z.number().int().nonnegative() })
  .strict();
const additionInput = countInput.extend({
  quantity: quantity.refine(value => /[1-9]/.test(value)),
  revision: z.number().int().nonnegative().max(2147483646),
});
const adjustmentInput = additionInput.omit({ quantity: true }).extend({
  delta: z.union([z.literal(-1), z.literal(1)]),
});
const additionKey = z.string().uuid().toLowerCase();
const additionResult = countInput.extend({ id, quantity: quantityText });
const resolution = z
  .object({
    product_id: id,
    stock_quantity: quantity,
    stock_unit: unit,
    source: z.enum(['receipt', 'checkout', 'late']),
  })
  .strict();
const receiptInput = z
  .object({
    merchant: z.string().trim().min(1).max(200),
    receipt_number: z.string().trim().min(1).max(120),
    purchase_date: z.iso.date(),
    reviewed: z.literal(true),
    lines: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(200),
            catalog_item_id: id.nullable(),
            quantity,
            unit: z.string().trim().min(1).max(30),
          })
          .strict(),
      )
      .min(1)
      .max(1000),
  })
  .strict();

function receiptKey(identity, date) {
  const merchant = merchantKey(identity?.merchant);
  const number = identity?.receipt_number?.normalize('NFKC').trim().toLowerCase();
  if (!merchant || !number) return null;
  return createHash('sha256')
    .update(JSON.stringify([merchant, date, number]))
    .digest('hex');
}

function milli(value) {
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
}

function createInventoryService({ repo, catalogView, requireRule }) {
  function display(value) {
    requireRule(value >= 0n && value < 10n ** 15n, 'inventory_quantity_range');
    return (
      (value / 1000n).toString() +
      ('.' + String(value % 1000n).padStart(3, '0')).replace(/0+$/, '').replace(/^\.$/, '')
    );
  }
  function products(facts) {
    const view = catalogView(facts),
      eligible = new Map();
    for (const type of facts.listTypes.filter((t) => t.manage_inventory && t.is_active)) {
      const scope = view.visibility.forListType(type.id);
      for (const productId of scope.product_ids) {
        const product = view.product(productId),
          path = view.tree.path(product.category_id);
        if (!path.some((c) => scope.branch_ids.includes(c.id))) continue;
        if (!eligible.has(productId))
          eligible.set(productId, {
            id: productId,
            name: product.name,
            category_id: String(product.category_id),
            category: path.map((c) => c.name).join(' / '),
            category_ids: path.map((c) => c.id),
            types: [],
            stock_unit: product.stock_unit ?? planningUnit(product.default_unit),
            quantity: product.stock_quantity == null ? null : String(product.stock_quantity),
            revision: product.stock_revision ?? 0,
            last_manual_count_at: product.last_manual_count_at ?? null,
          });
        eligible.get(productId).types.push(String(type.id));
      }
    }
    return eligible;
  }

  function convert(row, stockUnit, verifiedPack, mapping) {
    // Bottles can be a legacy/custom catalog unit. An explicitly verified pack
    // of N individual items is N bottles when this product is counted by bottle.
    const countUnit = /^(bottles?|בקבוק|בקבוקים)$/i.test(stockUnit) ? 'unit' : stockUnit;
    const packageUnit = unitCode(row.unit);
    if (
      verifiedPack?.package_quantity &&
      ['pack', 'package', 'unit'].includes(packageUnit) &&
      !['pack', 'package'].includes(unitCode(stockUnit))
    ) {
      const size = convertQuantity(verifiedPack.package_quantity, verifiedPack.package_unit, countUnit);
      if (size != null) {
        const amount = milli(size) * milli(row.quantity);
        return amount % 1000n === 0n ? display(amount / 1000n) : null;
      }
    }
    if (mapping) {
      const mapped = mappedQuantity({ ...row, mapping_snapshot: mapping });
      if (!mapped) return null;
      return planningUnit(mapped.unit) === stockUnit
        ? mapped.quantity
        : convertQuantity(mapped.quantity, mapped.unit, countUnit);
    }
    if (planningUnit(row.unit) === stockUnit) return row.quantity;
    return convertQuantity(row.quantity, row.unit, countUnit);
  }

  function manualPackQuantity(facts, row, product) {
    if (!['pack', 'package'].includes(unitCode(row.unit))) return null;
    const amounts = new Set();
    for (const mapping of facts.mappings ?? []) {
      if (String(mapping.personal_item_id) !== product.id || mapping.receipt_unit !== unitCode(row.unit))
        continue;
      const commercial = facts.commercial.find(
        (c) => c.id === mapping.commercial_product_id && c.mapping_revision === mapping.revision,
      );
      if (commercial)
        amounts.add(convert(row, product.stock_unit, commercial.approved_name ? commercial : null, mapping));
    }
    // A checklist identifies the catalog product, not a particular retail SKU.
    // Different known pack sizes require a count from the owner.
    return amounts.size === 1 ? [...amounts][0] : null;
  }

  // Replanning can remove a previous contribution even when the edited line is for another product.
  function requirePurchaseCoverage(eligible, record, selectedIds) {
    const affected = [
      ...Object.keys(record.applied ?? {}),
      ...(record.pending ?? []).map(line => line.product_id),
      ...(record.lines ?? []).map(line => line.product_id),
      ...selectedIds,
    ];
    requireRule(
      eligible.size > 0 && affected.every(id => id == null || eligible.has(String(id))),
      'shopping_revision_stale',
    );
  }

  function purchaseLines(facts, rows, basis, previous = {}) {
    const eligible = products(facts),
      lines = [];
    if (basis === 'late') {
      requirePurchaseCoverage(eligible, previous, rows.map(row => row.catalog_item_id));
    } else if (!facts.listTypes.some(type => type.is_active && type.manage_inventory)) {
      return lines;
    }
    for (const [index, row] of rows.entries()) {
      const mapping = row.mapping_snapshot ?? row._commercial_effect?.mapping;
      const linked =
        row.review_link?.confirmed && facts.items?.find((i) => String(i.id) === row.review_link.list_item_id);
      const trusted = !row.match_requires_review || row.owner_edited_fields?.includes('catalog_item_id');
      const productId =
        linked?.catalog_item_id ??
        row.mapping_snapshot?.personal_item_id ??
        (trusted ? row.catalog_item_id : null);
      const product = eligible.get(String(productId));
      if (productId != null && !product) continue;
      if (basis === 'checkout' && !product) continue;
      const commercial = facts.commercial?.find(
        (c) => c.id === (mapping?.commercial_product_id ?? row.commercial_product_id),
      );
      const pack =
        commercial?.approved_name && commercial.package_quantity
          ? commercial
          : row.package_quantity
            ? row
            : row.resolved_product?.owner_approved
              ? row.resolved_product
              : null;
      const raw = String(row.quantity)
        .replace(/(\.\d*?)0+$/, '$1')
        .replace(/\.$/, '');
      let amount = null;
      if (product && quantity.safeParse(raw).success && milli(raw) > 0n) {
        const evidence = { ...row, quantity: raw };
        const verifiedMapping = String(mapping?.personal_item_id) === String(productId) ? mapping : null;
        amount = convert(evidence, product.stock_unit, pack, verifiedMapping);
        if (amount === null && basis === 'checkout') amount = manualPackQuantity(facts, evidence, product);
      }
      lines.push({
        source: basis,
        line: index,
        name: row.name,
        quantity: raw,
        unit: row.unit,
        product_id: product?.id ?? null,
        amount: amount == null ? null : display(milli(amount)),
      });
    }
    return lines;
  }

  // Compare PostgreSQL instants without losing sub-millisecond ordering.
  function micros(value) {
    const fraction = value.match(/\.(\d+)/)?.[1] ?? '';
    return BigInt(Date.parse(value)) * 1000n + BigInt(fraction.padEnd(6, '0').slice(3, 6));
  }
  // A printed date gives an upper bound, never a reason to move a purchase later.
  function receiptTime(startedAt, day) {
    if (!day) return startedAt;
    const offset = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Jerusalem', timeZoneName: 'longOffset' })
      .formatToParts(new Date(day + 'T20:00:00Z'))
      .find(part => part.type === 'timeZoneName')
      .value.slice(3);
    const endOfDay = day + 'T23:59:59.999999' + offset;
    return !startedAt || micros(endOfDay) < micros(startedAt) ? endOfDay : startedAt;
  }

  function contribution(amount, at, countedAt) {
    return at && countedAt && micros(at) <= micros(countedAt) ? 0n : amount;
  }

  function purchasePlan(facts, lines, previous = {}, startedAt = null, receipt = null) {
    // The stored start remains the checkout time. After approval, the saved receipt
    // dates both sides of a pending resolution, so it cannot reverse checkout twice.
    const previousAt = receiptTime(startedAt, previous.receipt?.purchase_date);
    const effectiveAt = receiptTime(previousAt, receipt?.purchase_date);
    const applied = {},
      changes = [],
      pending = lines.filter((l) => l.amount === null);
    const totals = new Map();
    for (const line of lines)
      if (line.amount !== null)
        totals.set(line.product_id, (totals.get(line.product_id) ?? 0n) + milli(line.amount));
    for (const productId of new Set([...totals.keys(), ...Object.keys(previous.applied ?? {})])) {
      const product = facts.products.find((p) => String(p.id) === productId);
      requireRule(product, 'shopping_product_missing');
      const old = milli(previous.applied?.[productId] ?? 0);
      let total = totals.get(productId) ?? 0n;
      // A pending receipt line may account for the remainder of a manual checkout.
      if (pending.some((l) => l.product_id === null || l.product_id === productId) && total < old) total = old;
      applied[productId] = display(total);
      const delta = contribution(total, effectiveAt, product.last_manual_count_at)
        - contribution(old, previousAt, product.last_manual_count_at);
      if (delta !== 0n)
        changes.push({
          id: productId,
          revision: product.stock_revision,
          quantity: display(milli(product.stock_quantity ?? 0) + delta),
          unit: product.stock_unit ?? planningUnit(product.default_unit),
        });
    }
    return {
      changes,
      effective_at: effectiveAt,
      record: {
        lines,
        pending,
        applied,
        receipt_key: receipt ? receiptKey(receipt, receipt.purchase_date) : (previous.receipt_key ?? null),
        image_hash: previous.image_hash ?? null,
        receipt: receipt ?? previous.receipt ?? null,
      },
    };
  }

  function confirmedPurchase(facts, operation, decision) {
    const manual = operation === 'checkout';
    const rows = manual ? decision.history_items : decision.data.items;
    if (!rows || facts.confirmed.length) return null;
    const effectiveAt = manual ? facts.db_time : receiptTime(facts.db_time, decision.data.purchase_date);
    const lines = purchaseLines(facts, rows, manual ? 'checkout' : 'receipt');
    const plan = purchasePlan(facts, lines, {}, effectiveAt);
    if (!manual && lines.length) {
      plan.record.receipt_key = receiptKey(decision.data.identity, decision.data.purchase_date);
      plan.record.image_hash = facts.receipts[0].image_hash;
    }
    return plan;
  }

  function inventoryList(facts, query) {
    const search = String(query.q ?? '')
      .trim()
      .toLocaleLowerCase();
    const status = z
      .enum(['all', 'recorded', 'unset', 'zero', 'available'])
      .parse(query.status ?? (search ? 'all' : 'recorded'));
    const catalog = [...products(facts).values()];
    const categoryIds = new Set(catalog.flatMap((p) => p.category_ids));
    function matchesStatus(product) {
      if (status === 'all') return true;
      if (product.quantity === null) return status === 'unset';
      if (status === 'recorded') return true;
      if (status === 'zero') return Number(product.quantity) === 0;
      return status === 'available' && Number(product.quantity) > 0;
    }
    const rows = catalog.filter(
      (p) =>
        (!query.type || p.types.includes(query.type)) &&
        (!query.category || p.category_ids.includes(query.category)) &&
        (!search || p.name.toLocaleLowerCase().includes(search)) &&
        matchesStatus(p),
    );
    return {
      rows,
      types: facts.listTypes
        .filter((t) => t.manage_inventory && t.is_active)
        .map((t) => ({ id: String(t.id), name: t.name })),
      categories: facts.categories
        .filter((c) => categoryIds.has(String(c.id)))
        .map((c) => ({ id: String(c.id), name: c.name })),
      purchases: facts.purchases,
    };
  }

  async function change(op, target, prepare) {
    const facts = await repo.state(op === 'purchase' ? target : null);
    const plan = prepare(facts);
    if (plan) await repo.commit(op, target, facts.token, plan);
  }

  async function applyDelta(target, input, actor, requestKey, amount) {
    const key = additionKey.parse(requestKey);
    const intent = {
      product_id: target,
      stock_unit: input.stock_unit,
      revision: input.revision,
      quantity: amount === -1000n ? '-1' : display(amount),
    };
    const facts = await repo.additionState(actor, key);
    let result, expected;
    if (facts?.replay) {
      // A retry is bound to the original actor and intent, even after subsequent counts.
      requireRule(isDeepStrictEqual(facts.replay.intent, intent), 'shopping_key_conflict');
      result = facts.replay.result;
    } else {
      requireRule(typeof facts?.token === 'string' && facts.token.length > 0, 'shopping_snapshot_invalid');
      const product = products(facts).get(target);
      requireRule(product, 'shopping_product_missing');
      requireRule(
        product.revision === input.revision && product.stock_unit === input.stock_unit,
        'shopping_revision_stale',
      );
      requireRule(product.quantity !== null, 'inventory_count_required');
      expected = display(milli(product.quantity) + amount);
      result = await repo.add(actor, key, intent, facts.token);
    }
    requireRule(
      additionResult.safeParse(result).success && result.id === target &&
        result.stock_unit === input.stock_unit && result.revision === input.revision + 1 &&
        (expected === undefined || result.quantity === expected),
      'shopping_commit_result_invalid',
    );
    return result;
  }

  return {
    eligibleProducts: products,
    confirmedPurchase,
    purchaseLines,
    purchasePlan,
    async list(query) {
      return inventoryList(await repo.state(null), query);
    },
    async purchase(target) {
      const { purchase } = await repo.state(target);
      requireRule(purchase, 'shopping_list_missing');
      const { record, ...header } = purchase;
      return {
        ...header,
        started_at: receiptTime(header.started_at, record?.receipt?.purchase_date),
        applied: record?.applied ?? {},
        pending: record?.pending ?? [],
        receipt_key: record?.receipt_key ?? null,
      };
    },
    async add(target, body, actor, requestKey) {
      const input = additionInput.parse(body);
      return applyDelta(target, input, actor, requestKey, milli(input.quantity));
    },
    async adjust(target, body, actor, requestKey) {
      const input = adjustmentInput.parse(body);
      return applyDelta(target, input, actor, requestKey, BigInt(input.delta) * 1000n);
    },
    count(target, body) {
      const input = countInput.parse(body);
      return change('count', target, (facts) => {
        const product = products(facts).get(target);
        requireRule(product, 'shopping_product_missing');
        requireRule(
          product.revision === input.revision && product.stock_unit === input.stock_unit,
          'shopping_revision_stale',
        );
        return { quantity: input.quantity, unit: product.stock_unit };
      });
    },
    setting(target, body) {
      const { enabled, revision } = z
        .object({ enabled: z.boolean(), revision: z.string().regex(/^\d+$/) })
        .strict()
        .parse(body);
      return change('setting', target, (facts) => {
        const type = facts.listTypes.find((t) => String(t.id) === target);
        requireRule(type, 'shopping_list_type_missing');
        requireRule(String(type.revision) === revision, 'shopping_revision_stale');
        return { enabled };
      });
    },
    lateReceipt(target, body) {
      const receipt = receiptInput.parse(body);
      requireRule(receiptKey(receipt, receipt.purchase_date), 'shopping_input_invalid');
      return change('purchase', target, (facts) => {
        const p = facts.purchase;
        requireRule(p?.closed && p.basis === 'checkout', 'checkout_manual_required');
        if (p.record?.receipt) {
          requireRule(isDeepStrictEqual(receipt, p.record.receipt), 'receipt_confirmation_conflict');
          return null;
        }
        requireRule(receipt.lines.every(line => milli(line.quantity) > 0n), 'shopping_input_invalid');
        return purchasePlan(
          facts,
          purchaseLines(facts, receipt.lines, 'late', p.record ?? {}),
          p.record ?? {},
          p.started_at ?? p.confirmed_at,
          receipt,
        );
      });
    },
    resolve(target, index, body) {
      const input = resolution.parse(body);
      return change('purchase', target, (facts) => {
        const p = facts.purchase,
          record = p?.record,
          line = record?.lines.find((l) => l.line === index);
        requireRule(line && milli(input.stock_quantity) > 0n, 'shopping_input_invalid');
        requireRule(line.source === input.source, 'shopping_revision_stale');
        if (line.amount !== null) {
          requireRule(
            line.product_id === input.product_id && milli(line.amount) === milli(input.stock_quantity),
            'shopping_revision_stale',
          );
          return null;
        }
        const eligible = products(facts);
        requirePurchaseCoverage(eligible, record, [input.product_id]);
        const product = eligible.get(input.product_id);
        requireRule(product.stock_unit === input.stock_unit, 'shopping_revision_stale');
        const lines = record.lines.map((l) =>
          l.line === index
            ? { ...l, product_id: input.product_id, amount: display(milli(input.stock_quantity)) }
            : l,
        );
        return purchasePlan(facts, lines, record, p.started_at ?? p.confirmed_at);
      });
    },
  };
}
module.exports = { createInventoryService };
