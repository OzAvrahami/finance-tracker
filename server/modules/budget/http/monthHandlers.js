'use strict';

const { getFundedBudgetMonth: budgetGetFundedBudgetMonth } = require('../reporting/fundedMonth');
const supabase = require('../../../config/supabase');
const { toCompatibilityRows: budgetToCompatibilityRows } = require('../reporting/legacyRows');
const { sendBudgetError, validateFundedMoney } = require('./validation');
const { issue } = require('../activation/executionAuthority');
const { rehearsalEnabled: incomeProcessingRehearsalEnabled } = require('../shared/localFundingEnvironment');
const { dashboardMonth: dashboardDashboardMonth } = require('../reporting/dashboard');
const { establishBudget: budgetEstablishBudget, setBudgetAmount: budgetSetBudgetAmount, removeBudget: budgetRemoveBudget } = require('../categories/commands');

// GET /api/budgets?month=2026-02
const getBudgetsByMonth = async (req, res) => {
  try {
    const { month } = req.query;
    if (!month) return res.status(400).json({ error: 'month query parameter is required' });
    const state = await budgetGetFundedBudgetMonth(supabase, month);
    res.status(200).json(budgetToCompatibilityRows(state));
  } catch (error) {
    return sendBudgetError(res, 'getBudgetsByMonth', error);
  }
};

// GET /api/budgets/funded?month=2026-02
const getFundedBudgetMonth = async (req, res) => {
  try {
    const { month } = req.query;
    if (!month) return res.status(400).json({ error: 'month query parameter is required' });
    if (req.query.dashboard==='1') {
      const {db,...principal}=req.budgetAccess;
      const rehearsal=incomeProcessingRehearsalEnabled(req.app);
      res.set('Cache-Control','private, no-store');
      const publish = rehearsal || !!await issue(db, principal, month, 'publish');
      const result = await dashboardDashboardMonth(db,principal,month,publish);
      result.dashboard.reconciliation_enabled = rehearsal || !!await issue(db, principal, month, 'review');
      return res.json(result);
    }
    const state = await budgetGetFundedBudgetMonth(supabase, month);
    return res.status(200).json(state);
  } catch (error) {
    return sendBudgetError(res, 'getFundedBudgetMonth', error);
  }
};

const getBudgetHistory = async (req, res) => {
  try {
    const { month } = req.query;
    if (!month) return res.status(400).json({ error: 'month query parameter is required' });
    const state = await budgetGetFundedBudgetMonth(supabase, month);
    return res.status(200).json({
      month: state.month,
      history: state.history || [],
      carryover_history: state.carryover_history || [],
      unused_disposition_history: state.unused_disposition_history || [],
      savings_transfer_history: state.savings_transfer_history || [],
      cash_bridge: state.cash_bridge || null,
      funding_action_history: state.funding_action_history || [],
      savings: state.savings || { balance: '0.00' },
    });
  } catch (error) {
    return sendBudgetError(res, 'getBudgetHistory', error);
  }
};

// POST /api/budgets — create or update a budget row
const upsertBudget = async (req, res) => {
  try {
    const { category_id: categoryId, month, amount, request_key: requestKey } = req.body;

    if (!categoryId || !month || amount === undefined) {
      return res.status(400).json({ error: 'category_id, month, and amount are required' });
    }
    if (!validateFundedMoney(res, 'amount', amount)) return undefined;
    if (req.budgetPrior?.state === 'committed') {
      const row = budgetToCompatibilityRows(req.budgetPrior.result)
        .find(budget => String(budget.category_id) === String(categoryId));
      return res.status(200).json(row);
    }
    const current = await budgetGetFundedBudgetMonth(supabase, month);
    const existing = (current.categories || []).find(
      (category) => String(category.category_id) === String(categoryId) && category.budget_id,
    );
    let state;
    if (!existing || req.budgetPrior?.operation_type === 'establish_budget') {
      state = await budgetEstablishBudget(req.budgetDb, {
        month,
        categoryId,
        startingAmount: amount,
        startingKind: 'manual',
        requestKey,
      });
    } else if (existing.lifecycle_state === 'inactive' && req.budgetPrior?.operation_type !== 'adjustment') {
      return res.status(409).json({
        error: 'This category has historical budget state and must be reactivated explicitly',
        code: 'BUDGET_REACTIVATION_REQUIRED',
        budget_id: existing.budget_id,
      });
    } else {
      state = await budgetSetBudgetAmount(req.budgetDb, {
        budgetId: existing.budget_id,
        targetAmount: amount,
        requestKey,
      });
    }
    const row = budgetToCompatibilityRows(state)
      .find((budget) => String(budget.category_id) === String(categoryId));
    return res.status(200).json(row);
  } catch (error) {
    return sendBudgetError(res, 'upsertBudget', error);
  }
};

// DELETE /api/budgets/:id
const deleteBudget = async (req, res) => {
  try {
    const state = await budgetRemoveBudget(req.budgetDb, {
      budgetId: req.params.id,
      requestKey: req.body?.request_key,
      reason: req.body?.reason || 'Removed through compatibility route',
    });
    return res.status(200).json({
      message: 'Budget removed; funded history was preserved',
      funded_state: state,
    });
  } catch (error) {
    return sendBudgetError(res, 'deleteBudget', error);
  }
};

module.exports = { getBudgetsByMonth, getFundedBudgetMonth, getBudgetHistory, upsertBudget, deleteBudget };
