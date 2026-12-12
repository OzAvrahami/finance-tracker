'use strict';

const { toMinorUnits: cents, fromMinorUnits: money } = require('../../../utils/money');

const components = ['override_adjustment_total','incoming_carryover','outgoing_carryover','incoming_reallocation_resolution',
  'outgoing_reallocation','unbudgeted_resolution_adjustment','unused_disposition_adjustment','other_adjustments'];

const priority = item => ({carryover:1,unused_disposition:2}[item.kind] || 3);

function classify(movement) {
  // A close may reference the same movement through its carry and disposition items.
  const [item] = [...movement.items].sort((a,b)=>priority(a)-priority(b) || (BigInt(a.id)<BigInt(b.id)?-1:1));
  if (!item) return {component:'other_adjustments'};
  if (item.kind==='month_override') return {component:'override_adjustment_total'};
  if (item.kind==='allocation_leg') return {component:['unbudgeted_resolution','unbudgeted_resolution_reversal'].includes(item.root)
    ? 'unbudgeted_resolution_adjustment':'reallocation'};
  if (['carryover','unused_disposition','savings_transfer'].includes(item.kind)) {
    return {component:item.kind==='carryover' || item.policy==='carry_forward' ? 'carry':'disposition',item};
  }
  return {component:'other_adjustments'};
}

function composeCategory(raw) {
  if (!raw?.budget_id) return null;
  const sums = Object.fromEntries(components.map(k=>[k,0n]));
  let final = cents(raw.opening_base);
  for (const movement of raw.movements) {
    const incoming = movement.destination===raw.budget_id;
    const amount = cents(movement.amount), delta = incoming ? amount : -amount;
    final += delta;
    const {component,item} = classify(movement);
    if (item) {
      const undo = item.reversed ? -1n : 1n;
      const source = movement.operation===item.source_op && raw.budget_id===item.source;
      const destination = movement.operation!==item.source_op && movement.operation===item.destination_op && raw.budget_id===item.destination;
      if (component==='carry') {
        if (source) sums.outgoing_carryover += amount*undo;
        if (destination) sums.incoming_carryover += amount*undo;
      } else if (source || destination) sums.unused_disposition_adjustment += amount*undo*(source?-1n:1n);
    } else if (component==='reallocation') {
      sums[incoming?'incoming_reallocation_resolution':'outgoing_reallocation'] += amount;
    } else sums[component] += delta;
  }
  const override = raw.starting_kind==='monthly_override';
  const net = sums.unbudgeted_resolution_adjustment;
  return {
    ...Object.fromEntries(Object.entries(sums).map(([k,v])=>[k,money(v)])),
    incoming_unbudgeted_resolution:money(net>0n?net:0n),outgoing_unbudgeted_resolution:money(net<0n?-net:0n),
    effective_base:money(cents(raw.opening_base)+sums.override_adjustment_total),final_funded:money(final),
    fallback_base:override ? raw.initial_base??'0.00' : raw.opening_base,
    fallback_source:override ? raw.initial_source??'none' : raw.starting_kind,
  };
}

module.exports = { composeCategory };
