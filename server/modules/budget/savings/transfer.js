'use strict';

const { normalize, transferPreview, md5, fail, reversalPreview, projectCloseBalances } = require('./transferPreview');
const { fingerprintText } = require('../commands/fingerprint');

async function capture(db, command) {
  const c=normalize(command);
  const {data,error}=await db.rpc('budget_savings_transfer_facts',{p_month:c.source_month,p_category:c.category_id,p_account:c.account_id,p_payment:c.payment_source_id,p_date:c.cash_date});
  if(error)throw error;
  return {facts:data,preview:transferPreview(c,data)};
}

async function prepareTransfer(db,identity,args) {
  const c=normalize(args.p_command);
  const fingerprint=md5(fingerprintText({command:c,preview:args.p_preview_fingerprint},undefined,false));
  const prior=await db.rpc('owned_budget_receipt',{p_actor:identity.p_actor,p_scope:identity.p_scope,p_key:identity.p_key});
  if(prior.error)throw prior.error;
  if(prior.data?.state==='committed') {
    if(prior.data.digest!==identity.p_hash) fail('מזהה הבקשה משויך לפעולה אחרת',null,'23505');
    return {cached:prior.data.result};
  }
  if(prior.data?.state==='historical') {
    if(prior.data.operation_type!=='savings_account_transfer'||prior.data.fingerprint!==fingerprint) fail('מזהה הבקשה משויך לפעולה אחרת',null,'23505');
    return {args:{...args,fingerprint,historical:true}};
  }
  const {facts,preview}=await capture(db,c);
  if(preview.fingerprint!==args.p_preview_fingerprint) fail('הסקירה התיישנה. יש לבדוק את הסכום מחדש','SAVINGS_PREVIEW_STALE','40001');
  return {args:{...args,fingerprint,expected:facts,preview}};
}

async function prepareSavingsReversal(db,identity,args) {
  const reason = typeof args.p_reason==='string' ? args.p_reason.replace(/^ +| +$/g,'') : '';
  if (!reason || [...args.p_reason].length>2000 || !args.p_preview_fingerprint) fail('יש להזין סיבה ולאשר סקירת ביטול עדכנית');
  const fingerprint = md5(fingerprintText({operation_id:String(args.p_operation_id),preview:args.p_preview_fingerprint,reason},undefined,false));
  const receipt = await db.rpc('owned_budget_receipt',{p_actor:identity.p_actor,p_scope:identity.p_scope,p_key:identity.p_key});
  if(receipt.error) throw receipt.error;
  if(receipt.data?.state==='committed') {
    if(receipt.data.digest!==identity.p_hash) fail('מזהה הבקשה כבר שימש לפרטים אחרים',null,'23505');
    return {cached:receipt.data.result};
  }
  if(receipt.data?.state==='historical') {
    if(receipt.data.operation_type!=='savings_account_transfer_reversal' || receipt.data.fingerprint!==fingerprint) fail('מזהה הבקשה כבר שימש לפרטים אחרים',null,'23505');
    return {args:{...args,fingerprint,historical:true}};
  }
  const {data:expected,error}=await db.rpc('budget_savings_reversal_facts',{p_id:args.p_operation_id});
  if(error) throw error;
  if(!expected) fail('העברת העודף לא נמצאה',null,'P0002');
  const {fingerprint:current,...result}=reversalPreview(expected);
  if(!result.reversible) fail('לא ניתן לבטל העברה היסטורית; החזרת כסף אמיתית נרשמת כמשיכה חדשה','SAVINGS_HISTORY_CORRECTION_BLOCKED');
  if(current!==args.p_preview_fingerprint) fail('נתוני ההעברה השתנו; רעננו את ההיסטוריה לפני הביטול','SAVINGS_PREVIEW_STALE','40001');
  return {args:{...args,p_reason:reason,fingerprint,expected,result}};
}

async function captureClosePreviews(db, commands) {
  if (!Array.isArray(commands) || !commands.length) fail('יש לבחור יעדי חיסכון לסקירה.');
  const normalized = commands.map(normalize);
  if (new Set(normalized.map(row=>row.category_id)).size !== normalized.length ||
      normalized.some(row=>row.source_month !== normalized[0].source_month)) {
    fail('יש לסקור כל קטגוריה פעם אחת ובאותו חודש.');
  }
  const rows = [];
  for (const command of normalized) rows.push((await capture(db,command)).preview);
  return projectCloseBalances(rows);
}

module.exports = { prepareTransfer, prepareSavingsReversal, capture, captureClosePreviews };
