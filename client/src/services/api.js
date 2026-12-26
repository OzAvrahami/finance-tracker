import api from './httpClient';
import { budgetCommand } from '../features/budget/commands/registeredTransport';
import { createWorkflowTransport } from '../features/shopping/services/workflowTransport';

export const mapShoppingProduct = data => api.post('/shopping/products/map',data);
export const getPersonalItemProducts = id => api.get(`/shopping/personal-items/${id}/products`);


export const getInventory = (params, signal) => api.get('/shopping/inventory', { params, signal });
export const updateInventory = (path, data) => api.put('/shopping/inventory/' + path, data, { preserveAuthDraft: true });

const inventoryChange = (operation) => (id, data, key) =>
  api.post('/shopping/inventory/products/' + encodeURIComponent(id) + '/' + operation, data, {
    headers: { 'Idempotency-Key': key },
    preserveAuthDraft: true,
  });
export const addInventoryStock = inventoryChange('additions');
export const adjustInventoryStock = inventoryChange('adjustments');

const workflowWrite = createWorkflowTransport(api);

// Categories
export const getSavingsReport = (params) => api.get('/savings/report', { params });
export const getSavingsAccount = (id, params) => api.get(`/savings/${id}`, { params });
export const createSavingsAccount = payload => /[1-9]/.test(payload.legacy_overlap_amount || '')
  ? budgetCommand('post', '/savings', payload) : api.post('/savings', payload);
export const updateSavingsAccount = (id, payload) => api.patch(`/savings/${id}`, payload);
export const postSavingsEvent = (payload) => api.post('/savings/events', payload);
// A correction removing a previous reserve overlap supplies a registration nonce
// even when the replacement amount is zero. The backend checks the original entry.
export const correctSavingsEvent = (id, payload) => (payload.registration_nonce || /[1-9]/.test(payload.replacement?.legacy_overlap_amount || ''))
  ? budgetCommand('post', `/savings/events/${id}/correct`, payload) : api.post(`/savings/events/${id}/correct`, payload);
export const cancelSavingsEvent = (id, payload) => api.post(`/savings/events/${id}/cancel`, payload);

export const createCategory = (data) => api.post('/categories', data);

// Import file
export const uploadImportFile = (formData) => api.post('/import/preview', formData, { headers: { 'Content-Type': 'multipart/form-data' }});
export const saveImportedTransactions = (transactions, paymentSourceId) => api.post('/import/save', { transactions, payment_source_id: paymentSourceId });

// Transaction
export const createTransaction = (data) => api.post('/transactions', data);

/**
 * Fetches one filtered, keyset-paginated page of transactions.
 *
 * All filtering happens on the server. Passing no filters returns the newest
 * page of the full history, not the whole table.
 *
 * @param {object} params
 * @param {string} [params.from]              Inclusive start date, 'YYYY-MM-DD'.
 * @param {string} [params.to]                Inclusive end date, 'YYYY-MM-DD'.
 * @param {string|number} [params.categoryId] Category id, or 'all'/'' for no filter.
 * @param {string|number} [params.paymentSourceId] Payment source id, or 'all'/'' for no filter.
 * @param {boolean} [params.uncategorizedOnly]
 * @param {string} [params.search]
 * @param {number} [params.limit]
 * @param {'transaction_date'|'description'|'total_amount'} [params.sortBy]
 * @param {'asc'|'desc'} [params.sortDirection]
 * @param {string|null} [params.cursor]       Opaque cursor from a previous response.
 * @param {boolean} [params.includeTotals]    Ask for totals over the whole filtered set.
 * @returns {Promise} axios response; `res.data` is
 *   { data, pagination: { limit, hasMore, sortBy, sortDirection, nextCursor }, totals? }
 */
