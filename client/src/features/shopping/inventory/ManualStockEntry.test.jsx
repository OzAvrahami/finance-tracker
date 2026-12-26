import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PageHeaderContext } from '../../../context/PageHeaderContext';
import api, { addInventoryStock, getInventory, updateInventory } from '../../../services/api';
import InventoryPage from './InventoryPage';

vi.mock('../../../services/api', () => ({
  default: { defaults: { baseURL: 'http://localhost:5050/api' }, request: vi.fn() },
  getInventory: vi.fn(), updateInventory: vi.fn(), addInventoryStock: vi.fn(),
}));

const flour = { id: '7', name: 'קמח', category: 'אפייה', stock_unit: 'kg', quantity: '5', revision: 4 };
const sugar = { ...flour, id: '8', name: 'סוכר', stock_unit: 'g', quantity: null, revision: 0 };
const data = { rows: [], types: [{ id: '2', name: 'בית' }], categories: [], purchases: [] };
const button = name => screen.getByRole('button', { name });
const label = name => screen.getByLabelText(name);
const change = (name, value) => fireEvent.change(label(name), { target: { value } });
const choose = id => change('מוצר לעדכון', id);
const search = 'חיפוש בכל מוצרי המלאי';
const count = 'שמירת הספירה';
const add = 'שמירת ההוספה';
let inventory;

beforeEach(() => {
  vi.resetAllMocks();
  inventory = { ...data, rows: [flour, sugar] };
  getInventory.mockImplementation(async params => ({ data: params.status === 'all' ? inventory : data }));
  updateInventory.mockResolvedValue({});
  addInventoryStock.mockResolvedValue({ data: { ...flour, quantity: '8', revision: 5 } });
});

afterEach(() => {
  vi.unstubAllEnvs();
  api.defaults.baseURL = 'http://localhost:5050/api';
});

async function open() {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <PageHeaderContext.Provider value={{ setPageHeader: vi.fn() }}>
        <InventoryPage />
      </PageHeaderContext.Provider>
    </MemoryRouter>,
  );
  await screen.findByText(/אין מוצרים בתצוגה זו/);
  await user.click(button('הוספת מלאי ידנית'));
  return user;
}

it('opens in the empty RTL view and finds uncounted products independently of table filters', async () => {
  const user = await open();
  expect((await screen.findByLabelText(search)).closest('[dir]')).toHaveAttribute('dir', 'rtl');
  expect(getInventory).toHaveBeenCalledWith({ status: 'all' }, expect.any(AbortSignal));
  change('חיפוש מוצר', 'קמח');
  change('מצב מלאי', 'available');
  change(search, 'סוכ');
  expect(screen.queryByRole('option', { name: /קמח/ })).toBeNull();
  choose('8');
  expect(label('הוספה למלאי')).toBeDisabled();
  expect(screen.getByText(/ספירה ראשונה/)).toBeVisible();
  await user.click(label('ספירה חדשה'));
  expect(button(count)).toBeDisabled();
  change(/כמות שנספרה/, '0');
  expect(screen.getByText('מלאי לאחר השמירה · 0 גרם')).toBeVisible();
  inventory = { ...inventory, rows: [flour, { ...sugar, quantity: '0', revision: 1 }] };
  await user.click(button(count));
  expect(updateInventory).toHaveBeenCalledExactlyOnceWith('products/8', {
    quantity: '0', stock_unit: 'g', revision: 0,
  });
  expect(await screen.findByLabelText(search)).toHaveFocus();
  expect(label('חיפוש מוצר')).toHaveValue('קמח');
  expect(label('מצב מלאי')).toHaveValue('available');
  choose('8');
  expect(label('הוספה למלאי')).toBeEnabled();
  expect(screen.getByText('סוכר · ספירה · 0 גרם')).toBeVisible();
});

