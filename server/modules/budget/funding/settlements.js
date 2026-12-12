'use strict';

const { toMinorUnits, fromMinorUnits } = require('../../../utils/money');
const { invalid, reconcileTarget } = require('./state');

// The common receipt transaction verifies these projected posted/allocated values
// against the actual effects before persisting any settlement.
function commandMovements(rows, name, args) {
  const changes = new Map();
  function movement(month, funding = 0n, allocation = 0n) {
    if (!month) return;
    const prior = changes.get(month) || [0n, 0n];
    changes.set(month, [prior[0] + funding, prior[1] + allocation]);
  }
  const amount = value => toMinorUnits(value ?? '0');
  const effect = args.effect || {};
  const facts = args.expected || {};
  const month = args.p_month || facts.month;
  switch (name) {
    case 'add_manual_budget_funding': movement(month, amount(args.p_amount)); break;
    case 'establish_funded_budget': movement(month, 0n, amount(effect.opening)); break;
    case 'set_funded_budget_amount':
    case 'remove_funded_budget':
    case 'reactivate_funded_budget': movement(month, 0n, amount(effect.movement)); break;
    case 'set_budget_month_override':
    case 'remove_budget_month_override':
    case 'set_budget_month_and_recurring_default':
      movement(month, 0n, amount(effect.delta));
      for (const row of effect.future || []) movement(row.month, 0n, amount(row.delta));
      break;
    case 'initialize_budget_recurring_defaults':
      for (const row of args.openings) movement(month, 0n, amount(row.amount));
      break;
    case 'copy_funded_budget_month':
      for (const row of args.effects) movement(args.p_to_month, 0n, amount(row.opening) + amount(row.movement));
      break;
    case 'reverse_funded_budget_operation':
      if (effect.entry) movement(month, amount(effect.amount));
      else movement(month, 0n, (effect.destination ? 1n : -1n) * amount(effect.amount));
      break;
    case 'correct_budget_savings_attribution': {
      const e=args.evidence;
      const allocation=e.from_budget==null ? amount(e.movement) : e.to_budget==null ? -amount(e.movement) : 0n;
      movement(args.month,0n,allocation);
      break;
    }
    case 'apply_budget_reallocation':
      movement(month, 0n, (args.p_source_kind === 'unallocated' ? 1n : args.p_destination_kind === 'unallocated' ? -1n : 0n) * amount(args.p_amount));
      break;
    case 'apply_budget_unbudgeted_resolution':
    case 'apply_budget_deficit_resolution':
      for (const leg of args.p_legs) {
        if (leg.source_kind !== 'category') movement(month, leg.source_kind === 'savings' ? amount(leg.amount) : 0n, amount(leg.amount));
      }
      break;
    case 'reverse_budget_funding_action':
    case 'reverse_budget_unbudgeted_resolution':
      for (const leg of facts.legs) movement(month, leg.kind === 'savings' ? -amount(leg.amount) : 0n,
        (leg.source ? amount(leg.amount) : 0n) - (leg.destination ? amount(leg.amount) : 0n));
      break;
    case 'correct_budget_historical_close':
    case 'apply_budget_month_disposition':
    case 'apply_budget_carryover': {
      if (rows.some(row => row.month === facts.source)) invalid('יש להסדיר את פער המימון לפני סגירת החודש.', '23514');
      const carry = amount(args.plan.carry_forward_total ?? args.plan.total_incoming);
      movement(facts.destination, carry + amount(args.plan.return_to_unallocated_total), carry);
      break;
    }
    case 'apply_savings_surplus':
      movement(args.preview.source_month, -amount(args.preview.amount), -amount(args.preview.amount));
      break;
    case 'reverse_savings_surplus':
      movement(args.result.source_month, amount(args.result.amount), amount(args.result.amount));
      break;
    case 'reverse_budget_month_disposition':
    case 'reverse_budget_carryover':
      for (const item of facts.items) {
        // A close can reference the same carry through its disposition item and its actual transfer.
        if (item.kind === 'unused_disposition' && item.policy === 'carry_forward') continue;
        const value = amount(item.amount);
        movement(facts.source, value, value);
        if (item.kind === 'carryover') movement(facts.destination, -value, -value);
        else if (item.policy === 'return_to_unallocated') movement(facts.destination, -value);
      }
      break;
  }
  return changes;
}

function existingCommandSettlements(rows, name, args) {
  const changes=commandMovements(rows,name,args);
  const amount=value=>toMinorUnits(value ?? '0');
  return rows.map(row => {
    const [funding, allocation] = changes.get(row.month) || [0n, 0n];
    const posted = amount(row.posted) + funding, allocated = amount(row.allocated) + allocation;
    const outstanding = amount(row.outstanding);
    const after = reconcileTarget(posted - outstanding, allocated);
    const settlement = posted - after.posted;
    if (settlement < 0n || (funding > 0n && settlement < (funding < outstanding ? funding : outstanding))) {
      invalid('יש להסדיר תחילה את פער המימון בחודש ' + row.month + ' כדי לשמור על ההקצאות.', '23514');
    }
    return { month: row.month, posted_before_settlement: fromMinorUnits(posted), allocated_after: fromMinorUnits(allocated),
      posted_after: fromMinorUnits(after.posted), signed_target: fromMinorUnits(after.net), settlement: fromMinorUnits(settlement) };
  });
}

module.exports = { existingCommandSettlements, commandMovements };
