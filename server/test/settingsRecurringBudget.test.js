const assert = require('node:assert/strict');
const test = require('node:test');
const { createMockResponse, loadControllerWithFake } = require('./helpers/fakeSupabase');

const callSetter = async (amount, rpcError = null) => {
  const calls = [];
  const fake = {
    async rpc(name, params) {
      calls.push({ name, params });
      return { data: name === 'budget_default_facts' ? { category_type: 'expense', amount: null } : null, error: rpcError };
    },
  };
  const controller = loadControllerWithFake('../../controllers/settingsController', fake);
  const res = createMockResponse();
  await controller.setCategoryRecurringBudget({ params: { id: '7' }, body: { amount } }, res);
  return { calls, res };
};

test('recurring category setting accepts exact strings, explicit zero, and null disable', async () => {
  for (const amount of ['1000.00', '0', '9007199254740993.01', null]) {
    const { calls, res } = await callSetter(amount);
    assert.equal(res.statusCode, 200);
    const fixed = amount === '0' ? '0.00' : amount;
    assert.deepEqual(calls, [
      { name: 'budget_default_facts', params: { p_category: '7' } },
      { name: 'persist_budget_default', params: { p_category: '7', p_amount: fixed, p_expected: { category_type: 'expense', amount: null } } },
    ]);
    assert.deepEqual(res.body, { category_id: 7, enabled: fixed !== null, amount: fixed });
  }
});

test('recurring category setting rejects numeric and malformed money before PostgreSQL', async () => {
  for (const amount of [1000, true, '', '01', '1e3', '1,000', ' 1 ', '1.001', '-1', 'NaN']) {
    const { calls, res } = await callSetter(amount);
    assert.equal(res.statusCode, 400, `accepted ${String(amount)}`);
    assert.equal(res.body.code, 'INVALID_MONEY_FORMAT');
    assert.equal(calls.length, 0);
  }
});

test('recurring category setting requires an explicit amount or null', async () => {
  const fake = { rpc: async () => assert.fail('RPC must not be called') };
  const controller = loadControllerWithFake('../../controllers/settingsController', fake);
  const res = createMockResponse();
  await controller.setCategoryRecurringBudget({ params: { id: '7' }, body: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'INVALID_RECURRING_BUDGET');
});

test('settings category reads preserve recurring amounts as exact strings', async () => {
  const fake = {
    async rpc(name, args) {
      assert.equal(name, 'budget_settings_category_facts');
      assert.deepEqual(args, {});
      return { data: [{
        category: { name: 'Large', type: 'expense', is_active: true },
        category_id: '7', recurring_amount: '9007199254740993.01', policy: 'carry_forward', savings_account_id: null,
      }] };
    },
  };
  const controller = loadControllerWithFake('../../controllers/settingsController', fake);
  const res = createMockResponse();
  await controller.getCategories({}, res);
  assert.equal(res.statusCode, null);
  assert.equal(res.body[0].recurring_budget_amount, '9007199254740993.01');
  assert.equal(res.body[0].unused_balance_policy, 'carry_forward');
});

test('unused-balance category setting is exclusive and calls only its bounded RPC', async () => {
  const facts = { category_id: '7', category_type: 'expense', category_active: true, savings_role: null, current_destination: null, account_id: null };
  const calls = [];
  const fake = {
    async rpc(name, params) {
      calls.push({ name, params });
      return { data: name === 'budget_policy_facts' ? facts : { category_id: '7', policy: params.p_policy, savings_account_id: null }, error: null };
    },
  };
  const controller = loadControllerWithFake('../../controllers/settingsController', fake);
  for (const policy of ['carry_forward', 'savings', 'return_to_unallocated', null]) {
    const res = createMockResponse();
    await controller.setCategoryUnusedBalancePolicy({ params: { id: '7' }, body: { policy } }, res);
    assert.equal(res.statusCode, 200);
  }
  assert.deepEqual(calls, ['carry_forward', 'savings', 'return_to_unallocated', null].flatMap(policy => [
    { name: 'budget_policy_facts', params: { p_category_id: '7', p_account_id: null } },
    { name: 'persist_budget_policy', params: { p_category_id: '7', p_policy: policy, p_account_id: null, p_expected: facts } },
  ]));

  const invalid = createMockResponse();
  await controller.setCategoryUnusedBalancePolicy({ params: { id: '7' }, body: { policy: 'other' } }, invalid);
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.body.code, 'INVALID_UNUSED_BALANCE_POLICY');
});
