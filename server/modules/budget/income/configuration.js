'use strict';

const { createHash } = require('node:crypto');

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const monthKey = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;

function reject(message, status = 400) { throw Object.assign(new Error(message), { status }); }

function validId(id, max = 9223372036854775807n) {
  return typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= max;
}

function label(value, max = 1000) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) reject('יש להזין טקסט תקין באורך המותר.');
  return value.trim();
}

function date(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) reject('יש להזין תאריך תקין.');
  const parsed = new Date(value + 'T12:00:00Z');
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0,10) !== value) reject('התאריך אינו תקין.');
  return value;
}

function selection(ids, month) {
  if (!Array.isArray(ids) || ids.length > 200 || ids.some(id => !validId(id, 2147483647n))) reject('מזהי התנועות אינם תקינים.');
  if (month != null && !monthKey.test(month)) reject('יש לבחור חודש תקין.');
  return { p_ids: [...new Set(ids)], p_month: month ? month+'-01' : null };
}

const revision = (facts, kind, subject) => facts.settings.find(row => row.kind === kind && row.subject === subject);

const fingerprint = facts => createHash('sha256').update(JSON.stringify(facts)).digest('hex');

function cashClass(row, category) {
  if (row.voided || row.movement !== 'income' || row.bank === 'refund') return 'outside';
  if (row.loan || row.savings === 'withdrawal' || category?.savings_role === 'withdrawal') return 'outside';
  if (row.savings && row.savings !== 'interest_payout') return 'outside';
  if (!category || !/^(?:0*[1-9]\d*(?:\.\d+)?|0+\.\d*[1-9]\d*)$/.test(row.amount)) return 'unresolved';
  return 'income';
}

function receiptEvidence(row) {
  return fingerprint([row.id,row.created,row.category,row.date,row.amount,row.payment,row.description,row.external_ref,row.savings]);
}

function receiptState(facts, row, index) {
  const category = index ? index.categories.get(row.category) : facts.categories.find(c => c.id === row.category);
  const getRevision = (kind,subject) => index ? index.settings.get(kind+'/'+subject) : revision(facts,kind,subject);
  const classification = cashClass(row, category);
  const saved = getRevision('receipt',row.id)?.value;
  const current = saved && saved.created === row.created ? saved : {};
  const link = current.association;
  const source = link && getRevision('source',link.id);
  const needsReview = Boolean(link && (!source || link.receipt_evidence !== receiptEvidence(row) || classification !== 'income'));
  return { id:row.id, category:row.category, date:row.date, classification, excluded:Boolean(current.excluded),
    exclusion_reason:current.exclusion_reason || null, association:link || null, association_needs_review:needsReview,
    historically_eligible:classification === 'income' && getRevision('category',row.category)?.value.included === true && !current.excluded };
}

function present(facts, ids, month) {
  const index = { categories:new Map(facts.categories.map(c=>[c.id,c])),
    settings:new Map(facts.settings.map(r=>[r.kind+'/'+r.subject,r])) };
  const requested = new Set(ids);
  const receipts = facts.cash.map(row => receiptState(facts,row,index));
  const coverage = month && revision(facts,'coverage',month);
  const status = coverage?.value.status || 'unknown';
  const observations = month ? receipts.filter(r => r.date.slice(0,7) === month) : [];
  const complete = ['attested','verified'].includes(status);
  return { version:facts.version, fingerprint:fingerprint(facts),
    categories:facts.categories.map(c => ({...c, included:revision(facts,'category',c.id)?.value.included ?? null})),
    sources:facts.settings.filter(r => r.kind === 'source').map(r => ({id:r.subject, ...r.value, revision:r.revision})),
    receipts:receipts.filter(r => requested.has(r.id)),
    coverage:month ? {month,status,evidence:coverage?.reason || null,actor:coverage?.actor_id || null,
      recorded_at:coverage?.recorded_at || null,
      zero_income:complete && !observations.some(r => r.classification !== 'outside') ? true :
        observations.some(r => r.classification === 'income') ? false : null} : null };
}

