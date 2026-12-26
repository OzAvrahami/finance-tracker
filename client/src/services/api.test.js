import { webcrypto } from 'node:crypto';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// The api module builds an axios instance and attaches a Supabase auth
// interceptor at import time. Both are stubbed so these tests exercise only the
// query-string construction.
const getMock = vi.fn(() => Promise.resolve({ data: {} }));
const postMock = vi.fn(() => Promise.resolve({ data: {} }));
const patchMock = vi.fn(() => Promise.resolve({ data: {} }));
const responseInterceptor = vi.fn();

vi.mock('../config/supabase', () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: 'synthetic-owner' }, access_token: 'synthetic-token' } } }),
      signOut: () => Promise.resolve(),
    },
  },
}));

vi.mock('axios', () => ({
  default: {
    create: () => ({
      get: getMock,
      post: postMock,
      request: ({ method, url, data }) => (method === 'patch' ? patchMock : postMock)(url, data),
      put: vi.fn(),
      patch: patchMock,
      delete: vi.fn(),
      interceptors: {
        request: { use: vi.fn() },
        response: { use: responseInterceptor },
      },
    }),
  },
}));

const {
  createFlowlinkPairing,
  cancelFlowlinkPairing,
  addManualBudgetFunding,
  applyBudgetReallocation,
  applyDeficitResolution,
  adjustFundedBudget,
  establishFundedBudget,
  getBudgetReallocationPreview,
  getDeficitResolutionPreview,
  getDashboardSummary,
  getFundedBudgetMonth,
  getTransactions,
  getShoppingCatalogItems,
  addInventoryStock,
  adjustInventoryStock,
  removeFundedBudget,
} = await import('./api');

it('invalidates mounted Shopping suggestions only after successful Shopping mutations',()=>{
 const listener=vi.fn();window.addEventListener('shopping-catalog-suggestions-changed',listener);
 const [success]=responseInterceptor.mock.calls[0];
 success({config:{method:'get',url:'/shopping/catalog-items'}});
 success({config:{method:'post',url:'/transactions'}});
 expect(listener).not.toHaveBeenCalled();
 for(const url of ['/shopping/catalog-categories','/shopping/catalog-items','/shopping/lists/1/items','/shopping/products/map']) {
  const response={config:{method:'post',url}};expect(success(response)).toBe(response);
 }
 expect(listener).toHaveBeenCalledTimes(4);window.removeEventListener('shopping-catalog-suggestions-changed',listener);
});

it('preserves catalog callers and passes cancellation and timeout options for quick entry',()=>{
 const params={list_type_id:2,limit:8};getShoppingCatalogItems(params);
 expect(getMock).toHaveBeenLastCalledWith('/shopping/catalog-items',{params});
 const signal=new AbortController().signal;getShoppingCatalogItems(params,{signal,timeout:8000});
 expect(getMock).toHaveBeenLastCalledWith('/shopping/catalog-items',{params,signal,timeout:8000});
});

it('posts stock additions with the original idempotency key and keeps the draft on auth errors', async () => {
  const body = { quantity: '0.125', stock_unit: 'kg', revision: 4 };
  const key = webcrypto.randomUUID();
  await addInventoryStock('7', body, key);
  expect(postMock).toHaveBeenLastCalledWith('/shopping/inventory/products/7/additions', body, {
    headers: { 'Idempotency-Key': key },
    preserveAuthDraft: true,
  });
});

it('posts a one-unit decrement with the caller’s replay key and stock revision', async () => {
  const body = { delta: -1, stock_unit: 'kg', revision: 5 };
  const key = webcrypto.randomUUID();
  await adjustInventoryStock('7', body, key);
  expect(postMock).toHaveBeenLastCalledWith('/shopping/inventory/products/7/adjustments', body, {
    headers: { 'Idempotency-Key': key },
    preserveAuthDraft: true,
  });
});

/** Returns the parsed query params of the most recent GET. */
function lastQuery() {
  const url = getMock.mock.calls.at(-1)[0];
  const [, qs = ''] = url.split('?');
  return Object.fromEntries(new URLSearchParams(qs));
}

