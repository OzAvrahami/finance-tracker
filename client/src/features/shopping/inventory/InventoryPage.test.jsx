import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { PageHeaderContext } from '../../../context/PageHeaderContext';
import { adjustInventoryStock, getInventory, updateInventory } from '../../../services/api';
import InventoryPage from './InventoryPage';

vi.mock('../../../services/api', () => ({ getInventory: vi.fn(), updateInventory: vi.fn(), adjustInventoryStock: vi.fn() }));

const flour = { id: '7', name: 'קמח', category: 'אפייה', stock_unit: 'kg', quantity: '2' };
const sugar = { ...flour, id: '8', name: 'סוכר', stock_unit: 'unit', quantity: '0' };
const purchase = { list_id: '75', title: 'קניות', purchase_date: '2026-12-01', closed: true, basis: 'checkout' };
const data = { rows: [flour, sugar], types: [], categories: [], purchases: [purchase] };

function showPage() {
  render(
    <MemoryRouter>
      <PageHeaderContext.Provider value={{ setPageHeader: vi.fn() }}>
        <InventoryPage />
      </PageHeaderContext.Provider>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

beforeEach(() => {
  adjustInventoryStock.mockReset();
  getInventory.mockReset().mockResolvedValue({ data });
  updateInventory.mockReset().mockResolvedValue({});
});

const label = name => screen.getByLabelText(name);
const input = (name, value) => fireEvent.change(label(name), { target: { value } });
const confirm = () => screen.getByRole('button', { name: 'אישור קבלה לקנייה זו' });

async function openReview() {
  const user = showPage();
  await user.selectOptions(await screen.findByLabelText('קנייה לעדכון'), '75');
  await user.click(screen.getByText('התאמת קבלה מאוחרת לקנייה'));
  await screen.findByRole('option', { name: 'קמח · אפייה' });
  input(/שם החנות בקבלה/, 'חנות');
  input(/מספר קבלה/, '31');
  return user;
}

it('keeps 750 g and the receipt name across matches and submits only receipt fields', async () => {
  const user = await openReview();
  input(/שם בקבלה/, 'קמח מלא');
  input(/כמות בקבלה/, '750');
  input(/יחידה בקבלה/, 'g');
  for (const id of ['7', '8', '', '7']) {
    await user.selectOptions(label('מוצר בקטלוג'), id);
    expect(label(/יחידה בקבלה/)).toHaveValue('g');
    expect(label(/כמות בקבלה/)).toHaveValue(750);
  }
  await user.click(confirm());
  expect(updateInventory).toHaveBeenCalledWith('purchases/75/receipt', {
    merchant: 'חנות', receipt_number: '31', purchase_date: '2026-12-01', reviewed: true,
    lines: [{ name: 'קמח מלא', catalog_item_id: '7', unit: 'g', quantity: '750' }],
  });
});

it('defaults a fresh line to the product unit and keeps it after a quantity edit', async () => {
  const user = await openReview();
  await user.selectOptions(label('מוצר בקטלוג'), '7');
  expect(label(/יחידה בקבלה/)).toHaveValue('kg');
  input(/כמות בקבלה/, '0.75');
  await user.selectOptions(label('מוצר בקטלוג'), '8');
  expect(label(/יחידה בקבלה/)).toHaveValue('kg');
  expect(label(/כמות בקבלה/)).toHaveValue(0.75);
  expect(label(/שם בקבלה/)).toHaveValue('סוכר');
});

it.each(['receipt', 'pending'])('blocks repeat %s submissions through the write and refresh', async kind => {
  const pending = { source: 'checkout', line: 0, name: 'קמח', product_id: '7', quantity: '1', unit: 'pack' };
  if (kind === 'pending') {
    getInventory.mockResolvedValue({ data: { ...data, purchases: [{ ...purchase, pending: [pending] }] } });
  }
  const user = showPage();
  await user.selectOptions(await screen.findByLabelText('קנייה לעדכון'), '75');
  let button;
  if (kind === 'receipt') {
    await user.click(screen.getByText('התאמת קבלה מאוחרת לקנייה'));
    input(/שם החנות בקבלה/, 'חנות');
    input(/מספר קבלה/, '31');
    input(/שם בקבלה/, 'קמח');
    button = confirm();
  } else {
    input(/כמות שנרכשה/, '2');
    button = screen.getByRole('button', { name: 'אישור השורה' });
  }
  let finishWrite, finishRead;
  updateInventory.mockImplementationOnce(() => new Promise(resolve => { finishWrite = resolve; }));
  getInventory.mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve; }));
  await user.click(button);
  expect(button).toBeDisabled();
  fireEvent.submit(button.form);
  expect(updateInventory).toHaveBeenCalledTimes(1);
  finishWrite();
  await waitFor(() => expect(finishRead).toBeTypeOf('function'));
  expect(button).toBeDisabled();
  fireEvent.submit(button.form);
  expect(updateInventory).toHaveBeenCalledTimes(1);
  finishRead({ data: { ...data, purchases: [{ ...purchase, receipt_key: 'saved', pending: [] }] } });
  expect(await screen.findByText('הקבלה הותאמה למלאי הקנייה.')).toBeVisible();
  expect(button).not.toBeInTheDocument();
});

