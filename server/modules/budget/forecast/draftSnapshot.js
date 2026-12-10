'use strict';

const { invalid } = require('./calculation');
const money = require('../../../utils/money');

function cleanLines(lines,view) {
  if (!Array.isArray(lines)) invalid('יש להזין שורות תחזית תקינות.');
  const ids = new Set();
  const categories = new Map(view.calculation.months[2].categories.map(c=>[c.id,c]));
  return lines.map(line => {
    if (!line || typeof line.id!=='string' || !line.id.trim() || line.id.length>100 || ids.has(line.id)) invalid('נדרשת זהות נפרדת לכל שורה.');
    ids.add(line.id);
    if (typeof line.amount!=='string' || !/^(0|[1-9]\d{0,15})(\.\d{1,2})?$/.test(line.amount)) invalid('יש להזין סכום לא שלילי בדיוק של עד שתי ספרות אחרי הנקודה.');
    if (typeof line.label!=='string' || !line.label.trim() || line.label.length>200) invalid('יש להזין שם לשורה.');
    if (!['suggested','manual','once','temporary'].includes(line.kind)) invalid('סוג שורת התחזית אינו תקין.');
    if (line.category!=null && !categories.has(line.category)) invalid('קטגוריית ההכנסה אינה מוכרת.');
    if (categories.get(line.category)?.savings_role==='withdrawal' && money.toMinorUnits(line.amount)>0n) {
      invalid('משיכת קרן מחיסכון אינה הכנסה חדשה לתחזית.');
    }
    const source = line.source == null ? null : view.calculation.sources.find(s=>s.id===line.source);
    if (line.source!=null && (!source || (source.category!==line.category && !view.origin.lines.some(l=>l.id===line.id && l.source===source.id && l.category===line.category)))) invalid('שיוך המקור והקטגוריה אינו תקין.');
    if (source && (!source.active || (source.end && source.end.slice(0,7)<view.month) ||
       (source.start && source.start.slice(0,7)>view.month)) && money.toMinorUnits(line.amount)>0n) invalid('המקור אינו פעיל בתקופת התחזית. יש לבדוק את השורה.');
    if (!Array.isArray(line.dates) || new Set(line.dates).size!==line.dates.length ||
        line.dates.some(d=>typeof d!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || d.slice(0,7)!==view.month ||
          !Number.isFinite(Date.parse(d)) || new Date(d).toISOString().slice(0,10)!==d ||
          (source?.start && d<source.start) || (source?.end && d>source.end))) invalid('יש לבחור מועדי קבלה נפרדים ותקינים בחודש התחזית.');
    return {id:line.id,source:line.source ?? null,category:line.category ?? null,label:line.label.trim(),
      kind:line.kind,amount:money.fromMinorUnits(money.toMinorUnits(line.amount)),dates:[...line.dates].sort()};
  });
}

function snapshot(view, input) {
  if (input.fingerprint !== view.fingerprint) invalid('נתוני התחזית השתנו. יש להשוות לסקירה עדכנית ולאשר מחדש.',409);
  const lines = cleanLines(input.lines,view);
  const total = money.sum(lines.map(line=>line.amount));
  if (money.toMinorUnits(total)>=10n**18n) invalid('סכום התחזית חורג מהמסגרת הנתמכת.');
  if (typeof input.note!=='string' || input.note.length>1500) invalid('הערת הסקירה אינה תקינה.');
  return {origin:view.origin,reviewed_calculation:view.calculation,lines,total,note:input.note.trim(),
    coverage_confirmed:input.coverage_confirmed===true,previous_approval:view.previous_approval};
}

module.exports = { snapshot };
