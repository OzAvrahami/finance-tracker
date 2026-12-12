'use strict';

const money = require('../../../utils/money');
const { breakdown, postedSources } = require('../funding/state');
const { sumExact } = require('../income/reconciliation');
const { fingerprint } = require('../income/configuration');

const reasons = {
  SPENDING_PRECISION:['סכום ההוצאות המדויק בחודש כולל שברי אגורה. יש לבדוק את התנועות בקטגוריה לפני הסגירה.','source','בדיקת הוצאות הקטגוריה'],
  POLICY_UNCONFIGURED:['לא הוגדר מה לעשות עם היתרה שלא נוצלה בקטגוריה זו.','policy','הגדרת הטיפול ביתרה'],
  SAVINGS_REFERENCE_INACTIVE:['חשבון החיסכון שנבחר אינו פעיל. יש לבחור יעד פעיל.','policy','בחירת יעד חיסכון'],
  CATEGORY_NOT_EXPENSE:['ניתן להעביר יתרות רק מקטגוריית הוצאה. יש לבדוק את סיווג הקטגוריה.','categories','בדיקת הקטגוריה'],
  CATEGORY_INACTIVE:['הקטגוריה אינה פעילה. יש לבדוק את מצב הקטגוריה.','categories','בדיקת הקטגוריה'],
  SOURCE_BUDGET_INACTIVE:['התקציב בחודש המקור אינו פעיל. יש לבדוק את מצב התקציב.','source','בדיקת תקציב המקור'],
  SOURCE_BUDGET_MISSING:['לא נמצא תקציב מקור לקטגוריה. יש לבדוק את תקציב החודש.','source','בדיקת תקציב המקור'],
  NO_ELIGIBLE_BALANCE:['אין יתרה זמינה להעברה מקטגוריה זו.','source','בדיקת יתרת הקטגוריה'],
  CARRY_FORWARD_NOT_READY:['הקטגוריה עדיין אינה מוכנה להעברה. יש לבדוק את תקציב חודש היעד.','destination','בדיקת חודש היעד'],
  DESTINATION_BUDGET_INACTIVE:['התקציב בחודש היעד אינו פעיל.','destination','בדיקת תקציב היעד'],
  MONTH_OVERRIDE_INITIALIZATION_REQUIRED:['יש להחיל את התקציב החודשי שהוגדר בחודש היעד.','initialize','הכנת חודש היעד'],
  RECURRING_INITIALIZATION_REQUIRED:['יש להחיל את התקציבים החוזרים בחודש היעד.','initialize','הכנת חודש היעד'],
  UNBUDGETED_ACTUAL_EXISTS:['בחודש היעד נרשמה הוצאה ללא תקציב מתאים.','destination-unbudgeted','בדיקת ההוצאה בחודש היעד'],
  DESTINATION_DEFICIT:['בקטגוריה קיים גירעון בחודש היעד.','destination','טיפול בגירעון בחודש היעד'],
  SOURCE_DEFICIT:['ההוצאות בקטגוריה עולות על המימון שהוקצה. יש להסדיר את הגירעון.','source','טיפול בגירעון'],
  SOURCE_UNBUDGETED:['נרשמו הוצאות ללא תקציב פעיל בקטגוריה.','unbudgeted','טיפול בהוצאה ללא תקציב'],
  IMMEDIATELY_COMPLETED_MONTH_ONLY:['ניתן לסגור רק את החודש שהסתיים זה עתה.','month','בחירת חודש'],
  SOURCE_MONTH_MISSING:['לא נמצא תקציב בחודש המקור. יש לבדוק את החודש שנבחר.','month','בחירת חודש'],
  NO_READY_CATEGORIES:['אין יתרות המוכנות להעברה בחודש זה.','source','בדיקת פירוט התקציב'],
  FUNDING_OBLIGATION:['יש להסדיר את פער המימון לפני הסגירה.','funding','טיפול בפערי מימון'],
  ADVANCE_UNSUPPORTED:['המקדמה איבדה תמיכה בהכנסה. יש לבדוק את הקיזוז ואת פער המימון. ניתן לאשר מקור עצמאי רק עם אסמכתה.','advance','סקירת המקדמה'],
  PENDING_INCOME:['התאמת ההכנסות עדיין לא הושלמה.','income','בדיקה ורענון של התאמת ההכנסות'],
  FAILED_INCOME:['עיבוד התאמת ההכנסות נכשל. יש לבדוק את הנתונים ולנסות שוב.','income','בדיקה וניסיון חוזר'],
  INCOME_REVIEW:['יש להכריע כיצד להתייחס לתקבול בתקציב.','receipt','סקירת התקבול'],
  PENDING_APPROVAL:['התצפית ממתינה לסקירת קליטה ואינה הכנסה מאושרת. ניתן לבדוק את הרלוונטיות שלה לתקציב חודש זה.','observation','סקירת התצפית'],
  OBSERVATION_CHANGED:['נתוני התצפית השתנו מאז האישור הקודם. נדרשת בדיקה חדשה לחודש זה.','observation','סקירת התצפית מחדש'],
  INCOME_REMAINING:['עדיין צפויה הכנסה ממקור זה. יש לבדוק אם צפוי תשלום נוסף.','line','בדיקת יתרת ההכנסה הצפויה'],
  INCOME_COMPLETION:['טרם נקבע אם התקבל התשלום האחרון ממקור זה.','line','אישור מצב המקור'],
  HISTORICAL_INCOME:['תיקון ההכנסה מצריך סקירה היסטורית של החודשים המושפעים.','income','סקירת תיקון ההכנסות'],
  ACTIVATION_REQUIRED:['פרסום מימון ההכנסות ממתין לאימות ולהפעלה מורשית.','income','הצגת מצב המימון'],
  PREVIEW_STALE:['הנתונים השתנו מאז הסקירה. יש לרענן ולבדוק את הסכומים לפני אישור חדש.','refresh','רענון הסקירה'],
};