it('keeps the draft on rejection and allows retry after refresh', async () => {
  const user = await openReview();
  await user.selectOptions(label('מוצר בקטלוג'), '7');
  const button = confirm();
  updateInventory.mockRejectedValueOnce(new Error('stale'));
  await user.click(button);
  expect(await screen.findByText(/האישור נכשל/)).toBeVisible();
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  expect(updateInventory).toHaveBeenCalledTimes(2);
  expect(updateInventory.mock.calls[1]).toEqual(updateInventory.mock.calls[0]);
});

it('excludes nonmatching Hebrew rows as search, type, category and stock filters change in RTL', async () => {
  const unset = { ...flour, id: '9', name: 'קמח מלא', quantity: null };
  const options = {
    types: [{ id: '1', name: 'סופר' }, { id: '2', name: 'מכולת' }],
    categories: [{ id: '3', name: 'אפייה' }, { id: '4', name: 'מזווה' }],
    purchases: [],
  };
  const rows = [
    { ...flour, type: '1' }, { ...sugar, type: '2' }, { ...unset, type: '2' },
    { ...sugar, id: '10', name: 'מלח', category: 'מזווה', type: '2' },
  ];
  getInventory.mockImplementation(async ({ q, type, category, status }) => ({
    data: { ...options, rows: rows.filter(row =>
      row.name.includes(q) && (!type || row.type === type) &&
      (!category || row.category === options.categories.find(c => c.id === category).name) &&
      ({ all: true, recorded: row.quantity !== null, available: Number(row.quantity) > 0,
        zero: row.quantity === '0', unset: row.quantity === null })[status || (q ? 'all' : 'recorded')]) },
  }));
  const user = showPage();
  const region = screen.getByRole('region', { name: 'מלאי ביתי' });
  expect(region).toHaveAttribute('dir', 'rtl');
  const visible = (...names) => waitFor(() =>
    expect(within(region).queryAllByRole('rowheader').map(row => row.textContent)).toEqual(names));
  await visible('קמח', 'סוכר', 'מלח');
  input('חיפוש מוצר', 'קמח');
  await visible('קמח', 'קמח מלא');
  await user.selectOptions(label('סוג רשימה'), '2');
  await visible('קמח מלא');
  await user.selectOptions(label('קטגוריה'), '4');
  await visible();
  expect(screen.getByText(/אין מוצרים בתצוגה זו/)).toBeVisible();
  await user.clear(label('חיפוש מוצר'));
  await visible('מלח');
  await user.selectOptions(label('קטגוריה'), '3');
  await visible('סוכר');
  await user.selectOptions(label('סוג רשימה'), '');
  await visible('קמח', 'סוכר');
  for (const [status, name] of [['available', 'קמח'], ['unset', 'קמח מלא'], ['zero', 'סוכר']]) {
    await user.selectOptions(label('מצב מלאי'), status);
    await visible(name);
  }
  expect(getInventory.mock.calls.at(-1)[0]).toEqual({ q: '', type: '', category: '3', status: 'zero' });
});

