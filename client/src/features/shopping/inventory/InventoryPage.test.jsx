import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { PageHeaderContext } from '../../../context/PageHeaderContext';
import { getInventory, updateInventory } from '../../../services/api';
import InventoryPage from './InventoryPage';

vi.mock('../../../services/api', () => ({ getInventory: vi.fn(), updateInventory: vi.fn() }));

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