export const getTransactions = ({
  from,
  to,
  categoryId,
  paymentSourceId,
  savingsAccountId,
  savingsFlow,
  uncategorizedOnly,
  search,
  limit,
  sortBy,
  sortDirection,
  cursor,
  includeTotals,
} = {}) => {
  const query = new URLSearchParams();

  // Date strings are passed through verbatim. They must stay 'YYYY-MM-DD' —
  // running them through Date.toISOString() would shift them by the UTC offset
  // and silently move a transaction into the neighbouring day.
  if (from) query.set('from', from);
  if (to) query.set('to', to);

  // 'all' is the UI's "no filter" sentinel; omit it rather than sending it.
  if (categoryId && categoryId !== 'all') query.set('categoryId', String(categoryId));
  if (paymentSourceId && paymentSourceId !== 'all') query.set('paymentSourceId', String(paymentSourceId));
  if (savingsFlow && savingsFlow !== 'all') query.set('savingsFlow', savingsFlow);
  if (savingsAccountId && savingsAccountId !== 'all') query.set('savingsAccountId', String(savingsAccountId));

  if (uncategorizedOnly) query.set('uncategorizedOnly', 'true');
  if (search && search.trim()) query.set('search', search.trim());
  if (limit) query.set('limit', String(limit));

  // Sorting is applied by the database across the whole filtered set. The
  // defaults are the server's, so they are omitted rather than restated.
  if (sortBy && sortBy !== 'transaction_date') query.set('sortBy', sortBy);
  if (sortDirection && sortDirection !== 'desc') query.set('sortDirection', sortDirection);

  // The cursor is opaque: it is echoed back exactly as the server issued it.
  // Do not parse it, rebuild it, or carry its parts in separate params — its
  // contents (including a NUMERIC amount as a decimal string) are owned by
  // server/utils/transactionQuery.js.
  if (cursor) query.set('cursor', cursor);

  if (includeTotals) query.set('includeTotals', 'true');

  const qs = query.toString();
  return api.get(qs ? `/transactions?${qs}` : '/transactions');
};
export const getTags = () => api.get('/transactions/tags');
export const getTransactionById = (id) => api.get(`transactions/${id}`);
export const updateTransaction = (id, data) => api.put(`transactions/${id}`, data);
export const deleteTransaction = (id, payload) => api.delete(`/transactions/${id}`, payload ? { data: payload } : undefined);

// Dashboard aggregates — totals are computed in PostgreSQL and returned as a
// small bounded payload. The Dashboard must not sum transaction rows itself.
export const getDashboardSummary = (from, to) =>
  api.get('/dashboard/summary', { params: { from, to } });
export const getDashboardMonthlySeries = (months = 6) =>
  api.get('/dashboard/monthly-series', { params: { months } });

// Loan
export const getAllLoans = () => api.get('/loans');
export const getLoanDetails = (id) => api.get(`/loans/${id}/details`);
export const createLoan = (data) => api.post('/loans', data);

// Lego set collection
export const getLegoSets = () => api.get('/lego');
export const addLegoSet = (setData) => api.post('/lego', setData);
export const updateLegoSet = (id, setData) => api.put(`/lego/${id}`, setData);
export const confirmLegoRepurchase = (confirmationToken) => api.post('/lego/repurchases/confirm', { confirmation_token: confirmationToken });
export const deleteLegoSet = (id) => api.delete(`/lego/${id}`);
export const getLegoThemes = () => api.get('/lego/themes');
export const getLegoSetDetails = (setNum) => api.get(`/transactions/lego/details/${setNum}`);


// Shopping Lists
export const getShoppingListTypes = () => api.get('/shopping/list-types');
export const getShoppingCatalogCategories = (listTypeId) => api.get('/shopping/catalog-categories', { params: listTypeId ? { list_type_id: listTypeId } : {} });
export const createShoppingCatalogCategory = (data) => api.post('/shopping/catalog-categories', data);
export const getShoppingCatalogItems = (params, options = {}) => api.get('/shopping/catalog-items', { ...options, params });
export const getShoppingLists = (status) => api.get('/shopping/lists', { params: status ? { status } : {} });
export const getShoppingListById = (id) => api.get(`/shopping/lists/${id}`);
export const createShoppingList = (data) => workflowWrite('post', '/shopping/lists', data);
export const updateShoppingList = (id, data, context) => workflowWrite('put', `/shopping/lists/${id}`, data, context?._mutation_tokens?.['list.edit']);
export const deleteShoppingList = (id, context) => workflowWrite('delete', `/shopping/lists/${id}`, {}, context?._mutation_tokens?.['list.delete']);
export const addShoppingListItem = (listId, data, context) => workflowWrite('post', `/shopping/lists/${listId}/items`, data, context?._mutation_tokens?.['item.append']);
export const updateShoppingListItem = (listId, itemId, data, context) => workflowWrite('put', `/shopping/lists/${listId}/items/${itemId}`, data, context?._mutation_tokens?.['item.edit:'+itemId]);
export const removeShoppingListItem = (listId, itemId, context) => workflowWrite('delete', `/shopping/lists/${listId}/items/${itemId}`, {}, context?._mutation_tokens?.['item.remove:'+itemId]);
export const toggleShoppingItemPurchased = (listId, itemId, context) => workflowWrite('patch', `/shopping/lists/${listId}/items/${itemId}/toggle`, {}, context?._mutation_tokens?.['item.toggle:'+itemId]);
export const getCheckoutCandidates = (listId, q, offset = 0) =>
  api.get(`/shopping/lists/${listId}/checkout-candidates`, { params: { q, offset } });
