'use strict';

const { readReportFacts } = require('./reportFacts');
const { summarizeCash, MONTH_LABELS } = require('./reportTotals');
const money = require('../../../utils/money');

async function annualSummary(supabase, year) {
  const { budgets, transactions, cash } = await readReportFacts(supabase, year, true);
  const cashBridge = summarizeCash(cash);
  const yearNum = parseInt(year, 10);
  // Build per-month set of budgeted category_ids
  const budgetedByMonth = {};
  for (const b of budgets) {
    if (!budgetedByMonth[b.month]) budgetedByMonth[b.month] = new Set();
    if (b.category_id != null && b.lifecycle_state === 'active') {
      budgetedByMonth[b.month].add(b.category_id);
    }
  }

  // Build 12-month skeleton
  const monthlyMap = {};
  for (let m = 1; m <= 12; m++) {
    const monthStr = `${year}-${String(m).padStart(2, '0')}`;
    monthlyMap[monthStr] = {
      month: monthStr,
      label: MONTH_LABELS[m],
      planned: '0.00',
      actual: '0.00',
      budgeted_actual: '0.00',
      non_budgeted_actual: '0.00',
    };
  }

  // Aggregate planned per month and per category from budget rows
  const categoryPlanMap = {}; // category_id -> { category_id, name, icon, planned }
  for (const b of budgets) {
    if (monthlyMap[b.month]) {
      monthlyMap[b.month].planned = money.add(monthlyMap[b.month].planned, b.amount);
    }
    const catId = b.category_id;
    if (catId != null) {
      if (!categoryPlanMap[catId]) {
        categoryPlanMap[catId] = {
          category_id: catId,
          name: b.categories?.name || 'ללא שם',
          icon: b.categories?.icon || null,
          planned: '0.00',
        };
      }
      categoryPlanMap[catId].planned = money.add(categoryPlanMap[catId].planned, b.amount);
    }
  }

  // Process transactions
  let yearly_actual = '0.00';
  let budgeted_expenses = '0.00';
  let non_budgeted_expenses = '0.00';
  const actualByCat    = {}; // category_id -> total (all year, for categories table)
  const nonBudgetedByCat = {}; // for non_budgeted section

  for (const t of transactions) {
    const amount  = t.actual_spent_text;
    const txMonth = t.month;
    const catId   = t.category_id;

    yearly_actual = money.add(yearly_actual, amount);

    if (monthlyMap[txMonth]) monthlyMap[txMonth].actual = money.add(monthlyMap[txMonth].actual, amount);

    // All-year actual per category (for category table)
    if (catId != null) {
      actualByCat[catId] = money.add(actualByCat[catId] || '0.00', amount);
    }

    // Per-month budgeted check
    const isBudgeted =
      catId != null &&
      budgetedByMonth[txMonth] &&
      budgetedByMonth[txMonth].has(catId);

    if (isBudgeted) {
      budgeted_expenses = money.add(budgeted_expenses, amount);
      if (monthlyMap[txMonth]) monthlyMap[txMonth].budgeted_actual = money.add(monthlyMap[txMonth].budgeted_actual, amount);
    } else {
      non_budgeted_expenses = money.add(non_budgeted_expenses, amount);
      if (monthlyMap[txMonth]) monthlyMap[txMonth].non_budgeted_actual = money.add(monthlyMap[txMonth].non_budgeted_actual, amount);

      const nbKey = catId != null ? String(catId) : '__null__';
      if (!nonBudgetedByCat[nbKey]) {
        nonBudgetedByCat[nbKey] = {
          category_id: catId,
          name: catId != null ? (t.category_name || 'ללא שם') : 'ללא קטגוריה',
          icon: catId != null ? (t.category_icon || null) : null,
          total: '0.00',
        };
      }
      nonBudgetedByCat[nbKey].total = money.add(nonBudgetedByCat[nbKey].total, amount);
    }
  }

  // Build outputs
  const monthly = Object.values(monthlyMap)
    .sort((a, b) => a.month.localeCompare(b.month));

  const categories = Object.values(categoryPlanMap).map(c => {
    const actual  = actualByCat[c.category_id] || '0.00';
    const planned = c.planned;
    return {
      category_id: c.category_id,
      name: c.name,
      icon: c.icon,
      planned,
      actual,
      diff: money.subtract(planned, actual),
      pct_used: money.compare(planned) > 0 ? money.percentage(actual, planned) : 0,
    };
  }).sort((a, b) => money.compare(a.diff, b.diff)); // most overrun first

  const yearly_planned      = money.sum(budgets.map((budget) => budget.amount));
  const months_with_data    = monthly.filter(m => money.compare(m.actual) > 0).length;
  const months_with_budget  = Object.keys(budgetedByMonth).length;
  const monthly_average     = months_with_data > 0 ? money.divide(yearly_actual, months_with_data) : '0.00';
  const projected_year_end  = money.multiply(monthly_average, 12);

  const today        = new Date();
  const currentYear  = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  let remaining_months;
  if (yearNum < currentYear)      remaining_months = 0;
  else if (yearNum > currentYear) remaining_months = 12;
  else                            remaining_months = 12 - currentMonth;

  const remaining = money.subtract(yearly_planned, yearly_actual);
  const allowance_per_remaining_month =
    remaining_months > 0 ? money.divide(remaining, remaining_months) : null;

  const non_budgeted_by_category = Object.values(nonBudgetedByCat)
    .sort((a, b) => money.compare(b.total, a.total));

  return {
    year: yearNum,
    summary: {
      cash_bridge: { ...cashBridge, envelope_actuals: yearly_actual },
      yearly_planned,
      yearly_actual,
      remaining,
      budgeted_expenses,
      non_budgeted_expenses,
      monthly_average,
      projected_year_end,
      months_with_data,
      months_with_budget,
      allowance_per_remaining_month,
    },
    monthly,
    categories,
    non_budgeted: {
      total: non_budgeted_expenses,
      by_category: non_budgeted_by_category,
    },
  };
}

module.exports = { annualSummary };