async function openPendingReview() {
  const rows = [
    { ...sugar, stock_unit: 'g' }, flour,
    { ...flour, id: '9', name: 'קמח מלא' },
  ];
  const pending = [{ source: 'late', line: 2, name: 'סוכר', product_id: '8', quantity: '750', unit: 'g' }];
  const purchases = [{ ...purchase, receipt_key: 'saved', pending }];
  getInventory.mockResolvedValue({ data: { ...data, rows, purchases } });
  const user = showPage();
  await user.selectOptions(await screen.findByLabelText('קנייה לעדכון'), '75');
  await screen.findByLabelText(/כמות שנרכשה ביחידת המלאי · גרם/);
  expect(screen.getByRole('region', { name: 'מלאי ביתי' })).toHaveAttribute('dir', 'rtl');
  return { user, rows, purchases };
}

const pendingSubmit = () => screen.getByRole('button', { name: 'אישור השורה' });

it('requires a fresh pending quantity on every product change, including the same unit and switching back', async () => {
  const { user } = await openPendingReview();
  input(/כמות שנרכשה/, '750');
  expect(pendingSubmit()).toBeEnabled();
  for (const id of ['7', '9', '8', '7']) {
    await user.selectOptions(label('מוצר בקטלוג'), id);
    expect(label(/כמות שנרכשה/)).toHaveValue(null);
    expect(pendingSubmit()).toBeDisabled();
    fireEvent.submit(pendingSubmit().form);
    expect(updateInventory).not.toHaveBeenCalled();
    input(/כמות שנרכשה/, id === '8' ? '750' : '0.75');
  }
  await user.click(pendingSubmit());
  expect(updateInventory).toHaveBeenCalledExactlyOnceWith('purchases/75/lines/2', {
    source: 'late', product_id: '7', stock_quantity: '0.75', stock_unit: 'kg',
  });
});

it('clears 750 g when a refresh changes the same pending product to kg before retry', async () => {
  const { user, rows, purchases } = await openPendingReview();
  input(/כמות שנרכשה/, '750');
  updateInventory.mockRejectedValueOnce(new Error('stale unit'));
  getInventory.mockResolvedValue({
    data: { ...data, rows: [{ ...rows[0], stock_unit: 'kg' }], purchases: [...purchases] },
  });
  await user.click(pendingSubmit());
  expect(await screen.findByLabelText(/כמות שנרכשה ביחידת המלאי · ק״ג/)).toHaveValue(null);
  expect(pendingSubmit()).toBeDisabled();
  fireEvent.submit(pendingSubmit().form);
  expect(updateInventory).toHaveBeenCalledTimes(1);
  input(/כמות שנרכשה/, '0.75');
  await user.click(pendingSubmit());
  expect(updateInventory).toHaveBeenLastCalledWith('purchases/75/lines/2', {
    source: 'late', product_id: '8', stock_quantity: '0.75', stock_unit: 'kg',
  });
});

const plus = /הוספת יחידה אחת · קמח · ק״ג/;
const minus = /הפחתת יחידה אחת · קמח · ק״ג/;
const stepRow = (quantity, revision) => ({ ...flour, quantity, revision });
const stepPage = (...rows) => ({ data: { ...data, rows, types: [{ id: '1', name: 'בית' }], purchases: [] } });