function plan(facts, input, month, importProof = null) {
  const {kind,subject,value} = input;
  const reason = label(input.reason);
  if (!value || typeof value !== 'object' || Array.isArray(value)) reject('פרטי ההגדרה חסרים.');
  if (input.fingerprint !== fingerprint(facts)) reject('הנתונים השתנו. יש לרענן את הסקירה ולאשר שוב.',409);
  let next;
  let family = kind;
  if (kind === 'category') {
    if (!facts.categories.some(c => c.id===subject) || typeof value.included !== 'boolean') reject('יש לבחור קטגוריית הכנסה ואופן הכללה.');
    next = {included:value.included};
  } else if (kind === 'source') {
    if (typeof subject !== 'string' || subject !== subject.toLowerCase() || !uuid.test(subject) || !facts.categories.some(c => c.id === value.category)) reject('יש לבחור מקור וקטגוריית הכנסה תקינים.');
    if (typeof value.active !== 'boolean' || (value.pattern != null && value.pattern !== '' && !['regular','temporary','irregular','once'].includes(value.pattern))) reject('יש לבחור מצב ותדירות למקור.');
    const start = date(value.start), end = date(value.end), expected = date(value.expected);
    const extra = value.additional_dates ?? [];
    if (!Array.isArray(extra)) reject('יש לבחור מועדי קבלה תקינים.');
    const additionalDates = extra.map(date);
    const dates = [...(expected ? [expected] : []), ...additionalDates];
    if (dates.some(day => !day) || new Set(dates).size !== dates.length) reject('יש לבחור תאריך נפרד לכל מועד קבלה.');
    if (start && end && end < start || dates.some(day => start && day < start || end && day > end)) reject('תאריכי המקור או מועד הקבלה מחוץ לתקופה.');
    const issuer = value.identifier_issuer ? label(value.identifier_issuer,160) : null;
    const reference = value.identifier_reference ? label(value.identifier_reference,240) : null;
    if (Boolean(issuer) !== Boolean(reference) || (reference && (typeof value.evidence !== 'string' || !value.evidence.trim()))) reject('יש להזין גורם מנפיק, מזהה משלם וראיה המאשרת את המזהה.');
    if (value.single_payment_complete && (!issuer || !reference || value.pattern!=='regular' || additionalDates.length)) reject('אישור השלמה אוטומטית מחייב מקור עם תשלום יחיד סדיר, מזהה משלם וראיה מאומתת.');
    next = {...(value.single_payment_complete===true && {single_payment_complete:true}),identifier_issuer:issuer,identifier_reference:reference,name:label(value.name,160),category:value.category,active:value.active,pattern:value.pattern || null,start,end,expected,additional_dates:additionalDates.sort(),
      schedule:value.schedule ? label(value.schedule,300) : null, evidence:value.evidence ? label(value.evidence) : null};
  } else if (kind === 'exclusion' || kind === 'association') {
    family = 'receipt';
    const row = facts.cash.find(t => t.id===subject);
    if (!row || !row.created) reject('זהות התנועה לא אומתה.',409);
    const state = receiptState(facts,row);
    if (state.classification !== 'income' && !(kind === 'exclusion' && value.excluded === false && state.excluded) &&
      !(kind === 'association' && value.source === null && state.association)) reject('נדרשת תנועת הכנסה מאושרת ומזוהה.');
    next = { created:row.created,excluded:state.excluded,exclusion_reason:state.exclusion_reason,association:state.association };
    if (kind === 'exclusion') {
      if (typeof value.excluded !== 'boolean') reject('יש לבחור החרגה או שחזור.');
      next.excluded=value.excluded;
      next.exclusion_reason=value.excluded ? reason : null;
    } else if (value.source === null) next.association=null;
    else {
      const source=revision(facts,'source',value.source);
      if (!source || source.value.category !== row.category ||
        (source.value.start && row.date < source.value.start) || (source.value.end && row.date > source.value.end)) reject('המקור אינו זמין לקטגוריה ולתאריך של התנועה.');
      next.association={id:source.subject,revision:source.revision,category:row.category,date:row.date,receipt_evidence:receiptEvidence(row),evidence:reason};
    }
  } else if (kind === 'coverage') {
    // Only a trusted adapter with independently established whole-scope coverage may supply a proof.
    const verified = importProof && typeof facts.scope === 'string' && importProof.scope === facts.scope && importProof.month === month && importProof.wholeScope === true &&
      typeof importProof.reference === 'string' && importProof.reference.trim();
    if (subject !== month || !monthKey.test(subject) || !['attested','unknown','incomplete',...(verified ? ['verified'] : [])].includes(value.status)) reject('יש לבחור חודש ומצב כיסוי תקינים.');
    const currentMonth = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit'}).format(new Date());
    if (subject >= currentMonth) reject('אפשר לאשר כיסוי רק לחודש שהסתיים.');
    if (value.status==='attested' && value.confirmed !== true) reject('נדרש אישור מפורש שכל החשבונות ומקורות ההכנסה בחודש נבדקו.');
    next={status:value.status,...(value.status==='verified' && {import_reference:label(importProof.reference,240)})};
  } else reject('סוג הגדרה אינו תקין.');
  return {p_kind:family,p_subject:subject,p_value:next,p_reason:reason};
}

module.exports = { fingerprint, present, cashClass, plan, selection, reject };
