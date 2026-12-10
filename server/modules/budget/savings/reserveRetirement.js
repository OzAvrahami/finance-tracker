'use strict';

const { toMinorUnits: cents } = require('../../../utils/money');

function fail(message,code='22023') { throw Object.assign(new Error(message),{code}); }

function amount(text) {
  if (typeof text!=='string' || !/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(text) || cents(text)>=10n**18n) fail('יש להזין סכום מדויק בשקלים');
  return cents(text);
}

async function prepareReserve(db, identity, name, args) {
  const correction=name==='correct_savings_event';
  const receipt=await db.rpc('owned_budget_receipt',{p_key:identity.p_key,p_actor:identity.p_actor,p_scope:identity.p_scope});
  if(receipt.error) throw receipt.error;
  if(receipt.data?.state==='committed') {
    if(receipt.data.digest!==identity.p_hash) fail('מזהה הבקשה משויך לפעולה אחרת','23505');
    return {cached:receipt.data.result};
  }
  // The Savings service owns historical Savings fingerprints. Its existing replay
  // branch verifies that fingerprint before reading any mutable reserve evidence.
  if(!receipt.data || receipt.data.state==='historical') return {args:{...args,historical:true}};
  const {data:facts,error}=await db.rpc('budget_opening_reserve_facts',{p_entry:correction?args.p_entry_id:null});
  if(error)throw error;
  const command=correction?args.p_replacement:null;
  const next=amount(correction?command?.legacy_overlap_amount:args.p_legacy_overlap_amount);
  const opening=amount(correction?command?.amount:args.p_opening_amount);
  const previous=facts.previous===null?0n:cents(facts.previous);
  if(next>opening || next>cents(facts.balance)+previous || (correction && command.expected_reserve_fingerprint!==facts.fingerprint)) {
    fail('יש לרענן ולאשר את יתרת הפתיחה ואת הסכום הזמין ברזרבה.',correction?'40001':'22023');
  }
  const reason=correction?command.overlap_reason:args.p_overlap_reason;
  if((next>0n || previous>0n) && (typeof reason!=='string'||!reason.trim()||(!correction && [...reason].length>2000))) fail('יש להזין סיבה לסכום החפיפה עם הרזרבה.');
  if((next>0n || previous>0n) && !facts.category) fail('יש להפעיל קטגוריית הפקדה לחיסכון לפני התאמת רזרבה.');
  return {args:{...args,reserve_facts:facts}};
}

module.exports = { prepareReserve };