it('offers RTL one-unit controls for counted rows only and prevents invalid balances', async () => {
  getInventory.mockResolvedValue(stepPage(
    stepRow('0.999', 2), { ...sugar, revision: 1 },
    { ...sugar, id: '9', name: 'מיץ', quantity: null, revision: 0 },
    { ...sugar, id: '10', name: 'מלח', quantity: '999999999999.999', revision: 1 },
  ));
  const user = showPage();
  const increment = await screen.findByLabelText(plus);
  expect(increment.closest('section')).toHaveAttribute('dir', 'rtl');
  const number = screen.getByText('0.999');
  expect(number.parentElement).toHaveAttribute('dir', 'ltr');
  expect(number.previousElementSibling).toBe(label(minus));
  expect(number.nextElementSibling).toBe(increment);
  const row = increment.closest('tr');
  expect(row.firstElementChild).toHaveTextContent('קמח');
  expect(increment.closest('td')).toHaveTextContent('ק״ג');
  expect(increment.closest('td')).not.toContainElement(within(row).getByText('עדכון כמות'));
  expect(screen.getByText('999999999999.999')).toBeVisible();
  expect(label(plus)).toBeEnabled();
  expect(label(minus)).toBeDisabled();
  expect(label(minus)).toHaveAccessibleDescription(/יחידה שלמה/);
  expect(label(/הפחתת יחידה אחת · סוכר/)).toBeDisabled();
  expect(label(/הוספת יחידה אחת · סוכר/)).toBeEnabled();
  expect(label(/הוספת יחידה אחת · מלח/)).toBeDisabled();
  expect(label(/הוספת יחידה אחת · מלח/)).toHaveAccessibleDescription(/הכמות המרבית/);
  expect(screen.getByText(/ספירה ראשונה לפני שינוי המלאי/)).toBeVisible();
  expect(screen.queryByLabelText(/יחידה אחת · מיץ/)).toBeNull();
  expect(within(screen.getByText('מיץ').closest('tr')).getByText('עדכון כמות')).toBeEnabled();
  await user.click(label(minus));
  await user.click(within(row).getByText('עדכון כמות'));
  expect(within(row).getByLabelText(/כמות שנספרה/)).toHaveValue(0.999);
  expect(within(row).queryByLabelText(plus)).toBeNull();
  expect(within(row).queryByLabelText(minus)).toBeNull();
  expect(within(row).getAllByRole('button', { name: /הכמות ביחידה אחת/ })).toHaveLength(2);
  expect(within(row).getByText('0.999')).toBeVisible();
  expect(label(/הוספת יחידה אחת · סוכר/)).toBeEnabled();
  await user.click(within(row).getByText('ביטול'));
  expect(label(plus)).toBeEnabled();
  expect(adjustInventoryStock).not.toHaveBeenCalled();
});

it('decrements to zero, waits for refresh, then increments with a new key and revision', async () => {
  let finish, reload;
  getInventory.mockResolvedValueOnce(stepPage(stepRow('1', 4)))
    .mockImplementationOnce(() => new Promise(resolve => { reload = resolve; }))
    .mockResolvedValue(stepPage(stepRow('1', 6)));
  adjustInventoryStock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValue({ data: stepRow('1', 6) });
  const user = showPage();
  await user.click(await screen.findByLabelText(minus));
  expect(label(plus)).toBeDisabled();
  expect(screen.getByText('עדכון כמות')).toBeDisabled();
  await user.click(label(minus));
  expect(adjustInventoryStock).toHaveBeenCalledExactlyOnceWith('7',
    { delta: -1, stock_unit: 'kg', revision: 4 }, expect.any(String));
  finish({ data: stepRow('0', 5) });
  await waitFor(() => expect(reload).toBeTypeOf('function'));
  expect(label(plus)).toBeDisabled();
  reload(stepPage(stepRow('0', 5)));
  const zero = await screen.findByText('0');
  expect(within(zero.closest('td')).getByText('אזל מהמלאי')).toBeVisible();
  expect(label(minus)).toBeDisabled();
  await user.click(label(plus));
  await screen.findByText('1');
  expect(adjustInventoryStock).toHaveBeenLastCalledWith('7',
    { delta: 1, stock_unit: 'kg', revision: 5 }, expect.any(String));
  const [first, second] = adjustInventoryStock.mock.calls;
  expect(first[2]).not.toBe(second[2]);
  expect(updateInventory).not.toHaveBeenCalled();
});