const fallback = ['לא ניתן להשלים את הסגירה על סמך הנתונים הקיימים. יש לרענן את הסקירה ולבדוק את הפירוט.','refresh','רענון הסקירה'];

function blocker(code, context = {}) {
  const [explanation,action,label] = Object.hasOwn(reasons,code) ? reasons[code] : fallback;
  return {code,explanation,action,label,...context};
}

function summary(blockers) {
  if (!blockers.length) return null;
  const categories = new Set(blockers.filter(b=>b.category_id!=null).map(b=>String(b.category_id)));
  if (blockers.every(b=>b.code==='POLICY_UNCONFIGURED')) return categories.size===1 ?
    'לא ניתן לסגור את החודש: בקטגוריה אחת לא נבחר מה לעשות ביתרה שנותרה.' :
    'לא ניתן לסגור את החודש: ב־'+categories.size+' קטגוריות לא נבחר מה לעשות ביתרה שנותרה.';
  return 'לא ניתן לסגור את החודש.'+(categories.size===1?' נדרש טיפול בקטגוריה אחת.':categories.size?' נדרש טיפול ב־'+categories.size+' קטגוריות.':'')+' יש לבדוק את הסיבות המפורטות בסקירה.';
}

function finalIncome(work,funding) {
  if (!work.approval) return {mode:'manual',blockers:[],snapshot:null};
  const last=work.last;
  const p=last?.projection;
  const blockers=[];
  if (work.failure) blockers.push(blocker('FAILED_INCOME'));
  else if (!last || work.generation!==work.processed) blockers.push(blocker('PENDING_INCOME'));
  else if (last.status!=='reconciled') blockers.push(blocker(last.status==='historical_review'?'HISTORICAL_INCOME':'ACTIVATION_REQUIRED'));
  if (p) {
    const sourceTarget=(funding.obligation_events || []).filter(e=>e.source==='monthly_income_forecast').at(-1)?.source_target || '0.00';
    const unsettled=money.compare(sourceTarget,p.component_target)!==0;
    if (unsettled && !blockers.length) blockers.push(blocker('PENDING_INCOME'));
    for (const a of p.advances) if (a.unsupported!=='0.00' && (unsettled || money.compare(breakdown(funding).outstanding)>0))
      blockers.push(blocker('ADVANCE_UNSUPPORTED',{subject:a.entry,amount:a.unsupported}));
    for (const r of p.receipts) if (p.needs_review.includes(r.id)) blockers.push(blocker('INCOME_REVIEW',{subject:r.id,name:r.description || r.id}));
    for (const o of p.pending) if (!o.acknowledged) blockers.push(blocker(o.status==='changed'?'OBSERVATION_CHANGED':'PENDING_APPROVAL',{subject:o.id}));
    for (const s of p.sources) if (!s.completion_confirmed || s.remaining!=='0.00') {
      blockers.push(blocker(s.remaining==='0.00'?'INCOME_COMPLETION':'INCOME_REMAINING',{subject:s.id,name:s.label,amount:s.remaining}));
    }
  }
  const excluded=p?.receipts.filter(r=>r.state==='excluded' && r.classification==='income') || [];
  const snapshot=p ? {generation:work.processed,approval_revision:work.approval_revision,original_approved:work.original_total,
    approved:work.approval.total,exact:p.exact,remainder:p.remainder,supported:p.target,component:p.component_target,
    actual:sumExact(p.receipts.filter(r=>r.classification==='income').map(r=>r.amount)),included:p.actual,
    excluded:sumExact(excluded.map(r=>r.amount)),remaining:p.remaining,sources:p.sources,receipts:p.receipts,
    advances:p.advances,pending:p.pending,decisions:work.decisions,approval:work.approval,
    funding:postedSources(breakdown(funding),p.advances),result_digest:last.facts_digest} : null;
  return {mode:'forecast',blockers,snapshot};
}