it('explains disabled inventory without exposing the create or save actions', async () => {
  inventory = { ...data, types: [] };
  await open();
  expect(await screen.findByText(/כדי להוסיף מלאי/)).toHaveTextContent(/בהגדרות הקניות/);
  expect(screen.queryByLabelText(search)).toBeNull();
  expect(api.request).not.toHaveBeenCalled();
});

it('previews addition versus replacement explicitly, validates decimals, and resets across products', async () => {
  const user = await open();
  await screen.findByLabelText(search);
  choose('7');
  expect(screen.getByText(/מלאי נוכחי 5/)).toHaveTextContent('ק״ג');
  expect(label('ספירה חדשה')).not.toBeChecked();
  await user.click(label('הוספה למלאי'));
  for (const invalid of ['0', '-1', '0.0001', '1e2', '999999999999']) {
    change(/כמות להוספה/, invalid);
    const message = invalid === '0' ? /גדולה מאפס/ :
      invalid === '999999999999' ? /כמות המלאי המרבית/ : /הכמות אינה תקינה/;
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(button(add)).toBeDisabled();
    fireEvent.submit(button(add).form);
  }
  expect(addInventoryStock).not.toHaveBeenCalled();
  change(/כמות להוספה/, '3');
  expect(screen.getByText('מלאי לאחר השמירה · 8 ק״ג')).toBeVisible();
  await user.click(label('ספירה חדשה'));
  expect(screen.getByText('מלאי לאחר השמירה · 3 ק״ג')).toBeVisible();
  choose('8');
  await user.click(label('ספירה חדשה'));
  expect(label(/כמות שנספרה/)).toHaveValue('');
  expect(button(count)).toBeDisabled();
});

it('blocks repeat submissions, replays only the frozen addition and reads fresh stock for the next entry', async () => {
  let reject, reload;
  addInventoryStock.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
  const user = await open();
  await screen.findByLabelText(search);
  choose('7');
  await user.click(label('הוספה למלאי'));
  change(/כמות להוספה/, '3');
  await user.click(button(add));
  expect(button(add)).toBeDisabled();
  fireEvent.submit(button(add).form);
  expect(addInventoryStock).toHaveBeenCalledTimes(1);
  const [id, body, key] = addInventoryStock.mock.calls[0];
  expect(id).toBe('7');
  expect(body).toEqual({ quantity: '3', stock_unit: 'kg', revision: 4 });
  expect(key).toMatch(/^[a-f0-9-]{36}$/);
  reject(new Error('response lost'));
  const retry = await screen.findByRole('button', { name: 'ניסיון חוזר לאותה הוספה' });
  expect(label('מוצר לעדכון')).toBeDisabled();
  expect(label(/כמות להוספה/)).toBeDisabled();
  expect(button('סיום')).toBeDisabled();
  getInventory.mockImplementation(async params => params.status !== 'all' ? { data } :
    new Promise(resolve => { reload = resolve; }));
  await user.click(retry);
  expect(addInventoryStock).toHaveBeenCalledTimes(2);
  expect(addInventoryStock.mock.calls[1]).toEqual([id, body, key]);
  expect(screen.queryByRole('button', { name: add })).toBeNull();
  expect(screen.getByText('קמח · הוספה · 8 ק״ג')).toBeVisible();
  // A replay may predate a subsequent count. Use the new snapshot for the next write.
  reload({ data: { ...data, rows: [{ ...flour, quantity: '0.1', revision: 6 }, sugar] } });
  await screen.findByLabelText(search);
  choose('7');
  await user.click(label('הוספה למלאי'));
  change(/כמות להוספה/, '0.2');
  expect(screen.getByText('מלאי לאחר השמירה · 0.3 ק״ג')).toBeVisible();
  choose('8');
  await user.click(label('ספירה חדשה'));
  change(/כמות שנספרה/, '750');
  await user.click(button(count));
  expect(screen.getByText('סוכר · ספירה · 750 גרם')).toBeVisible();
  expect(screen.getByText('קמח · הוספה · 8 ק״ג')).toBeVisible();
});

