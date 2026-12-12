'use strict';

const { readReportFacts } = require('./reportFacts');
const { MONTH_LABELS } = require('./reportTotals');
const money = require('../../../utils/money');

async function monthlyCategoryBreakdown(supabase, year) {
  const { budgets, transactions } = await readReportFacts(supabase, year);
  const months = [];
  const monthLabels = [];
  for (let m = 1; m <= 12; m++) {
    const ms = `${year}-${String(m).padStart(2, '0')}`;
    months.push(ms);
    monthLabels.push(MONTH_LABELS[m]);
  }

  // Build budget map: budgetMap[catKey][month] = amount
  // catKey is String(category_id)
  const budgetMap = {};
  const catMeta   = {}; // catKey -> { name, icon, is_budgeted_any_month }

  for (const b of budgets) {
    const key = b.category_id != null ? String(b.category_id) : '__null__';
    if (!budgetMap[key]) budgetMap[key] = {};
    budgetMap[key][b.month] = money.add(budgetMap[key][b.month] || '0.00', b.amount);
    if (!catMeta[key]) {
      catMeta[key] = {
        category_id: b.category_id,
        name: b.categories?.name || 'ללא שם',
        icon: b.categories?.icon || null,
        is_budgeted_any_month: true,
      };
    }
  }

  // Build actual map: actualMap[catKey][month] = amount
  // Expense transactions with null category_id OR missing joined category → '__null__' key
  const actualMap = {};

  for (const t of transactions) {
    const amount = t.actual_spent_text;
    const txMonth = t.month;

    // A transaction is "uncategorized" if category_id is null OR joined category is missing
    const isCategorized = t.category_id != null && t.category_name != null;
    const key = isCategorized ? String(t.category_id) : '__null__';

    if (!actualMap[key]) actualMap[key] = {};
    actualMap[key][txMonth] = money.add(actualMap[key][txMonth] || '0.00', amount);

    // Register meta for categories that only appear in transactions (unbudgeted)
    if (!catMeta[key]) {
      catMeta[key] = {
        category_id: isCategorized ? t.category_id : null,
        name: isCategorized ? (t.category_name || 'ללא שם') : 'ללא קטגוריה',
        icon: isCategorized ? (t.category_icon || null) : null,
        is_budgeted_any_month: false,
      };
    }
  }

  // Ensure the '__null__' row is always named correctly
  if (catMeta['__null__']) {
    catMeta['__null__'].name = 'ללא קטגוריה';
    catMeta['__null__'].icon = null;
  }

  // Collect all category keys: union of budgeted + actual
  const allKeys = new Set([...Object.keys(budgetMap), ...Object.keys(actualMap)]);

  // Build per-category rows
  const rows = [];
  for (const key of allKeys) {
    const meta = catMeta[key];
    const monthCells = {};
    let yearlyPlanned = '0.00';
    let yearlyActual  = '0.00';
    let hasAnyPlanned = false;

    for (const m of months) {
      const planned = budgetMap[key]?.[m] ?? null;
      const actual  = actualMap[key]?.[m] ?? '0.00';
      const diff    = planned !== null ? money.subtract(planned, actual) : null;

      monthCells[m] = { planned, actual, diff };

      if (planned !== null) { yearlyPlanned = money.add(yearlyPlanned, planned); hasAnyPlanned = true; }
      yearlyActual = money.add(yearlyActual, actual);
    }

    rows.push({
      category_id: meta.category_id,
      name: meta.name,
      icon: meta.icon,
      is_budgeted_any_month: meta.is_budgeted_any_month,
      months: monthCells,
      yearly: {
        planned: hasAnyPlanned ? yearlyPlanned : null,
        actual: yearlyActual,
        diff: hasAnyPlanned ? money.subtract(yearlyPlanned, yearlyActual) : null,
      },
    });
  }

  // Sort: budgeted first (by yearly actual desc), then unbudgeted (by yearly actual desc),
  // '__null__' (ללא קטגוריה) always last
  rows.sort((a, b) => {
    const aIsNull = a.category_id === null;
    const bIsNull = b.category_id === null;
    if (aIsNull && !bIsNull) return 1;
    if (!aIsNull && bIsNull) return -1;
    if (a.is_budgeted_any_month !== b.is_budgeted_any_month) {
      return a.is_budgeted_any_month ? -1 : 1;
    }
    return money.compare(b.yearly.actual, a.yearly.actual);
  });

  // Build totals row: planned = sum of budgeted categories; actual = ALL actual
  const totals = { months: {}, yearly: { planned: '0.00', actual: '0.00', diff: '0.00' } };
  for (const m of months) {
    let mPlanned = '0.00';
    let mActual  = '0.00';
    for (const row of rows) {
      const cell = row.months[m];
      if (cell.planned !== null) mPlanned = money.add(mPlanned, cell.planned);
      mActual = money.add(mActual, cell.actual);
    }
    totals.months[m] = { planned: mPlanned, actual: mActual, diff: money.subtract(mPlanned, mActual) };
    totals.yearly.planned = money.add(totals.yearly.planned, mPlanned);
    totals.yearly.actual = money.add(totals.yearly.actual, mActual);
  }
  totals.yearly.diff = money.subtract(totals.yearly.planned, totals.yearly.actual);

  return { year: parseInt(year, 10), months, monthLabels, rows, totals };
}

module.exports = { monthlyCategoryBreakdown };