export const checkoutShoppingList = (listId, data, context) => workflowWrite('post', `/shopping/lists/${listId}/checkout`, data, context?._mutation_tokens?.checkout);

// Annual Summary

// Settings — Categories
export const createSettingsCategory = (data) => api.post('/settings/categories', data);
export const updateSettingsCategory = (id, data) => api.put(`/settings/categories/${id}`, data);
export const deleteSettingsCategory = (id) => api.delete(`/settings/categories/${id}`);

// Settings — Payment Sources
export const getSettingsPaymentSources   = ()        => api.get('/settings/payment-sources');
export const createSettingsPaymentSource = (data)    => api.post('/settings/payment-sources', data);
export const updateSettingsPaymentSource = (id, data) => api.put(`/settings/payment-sources/${id}`, data);
export const deleteSettingsPaymentSource = (id)      => api.delete(`/settings/payment-sources/${id}`);

// Settings — Shopping List Types
export const getAdminShoppingListTypes         = ()        => api.get('/settings/shopping/list-types');
export const createAdminShoppingListType       = (data)    => workflowWrite('post','/settings/shopping/list-types',data);
export const updateAdminShoppingListType       = (id, data, context) => workflowWrite('put',`/settings/shopping/list-types/${id}`,data,context?._mutation_tokens?.['type.edit']);
export const deleteAdminShoppingListType       = (id, context) => workflowWrite('delete',`/settings/shopping/list-types/${id}`,undefined,context?._mutation_tokens?.['type.deactivate']);

// Settings — Shopping Catalog Categories
export const getAdminShoppingCatalogCategories    = ()        => api.get('/settings/shopping/catalog-categories');
export const createAdminShoppingCatalogCategory   = (data)    => api.post('/settings/shopping/catalog-categories', data);
export const updateAdminShoppingCatalogCategory   = (id, data) => api.put(`/settings/shopping/catalog-categories/${id}`, data);
export const deleteAdminShoppingCatalogCategory   = (id)      => api.delete(`/settings/shopping/catalog-categories/${id}`);

// Settings — Shopping Mapping
export const getAdminListTypeCategoryLinks  = (listTypeId)        => api.get(`/settings/shopping/list-types/${listTypeId}/categories`);
export const setAdminListTypeCategoryLinks  = (listTypeId, data)  => api.put(`/settings/shopping/list-types/${listTypeId}/categories`, data);

// Tasks
export const getTasks = (params) => api.get('/tasks', { params });
export const createTask = (data) => api.post('/tasks', data);
export const getTaskById = (id) => api.get(`/tasks/${id}`);
export const updateTask = (id, data) => api.put(`/tasks/${id}`, data);
export const deleteTask = (id) => api.delete(`/tasks/${id}`);

export default api;

// Owner gate is enforced by the isolated FlowLink backend, never by client IDs.
export const getFlowlinkDevices = cursor => api.get('/flowlink/v1/owner/devices', { params: cursor ? { cursor } : {} });
export const getFlowlinkPaymentSources = cursor => api.get('/flowlink/v1/owner/payment-sources', { params: cursor ? { cursor } : {} });
export const getFlowlinkBindings = (id, cursor) => api.get(`/flowlink/v1/owner/devices/${id}/bindings`, { params: cursor ? { cursor } : {} });
export const createFlowlinkBinding = (id, body) => api.post(`/flowlink/v1/owner/devices/${id}/bindings`, body);
export const updateFlowlinkBinding = (id, body) => api.patch(`/flowlink/v1/owner/bindings/${id}`, body);

export const createFlowlinkPairing = body => api.post('/flowlink/v1/owner/pairings', body, { timeout: 15000 });
export const cancelFlowlinkPairing = id => api.post(`/flowlink/v1/owner/pairings/${id}/cancel`, {}, { timeout: 15000 });

