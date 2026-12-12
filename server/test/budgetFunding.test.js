'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { adjustmentPreview } = require('../modules/budget/funding/adjustment');
const { breakdown } = require('../modules/budget/funding/state');

const facts = {
  month: '2025-02', closed: false, posted: '35000.00', allocated: '28000.00',
  entries: [{ id: '1', amount: '35000.00', source_kind: 'legacy_import' }],
  allocations: [{ amount: '26000.00', state: 'active' }, { amount: '2000.00', state: 'removed' }],
};
const preview = (kind, amount, override = {}) =>
  adjustmentPreview(facts, { kind, amount, reason: 'בדיקת מסגרת', ...override });

test('desired total uses exact posted funding and all retained allocations', () => {
  const p = preview('set_total', '30000');
  assert.equal(p.can_apply, true);
  assert.equal(p.delta, '-5000.00');
  assert.equal(p.proposed_unallocated, '2000.00');
  assert.equal(p.retained, '2000.00');
  assert.equal(preview('set_total', '36000.01').delta, '1000.01');
  assert.equal(preview('deduct', '5000').proposed, '30000.00');
  assert.equal(preview('set_total', '26328').release_required, '1672.00');
  assert.equal(preview('deduct', '8672').can_apply, false);
  assert.equal(preview('set_total', '0').release_required, '28000.00');
  assert.equal(adjustmentPreview({ ...facts, allocated: '0.00', allocations: [] },
    { kind: 'set_total', amount: '0', reason: 'סגירת מסגרת' }).can_apply, true);
});

test('preview validates exact input, reason, no-op, closed months and signed reconciliation', () => {
  for (const value of ['-1', '0.001', '2e1', '10000000000000000', '', 10]) {
    assert.throws(() => preview('set_total', value), { code: '22023' });
  }
  assert.throws(() => preview('deduct', '0'), { code: '22023' });
  assert.throws(() => preview('set_total', '35000'), { code: '22023' });
  assert.throws(() => preview('deduct', '1', { reason: '  ' }), { code: '22023' });
  assert.throws(() => breakdown({ ...facts, posted: '35000.01' }), { code: '23514' });
  const request = { kind: 'deduct', amount: '1', reason: 'בדיקה' };
  const open = adjustmentPreview(facts, request);
  const closed = adjustmentPreview({ ...facts, closed: true }, request);
  assert.equal(closed.can_apply, false);
  assert.notEqual(closed.fingerprint, open.fingerprint);
});

test('a discretionary debit accounts for settlement when explaining what must be released', () => {
  const current = { ...facts, posted:'90.00',allocated:'90.00',entries:[{amount:'90.00'}],
    allocations:[{amount:'90.00',state:'active'}],obligation_events:[{change:'70.00'}] };
  const debit = amount => adjustmentPreview(current,{kind:'deduct',reason:'Reviewed reduction',amount});
  assert.equal(debit('10').can_apply,false);
  assert.equal(debit('10').release_required,'80.00');
  assert.equal(debit('10').support_required,'0.00');
  assert.equal(debit('30').release_required,'90.00');
  assert.equal(debit('30').support_required,'10.00');
});

test('retiring an import preserves an independent deduction and its unsupported signed target',()=>{
  const {planFundingChange}=require('../modules/budget/funding/adjustment');
  const original={month:'2026-12',closed:false,posted:'20.00',allocated:'0.00',allocations:[],entries:[
    {id:'1',amount:'100.00',source_kind:'legacy_import'},{id:'2',amount:'-80.00',source_kind:'manual_reduction'}]};
  const effect=planFundingChange(original,{kind:'source',amount:'0.00',source:'monthly_income_forecast',revision:'1'},
    {entries:[{id:'1'}],total:'100.00'});
  assert.deepEqual([effect.after,effect.signed_target,effect.outstanding,effect.spendable,effect.principal],
    ['0.00','-80.00','80.00','0.00','-20.00']);
  assert.equal(original.entries[1].amount,'-80.00');
});