it.each([409, 503])('rechecks a failed count (%i) without resubmitting or carrying grams into kg', async status => {
  const user = await open();
  await screen.findByLabelText(search);
  choose('8');
  await user.click(label('ספירה חדשה'));
  change(/כמות שנספרה/, '750');
  updateInventory.mockRejectedValueOnce({ response: { status } });
  inventory = { ...data, rows: [{ ...sugar, stock_unit: 'kg', quantity: '1', revision: 6 }] };
  await user.click(button(count));
  await screen.findByText(/מלאי נוכחי 1/);
  await user.click(label('ספירה חדשה'));
  expect(label(/כמות שנספרה · ק״ג/)).toHaveValue('');
  expect(button(count)).toBeDisabled();
  expect(updateInventory).toHaveBeenCalledTimes(1);
  expect(addInventoryStock).not.toHaveBeenCalled();
});

function mockShopping(isolated = false) {
  const category = (id, name, parent = []) => ({ id, name, effective_active: true, path: [...parent, { id, name }] });
  const parent = category('4', 'מזון');
  const categories = [parent, category('5', 'אפייה', parent.path), category('-99', 'ללא קטגוריה'),
    category('6', 'ניקיון'), { ...category('7', 'ישן', parent.path), effective_active: false }];
  const writes = [];
  api.request.mockImplementation(async request => {
    const marker = isolated ? { 'x-shopping-isolated': 'shopping102-test' } : { 'x-shopping-contract': 'hierarchy-v1' };
    const headers = { etag: '"scope"', 'x-shopping-catalog-revision': '12', ...marker };
    if (request.method === 'POST') {
      writes.push(request);
      if (writes.length === 1) throw new Error('response lost');
      return { headers, data: { id: '9', name: 'מלח' } };
    }
    const path = request.url;
    if (path.startsWith('/shopping/category-tree')) return { headers, data: categories };
    if (path.endsWith('/list-types')) return { headers, data: [...data.types, { id: '3' }] };
    if (path.endsWith('/visibility')) return { headers, data: {
      list_type_active: true, branch_ids: path.includes('/2/') ? ['4'] : ['6'],
      category_ids: ['4', '5', '-99', '6', '7'],
    } };
    return { headers, data: [] };
  });
  return writes;
}

it.each(['application', 'isolated'])('%s catalog creates in mapped branches and retries creation and refresh independently', async mode => {
  const isolated = mode === 'isolated';
  vi.stubEnv('VITE_SHOPPING_ADMIN_INTEGRATION', isolated ? '1' : '0');
  if (isolated) api.defaults.baseURL = '/api';
  inventory = data;
  const writes = mockShopping(isolated);
  const user = await open();
  await screen.findByLabelText(search);
  change(search, 'מלח');
  await user.click(button('יצירת מוצר חדש'));
  expect(await screen.findByLabelText(/שם המוצר החדש/)).toHaveValue('מלח');
  expect([...label(/קטגוריה למוצר/).options].map(o => o.value)).toEqual(['', '4', '5']);
  change(/קטגוריה למוצר/, '5');
  change('יחידת המלאי', 'g');
  await user.click(button('יצירת המוצר ובחירתו'));
  const retry = await screen.findByRole('button', { name: 'ניסיון חוזר ליצירת המוצר' });
  expect(label(/שם המוצר החדש/)).toBeDisabled();
  expect(button('ביטול')).toBeDisabled();
  expect(writes[0]).toMatchObject({ url: '/settings/shopping/catalog-items',
    data: { name: 'מלח', category_id: '5', default_unit: 'g', is_active: true },
    headers: { 'If-Match': '"scope"', 'Idempotency-Key': expect.any(String) },
  });
  getInventory.mockImplementation(async params => {
    if (params.status === 'all') throw new Error('reload failed');
    return { data };
  });
  await user.click(retry);
  expect(writes).toEqual([writes[0], writes[0]]);
  expect(await screen.findByText('מלח · נוצר בקטלוג')).toBeVisible();
  getInventory.mockResolvedValue({ data: { ...data, rows: [{ ...sugar, id: '9', name: 'מלח' }] } });
  await user.click(await screen.findByRole('button', { name: 'רענון מוצרים' }));
  await waitFor(() => expect(label('מוצר לעדכון')).toHaveValue('9'));
  expect(label('הוספה למלאי')).toBeDisabled();
  expect(writes).toHaveLength(2);
  expect(updateInventory).not.toHaveBeenCalled();
  expect(addInventoryStock).not.toHaveBeenCalled();
});