describe('getTransactions query building', () => {
  beforeEach(() => {
    getMock.mockClear();
  });

  it('omits every filter when none is supplied', () => {
    getTransactions();
    expect(getMock).toHaveBeenCalledWith('/transactions');
  });

  it('sends the active date range verbatim', () => {
    getTransactions({ from: '2026-08-01', to: '2026-08-31' });
    expect(lastQuery()).toEqual({ from: '2026-08-01', to: '2026-08-31' });
  });

  it('does not convert date-only values through a timezone', () => {
    // Passing these through Date.toISOString() would shift them by the UTC
    // offset and silently move a transaction into the neighbouring day.
    getTransactions({ from: '2026-01-01', to: '2026-12-31' });
    const query = lastQuery();
    expect(query.from).toBe('2026-01-01');
    expect(query.to).toBe('2026-12-31');
    expect(query.from).not.toContain('T');
  });

  it("treats the UI's 'all' sentinel as no filter", () => {
    getTransactions({ categoryId: 'all', paymentSourceId: 'all' });
    expect(getMock).toHaveBeenCalledWith('/transactions');
  });

  it('sends concrete category and payment source ids', () => {
    getTransactions({ categoryId: 3, paymentSourceId: 10 });
    expect(lastQuery()).toEqual({ categoryId: '3', paymentSourceId: '10' });
  });

  it('omits uncategorizedOnly when false and sends it when true', () => {
    getTransactions({ uncategorizedOnly: false });
    expect(getMock).toHaveBeenCalledWith('/transactions');

    getTransactions({ uncategorizedOnly: true });
    expect(lastQuery()).toEqual({ uncategorizedOnly: 'true' });
  });

  it('trims search and omits a whitespace-only term', () => {
    getTransactions({ search: '  קפה  ' });
    expect(lastQuery()).toEqual({ search: 'קפה' });

    getTransactions({ search: '   ' });
    expect(getMock).toHaveBeenCalledWith('/transactions');
  });

  it('escapes characters that would otherwise break the query string', () => {
    getTransactions({ search: 'a&b=c?d #e' });
    // Round-tripping through URLSearchParams proves nothing was injected.
    expect(lastQuery().search).toBe('a&b=c?d #e');
  });

  it('passes the opaque cursor through verbatim', () => {
    // The cursor is issued by the server and echoed back unchanged. The client
    // must not parse it or rebuild it from parts: it carries a NUMERIC amount
    // as a decimal string, which a round-trip through JS could not preserve.
    const cursor = 'eyJ2IjoxLCJzIjoidG90YWxfYW1vdW50IiwiZCI6ImRlc2MifQ';
    getTransactions({ cursor });
    expect(lastQuery()).toEqual({ cursor });
  });

  it('url-escapes a cursor without altering its value', () => {
    const cursor = 'abc-_ZXlKMklqb3hMQ0p6SWpvaQ';
    getTransactions({ cursor });
    expect(lastQuery().cursor).toBe(cursor);
  });

  it('omits an absent cursor', () => {
    getTransactions({ cursor: null });
    expect(getMock).toHaveBeenCalledWith('/transactions');

    getTransactions({ cursor: '' });
    expect(getMock).toHaveBeenCalledWith('/transactions');
  });

  it('omits the sort when it is the server default', () => {
    getTransactions({ sortBy: 'transaction_date', sortDirection: 'desc' });
    expect(getMock).toHaveBeenCalledWith('/transactions');
  });

  it('sends a non-default sort field and direction', () => {
    getTransactions({ sortBy: 'total_amount', sortDirection: 'asc' });
    expect(lastQuery()).toEqual({ sortBy: 'total_amount', sortDirection: 'asc' });

    getTransactions({ sortBy: 'description', sortDirection: 'desc' });
    expect(lastQuery()).toEqual({ sortBy: 'description' });

    getTransactions({ sortBy: 'transaction_date', sortDirection: 'asc' });
    expect(lastQuery()).toEqual({ sortDirection: 'asc' });
  });

  it('sends limit and includeTotals', () => {
    getTransactions({ limit: 100, includeTotals: true });
    expect(lastQuery()).toEqual({ limit: '100', includeTotals: 'true' });
  });

  it('combines every filter into a single well-formed query', () => {
    getTransactions({
      from: '2026-01-01',
      to: '2026-06-30',
      categoryId: 3,
      paymentSourceId: 10,
      uncategorizedOnly: true,
      search: 'לגו',
      limit: 100,
      sortBy: 'description',
      sortDirection: 'asc',
      cursor: 'eyJ2IjoxfQ',
      includeTotals: true,
    });

    expect(lastQuery()).toEqual({
      from: '2026-01-01',
      to: '2026-06-30',
      categoryId: '3',
      paymentSourceId: '10',
      uncategorizedOnly: 'true',
      search: 'לגו',
      limit: '100',
      sortBy: 'description',
      sortDirection: 'asc',
      cursor: 'eyJ2IjoxfQ',
      includeTotals: 'true',
    });
  });
});

