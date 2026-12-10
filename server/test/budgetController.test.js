const fixtureKey = value => '00000000-0000-4000-8000-' + require('node:crypto').createHash('sha256').update(value).digest('hex').slice(0, 12);
const assert = require('node:assert/strict');
const test = require('node:test');
const { createMockResponse, loadControllerWithFake } = require('./helpers/fakeSupabase');

const state = {
  month: '2026-08',
  funding: { available: '1000.00', total_allocated: '700.00', unallocated: '300.00' },
  actuals: { total: '850.00', budgeted: '800.00', unbudgeted: '50.00' },
  categories: [
    {
      budget_id: 5, category_id: 2, lifecycle_state: 'active', starting_amount: '600.00',
      adjustment_total: '100.00', final_funded: '700.00', actual_spent: '800.00',
      remaining: '-100.00', deficit: '100.00', categories: { name: 'Fuel', type: 'expense' },
    },
    { budget_id: null, category_id: 3, lifecycle_state: 'no_budget', actual_spent: '50.00' },
  ],
  history: [{ id: 1, operation_type: 'manual_funding' }],
};

const call = async (method, request, responseData = state, responseError = null) => {
  const calls = [];
  const fake = {
    async rpc(name, params) {
      calls.push({ name, params });
      return { data: responseData, error: responseError };
    },
  };
  const controller = loadControllerWithFake('./budgetHandlers', fake);
  const res = createMockResponse();
  await controller[method]({ budgetDb: fake, query: {}, body: {}, params: {}, ...request }, res);
  return { calls, res };
};

test('canonical monthly API returns all funded state and actuals', async () => {
  const { calls, res } = await call('getFundedBudgetMonth', { query: { month: '2026-08' } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, state);
  assert.deepEqual(calls, [{ name: 'get_funded_budget_month', params: { p_month: '2026-08' } }]);
});

test('compatibility monthly API derives amount from final funded and omits inactive/no-budget', async () => {
  const { res } = await call('getBudgetsByMonth', { query: { month: '2026-08' } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.length, 1);
  assert.equal(res.body[0].amount, '700.00');
  assert.equal(res.body[0].starting_amount, '600.00');
});

test('history API exposes immutable operations, carryover, disposition, and Savings without transaction duplication', async () => {
  const { res } = await call('getBudgetHistory', { query: { month: '2026-08' } });
  assert.deepEqual(res.body, {
    month: '2026-08', history: state.history, carryover_history: [],
    unused_disposition_history: [], funding_action_history: [], savings: { balance: '0.00' },
    savings_transfer_history: [], cash_bridge: null,
  });
  assert.equal(Object.hasOwn(res.body, 'transactions'), false);
});

test('manual funding maps the source label and request key to one RPC', async () => {
  const { calls, res } = await call('addManualFunding', { body: {
    month: '2026-08', amount: '1000.00', source_label: 'Confirmed cash', request_key: '76e90345-841b-50d0-8f86-4643278e5c46',
  } });
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'add_manual_budget_funding');
  assert.equal(calls[0].params.p_amount, '1000.00');
  assert.equal(calls[0].params.p_source_label, 'Confirmed cash');
  assert.equal(calls[0].params.p_request_key, '76e90345-841b-50d0-8f86-4643278e5c46');
});

test('first allocation preserves explicit zero rather than treating it as missing', async () => {
  const { calls, res } = await call('establishBudget', { body: {
    month: '2026-08', category_id: 2, starting_amount: '0', request_key: 'caba4f67-c7c7-506e-bd00-19377d60678c',
  } });
  assert.equal(res.statusCode, 200);
  assert.equal(calls[0].name, 'establish_funded_budget');
  assert.equal(calls[0].params.p_starting_amount, '0');
});

test('authoritative mutation money rejects JSON numbers before an RPC call', async () => {
  const { calls, res } = await call('addManualFunding', { body: {
    month: '2026-08', amount: 1000, source_label: 'Confirmed cash', request_key: '5a883d12-61b3-58a0-acce-876989aedd25',
  } });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'INVALID_MONEY_FORMAT');
  assert.equal(calls.length, 0);
});

