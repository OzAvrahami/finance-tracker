import api from '../../../services/httpClient';
import { budgetCommand } from '../commands/registeredTransport';

const budgetReceipt = (actor, key, cancel = false) => api.request({
  method: cancel ? 'post' : 'get', url: `/budgets/funded/${key.startsWith('reg1.') ? 'intents' : 'receipts'}/${key}${cancel ? '/cancel' : ''}`,
  budgetActor: actor, preserveAuthDraft: true,
});

const recoverHistoricalBudgetReceipt = (actor,key,commandType,fingerprint) => api.request({
  method:'post', url:`/budgets/funded/receipts/${key}/recover`, budgetActor:actor, preserveAuthDraft:true,
  data:{command_type:commandType,request_fingerprint:fingerprint},
});

const applySavingsSurplus = body => budgetCommand('post', '/savings/surplus', body);

const reverseSavingsSurplus = (id, body) => budgetCommand('post', `/savings/surplus/${id}/reverse`, body);

// Budget
const getBudgetsByMonth = (month) => api.get(`/budgets?month=${month}`);

const getFundedBudgetMonth = (month, { dashboard = false } = {}) =>
  api.get('/budgets/funded', { params: dashboard ? { month, dashboard: '1' } : { month } });

const getBudgetIncomeConfiguration = (ids = [], month) => api.get('/budgets/income-configuration', { params: { ids: ids.join(',') || undefined, month: month || undefined } });

const getBudgetIncomeHistory = (history,subject,before) => api.get('/budgets/income-configuration',{params:{history,subject,before}});

const saveBudgetIncomeConfiguration = (ids, month, command) => api.put('/budgets/income-configuration', { ids, month, command });

const getIncomeReconciliation = month => api.get('/budgets/forecasts/'+month+'/receipts');

const previewIncomeDecision = (month,input) => api.post('/budgets/forecasts/'+month+'/receipts/preview',input);

const recordIncomeDecision = (month,input) => budgetCommand('post','/budgets/forecasts/'+month+'/receipts/review',input);

const retryIncomeReconciliation = month => api.post('/budgets/forecasts/'+month+'/receipts/repair');

const getBudgetForecast = month => api.get('/budgets/forecasts/'+month);

const getBudgetForecastHistory = (month,before) => api.get('/budgets/forecasts/'+month+'/history',{params:{before}});

const saveBudgetForecastDraft = (month,input) => api.put('/budgets/forecasts/'+month+'/draft',input);

const previewBudgetForecast = (month,input) => api.post('/budgets/forecasts/'+month+'/preview',input);

const approveBudgetForecast = (month,input) => budgetCommand('post','/budgets/forecasts/'+month+'/approve',input);

const getBudgetFundingBreakdown = month => api.get('/budgets/funded/funding', { params: { month } });

const previewBudgetFundingAdjustment = input => api.post('/budgets/funded/funding/preview', input);

const applyBudgetFundingAdjustment = input => budgetCommand('post', '/budgets/funded/funding/adjust', input);

const addManualBudgetFunding = (data) => budgetCommand('post', '/budgets/funded/funding', data);

const initializeRecurringBudgets = (data) => budgetCommand('post', '/budgets/funded/recurring/initialize', data);

const setBudgetMonthOverride = (month, categoryId, data) => (
  budgetCommand('put', `/budgets/funded/months/${month}/categories/${categoryId}/override`, data)
);

const getBudgetMonthAndRecurringDefaultPreview = (month, categoryId, data) => (
  api.post(`/budgets/funded/months/${month}/categories/${categoryId}/override/with-recurring/preview`, data)
);

const setBudgetMonthAndRecurringDefault = (month, categoryId, data) => (
  budgetCommand('put', `/budgets/funded/months/${month}/categories/${categoryId}/override/with-recurring`, data)
);

const removeBudgetMonthOverride = (month, categoryId, data) => (
  budgetCommand('post', `/budgets/funded/months/${month}/categories/${categoryId}/override/remove`, data)
);

const reverseBudgetCarryover = (id, data) => budgetCommand('post', `/budgets/funded/carryover/transfers/${id}/reverse`, data);

const getBudgetMonthClosePreview = (month) => api.get('/budgets/funded/month-close/preview', { params: { month } });

const getHistoricalClose = month => api.get('/budgets/funded/month-close/historical',{params:{month}});

const previewHistoricalIncome = data => api.post('/budgets/funded/month-close/historical/income/preview',data);

const correctHistoricalIncome = data => budgetCommand('post','/budgets/funded/month-close/historical/income',data);

const savingsAttributionPath='/budgets/funded/month-close/historical/savings-attribution';

const previewSavingsAttribution = data => api.post(savingsAttributionPath+'/preview',data);

const applySavingsAttribution = data => budgetCommand('post',savingsAttributionPath,data);

const recloseHistoricalMonth = data => budgetCommand('post','/budgets/funded/month-close/historical',data);