function reviewClose(plan,facts,work,funding) {
  const income=finalIncome(work,funding);
  const blockers=[...income.blockers,...(plan.precision_blockers || [])];
  if (plan.close_lifecycle==='open') {
    if (facts.destination!==facts.current) blockers.push(blocker('IMMEDIATELY_COMPLETED_MONTH_ONLY'));
    if (!facts.source_id) blockers.push(blocker('SOURCE_MONTH_MISSING'));
    for (const row of facts.funding_obligations || []) {
      if(row.month===facts.source || (row.month===facts.destination && plan.carry_forward_total && money.compare(plan.carry_forward_total)>0 && money.compare(plan.return_to_unallocated_total,row.outstanding)<0)) {
        blockers.push(blocker('FUNDING_OBLIGATION',{month:row.month,amount:row.outstanding}));
      }
    }
    for (const row of plan.deficit_blockers) blockers.push(blocker('SOURCE_DEFICIT',{category_id:row.category_id,name:row.category_name,amount:row.deficit}));
    for (const row of plan.unbudgeted_expense_blockers) blockers.push(blocker('SOURCE_UNBUDGETED',{category_id:row.category_id,name:facts.categories.find(c=>String(c.id)===String(row.category_id))?.name,amount:row.actual}));
    for (const row of plan.categories.filter(c=>c.status==='blocked')) blockers.push(blocker(row.blocked_reason,{category_id:row.category_id,name:row.category.name}));
  }
  const ready=plan.categories.filter(c=>c.status==='ready');
  const zero=income.mode==='forecast' && !plan.precision_blockers?.length && !ready.length && !plan.categories.some(c=>c.status==='blocked');
  if (!zero && !ready.length && !blockers.length && plan.close_lifecycle==='open') blockers.push(blocker('NO_READY_CATEGORIES'));
  const canApply=plan.close_lifecycle==='open' && plan.eligible && !blockers.length && (ready.length>0 || (zero && income.snapshot!=null));
  const token=fingerprint([facts,work.generation,work.processed,work.approval_revision,income.snapshot,funding]).slice(0,32);
  return {...plan,fingerprint:token,final_income:income,blockers,blocker_summary:summary(blockers),zero_transfer:zero,can_apply:canApply};
}

module.exports = { blocker, summary, finalIncome, reviewClose };
