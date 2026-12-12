import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import BudgetCommandRecovery from './CommandRecoveryNotice';
import { budgetReceipt, recoverHistoricalBudgetReceipt } from '../services/budgetApi';

vi.mock('../services/budgetApi', () => ({ budgetReceipt: vi.fn(),recoverHistoricalBudgetReceipt:vi.fn() }));

const actor = 'synthetic-budget-owner';
const storageKey = 'finance:budget-command:v1:' + actor;
const intent = { key: 'reg1.65ae0d3a-28d5-4849-b44f-f3e31c5d1ecb', digest: 'a'.repeat(64) };

beforeEach(() => {
  localStorage.setItem(storageKey, JSON.stringify(intent));
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: (_key, fn) => Promise.resolve(fn()) } });
});
afterEach(() => { localStorage.clear(); delete navigator.locks; vi.restoreAllMocks(); });

it('keeps uncertainty across remount and only clears after checking a matching committed receipt', async () => {
  budgetReceipt.mockResolvedValueOnce({ data: { state: 'unconfirmed' } })
    .mockResolvedValueOnce({ data: { state: 'committed', digest: intent.digest } });
  const initial = render(<BudgetCommandRecovery actor={actor} />);
  fireEvent.click(screen.getByRole('button', { name: 'בדיקת מצב הפעולה' }));
  await screen.findByText(/טרם התקבל אישור/);
  expect(localStorage.getItem(storageKey)).toBeTruthy();
  initial.unmount();
  render(<BudgetCommandRecovery actor={actor} />);
  fireEvent.click(screen.getByRole('button', { name: 'בדיקת מצב הפעולה' }));
  await screen.findByText(/הפעולה נרשמה בתקציב/);
  await waitFor(() => expect(localStorage.getItem(storageKey)).toBeNull());
  expect(budgetReceipt).toHaveBeenLastCalledWith(actor, intent.key, false);
});

it('shows actionable guidance if stored identity cannot be read', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('storage unavailable'); });
  render(<BudgetCommandRecovery actor={actor} />);
  expect(screen.getByRole('status')).toHaveTextContent('יש לאפשר אחסון בדפדפן');
});

it('keeps an unprovable historical identity visible for owner review', async () => {
  const historicalKey = intent.key.slice(5);
  localStorage.setItem(storageKey, JSON.stringify({ ...intent, key: historicalKey }));
  budgetReceipt.mockResolvedValueOnce({ data: { state: 'unconfirmed' } });
  render(<BudgetCommandRecovery actor={actor} />);
  expect(screen.queryByRole('button', { name: /ביטול/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'בדיקת מצב הפעולה' }));
  await screen.findByText(/יש לבדוק את היסטוריית התקציב/);
  expect(screen.getByText(historicalKey)).toBeVisible();
  expect(JSON.parse(localStorage.getItem(storageKey)).key).toBe(historicalKey);
});

it('requires matching historical evidence and explicit review before clearing a shared UUID',async()=>{
  const key='AB98A1A7-B457-4DB6-A6E9-A6DEEBFDB5B8',fp='manual_funding|2026-11|10.00|Synthetic';
  localStorage.setItem(storageKey,JSON.stringify({...intent,key}));
  recoverHistoricalBudgetReceipt.mockResolvedValue({data:{state:'historical',request_key:key.toLowerCase(),
    recorded_operation:{command_type:'manual_funding',request_fingerprint:fp,operation_ids:['15']}}});
  render(<BudgetCommandRecovery actor={actor}/>);
  fireEvent.change(screen.getByLabelText('סוג הפעולה ברישום המקורי'),{target:{value:'manual_funding'}});
  fireEvent.change(screen.getByLabelText('טביעת הבקשה ברישום המקורי'),{target:{value:fp}});
  fireEvent.click(screen.getByRole('button',{name:'בירור לפי הרישום המקורי'}));
  const confirm=await screen.findByRole('button',{name:'אישרתי שהרישום תואם לפעולה המקורית'});
  expect(localStorage.getItem(storageKey)).toBeTruthy();
  expect(recoverHistoricalBudgetReceipt).toHaveBeenCalledWith(actor,key,'manual_funding',fp);
  fireEvent.click(confirm);
  await waitFor(()=>expect(localStorage.getItem(storageKey)).toBeNull());
});