it('replays the original decrement after a lost response even when filters hide its row', async () => {
  getInventory.mockResolvedValueOnce(stepPage(stepRow('2.125', 4))).mockResolvedValue(stepPage());
  adjustInventoryStock.mockRejectedValueOnce({ response: { status: 503 } })
    .mockResolvedValue({ data: stepRow('1.125', 5) });
  const user = showPage();
  await user.click(await screen.findByLabelText(minus));
  expect(label(plus)).toBeDisabled();
  expect(label(minus)).toBeDisabled();
  input('חיפוש מוצר', 'מלח');
  await screen.findByText(/אין מוצרים בתצוגה/);
  expect(screen.getByRole('alert')).toHaveTextContent(/קמח/);
  await user.click(screen.getByText('ניסיון חוזר לאותו עדכון'));
  expect(adjustInventoryStock).toHaveBeenCalledTimes(2);
  expect(adjustInventoryStock.mock.calls[1]).toEqual(adjustInventoryStock.mock.calls[0]);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(label('חיפוש מוצר')).toHaveValue('מלח');
  expect(updateInventory).not.toHaveBeenCalled();
});

it('reloads stale adjustments and requires a new click with the refreshed unit and revision', async () => {
  const updated = { ...stepRow('5', 9), stock_unit: 'g' };
  getInventory.mockResolvedValueOnce(stepPage(stepRow('2', 4))).mockResolvedValue(stepPage(updated));
  adjustInventoryStock.mockRejectedValueOnce({ response: { status: 409 } })
    .mockResolvedValue({ data: { ...updated, quantity: '6', revision: 10 } });
  const user = showPage();
  await user.click(await screen.findByLabelText(plus));
  const fresh = await screen.findByLabelText(/הוספת יחידה אחת · קמח · גרם/);
  expect(screen.getByRole('alert')).toHaveTextContent(/המלאי השתנה/);
  expect(screen.getByRole('alert')).not.toHaveTextContent(/אינו זמין/);
  expect(screen.queryByText('ניסיון חוזר לאותו עדכון')).toBeNull();
  expect(adjustInventoryStock).toHaveBeenCalledTimes(1);
  getInventory.mockResolvedValue(stepPage({ ...updated, quantity: '6', revision: 10 }));
  await user.click(fresh);
  await screen.findByText('6');
  expect(adjustInventoryStock).toHaveBeenLastCalledWith('7',
    { delta: 1, stock_unit: 'g', revision: 9 }, expect.any(String));
  expect(adjustInventoryStock.mock.calls[0][2]).not.toBe(adjustInventoryStock.mock.calls[1][2]);
});

it('retries only the read if a confirmed adjustment is followed by a failed refresh', async () => {
  getInventory.mockResolvedValueOnce(stepPage(stepRow('2', 4)))
    .mockRejectedValueOnce(new Error('read interrupted'))
    .mockResolvedValue(stepPage(stepRow('3', 5)));
  adjustInventoryStock.mockResolvedValue({ data: stepRow('3', 5) });
  const user = showPage();
  await user.click(await screen.findByLabelText(plus));
  await user.click(await screen.findByText('ניסיון נוסף'));
  expect(await screen.findByText('3')).toBeVisible();
  expect(adjustInventoryStock).toHaveBeenCalledTimes(1);
  expect(label(minus)).toBeEnabled();
});