test('every funded allocation controller rejects numeric JSON money', async () => {
  const cases = [
    ['establishBudget', { body: {
      month: '2026-08', category_id: 2, starting_amount: 1000, request_key: '36fc0f19-a138-58e2-8d9c-8a39a2f61467',
    } }],
    ['adjustBudget', {
      params: { id: '5' }, body: { target_amount: 1000, request_key: '004eefef-a113-50eb-98b5-8888a2d8931d' },
    }],
    ['reactivateBudget', {
      params: { id: '5' }, body: { additional_amount: 1000, request_key: '9e37e54c-e93d-5c7e-92dc-0a57aedac065' },
    }],
  ];
  for (const [method, request] of cases) {
    const { calls, res } = await call(method, request);
    assert.equal(res.statusCode, 400, `${method} accepted a JSON number`);
    assert.equal(res.body.code, 'INVALID_MONEY_FORMAT');
    assert.equal(calls.length, 0);
  }
});

test('large exact decimal strings reach PostgreSQL without JavaScript coercion', async () => {
  const exact = '9007199254740993.01';
  const { calls, res } = await call('adjustBudget', {
    params: { id: '5' }, body: { target_amount: exact, request_key: '9368f503-3736-5035-850e-3335bcbf6bef' },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(calls[0].params.p_target_amount, exact);
});

test('malformed, exponent, non-finite, over-precision, and non-string money are rejected', async () => {
  const invalidValues = [
    null, true, '', 'NaN', 'Infinity', '-Infinity', '1e3', '1,000.00', ' 1000 ',
    '1.001', '-1.00', '01.00',
  ];
  for (const targetAmount of invalidValues) {
    const { calls, res } = await call('adjustBudget', {
      params: { id: '5' }, body: { target_amount: targetAmount, request_key: '23e81980-34d7-5260-8d29-52a87a0ecd5d' },
    });
    assert.equal(res.statusCode, 400, `expected rejection for ${String(targetAmount)}`);
    assert.equal(res.body.code, 'INVALID_MONEY_FORMAT');
    assert.equal(calls.length, 0);
  }
});

test('endpoint-specific zero rules accept allocation targets but reject zero funding', async () => {
  const manual = await call('addManualFunding', { body: {
    month: '2026-08', amount: '0.00', source_label: 'Confirmed cash', request_key: '368098cd-231f-5707-a8ec-6faaa91c8c73',
  } });
  assert.equal(manual.res.statusCode, 400);
  assert.equal(manual.res.body.code, 'INVALID_MONEY_AMOUNT');
  assert.equal(manual.calls.length, 0);

  const adjust = await call('adjustBudget', {
    params: { id: '5' }, body: { target_amount: '0.00', request_key: 'c6ffdc67-3e51-5f31-9ba5-296301e56a79' },
  });
  assert.equal(adjust.res.statusCode, 200);
  assert.equal(adjust.calls[0].params.p_target_amount, '0.00');

  const reactivate = await call('reactivateBudget', {
    params: { id: '5' }, body: { additional_amount: '0', request_key: '653c14be-8c68-5901-b37f-7e5002e7757b' },
  });
  assert.equal(reactivate.res.statusCode, 200);
  assert.equal(reactivate.calls[0].params.p_additional_amount, '0');
});

test('compatibility upsert rejects numeric JSON money before reading current state', async () => {
  const { calls, res } = await call('upsertBudget', { body: {
    category_id: 2, month: '2026-08', amount: 1000, request_key: '9bb8c212-3878-5e1a-8191-3dacaad658e8',
  } });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'INVALID_MONEY_FORMAT');
  assert.equal(calls.length, 0);
});

test('domain conflicts return a stable code and status', async () => {
  const error = { code: '23514', message: 'Insufficient unallocated funds' };
  const { res } = await call('adjustBudget', {
    params: { id: '5' }, body: { target_amount: '900.00', request_key: '633e0fa7-eede-5e2c-8d0e-6a1e3d0dd68b' },
  }, null, error);
  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, { error: error.message, code: error.code });
});

test('compatibility delete route invokes removal RPC and cannot hard-delete', async () => {
  const { calls, res } = await call('deleteBudget', {
    params: { id: '5' }, body: { request_key: '10aef0c6-3ec8-5b8a-b053-4aea84d873b9' },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'remove_funded_budget');
  assert.equal(res.body.message, 'Budget removed; funded history was preserved');
});

test('copy maps the whole action to one atomic RPC with no controller-side writes', async () => {
  const { calls, res } = await call('copyBudget', { body: {
    fromMonth: '2026-08', toMonth: '2026-09', request_key: '22ecaca3-875d-5321-9eaa-7ed84b718061',
  } });
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    name: 'copy_funded_budget_month',
    params: {
      p_from_month: '2026-08', p_to_month: '2026-09', p_request_key: '22ecaca3-875d-5321-9eaa-7ed84b718061', p_reason: null,
    },
  });
});

