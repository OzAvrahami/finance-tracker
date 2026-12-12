'use strict';

const { createHash } = require('node:crypto');
const { toMinorUnits: cents, fromMinorUnits: money } = require('../../../utils/money');
const { actualCents } = require('../spending/actualSpending');
const { dispositionPreview } = require('../close/preview');
const { fingerprintText } = require('../commands/fingerprint');

const md5=text=>createHash('md5').update(text).digest('hex');

const fields=['source_month','category_id','account_id','amount','payment_source_id','cash_date'];

function fail(message,details,code='22023') {throw Object.assign(new Error(message),{code,details,savingsCode:details});}

function normalize(command) {
  if (!command || typeof command!=='object' || Object.keys(command).length!==fields.length ||
    fields.some(k=>typeof command[k]!=='string') || !/^\d{4}-(0[1-9]|1[0-2])$/.test(command.source_month) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(command.cash_date) || ['category_id','account_id','payment_source_id'].some(k=>!/^[1-9]\d*$/.test(command[k]))) fail('פרטי ההעברה אינם תקינים');
  if (!/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(command.amount) || cents(command.amount)<=0n || cents(command.amount)>=10n**18n) fail('הזינו סכום חיובי מדויק בשקלים','SAVINGS_EXACT_MONEY_REQUIRED');
  return {...command,amount:money(cents(command.amount))};
}

function transferPreview(c,f) {
  if(f.account_status!=='active' || !f.payment_active || !f.deposit_category) fail('יש לבחור חשבון חיסכון ואמצעי תשלום פעילים','SAVINGS_REFERENCE_INACTIVE');
  if(f.category_type!=='expense' || !f.category_active || f.role) fail('מקור העודף חייב להיות קטגוריית הוצאה פעילה שאינה חיסכון');
  if(![f.close.source,f.close.destination].includes(f.close.current) || f.cash_closed || f.touched || f.close.closes.length) fail('החודש סגור או אינו זמין להעברה היסטורית','SAVINGS_HISTORY_CORRECTION_BLOCKED');
  if(c.cash_date<f.tracking || c.cash_date>f.close.today || ![f.close.source,f.close.destination].includes(c.cash_date.slice(0,7))) fail('תאריך הכסף מחוץ לתקופת המעקב','SAVINGS_CUTOFF_VIOLATION');
  if(!f.budget_id || f.lifecycle!=='active') fail('לקטגוריה אין תקציב פעיל בחודש המקור');
  const amounts=f.close.actuals.find(a=>a.month===c.source_month && a.category===c.category_id)?.amounts??[];
  const spent=actualCents(amounts,{month:c.source_month,category:f.category_name});
  const capacity=cents(f.funded)-(spent>0n?spent:0n);
  const {close_lifecycle,close_guidance,...blockers}=dispositionPreview(f.close);
  if(blockers.deficit_blockers.length || blockers.unbudgeted_expense_blockers.length) fail('לפני העברה יש לפתור חריגות והוצאות ללא תקציב בחודש המקור');
  if(cents(c.amount)>capacity) fail('הסכום גבוה מהעודף הממומן הפנוי','SAVINGS_INSUFFICIENT_BALANCE');
  const result={...c,category_name:f.category_name,source_budget_id:f.budget_id,source_month_id:f.month_id,
    account_name:f.account_name,account_revision:f.revision,payment_source_name:f.payment_name,deposit_category_id:f.deposit_category,
    eligible_surplus:money(capacity),raw_actual:money(spent),funded_before:f.funded,funded_after:money(cents(f.funded)-cents(c.amount)),
    savings_before:f.balance,savings_after:money(cents(f.balance)+cents(c.amount)),opening_cutoff_confirmation_required:c.cash_date===f.tracking};
  // Unparsed canonical fragments retain NUMERIC scale and bigint IDs from the previous receipt contract.
  const parts={cash:JSON.stringify(f.cash),preview:fingerprintText(result,undefined,false),blockers:fingerprintText(blockers),
    account:f.account,budget:f.budget,category:f.category,payment_source:f.payment_source,policy:f.policy??'null'};
  const keys=Object.keys(parts).sort((a,b)=>a.length-b.length || Buffer.compare(Buffer.from(a),Buffer.from(b)));
  return {...result,fingerprint:md5('{'+keys.map(k=>JSON.stringify(k)+': '+parts[k]).join(', ')+'}')};
}

function reversalPreview(facts) {
  const { header, records } = facts;
  const reversible = !facts.parent && !facts.reversed && !facts.voided && !facts.close && !facts.transfer
    && facts.active && [facts.current,facts.previous].includes(header.source_month);
  const result = {...header,reversible,reason:reversible ? null : 'אין לבטל העברה שכבר בוטלה או נכללה בסגירה/היסטוריה תקציבית'};
  const parts = {...records,result:fingerprintText(result,undefined,false)};
  const ordered = Object.keys(parts).sort((a,b)=>a.length-b.length || Buffer.compare(Buffer.from(a),Buffer.from(b)));
  const fingerprint = md5('{'+ordered.map(k=>JSON.stringify(k)+': '+(parts[k]??'null')).join(', ')+'}');
  return {...result,fingerprint};
}

function projectCloseBalances(previews) {
  const accounts = new Map();
  return previews.map(preview => {
    const prior = accounts.get(preview.account_id);
    if (prior && (prior.opening !== preview.savings_before || prior.revision !== preview.account_revision)) {
      fail('יתרת החיסכון השתנתה במהלך הסקירה. יש לרענן ולבדוק את כל ההעברות.', 'SAVINGS_PREVIEW_STALE', '40001');
    }
    const before = prior?.after ?? preview.savings_before;
    const after = money(cents(before) + cents(preview.amount));
    accounts.set(preview.account_id, {opening:preview.savings_before,revision:preview.account_revision,after});
    return {...preview,savings_before:before,savings_after:after};
  });
}

module.exports = { reversalPreview, normalize, transferPreview, md5, fail, projectCloseBalances };
