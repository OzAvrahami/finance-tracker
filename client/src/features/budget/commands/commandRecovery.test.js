import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { sendBudgetCommand, pendingBudgetCommand, acknowledgeBudgetCommand } from './commandRecovery';

const session = { user: { id: 'synthetic-actor' }, access_token: 'synthetic-token' };
const command = { month: '2026-11', amount: '10.00', source_label: 'Synthetic private source' };
const url = '/budgets/funded/funding';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
  let last = Promise.resolve();
  Object.defineProperty(navigator, 'locks', { configurable: true, value: {
    request: (_name, action) => { const next = last.then(action); last = next.catch(() => {}); return next; },
  } });
});
afterEach(() => { delete navigator.locks; vi.unstubAllGlobals(); });

function registered(config) {
  const { key,digest }=pendingBudgetCommand(session.user.id);
  expect(config.data.registration_nonce).toBe(key);
  return { data:{request_key:'bi1.'+key.slice(5),digest,state:'registered'} };
}

it('recovers a lost registration reply after remount and blocks changed input', async () => {
  const api={request:vi.fn().mockRejectedValueOnce(new Error('registration reply lost'))
    .mockImplementation(async config=>config.params ? registered(config) : {data:{committed:true}})};
  await expect(sendBudgetCommand(api,session,'post',url,command)).rejects.toThrow();
  const saved=pendingBudgetCommand(session.user.id);
  expect(saved.key).toMatch(/^reg1\.[0-9a-f-]{36}$/);
  const stored=localStorage.getItem(localStorage.key(0));
  for (const value of Object.values(command)) expect(stored).not.toContain(value);
  vi.resetModules();
  const reopened=await import('./commandRecovery');
  await expect(reopened.sendBudgetCommand(api,session,'post',url,{...command,amount:'20.00'})).rejects.toThrow();
  expect(api.request).toHaveBeenCalledTimes(1);
  await reopened.sendBudgetCommand(api,session,'post',url,command);
  expect(api.request.mock.calls[1][0].data.registration_nonce).toBe(saved.key);
  expect(api.request.mock.calls[2][0].data.request_key).toMatch(/^bi1\./);
  expect(reopened.pendingBudgetCommand(session.user.id)).toBeNull();
  await reopened.sendBudgetCommand(api,session,'post',url,command);
  expect(api.request.mock.calls[3][0].data.registration_nonce).not.toBe(saved.key);
});

it('holds one execution identity for concurrent clicks and isolates stale acknowledgements', async () => {
  let release;
  const response=new Promise(done=>{release=done;});
  const api={request:vi.fn(config=>config.params ? Promise.resolve(registered(config)) : response)};
  const send=()=>sendBudgetCommand(api,session,'post',url,command);
  const both=[send(),send()];
  await vi.waitFor(()=>expect(api.request).toHaveBeenCalledTimes(4));
  const key=pendingBudgetCommand(session.user.id).key;
  const executions=api.request.mock.calls.map(([r])=>r.data.request_key).filter(Boolean);
  expect(executions).toEqual(['bi1.'+key.slice(5),'bi1.'+key.slice(5)]);
  await acknowledgeBudgetCommand('different-actor',key);
  await acknowledgeBudgetCommand(session.user.id,'different-receipt');
  expect(pendingBudgetCommand(session.user.id).key).toBe(key);
  release({data:{committed:true}});
  await Promise.all(both);
  expect(pendingBudgetCommand(session.user.id)).toBeNull();
});

it('never enrolls an uncertain request from an older client',async()=>{
  const key=webcrypto.randomUUID();
  localStorage.setItem('finance:budget-command:v1:'+session.user.id,JSON.stringify({key,digest:'historical digest'}));
  const api={request:vi.fn()};
  await expect(sendBudgetCommand(api,session,'post',url,command)).rejects.toThrow();
  expect(api.request).not.toHaveBeenCalled();
  expect(pendingBudgetCommand(session.user.id).key).toBe(key);
});