// Shopping planning / receipt review (#92). Upload never posts financial cash.
export const getShoppingIntelligence = id => api.get(`/shopping/lists/${id}/intelligence`);
export const saveShoppingRegular = (id,data,context) => workflowWrite('put', `/shopping/regular-products/${id}`,data,context?._mutation_tokens?.['regular.set:'+id]);
export const removeShoppingRegular = (id,context) => workflowWrite('delete', `/shopping/regular-products/${id}`,{},context?._mutation_tokens?.['regular.remove:'+id]);
export const acceptShoppingSuggestion = (id,data) => api.post(`/shopping/lists/${id}/suggestions`,data);
export const uploadShoppingReceipt = (id,files,attempt = 0, options = {}) => { const form=new FormData(); for(const file of (Array.isArray(files) ? files : [files])) form.append('receipt',file); form.append('expected_attempt',String(attempt)); if(options.reprocess_key){form.append('reprocess','true');form.append('reprocess_key',options.reprocess_key);} if(options.draft_revision != null) form.append('draft_revision',String(options.draft_revision)); if(options.review_draft) form.append('review_draft',JSON.stringify(options.review_draft)); return api.post(`/shopping/lists/${id}/receipt`,form); };
export const confirmShoppingReceipt = (id,data) => api.post(`/shopping/lists/${id}/receipt/confirm`,data);

export const getShoppingReceiptDuplicates = (id, data = {}) => api.post(`/shopping/lists/${id}/receipt/duplicates`, data);

export const saveShoppingReceiptDraft = (id,data) => api.put(`/shopping/lists/${id}/receipt/draft`,data);
export const lookupShoppingProduct = data => api.post('/shopping/products/lookup',data,{timeout:12000});
export const approveShoppingProduct = (data,context) => workflowWrite('post','/shopping/products/approve',data,context?._mutation_tokens?.['commercial.approve']);

// Owner-only safe reconciliation projections and atomic review commands.
export const getReconciliationSummary = ids => api.get("/reconciliation/summary", { params: { ids: ids.join(",") } });
export const getReconciliationPending = before => api.get("/reconciliation/pending", { params: { before } });
export const getReconciliationDetail = (kind, id) => api.get(`/reconciliation/${kind}/${id}`);
export const resolveReconciliation = (id, command) => api.post(`/reconciliation/observation/${id}/resolve`, command);

export const getShoppingReceiptProgress = id => api.get(`/shopping/lists/${id}/receipt/progress`);
export const moveShoppingReceipt = (id,data) => api.post(`/shopping/lists/${id}/receipt/move`,data);

export {
  getSavingsAccounts,
  getSavingsSurplusPreview,
  getCategories,
  getPaymentSources,
  getSettingsCategories
} from './householdReferences';

export {
  budgetReceipt,
  recoverHistoricalBudgetReceipt,
  applySavingsSurplus,
  reverseSavingsSurplus,
  getBudgetsByMonth,
  getFundedBudgetMonth,
  getBudgetIncomeConfiguration,
  getBudgetIncomeHistory,
  saveBudgetIncomeConfiguration,
  getIncomeReconciliation,
  previewIncomeDecision,
  recordIncomeDecision,
  retryIncomeReconciliation,
  getBudgetForecast,
  getBudgetForecastHistory,
  saveBudgetForecastDraft,
  previewBudgetForecast,
  approveBudgetForecast,
  getBudgetFundingBreakdown,
  previewBudgetFundingAdjustment,
  applyBudgetFundingAdjustment,
  addManualBudgetFunding,
  initializeRecurringBudgets,
  setBudgetMonthOverride,
  getBudgetMonthAndRecurringDefaultPreview,
  setBudgetMonthAndRecurringDefault,
  removeBudgetMonthOverride,
  reverseBudgetCarryover,
  getBudgetMonthClosePreview,
  getHistoricalClose,
  previewHistoricalIncome,
  correctHistoricalIncome,
  previewSavingsAttribution,
  applySavingsAttribution,
  recloseHistoricalMonth,
  applyBudgetMonthClose,
  reverseBudgetMonthClose,
  getBudgetReallocationPreview,
  applyBudgetReallocation,
  getDeficitResolutionPreview,
  applyDeficitResolution,
  reverseBudgetFundingAction,
  getUnbudgetedResolutionPreview,
  applyUnbudgetedResolution,
  reverseUnbudgetedResolution,
  establishFundedBudget,
  adjustFundedBudget,
  removeFundedBudget,
  reactivateFundedBudget,
  reverseFundedBudgetOperation,
  upsertBudget,
  copyBudget,
  deleteBudget,
  getAnnualBudgetSummary,
  getMonthlyCategoryBreakdown,
  setSettingsCategoryRecurringBudget,
  setSettingsCategoryUnusedBalancePolicy
} from '../features/budget/services/budgetApi';