test('recurring initialization is an explicit command mapped to one RPC', async () => {
  const { calls, res } = await call('initializeRecurringBudgets', { body: {
    month: '2026-08', request_key: '848073b1-5ee5-5c48-b32f-f829fc2e3ec8',
  } });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls, [{
    name: 'initialize_budget_recurring_defaults',
    params: { p_month: '2026-08', p_request_key: '848073b1-5ee5-5c48-b32f-f829fc2e3ec8', p_reason: null },
  }]);
});

test('recurring initialization requires a month and never runs from a read', async () => {
  const missing = await call('initializeRecurringBudgets', { body: { request_key: '848073b1-5ee5-5c48-b32f-f829fc2e3ec8' } });
  assert.equal(missing.res.statusCode, 400);
  assert.equal(missing.calls.length, 0);

  const read = await call('getFundedBudgetMonth', { query: { month: '2026-08' } });
  assert.deepEqual(read.calls.map((entry) => entry.name), ['get_funded_budget_month']);
});

test('month override endpoints preserve exact string money and map to one bounded RPC', async () => {
  const exact = '9007199254740993.01';
  const set = await call('setMonthOverride', {
    params: { month: '2026-09', categoryId: '2' },
    body: { amount: exact, request_key: '9aaa5c04-2bed-5af0-ae52-0d0b4eed2658' },
  });
  assert.equal(set.res.statusCode, 200);
  assert.deepEqual(set.calls, [{
    name: 'set_budget_month_override',
    params: {
      p_month: '2026-09', p_category_id: '2', p_amount: exact,
      p_request_key: '9aaa5c04-2bed-5af0-ae52-0d0b4eed2658', p_reason: null,
    },
  }]);

  const remove = await call('removeMonthOverride', {
    params: { month: '2026-09', categoryId: '2' },
    body: { request_key: '1791c149-60fd-582c-84a6-d8736d8695b6' },
  });
  assert.equal(remove.res.statusCode, 200);
  assert.equal(remove.calls[0].name, 'remove_budget_month_override');
});

test('month override rejects numeric JSON and surfaces stable funded-domain conflicts', async () => {
  const numeric = await call('setMonthOverride', {
    params: { month: '2026-09', categoryId: '2' },
    body: { amount: 1000, request_key: '3f505d5a-78e0-58ef-9963-58bbb070ae17' },
  });
  assert.equal(numeric.res.statusCode, 400);
  assert.equal(numeric.res.body.code, 'INVALID_MONEY_FORMAT');
  assert.equal(numeric.calls.length, 0);

  for (const code of [
    'MONTH_OVERRIDE_INSUFFICIENT_FUNDS',
    'MONTH_OVERRIDE_RELEASE_BLOCKED',
    'HISTORICAL_MONTH_OVERRIDE_FORBIDDEN',
  ]) {
    const result = await call('setMonthOverride', {
      params: { month: '2026-09', categoryId: '2' },
      body: { amount: '1000.00', request_key: fixtureKey(code) },
    }, null, { code: '23514', message: `${code}: exact details` });
    assert.equal(result.res.statusCode, 409);
    assert.equal(result.res.body.code, code);
  }
});

test('combined month and recurring update maps preview and apply to bounded RPCs with exact strings', async () => {
  const exact = '9007199254740993.01';
  const preview = await call('getMonthAndRecurringDefaultPreview', {
    params: { month: '2026-09', categoryId: '21' },
    body: { amount: exact },
  }, { current: '2026-09', category_id: '21', category_type: 'expense', category_active: true,
    recurring: null, rows: [{ month: '2026-09', month_id: '1', budget_id: '2', lifecycle: 'active',
      effective_base: '0.00', final_funded: '0.00', unallocated: exact, expenses: [], override: null,
      fallback_base: '0.00', fallback_source: 'none', incoming_carryover: '0.00', outgoing_carryover: '0.00',
      incoming_reallocation_resolution: '0.00', outgoing_reallocation: '0.00', unbudgeted_resolution_adjustment: '0.00',
      unused_disposition_adjustment: '0.00', other_adjustments: '0.00' }] });
  assert.equal(preview.res.statusCode, 200);
  assert.equal(preview.res.body.requested_target, exact);
  assert.deepEqual(preview.calls, [{
    name: 'budget_recurring_change_facts',
    params: { p_month: '2026-09', p_category: '21', p_future: true },
  }]);

  const apply = await call('setMonthAndRecurringDefault', {
    params: { month: '2026-09', categoryId: '21' },
    body: {
      amount: exact,
      request_key: '919e1339-0cef-5831-ae92-4a162ff14f38',
      preview_fingerprint: 'abcdefabcdefabcdefabcdefabcdefab',
    },
  });
  assert.equal(apply.res.statusCode, 200);
  assert.deepEqual(apply.calls, [{
    name: 'set_budget_month_and_recurring_default',
    params: {
      p_month: '2026-09', p_category_id: '21', p_amount: exact,
      p_request_key: '919e1339-0cef-5831-ae92-4a162ff14f38',
      p_preview_fingerprint: 'abcdefabcdefabcdefabcdefabcdefab', p_reason: null,
    },
  }]);
});

