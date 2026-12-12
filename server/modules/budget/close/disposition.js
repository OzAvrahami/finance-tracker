'use strict';

const { dispositionPreview, fail, closeLifecycle, guidance, carryPreview } = require('./preview');
const { reviewClose: closeReviewReviewClose } = require('./review');
const { fingerprintText } = require('../commands/fingerprint');
const { requireGrant } = require('../activation/executionAuthority');
const { requireLocalFundingEnvironment: incomeProcessingRequireLocalFundingEnvironment } = require('../shared/localFundingEnvironment');
const { capture: savingsTransferCapture } = require('../savings/transfer');

async function readFacts(db,source) {
  const {data,error}=await db.rpc('budget_close_facts',{p_source_month:source});
  if(error)throw error;
  return data;
}

async function closeReview(db,facts,principal) {
  const base=dispositionPreview(facts);
  if (!facts.final_review_version) {
    if (!facts.income_review) return {plan:base};
    return {plan:{...base,eligible:false,can_apply:false,reason:'FUNDING_OBLIGATION',
      close_guidance:'סקירת ההכנסות הסופית אינה זמינה בגרסת הנתונים הנוכחית. הסגירה ממתינה לעדכון מאומת.'}};
  }
  if (!principal?.p_actor || !principal.p_scope) fail('42501','נדרש אישור בעל התקציב.');
  const {data:expected,error}=await db.rpc('budget_final_close_facts',{
    p_actor:principal.p_actor,p_scope:principal.p_scope,p_month:facts.source
  });
  if (error) throw error;
  if (!expected) fail('42501','לא נמצאה הרשאה לסקירת החודש.');
  const plan=closeReviewReviewClose(base,facts,expected.work,expected.funding);
  return {plan:{...plan,approvals:expected.approvals,close_history:expected.history},expected};
}

async function readDisposition(db,source,principal) {
  const facts=await readFacts(db,source);
  const {plan}=await closeReview(db,facts,principal);
  if (facts.final_review_version && JSON.stringify(await readFacts(db,source))!==JSON.stringify(facts)) {
    fail('40001','הנתונים השתנו במהלך טעינת הסקירה. יש לרענן את הסקירה.');
  }
  return plan;
}

async function prepareClose(db,identity,args,allowIncomeFunding=false,grant) {
  const source=args.p_source_month, confirmations=args.p_cash_confirmations ?? [];
  if (!Array.isArray(confirmations)) fail('22023','נדרש אישור תשלום מפורש לכל יעד חיסכון.');
  const fingerprint='month_disposition_apply|'+source+'|'+args.p_preview_fingerprint+
    (confirmations.length?'|cash:'+fingerprintText(confirmations,undefined,false):'');
  const {data:receipt,error}=await db.rpc('owned_budget_receipt',{p_actor:identity.p_actor,p_scope:identity.p_scope,p_key:identity.p_key});
  if(error) throw error;
  if(receipt?.state==='committed') {
    if(receipt.digest!==identity.p_hash)fail('23505','Request key conflict');
    return {cached:receipt.result};
  }
  if(receipt?.state==='historical') {
    if(receipt.operation_type!=='month_close' || receipt.fingerprint!==fingerprint)fail('23505','Request key conflict');
    return {args:{...args,fingerprint,historical:true}};
  }
  const facts=await readFacts(db,source);
  const lifecycle=closeLifecycle(facts.closes);
  if(lifecycle!=='open') fail('HISTORICAL_CLOSE_PROTECTED',guidance[lifecycle]);
  const {plan,expected:finalExpected}=await closeReview(db,facts,identity);
  if (finalExpected?.work.approval) {
    if (grant) requireGrant(grant, db, identity, source, 'close');
    else if (!allowIncomeFunding) fail('23514','סגירת חודש במימון תחזית מחייבת הפעלת התאמת הכנסות.');
    else incomeProcessingRequireLocalFundingEnvironment(db);
  }
  if (finalExpected && plan.fingerprint!==args.p_preview_fingerprint) fail('40001','MONTH_DISPOSITION_PREVIEW_STALE: יש לרענן את הסקירה לפני האישור.');
  if (finalExpected && plan.blockers.length) {
    const first = plan.blockers[0];
    const detail = first.code === 'FUNDING_OBLIGATION' && first.amount != null
      ? first.explanation+' '+first.amount+' ₪ ('+first.month+').' : first.explanation;
    fail('23514',plan.blocker_summary+' '+detail);
  }
  if(plan.reason==='FUNDING_OBLIGATION') fail('23514',plan.close_guidance);
  if(!plan.eligible)fail('23514','MONTH_DISPOSITION_PERIOD_INVALID: select the immediately completed month');
  if(plan.fingerprint!==args.p_preview_fingerprint) fail('40001','MONTH_DISPOSITION_PREVIEW_STALE: refresh before confirming');
  if(plan.deficit_blockers.length)fail('23514','MONTH_DISPOSITION_DEFICITS_UNRESOLVED: resolve funded category deficits');
  if(plan.unbudgeted_expense_blockers.length)fail('23514','MONTH_DISPOSITION_UNBUDGETED_EXPENSES: resolve unbudgeted expenses');
  if(plan.categories.some(r=>r.status==='blocked'))fail('23514','MONTH_DISPOSITION_BLOCKED: resolve blocked categories');
  if (!plan.can_apply) fail('23514','אין יתרות להעברה. אין פעולת סגירה זמינה לפי הסקירה הנוכחית.');
  const accounts=plan.categories.filter(r=>r.status==='ready'&&r.policy==='savings_account');
  if(accounts.length!==confirmations.length)fail('22023','יש לאשר תשלום אחד לכל יעד חיסכון.');
  const cash=[];
  for(const row of accounts) {
    const match=confirmations.filter(c=>c?.category_id===String(row.category_id));
    if(match.length!==1 || match[0].amount!==row.eligible_unused || match[0].account_id!==row.savings_account.id)fail('22023','אישור התשלום אינו תואם ליעד ולעודף בסקירה.');
    const {preview_fingerprint,...input}=match[0];
    const transfer=await savingsTransferCapture(db,{...input,source_month:source});
    if(transfer.preview.fingerprint!==preview_fingerprint)fail('40001','אישור החיסכון התיישן. יש לרענן את הסקירה.');
    cash.push(transfer);
  }
  const finalization=finalExpected && {month:source,destination:facts.destination,mode:plan.final_income.mode,
    zero_transfer:plan.zero_transfer,preview:plan.fingerprint,income:plan.final_income.snapshot,approvals:plan.approvals};
  return {args:{...args,fingerprint,expected:facts,plan,carry:carryPreview(facts),cash,
    ...(finalExpected && {final_expected:finalExpected,income_finalization:finalization})}};
}

module.exports = { prepareClose, readFacts, readDisposition };