const applyBudgetMonthClose = (data) => budgetCommand('post', '/budgets/funded/month-close/apply', data);

const reverseBudgetMonthClose = (id, data) => budgetCommand('post', `/budgets/funded/month-close/batches/${id}/reverse`, data);

const getBudgetReallocationPreview = (month, data) => api.post(`/budgets/funded/months/${month}/reallocations/preview`, data);

const applyBudgetReallocation = (month, data) => budgetCommand('post', `/budgets/funded/months/${month}/reallocations`, data);

const getDeficitResolutionPreview = (month, categoryId, data) => api.post(`/budgets/funded/months/${month}/categories/${categoryId}/deficit-resolution/preview`, data);

const applyDeficitResolution = (month, categoryId, data) => budgetCommand('post', `/budgets/funded/months/${month}/categories/${categoryId}/deficit-resolution`, data);

const reverseBudgetFundingAction = (id, data) => budgetCommand('post', `/budgets/funded/funding-actions/${id}/reverse`, data);

const getUnbudgetedResolutionPreview = (month, categoryId, data) => api.post(`/budgets/funded/months/${month}/categories/${categoryId}/unbudgeted-resolution/preview`, data);

const applyUnbudgetedResolution = (month, categoryId, data) => budgetCommand('post', `/budgets/funded/months/${month}/categories/${categoryId}/unbudgeted-resolution`, data);

const reverseUnbudgetedResolution = (id, data) => budgetCommand('post', `/budgets/funded/unbudgeted-resolutions/${id}/reverse`, data);

const establishFundedBudget = (data) => budgetCommand('post', '/budgets/funded/categories', data);

const adjustFundedBudget = (id, data) => budgetCommand('patch', `/budgets/funded/categories/${id}`, data);

const removeFundedBudget = (id, data) => budgetCommand('post', `/budgets/funded/categories/${id}/remove`, data);

const reactivateFundedBudget = (id, data) => budgetCommand('post', `/budgets/funded/categories/${id}/reactivate`, data);

const reverseFundedBudgetOperation = (id, data) => budgetCommand('post', `/budgets/funded/operations/${id}/reverse`, data);

const upsertBudget = (data) => budgetCommand('post', '/budgets', data);

const copyBudget = (data) => budgetCommand('post', '/budgets/copy', data);

const deleteBudget = (id, data = {}) => budgetCommand('delete', `/budgets/${id}`, data);

// Annual Summary
const getAnnualBudgetSummary = (year) => api.get('/budgets/annual-summary', { params: { year } });

const getMonthlyCategoryBreakdown = (year) => api.get('/budgets/monthly-category-breakdown', { params: { year } });

const setSettingsCategoryRecurringBudget = (id, data) => api.put(`/settings/categories/${id}/recurring-budget`, data);

const setSettingsCategoryUnusedBalancePolicy = (id, data) => api.put(`/settings/categories/${id}/unused-balance-policy`, data);

export { getCategories } from '../../../services/householdReferences';

export { getPaymentSources } from '../../../services/householdReferences';

export { getSettingsCategories } from '../../../services/householdReferences';

export { getSavingsAccounts } from '../../../services/householdReferences';

export { getSavingsSurplusPreview } from '../../../services/householdReferences';

export { budgetReceipt, recoverHistoricalBudgetReceipt, applySavingsSurplus, reverseSavingsSurplus, getBudgetsByMonth, getFundedBudgetMonth, getBudgetIncomeConfiguration, getBudgetIncomeHistory, saveBudgetIncomeConfiguration, getIncomeReconciliation, previewIncomeDecision, recordIncomeDecision, retryIncomeReconciliation, getBudgetForecast, getBudgetForecastHistory, saveBudgetForecastDraft, previewBudgetForecast, approveBudgetForecast, getBudgetFundingBreakdown, previewBudgetFundingAdjustment, applyBudgetFundingAdjustment, addManualBudgetFunding, initializeRecurringBudgets, setBudgetMonthOverride, getBudgetMonthAndRecurringDefaultPreview, setBudgetMonthAndRecurringDefault, removeBudgetMonthOverride, reverseBudgetCarryover, getBudgetMonthClosePreview, getHistoricalClose, previewHistoricalIncome, correctHistoricalIncome, previewSavingsAttribution, applySavingsAttribution, recloseHistoricalMonth, applyBudgetMonthClose, reverseBudgetMonthClose, getBudgetReallocationPreview, applyBudgetReallocation, getDeficitResolutionPreview, applyDeficitResolution, reverseBudgetFundingAction, getUnbudgetedResolutionPreview, applyUnbudgetedResolution, reverseUnbudgetedResolution, establishFundedBudget, adjustFundedBudget, removeFundedBudget, reactivateFundedBudget, reverseFundedBudgetOperation, upsertBudget, copyBudget, deleteBudget, getAnnualBudgetSummary, getMonthlyCategoryBreakdown, setSettingsCategoryRecurringBudget, setSettingsCategoryUnusedBalancePolicy };