test('combined update rejects numeric JSON and malformed approved fingerprints before PostgreSQL', async () => {
  const numeric = await call('setMonthAndRecurringDefault', {
    params: { month: '2026-09', categoryId: '21' },
    body: {
      amount: 500,
      request_key: 'c041301a-d3b9-5d63-9fdc-2e29efadb222',
      preview_fingerprint: 'abcdefabcdefabcdefabcdefabcdefab',
    },
  });
  assert.equal(numeric.res.statusCode, 400);
  assert.equal(numeric.res.body.code, 'INVALID_MONEY_FORMAT');
  assert.equal(numeric.calls.length, 0);

  const fingerprint = await call('setMonthAndRecurringDefault', {
    params: { month: '2026-09', categoryId: '21' },
    body: { amount: '500.00', request_key: '0e2cc21d-b105-56bc-85ca-5b9f7a8205bc', preview_fingerprint: 'bad' },
  });
  assert.equal(fingerprint.res.statusCode, 400);
  assert.equal(fingerprint.res.body.code, 'INVALID_COMBINED_BUDGET_UPDATE_REQUEST');
  assert.equal(fingerprint.calls.length, 0);

  const stale = await call('setMonthAndRecurringDefault', {
    params: { month: '2026-09', categoryId: '21' },
    body: {
      amount: '500.00', request_key: '15a7ecf5-6525-5b01-aa17-b0f10461dce7',
      preview_fingerprint: 'abcdefabcdefabcdefabcdefabcdefab',
    },
  }, null, { code: '40001', message: 'BUDGET_MONTH_RECURRING_PREVIEW_STALE: refresh' });
  assert.equal(stale.res.statusCode, 409);
  assert.equal(stale.res.body.code, 'BUDGET_MONTH_RECURRING_PREVIEW_STALE');
});

test('carryover preview is read-only and application maps fingerprint to one bounded RPC', async () => {
  const carryoverState = {
    ...state,
    carryover: {
      eligible: true,
      fingerprint: '0123456789abcdef0123456789abcdef',
      ready_categories: [{ category_id: 2, amount: '400.00' }],
      total_incoming: '400.00',
    },
  };
  const preview = await call('getCarryoverPreview', {
    query: { month: '2026-08' },
  }, carryoverState);
  assert.equal(preview.res.statusCode, 200);
  assert.deepEqual(preview.calls, [{
    name: 'get_funded_budget_month', params: { p_month: '2026-08' },
  }]);
  assert.equal(preview.res.body.total_incoming, '400.00');

  const apply = await call('applyCarryover', { body: {
    destination_month: '2026-08',
    request_key: '206957f9-376d-5d54-b40f-58f648864f57',
    preview_fingerprint: '0123456789abcdef0123456789abcdef',
  } });
  assert.equal(apply.res.statusCode, 200);
  assert.deepEqual(apply.calls, [{
    name: 'apply_budget_carryover',
    params: {
      p_destination_month: '2026-08',
      p_request_key: '206957f9-376d-5d54-b40f-58f648864f57',
      p_preview_fingerprint: '0123456789abcdef0123456789abcdef',
      p_reason: null,
    },
  }]);
});

test('carryover application rejects malformed fingerprints before PostgreSQL', async () => {
  for (const previewFingerprint of [undefined, '', 'short', 'G'.repeat(32)]) {
    const { calls, res } = await call('applyCarryover', { body: {
      destination_month: '2026-08', request_key: '206957f9-376d-5d54-b40f-58f648864f57',
      preview_fingerprint: previewFingerprint,
    } });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'INVALID_CARRYOVER_REQUEST');
    assert.equal(calls.length, 0);
  }
});

