'use strict';

const { toMinorUnits, fromMinorUnits } = require('../../../utils/money');
const { actualCents } = require('../spending/actualSpending');

function reject(code,message) { throw Object.assign(new Error(message), {code}); }

function decideReversal(facts) {
  if (facts.reversed) reject('23505','Budget operation has already been reversed');
  const free=toMinorUnits(facts.unallocated);
  if (['manual_funding','funding_reduction','funding_total_correction'].includes(facts.type)) {
    const discretionary = ['manual_reduction', 'total_correction'].includes(facts.source_kind);
    if (discretionary && facts.closed) reject('55000','ביטול התאמת מימון בחודש שנסגר מחייב סקירה היסטורית.');
    if (!discretionary && (facts.source_kind !== 'manual_available_funds' || toMinorUnits(facts.amount) <= 0n)) {
      reject('P0001','Only positive manual funding operations can be reversed');
    }
    const amount=toMinorUnits(facts.amount);
    if (amount > free) reject('23514','הביטול דורש שחרור מימון בסך ' + fromMinorUnits(amount - free) + ' ש״ח. יש לבדוק את ההקצאות ואת פער המימון.');
    return { entry:facts.entry, amount:fromMinorUnits(-amount), label:'Reversal: '+facts.label };
  }
  if (facts.type !== 'adjustment') {
    if (['savings_reserve_retirement','savings_reserve_retirement_reversal','savings_account_transfer','savings_account_transfer_reversal'].includes(facts.type)) {
      reject('23514','פעולת חיסכון מחייבת פקודת תיקון ייעודית');
    }
    reject('0A000','Operation requires its dedicated correction workflow');
  }
  if (!facts.movement) reject('P0001','Adjustment has no movement');
  const amount=toMinorUnits(facts.moved);
  if (facts.source === null) {
    const releasable=toMinorUnits(facts.funded)-actualCents(facts.expenses, { month: facts.month, category: facts.category_name });
    if (amount > releasable) reject('23514','Adjustment reversal would release spent funding');
  } else if (amount > free) reject('23514','Adjustment reversal requires more unallocated funds than are available');
  return { source:facts.destination, destination:facts.source, amount:facts.moved };
}

module.exports = { decideReversal, reject };