it('rejects application responses in the isolated fixture without falling back or writing', async () => {
  vi.stubEnv('VITE_SHOPPING_ADMIN_INTEGRATION', '1');
  api.defaults.baseURL = '/api';
  const writes = mockShopping();
  const user = await open();
  await user.click(await screen.findByRole('button', { name: 'יצירת מוצר חדש' }));
  await screen.findByRole('alert');
  expect(api.request).toHaveBeenCalledTimes(4);
  expect(writes).toHaveLength(0);
  expect(screen.queryByLabelText(/שם המוצר החדש/)).toBeNull();
});

it.each([
  ['0', '/api'],
  ['1', 'http://127.0.0.1:5050/api'],
  ['1', 'https://foreign.example/api'],
])('refuses mismatched integration flag %s and gateway %s before requesting catalog data', async (flag, baseURL) => {
  vi.stubEnv('VITE_SHOPPING_ADMIN_INTEGRATION', flag);
  api.defaults.baseURL = baseURL;
  const user = await open();
  await user.click(await screen.findByRole('button', { name: 'יצירת מוצר חדש' }));
  await screen.findByRole('alert');
  expect(api.request).not.toHaveBeenCalled();
});

it('requires a fresh decision after a stale addition and sends a new key with the updated revision', async () => {
  addInventoryStock.mockRejectedValueOnce({ response: { status: 409 } });
  const user = await open();
  await screen.findByLabelText(search);
  choose('7');
  await user.click(label('הוספה למלאי'));
  change(/כמות להוספה/, '3');
  inventory = { ...data, rows: [{ ...flour, revision: 5, quantity: '9' }] };
  await user.click(button(add));
  await screen.findByText(/מלאי נוכחי 9/);
  expect(screen.getByRole('alert')).toHaveTextContent(/המלאי השתנה/);
  expect(label('הוספה למלאי')).not.toBeChecked();
  await user.click(label('הוספה למלאי'));
  expect(label(/כמות להוספה/)).toHaveValue('');
  expect(addInventoryStock).toHaveBeenCalledTimes(1);
  change(/כמות להוספה/, '1');
  addInventoryStock.mockResolvedValue({ data: { ...flour, quantity: '10', revision: 6 } });
  await user.click(button(add));
  expect(await screen.findByText('קמח · הוספה · 10 ק״ג')).toBeVisible();
  const [first, second] = addInventoryStock.mock.calls;
  expect(second[1]).toEqual({ quantity: '1', revision: 5, stock_unit: 'kg' });
  expect(second[2]).not.toBe(first[2]);
});

it('blocks catalog writes when Shopping denies access and allows returning to stock entry', async () => {
  api.request.mockRejectedValue({ response: { status: 403, data: { code: 'shopping_forbidden' } } });
  const user = await open();
  await user.click(await screen.findByRole('button', { name: 'יצירת מוצר חדש' }));
  expect(await screen.findByText(/אין הרשאה/)).toBeVisible();
  expect(api.request.mock.calls.every(([request]) => !request.method)).toBe(true);
  await user.click(button('ביטול'));
  expect(label('מוצר לעדכון')).toBeEnabled();
});