describe('getDashboardSummary', () => {
  beforeEach(() => {
    getMock.mockClear();
  });

  it('requests the aggregate endpoint with an explicit range', () => {
    getDashboardSummary('2026-08-01', '2026-08-31');
    expect(getMock).toHaveBeenCalledWith('/dashboard/summary', {
      params: { from: '2026-08-01', to: '2026-08-31' },
    });
  });
});

describe('funded budget API boundary', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', webcrypto);
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: (_name, fn) => Promise.resolve().then(fn) } });
    localStorage.clear();
    getMock.mockClear();
    postMock.mockClear();
    patchMock.mockClear();
  });

  it('reads the canonical month without constructing a legacy query string', () => {
    getFundedBudgetMonth('2026-08', { dashboard: true });
    expect(getMock).toHaveBeenCalledWith('/budgets/funded', { params: { month: '2026-08', dashboard: '1' } });
    getFundedBudgetMonth('2026-08');
    expect(getMock).toHaveBeenCalledWith('/budgets/funded', { params: { month: '2026-08' } });
  });

  it('uses bounded commands for funding, first allocation, adjustment, and removal', async () => {
    const funding = { month: '2026-08', amount: '100.00', source_label: 'Confirmed', request_key: 'a' };
    const first = { month: '2026-08', category_id: 2, starting_amount: '0.00', request_key: 'b' };
    const adjustment = { target_amount: '50.00', request_key: 'c' };
    const removal = { request_key: 'd' };
    await addManualBudgetFunding(funding);
    await establishFundedBudget(first);
    await adjustFundedBudget(7, adjustment);
    await removeFundedBudget(7, removal);
    expect(postMock).toHaveBeenNthCalledWith(1, '/budgets/funded/funding', funding);
    expect(postMock).toHaveBeenNthCalledWith(2, '/budgets/funded/categories', first);
    expect(patchMock).toHaveBeenCalledWith('/budgets/funded/categories/7', adjustment);
    expect(postMock).toHaveBeenNthCalledWith(3, '/budgets/funded/categories/7/remove', removal);
  });

  it('uses month-scoped preview/apply routes for reallocation and deficit resolution', async () => {
    const move = {
      source_kind: 'category', source_category_id: 1,
      destination_kind: 'category', destination_category_id: 2, amount: '10.00',
    };
    const resolution = { legs: [{ source_kind: 'savings', amount: '5.00' }] };
    await getBudgetReallocationPreview('2026-09', move);
    await applyBudgetReallocation('2026-09', { ...move, request_key: 'move-key', preview_fingerprint: 'fingerprint' });
    await getDeficitResolutionPreview('2026-09', 2, resolution);
    await applyDeficitResolution('2026-09', 2, { ...resolution, request_key: 'resolve-key', preview_fingerprint: 'fingerprint' });
    expect(postMock).toHaveBeenNthCalledWith(1, '/budgets/funded/months/2026-09/reallocations/preview', move);
    expect(postMock).toHaveBeenNthCalledWith(2, '/budgets/funded/months/2026-09/reallocations', {
      ...move, request_key: 'move-key', preview_fingerprint: 'fingerprint',
    });
    expect(postMock).toHaveBeenNthCalledWith(3, '/budgets/funded/months/2026-09/categories/2/deficit-resolution/preview', resolution);
    expect(postMock).toHaveBeenNthCalledWith(4, '/budgets/funded/months/2026-09/categories/2/deficit-resolution', {
      ...resolution, request_key: 'resolve-key', preview_fingerprint: 'fingerprint',
    });
  });
});

describe('FlowLink owner pairing API', () => {
  it('uses the authenticated instance with bounded requests and no capability in URLs', () => {
    postMock.mockClear();
    createFlowlinkPairing({ purpose: 'enroll', label: 'Noya iPhone' });
    cancelFlowlinkPairing('11111111-1111-4111-8111-111111111111');
    expect(postMock).toHaveBeenNthCalledWith(1, '/flowlink/v1/owner/pairings', { purpose: 'enroll', label: 'Noya iPhone' }, { timeout: 15000 });
    expect(postMock).toHaveBeenNthCalledWith(2, '/flowlink/v1/owner/pairings/11111111-1111-4111-8111-111111111111/cancel', {}, { timeout: 15000 });
  });
});