it('blocks only the same product and direction for 300 ms across fast refreshes', async () => {
  const rows = [stepRow('2', 4), { ...sugar, revision: 1 }];
  getInventory.mockImplementation(async () => stepPage(...rows));
  adjustInventoryStock.mockImplementation(async (id, { delta, revision }) => {
    const index = rows.findIndex(row => row.id === id);
    const quantity = String(Number(rows[index].quantity) + delta);
    rows[index] = { ...rows[index], quantity, revision: revision + 1 };
    return { data: rows[index] };
  });
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  try {
    const user = showPage();
    await user.click(await screen.findByLabelText(plus));
    await screen.findByText('3');
    expect(label(plus)).toBeEnabled();
    clock.mockReturnValue(1010);
    await user.click(label(plus));
    expect(adjustInventoryStock).toHaveBeenCalledTimes(1);

    await user.click(label(minus));
    await screen.findByText('2');
    await user.click(label(/הוספת יחידה אחת · סוכר/));
    await screen.findByText('1');
    clock.mockReturnValue(1299);
    await user.click(label(plus));
    expect(adjustInventoryStock).toHaveBeenCalledTimes(3);

    clock.mockReturnValue(1300);
    await user.click(label(plus));
    await screen.findByText('3');
    expect(adjustInventoryStock.mock.calls.map(([id, body]) => [id, body.delta, body.revision])).toEqual([
      ['7', 1, 4], ['7', -1, 5], ['8', 1, 1], ['7', 1, 6],
    ]);
  } finally {
    clock.mockRestore();
  }
});

it('steps only the draft by whole units and submits the exact typed fraction after validation', async () => {
  getInventory.mockResolvedValue(stepPage(stepRow('2.125', 4)));
  const user = showPage();
  await user.click(await screen.findByText('עדכון כמות'));
  const field = label(/כמות שנספרה/);
  const up = label('הגדלת הכמות ביחידה אחת');
  const down = label('הקטנת הכמות ביחידה אחת');
  const save = screen.getByText('שמירה');
  await user.click(up);
  expect(field).toHaveValue(3.125);
  await user.click(down);
  expect(field).toHaveValue(2.125);
  input(/כמות שנספרה/, '0.375');
  expect(down).toBeDisabled();
  fireEvent.keyDown(field, { key: 'ArrowDown' });
  expect(field).toHaveValue(0.375);
  fireEvent.keyDown(field, { key: 'ArrowUp' });
  expect(field).toHaveValue(1.375);
  fireEvent.keyDown(field, { key: 'ArrowDown' });
  expect(field).toHaveValue(0.375);
  input(/כמות שנספרה/, '1.2345');
  expect(screen.getByRole('alert')).toHaveTextContent(/הכמות אינה תקינה/);
  expect(save).toBeDisabled();
  expect(up).toBeDisabled();
  fireEvent.submit(save.form);
  expect(updateInventory).not.toHaveBeenCalled();
  input(/כמות שנספרה/, '0.750');
  expect(field.validity.valid).toBe(true);
  await user.click(save);
  expect(updateInventory).toHaveBeenCalledExactlyOnceWith('products/7', {
    quantity: '0.750', revision: 4, stock_unit: 'kg',
  });
  expect(adjustInventoryStock).not.toHaveBeenCalled();
});

it('prevents resaving a stale count and requires reopening with the current balance', async () => {
  getInventory.mockResolvedValueOnce(stepPage(stepRow('2', 4))).mockResolvedValue(stepPage(stepRow('7', 5)));
  updateInventory.mockRejectedValueOnce({ response: { status: 409 } });
  const user = showPage();
  await user.click(await screen.findByText('עדכון כמות'));
  await user.click(label('הגדלת הכמות ביחידה אחת'));
  await user.click(screen.getByText('שמירה'));
  expect(await screen.findByRole('alert')).toHaveTextContent(/המלאי השתנה/);
  expect(label(/כמות שנספרה/)).toBeDisabled();
  expect(label('הגדלת הכמות ביחידה אחת')).toBeDisabled();
  expect(screen.getByText('שמירה')).toBeDisabled();
  fireEvent.submit(screen.getByText('שמירה').form);
  expect(updateInventory).toHaveBeenCalledTimes(1);
  await user.click(screen.getByText('ביטול'));
  await user.click(screen.getByText('עדכון כמות'));
  expect(label(/כמות שנספרה/)).toHaveValue(7);
});