test('carryover stale-preview serialization failures expose a stable domain conflict', async () => {
  const error = {
    code: '40001',
    message: 'CARRYOVER_PREVIEW_STALE: carryover candidate material changed; refresh before applying',
  };
  const { res } = await call('applyCarryover', { body: {
    destination_month: '2026-08',
    request_key: '206957f9-376d-5d54-b40f-58f648864f57',
    preview_fingerprint: '0123456789abcdef0123456789abcdef',
  } }, null, error);
  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, {
    error: error.message,
    code: 'CARRYOVER_PREVIEW_STALE',
  });
});

test('carryover reversal maps to the bounded compensating RPC', async () => {
  const { calls, res } = await call('reverseCarryover', {
    params: { id: '44' }, body: { request_key: 'c7dec049-3d97-574e-b233-638656804a08' },
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls, [{
    name: 'reverse_budget_carryover',
    params: { p_transfer_id: '44', p_request_key: 'c7dec049-3d97-574e-b233-638656804a08', p_reason: null },
  }]);
});

test('month-close preview, apply, and reversal map to bounded RPCs with exact fingerprints', async () => {
  const fingerprint = '1234567890abcdef1234567890abcdef';
  const previewData = {
    source: '2026-08', destination: '2026-09', current: '2026-09', source_id: '1',
    categories: [{ id: '1', src: '1', src_status: 'active', type: 'expense', name: 'Reserve',
      active: true, policy: 'savings', src_funded: '9007199254740993.01' }],
    actuals: [], closes: [], source_available: '9007199254740993.01', source_free: '0.00',
    destination_available: '0.00', destination_free: '0.00', savings: '0.00',
  };
  const preview = await call('getMonthDispositionPreview', {
    query: { month: '2026-08' },
  }, previewData);
  assert.equal(preview.res.statusCode, 200);
  assert.deepEqual(preview.calls, [{
    name: 'budget_close_facts', params: { p_source_month: '2026-08' },
  }]);

  assert.equal(preview.res.body.savings_total, '9007199254740993.01');
  assert.equal(preview.res.body.can_apply, true);
  assert.match(preview.res.body.fingerprint, /^[a-f0-9]{32}$/);

  const apply = await call('applyMonthDisposition', { body: {
    source_month: '2026-08', request_key: 'f5e7f716-8bb4-5da8-b55e-989ba3c04bf7', preview_fingerprint: fingerprint,
  } });
  assert.equal(apply.res.statusCode, 200);
  assert.deepEqual(apply.calls, [{
    name: 'apply_budget_month_disposition',
    params: {
      p_source_month: '2026-08', p_request_key: 'f5e7f716-8bb4-5da8-b55e-989ba3c04bf7',
      p_preview_fingerprint: fingerprint, p_reason: null,
    },
  }]);

  const reverse = await call('reverseMonthDisposition', {
    params: { id: '9' }, body: { request_key: 'fa67a18d-608e-5c9d-8e36-62a03c779c60' },
  });
  assert.equal(reverse.res.statusCode, 200);
  assert.deepEqual(reverse.calls, [{
    name: 'reverse_budget_month_disposition',
    params: { p_batch_id: '9', p_request_key: 'fa67a18d-608e-5c9d-8e36-62a03c779c60', p_reason: null },
  }]);
});

test('month-close rejects malformed fingerprints and retains stable domain conflicts', async () => {
  const invalid = await call('applyMonthDisposition', { body: {
    source_month: '2026-08', request_key: 'f5e7f716-8bb4-5da8-b55e-989ba3c04bf7', preview_fingerprint: 'bad',
  } });
  assert.equal(invalid.res.statusCode, 400);
  assert.equal(invalid.res.body.code, 'INVALID_MONTH_DISPOSITION_REQUEST');
  assert.equal(invalid.calls.length, 0);

  for (const code of [
    'MONTH_DISPOSITION_PREVIEW_STALE',
    'MONTH_DISPOSITION_DEFICITS_UNRESOLVED',
    'MONTH_DISPOSITION_UNBUDGETED_EXPENSES',
  ]) {
    const result = await call('applyMonthDisposition', { body: {
      source_month: '2026-08', request_key: fixtureKey(code),
      preview_fingerprint: '1234567890abcdef1234567890abcdef',
    } }, null, { code: '23514', message: `${code}: exact details` });
    assert.equal(result.res.statusCode, 409);
    assert.equal(result.res.body.code, code);
  }
});

test('reallocation preview and apply map exact money and approved material to bounded RPCs', async () => {
  const fingerprint = 'abcdefabcdefabcdefabcdefabcdefab';
  const body = {
    source_kind: 'category', source_category_id: 1,
    destination_kind: 'category', destination_category_id: 2,
    amount: '9007199254740993.01',
  };
  const preview = await call('getBudgetReallocationPreview', {
    params: { month: '2026-09' }, body,
  }, {current:'2026-09',previous:'2026-08',closed:false,unallocated:'0.00',categories:[
    {id:'1',budget:'11',type:'expense',active:true,lifecycle:'active',funded:body.amount,expenses:[]},
    {id:'2',budget:'12',type:'expense',active:true,lifecycle:'active',funded:'0.00',expenses:[]}]});
  assert.equal(preview.res.statusCode,200);
  assert.deepEqual(preview.calls,[{name:'budget_reallocation_facts',params:{p_month:'2026-09',p_source:1,p_destination:2}}]);
  assert.equal(preview.res.body.destination_after,body.amount);
  assert.equal(preview.res.body.can_apply,true);

  const apply = await call('applyBudgetReallocation', {
    params: { month: '2026-09' },
    body: { ...body, request_key: 'a2fad670-46eb-526c-8294-e3b0b1e8f5ad', preview_fingerprint: fingerprint },
  });
  assert.equal(apply.res.statusCode, 200);
  assert.equal(apply.calls[0].name, 'apply_budget_reallocation');
  assert.equal(apply.calls[0].params.p_amount, '9007199254740993.01');
  assert.equal(apply.calls[0].params.p_preview_fingerprint, fingerprint);
});

test('deficit resolution preserves canonical multi-source legs and rejects ambiguous input', async () => {
  const fingerprint = '1234567890abcdef1234567890abcdef';
  const legs = [
    { source_kind: 'unallocated', amount: '100.00' },
    { source_kind: 'category', category_id: 7, amount: '150.00' },
    { source_kind: 'savings', amount: '9007199254740993.01' },
  ];
  const preview = await call('getDeficitResolutionPreview', {
    params: { month: '2026-09', categoryId: '2' }, body: { legs },
  }, { current: '2026-09', previous:'2026-08', closed:false, savings:legs[2].amount, unallocated:'100.00',
    categories:[{ id:'2',budget:'2',lifecycle:'active',active:true,type:'expense',funded:'0.00',expenses:['9007199254741993.01'] },
      { id:'7',budget:'7',lifecycle:'active',active:true,type:'expense',name:'Source',funded:'150.00',expenses:[] }] });
  assert.equal(preview.res.statusCode, 200);
  assert.deepEqual(preview.res.body.selected_legs.map(l => l.amount), legs.map(l => l.amount));
  assert.deepEqual(preview.calls[0], { name: 'budget_resolution_facts', params: { p_month: '2026-09', p_category:'2' } });

  const apply = await call('applyDeficitResolution', {
    params: { month: '2026-09', categoryId: '2' },
    body: { legs, request_key: '4a09f2db-c116-5105-b077-ed29941fd75c', preview_fingerprint: fingerprint },
  });
  assert.equal(apply.res.statusCode, 200);
  assert.equal(apply.calls[0].name, 'apply_budget_deficit_resolution');
  assert.deepEqual(apply.calls[0].params.p_legs, legs);

  for (const invalidLegs of [
    [{ source_kind: 'savings', amount: 10 }],
    [{ source_kind: 'category', amount: '10.00' }],
    [{ source_kind: 'unallocated', amount: '1.00' }, { source_kind: 'unallocated', amount: '2.00' }],
  ]) {
    const invalid = await call('getDeficitResolutionPreview', {
      params: { month: '2026-09', categoryId: '2' }, body: { legs: invalidLegs },
    });
    assert.equal(invalid.res.statusCode, 400);
    assert.equal(invalid.calls.length, 0);
  }
});

test('funding action stale previews and lifecycle conflicts remain stable HTTP conflicts', async () => {
  for (const [method, code] of [
    ['applyBudgetReallocation', 'BUDGET_REALLOCATION_PREVIEW_STALE'],
    ['applyDeficitResolution', 'DEFICIT_RESOLUTION_PREVIEW_STALE'],
    ['applyDeficitResolution', 'BUDGET_MONTH_ALREADY_CLOSED'],
  ]) {
    const request = method === 'applyBudgetReallocation'
      ? {
        params: { month: '2026-09' },
        body: {
          source_kind: 'unallocated', destination_kind: 'category', destination_category_id: 2,
          amount: '10.00', request_key: fixtureKey(code),
          preview_fingerprint: '1234567890abcdef1234567890abcdef',
        },
      }
      : {
        params: { month: '2026-09', categoryId: '2' },
        body: {
          legs: [{ source_kind: 'unallocated', amount: '10.00' }], request_key: fixtureKey(code),
          preview_fingerprint: '1234567890abcdef1234567890abcdef',
        },
      };
    const result = await call(method, request, null, { code: '40001', message: `${code}: refresh` });
    assert.equal(result.res.statusCode, 409);
    assert.equal(result.res.body.code, code);
  }
});

test('unbudgeted resolution preview/apply preserve a user-chosen allocation independently of actual spending', async () => {
  const fingerprint = 'abcdefabcdefabcdefabcdefabcdefab';
  const legs = [
    { source_kind: 'unallocated', amount: '500.00' },
    { source_kind: 'category', category_id: 7, amount: '600.00' },
    { source_kind: 'savings', amount: '9007199254739893.01' },
  ];
  const body = { requested_amount: '9007199254740993.01', legs };
  const preview = await call('getUnbudgetedResolutionPreview', {
    params: { month: '2026-09', categoryId: '3' }, body,
  }, {
    current:'2026-09',previous:'2026-08',closed:false,pending_override:false,savings:'0.00',unallocated:'9007199254740993.01',
    categories:[{id:'3',name:'Target',icon:null,type:'expense',active:true,budget:null,lifecycle:null,expenses:['27.36']}],
  });
  assert.equal(preview.res.statusCode, 200);
  assert.equal(preview.res.body.amount_needed_to_cover_actual, '27.36');
  assert.equal(preview.res.body.requested_allocation, '9007199254740993.01');
  assert.deepEqual(preview.calls[0], { name:'budget_resolution_facts', params:{p_month:'2026-09',p_category:'3'} });
  const apply = await call('applyUnbudgetedResolution', {
    params: { month: '2026-09', categoryId: '3' },
    body: { ...body, request_key: '550ce20c-edc5-5553-ac43-6c9973ed5602', preview_fingerprint: fingerprint },
  });
  assert.equal(apply.res.statusCode, 200);
  assert.equal(apply.calls[0].name, 'apply_budget_unbudgeted_resolution');
  assert.equal(apply.calls[0].params.p_requested_amount, '9007199254740993.01');
  assert.deepEqual(apply.calls[0].params.p_legs, legs);
});

test('unbudgeted resolution rejects numeric JSON, duplicates, and malformed apply before RPC', async () => {
  for (const body of [
    { requested_amount: 10, legs: [{ source_kind: 'unallocated', amount: '10.00' }] },
    { requested_amount: '10.00', legs: [{ source_kind: 'unallocated', amount: 10 }] },
    { requested_amount: '10.00', legs: [
      { source_kind: 'savings', amount: '5.00' }, { source_kind: 'savings', amount: '5.00' },
    ] },
  ]) {
    const result = await call('getUnbudgetedResolutionPreview', {
      params: { month: '2026-09', categoryId: '3' }, body,
    });
    assert.equal(result.res.statusCode, 400);
    assert.equal(result.calls.length, 0);
  }
  const malformed = await call('applyUnbudgetedResolution', {
    params: { month: '2026-09', categoryId: '3' },
    body: { requested_amount: '0.00', legs: [], request_key: '3132511a-a461-580b-9118-4da0a24e90c9', preview_fingerprint: 'bad' },
  });
  assert.equal(malformed.res.statusCode, 400);
  assert.equal(malformed.calls.length, 0);
});

test('zero-funding reactivation and stable unbudgeted conflicts map through bounded RPCs', async () => {
  const fingerprint = '1234567890abcdef1234567890abcdef';
  const zero = await call('getUnbudgetedResolutionPreview', {
    params: { month: '2026-09', categoryId: '3' },
    body: { requested_amount: '0.00', legs: [] },
  }, { current:'2026-09',previous:'2026-08',closed:false,pending_override:false,savings:'0.00',unallocated:'0.00',categories:[{id:'3',name:'Food',type:'expense',active:true,budget:'5',lifecycle:'inactive',funded:'9.00',expenses:['9.00']}] });
  assert.equal(zero.res.statusCode, 200);
  assert.deepEqual(zero.res.body.selected_legs, []);
  assert.equal(zero.res.body.resolution_mode,'reactivated');
  assert.equal(zero.res.body.can_apply,true);
  for (const code of [
    'UNBUDGETED_RESOLUTION_PREVIEW_STALE', 'NO_UNBUDGETED_EXPENSE',
    'UNBUDGETED_RESOLUTION_SOURCE_INSUFFICIENT', 'BUDGET_MONTH_ALREADY_CLOSED',
  ]) {
    const result = await call('applyUnbudgetedResolution', {
      params: { month: '2026-09', categoryId: '3' },
      body: {
        requested_amount: '10.00', legs: [{ source_kind: 'unallocated', amount: '10.00' }],
        request_key: fixtureKey(code), preview_fingerprint: fingerprint,
      },
    }, null, { code: '23514', message: `${code}: exact details` });
    assert.equal(result.res.statusCode, 409);
    assert.equal(result.res.body.code, code);
  }
});

const exactAnnualFake = () => ({
  async rpc(name, params) {
    assert.equal(name, 'budget_report_facts');
    assert.equal(params.p_year, 2026);
    const budgets = [
      { category_id: '1', month: '2026-01', amount: '9007199254740993.01', categories: { name: 'Large', icon: null }, lifecycle_state: 'active' },
      { category_id: '2', month: '2026-01', amount: '0.30', categories: { name: 'Decimal', icon: null }, lifecycle_state: 'active' },
    ];
    const expenses = [
      { date: '2026-01-01', category_id: '1', amount: '0.10', category_name: 'Large', category_icon: null },
      { date: '2026-01-01', category_id: '2', amount: '0.20', category_name: 'Decimal', category_icon: null },
    ];
    const cash = params.p_with_cash ? [
      { total_amount: '0.30' },
      { total_amount: '300.00', savings: { active: true, source_kind: 'budget_surplus', event_kind: 'deposit' } },
    ] : [];
    return { data: { budgets, expenses, cash } };
  },
});

test('annual compatibility aggregates final funded and actual values with exact decimals', async () => {
  const controller = loadControllerWithFake('./budgetHandlers', exactAnnualFake());
  const res = createMockResponse();
  await controller.getAnnualSummary({ query: { year: '2026' } }, res);
  assert.equal(res.body.summary.yearly_planned, '9007199254740993.31');
  assert.equal(res.body.summary.yearly_actual, '0.30');
  assert.deepEqual(res.body.summary.cash_bridge, { cash_expenses: '300.30', funded_savings_transfers: '300.00', manual_savings_deposits: '0.00', envelope_actuals: '0.30' });
  assert.equal(res.body.summary.remaining, '9007199254740993.01');
  assert.equal(res.body.monthly[0].planned, '9007199254740993.31');
  assert.equal(res.body.monthly[0].actual, '0.30');
  assert.equal(res.body.categories.find((category) => category.category_id === 2).planned, '0.30');
});

test('monthly category compatibility totals never aggregate money with JavaScript Number', async () => {
  const controller = loadControllerWithFake('./budgetHandlers', exactAnnualFake());
  const res = createMockResponse();
  await controller.getMonthlyCategoryBreakdown({ query: { year: '2026' } }, res);
  assert.equal(res.body.totals.months['2026-01'].planned, '9007199254740993.31');
  assert.equal(res.body.totals.months['2026-01'].actual, '0.30');
  assert.equal(res.body.totals.months['2026-01'].diff, '9007199254740993.01');
  assert.equal(res.body.totals.yearly.planned, '9007199254740993.31');
});

test('close history distinguishes reversal, incomplete evidence and verified correction links', () => {
  const {closeLifecycle} = require('../modules/budget/close/preview');
  const base={operation:'1',summary:'10',reversal:null,legs:[{reversed:false},{reversed:false}]};
  const reversed={...base,reversal:'2',legs:[{reversed:true},{reversed:true}]};
  assert.equal(closeLifecycle([]),'open');
  assert.equal(closeLifecycle([base]),'closed');
  assert.equal(closeLifecycle([{...base,legs:[{reversed:true},{reversed:false}]}]),'unresolved');
  assert.equal(closeLifecycle([{...base,summary:null}]),'unresolved');
  assert.equal(closeLifecycle([reversed]),'fully_reversed');
  assert.equal(closeLifecycle([{...base,legs:[]}]),'closed');
  assert.equal(closeLifecycle([{...reversed,legs:[]}]),'fully_reversed');
  assert.equal(closeLifecycle([reversed,{...base,operation:'3'}]),'unresolved');
  assert.equal(closeLifecycle([reversed,{...base,operation:'3',corrected_close:'1',corrected_reversal:'2'}]),'reclosed');
});
