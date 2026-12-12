'use strict';

const money = require('../../../utils/money');
const { toMinorUnits, fromMinorUnits } = require('../../../utils/money');

const maxAmount = 10n ** 18n - 1n;

const moneyPattern = /^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/;

function invalid(message, code = '22023') {
  throw Object.assign(new Error(message), { code });
}

function inputAmount(value, allowZero = false) {
  if (typeof value !== 'string' || !moneyPattern.test(value)) {
    invalid('יש להזין סכום בשקלים עם עד שתי ספרות אחרי הנקודה.');
  }
  const amount = toMinorUnits(value);
  if (!allowZero && amount === 0n) invalid('יש להזין סכום גדול מאפס.');
  return amount;
}

function totals(facts) {
  const posted = facts.entries.reduce((sum, entry) => sum + toMinorUnits(entry.amount), 0n);
  const allocated = facts.allocations.reduce((sum, row) => sum + toMinorUnits(row.amount), 0n);
  const retained = facts.allocations.filter(row => row.state !== 'active')
    .reduce((sum, row) => sum + toMinorUnits(row.amount), 0n);
  if (posted !== toMinorUnits(facts.posted) || allocated !== toMinorUnits(facts.allocated) || allocated > posted) {
    invalid('רכיבי מסגרת התקציב אינם תואמים לסכומים הרשומים. נדרשת בדיקה.', '23514');
  }
  return { posted, allocated, retained, free: posted - allocated };
}

// Obligations are Budget reconciliation evidence. They never enter financial transactions.
function support(facts) {
  const { posted, allocated, retained, free } = totals(facts);
  const outstanding = (facts.obligation_events || [])
    .reduce((sum, event) => sum + toMinorUnits(event.change), 0n);
  if (outstanding < 0n) invalid('רישומי הסדרת המסגרת אינם תואמים.', '23514');
  const net = posted - outstanding;
  const supported = net > 0n ? net : 0n;
  const spendable = supported > allocated ? supported - allocated : 0n;
  return { posted, allocated, retained, free, outstanding, net, supported, spendable };
}

function fundingState(facts) {
  const state = support(facts);
  return Object.fromEntries(Object.entries(state).map(([name, value]) => [name, fromMinorUnits(value)]));
}

// Given authoritative economic support after the event, calculate the least posted
// balance that preserves allocations. A negative target remains visible exactly.
function reconcileTarget(net, allocated) {
  const posted = net > allocated ? net : allocated;
  const supported = net > 0n ? net : 0n;
  return { net, posted, supported, allocated, outstanding: posted - net, spendable: posted - allocated };
}

function postedSources(facts, advances) {
  const totals = {carryover:'0.00', returned:'0.00', legacy:'0.00', manual:'0.00', advances:'0.00',
    deductions:'0.00', corrections:'0.00', income:'0.00', settlement:'0.00', savings:'0.00', other:'0.00'};
  const byId = new Map(facts.entries.map(e=>[e.id,e]));
  const linked = new Map(advances.map(a=>[a.entry,a.amount]));
  for (const entry of facts.entries) {
    const origin = byId.get(entry.reverses_entry_id) || entry;
    let key = {manual_available_funds:'manual',manual_reduction:'deductions',total_correction:'corrections',
      source_reconciliation:'income',obligation_settlement:'settlement',legacy_import:'legacy',
      savings_transfer:'savings',savings_withdrawal:'savings'}[origin.source_kind] || 'other';
    if (origin.operation_type==='carryover_in') key='carryover';
    if (origin.operation_type==='unused_return_in') key='returned';
    if (origin.operation_type==='legacy_import') key='legacy';
    if (key==='income') {
      const event=facts.obligation_events.find(e=>e.operation_id===origin.operation_id);
      if (event?.legacy_replacement) {
        key='legacy_replacement';
        totals[key] ??= '0.00';
      } else if (event?.source!=='monthly_income_forecast') key='other';
    }
    const advance = key==='manual' && linked.get(entry.id);
    if (advance) totals.advances=money.add(totals.advances,advance);
    totals[key]=money.add(totals[key],advance ? money.subtract(entry.amount,advance) : entry.amount);
  }
  if (money.compare(money.sum(Object.values(totals)),facts.posted)!==0) throw new Error('Funding components do not reconcile');
  return totals;
}

function breakdown(facts) {
  const { posted, allocated, retained, free } = totals(facts);
  const entries = facts.entries.map(entry => ({ ...entry, reversal_supported:
    !facts.closed && !entry.parent_id && !entry.reversed_by_entry_id && ['manual_funding','funding_reduction','funding_total_correction'].includes(entry.operation_type) &&
    ['manual_available_funds','manual_reduction','total_correction'].includes(entry.source_kind) }));
  return { month: facts.month, ...fundingState(facts), posted: fromMinorUnits(posted), allocated: fromMinorUnits(allocated),
    retained: fromMinorUnits(retained), unallocated: fromMinorUnits(free), entries, obligation_events: facts.obligation_events || [] };
}

module.exports = { breakdown, postedSources, inputAmount, invalid, fundingState, reconcileTarget, support, maxAmount };