it.each([404, 503])('explains unavailable adjustments (%i) separately from stale stock', async status => {
  getInventory.mockResolvedValue(stepPage(stepRow('2', 4)));
  adjustInventoryStock.mockRejectedValueOnce({ response: { status } });
  const user = showPage();
  await user.click(await screen.findByLabelText(plus));
  const notice = await screen.findByRole('alert');
  expect(notice).toHaveTextContent(status === 404 ? /גרסת השרת הנוכחית אינה תומכת בשינוי מלאי/ : /אינו זמין כרגע/);
  expect(notice).not.toHaveTextContent(/הכמות אינה תקינה/);
  expect(notice).not.toHaveTextContent(/המלאי השתנה/);
  expect(adjustInventoryStock).toHaveBeenCalledTimes(1);
  expect(updateInventory).not.toHaveBeenCalled();
});

it.each([
  [404, 'shopping_route_not_found', /גרסת השרת הנוכחית אינה תומכת בשמירת ספירה/],
  [404, 'shopping_product_missing', /המוצר אינו זמין במלאי/],
  [400, 'shopping_input_invalid', /הכמות אינה תקינה/],
  [400, 'inventory_quantity_range', /טווח הכמויות המותר/],
  [400, 'shopping_invalid_effect', /שמירת הספירה נכשלה/],
  [503, 'shopping_commit_unknown', /לא התקבל אישור לספירה/],
])('explains %s %s in the row editor without discarding the draft', async (status, code, message) => {
  getInventory.mockResolvedValue(stepPage(stepRow('2', 4)));
  updateInventory.mockRejectedValueOnce({ response: { status, data: { code } } });
  const user = showPage();
  await user.click(await screen.findByText('עדכון כמות'));
  input(/כמות שנספרה/, '1.375');
  await user.click(screen.getByText('שמירה'));
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(label(/כמות שנספרה/)).toHaveValue(1.375);
  expect(updateInventory).toHaveBeenCalledTimes(1);
  expect(adjustInventoryStock).not.toHaveBeenCalled();
});

it('unlocks both directions and editing after a fresh 501 adjustment', async () => {
  getInventory.mockResolvedValue(stepPage(stepRow('2', 4)));
  adjustInventoryStock.mockRejectedValueOnce({ response: { status: 501 } })
    .mockResolvedValueOnce({ data: stepRow('1', 5) });
  const user = showPage();
  await user.click(await screen.findByLabelText(plus));
  expect(await screen.findByRole('alert')).toHaveTextContent(/גרסת השרת/);
  expect(screen.queryByText('ניסיון חוזר לאותו עדכון')).toBeNull();
  expect(label(plus)).toBeEnabled();
  expect(label(minus)).toBeEnabled();
  expect(screen.getByText('עדכון כמות')).toBeEnabled();
  getInventory.mockResolvedValue(stepPage(stepRow('1', 5)));
  await user.click(label(minus));
  await screen.findByText('1');
  expect(adjustInventoryStock).toHaveBeenCalledTimes(2);
  const [first, next] = adjustInventoryStock.mock.calls;
  expect(next[1].delta).toBe(-1);
  expect(next[2]).not.toBe(first[2]);
});

it.each([404, 501])('keeps the original adjustment key if a retry encounters an unsupported route (%i)', async status => {
  getInventory.mockResolvedValue(stepPage(stepRow('2', 4)));
  adjustInventoryStock.mockRejectedValueOnce(new Error('lost response'))
    .mockRejectedValueOnce({ response: { status, data: status === 404 ? { code: 'shopping_route_not_found' } : undefined } })
    .mockResolvedValueOnce({ data: stepRow('3', 5) });
  const user = showPage();
  await user.click(await screen.findByLabelText(plus));
  await user.click(await screen.findByText('ניסיון חוזר לאותו עדכון'));
  expect(screen.getByRole('alert')).toHaveTextContent(/גרסת השרת/);
  expect(label(plus)).toBeDisabled();
  getInventory.mockResolvedValue(stepPage(stepRow('3', 5)));
  await user.click(screen.getByText('ניסיון חוזר לאותו עדכון'));
  await screen.findByText('3');
  const calls = adjustInventoryStock.mock.calls;
  expect(calls).toEqual([calls[0], calls[0], calls[0]]);
  expect(screen.queryByRole('alert')).toBeNull();
});