it('steps the manual decimal preview by whole units without saving until confirmed', async () => {
  const user = await open();
  await screen.findByLabelText(search);
  choose('7');
  await user.click(label('הוספה למלאי'));
  const up = label('הגדלת הכמות ביחידה אחת');
  const down = label('הקטנת הכמות ביחידה אחת');
  await user.click(up);
  expect(label(/כמות להוספה/)).toHaveValue('1');
  expect(down).toBeDisabled();
  change(/כמות להוספה/, '0.125');
  await user.click(up);
  expect(screen.getByText('מלאי לאחר השמירה · 6.125 ק״ג')).toBeVisible();
  await user.click(down);
  expect(label(/כמות להוספה/)).toHaveValue('0.125');
  expect(addInventoryStock).not.toHaveBeenCalled();
  expect(updateInventory).not.toHaveBeenCalled();
});

it.each([
  [404, { error: 'Not found' }, /גרסת השרת הנוכחית אינה תומכת בשמירת ספירה/],
  [400, { code: 'shopping_input_invalid' }, /הכמות אינה תקינה/],
  [400, { code: 'shopping_invalid_effect' }, /שמירת הספירה נכשלה/],
])('explains a manual count failure (%i, %j) without suggesting an addition retry', async (status, data, message) => {
  updateInventory.mockRejectedValueOnce({ response: { status, data } });
  const user = await open();
  await screen.findByLabelText(search);
  choose('8');
  await user.click(label('ספירה חדשה'));
  change(/כמות שנספרה/, '1.375');
  await user.click(button(count));
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(updateInventory).toHaveBeenCalledTimes(1);
  expect(addInventoryStock).not.toHaveBeenCalled();
  expect(screen.queryByText('ניסיון חוזר לאותה הוספה')).toBeNull();
});

it('unlocks a fresh 501 addition and allows changing the draft with a new key', async () => {
  addInventoryStock.mockRejectedValueOnce({ response: { status: 501 } });
  const user = await open();
  await screen.findByLabelText(search);
  choose('7');
  await user.click(label('הוספה למלאי'));
  change(/כמות להוספה/, '2');
  await user.click(button(add));
  expect(await screen.findByRole('alert')).toHaveTextContent(/גרסת השרת/);
  expect(screen.queryByText('ניסיון חוזר לאותה הוספה')).toBeNull();
  expect(label('מוצר לעדכון')).toBeEnabled();
  expect(button('סיום')).toBeEnabled();
  expect(label(/כמות להוספה/)).toHaveValue('2');
  change(/כמות להוספה/, '3');
  await user.click(button(add));
  expect(await screen.findByText('קמח · הוספה · 8 ק״ג')).toBeVisible();
  expect(addInventoryStock).toHaveBeenCalledTimes(2);
  const [first, next] = addInventoryStock.mock.calls;
  expect(next[1].quantity).toBe('3');
  expect(next[2]).not.toBe(first[2]);
});

it.each([404, 501])('keeps an uncertain addition frozen through an unsupported route (%i) and replays its original command', async status => {
  addInventoryStock.mockRejectedValueOnce(new Error('response lost'))
    .mockRejectedValueOnce({ response: { status, data: status === 404 ? { code: 'shopping_route_not_found' } : undefined } });
  const user = await open();
  await screen.findByLabelText(search);
  choose('7');
  await user.click(label('הוספה למלאי'));
  change(/כמות להוספה/, '3');
  await user.click(button(add));
  await user.click(button('ניסיון חוזר לאותה הוספה'));
  expect(screen.getByRole('alert')).toHaveTextContent(/גרסת השרת הנוכחית אינה תומכת בהוספה למלאי/);
  expect(label(/כמות להוספה/)).toBeDisabled();
  await user.click(button('ניסיון חוזר לאותה הוספה'));
  expect(await screen.findByText('קמח · הוספה · 8 ק״ג')).toBeVisible();
  const calls = addInventoryStock.mock.calls;
  expect(calls).toEqual([calls[0], calls[0], calls[0]]);
  expect(updateInventory).not.toHaveBeenCalled();
});
