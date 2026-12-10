'use strict';

const { actualCents } = require('../spending/actualSpending');
const { toMinorUnits: cents } = require('../../../utils/money');

function reject(message, code = '23514') {
  throw Object.assign(new Error(message), { code });
}

function validate(kind, facts) {
  if (!facts) reject('Original transfer or close was not found', 'P0002');
  if (facts.reversed) reject('The operation was already reversed', '23505');
  if (facts.named_savings) reject('הסגירה כוללת הפקדה לחשבון חיסכון. יש לבדוק את היסטוריית החיסכון לפני תיקון.');
  if (facts.destination_history?.length && facts.items.some(row=>row.kind==='carryover' || row.policy==='return_to_unallocated')) {
    reject('חודש היעד נסגר בעבר. נדרשת סקירת השפעה על חודש היעד לפני ביטול ההעברה.');
  }
  let returned = 0n, reserve = 0n;
  for (const item of facts.items) {
    if (item.reversed) reject('A linked transfer was already reversed', '23505');
    if (item.source_state !== 'active') reject('MONTH_DISPOSITION_REVERSAL_BLOCKED: source category budget is inactive');
    if (item.kind === 'carryover') {
      if (item.destination_state !== 'active') reject('Carryover reversal requires active source and destination budgets');
      const spent = actualCents(item.actuals, { category: item.category_name, month: facts.destination });
      if (cents(item.amount) > cents(item.funded) - (spent > 0n ? spent : 0n)) reject('Carryover reversal would release spent destination funding');
    } else if (item.policy === 'return_to_unallocated') returned += cents(item.amount);
    else if (item.policy === 'savings') reserve += cents(item.amount);
  }
  if (kind === 'close' && cents(facts.unallocated) < returned) reject('MONTH_DISPOSITION_REVERSAL_BLOCKED: destination unallocated funding is insufficient');
  if (kind === 'close' && cents(facts.savings) < reserve) reject('MONTH_DISPOSITION_REVERSAL_BLOCKED: Savings retained funds are insufficient');
}

async function prepareCloseReversal(db, identity, kind, args) {
  const batch = kind === 'close';
  const original = batch ? args.p_batch_id : args.p_transfer_id;
  const fingerprint = (batch ? 'month_disposition_reverse|' : 'carryover_reverse|') + original;
  const {data:receipt,error} = await db.rpc('owned_budget_receipt', {p_actor:identity.p_actor,p_scope:identity.p_scope,p_key:identity.p_key});
  if (error) throw error;
  if (receipt?.state === 'committed') {
    if (receipt.digest !== identity.p_hash) reject('Request key conflict','23505');
    return {cached:receipt.result};
  }
  if (receipt?.state === 'historical') {
    if (receipt.operation_type !== (batch ? 'unused_disposition_reversal' : 'carryover_out') || receipt.fingerprint !== fingerprint) reject('Request key conflict','23505');
    return {args:{...args,fingerprint,historical:true}};
  }
  const {data:expected,error:failure} = await db.rpc('budget_close_reversal_facts',{p_kind:kind,p_id:original});
  if (failure) throw failure;
  validate(kind,expected);
  return {args:{...args,fingerprint,expected}};
}

module.exports = { validate, prepareCloseReversal };
