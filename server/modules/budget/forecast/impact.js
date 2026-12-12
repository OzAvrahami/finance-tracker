'use strict';

const { invalid } = require('./calculation');
const { snapshot } = require('./draftSnapshot');
const { legacyFunding, reviewedReplacement } = require('../funding/legacySources');
const { planFundingChange: fundingPlanFundingChange } = require('../funding/adjustment');
const money = require('../../../utils/money');
const { parseDecimalRatio } = require('../../../utils/transactionPricing');

function impact(state,input, effectiveTarget) {
  const {view,facts}=state;
  if (input.fingerprint !== view.fingerprint) invalid('הסקירה השתנתה. יש לטעון תחזית עדכנית.',409);
  const reviewed = snapshot(view,{...view,lines:view.lines});
  const sources=legacyFunding(facts);
  const replacement=reviewedReplacement(sources,input.legacy_replacement);
  const effect = facts.funding.closed ? null : fundingPlanFundingChange(facts.funding,{
    kind:'source',amount:effectiveTarget ?? reviewed.total,source:'monthly_income_forecast',
    revision:(1n + [BigInt(view.revision), BigInt(facts.funding.obligation_events?.filter(e=>e.source==='monthly_income_forecast').at(-1)?.revision || 0)].reduce((a,b)=>a>b?a:b)).toString(),
    reason:replacement?.reason || reviewed.note || 'אישור תחזית הכנסות',
    sourceLabel:replacement ? 'החלפת מימון היסטורי בתחזית מאושרת' : 'תחזית הכנסות מאושרת',
  },replacement);
  const entries = facts.funding.entries;
  const byId = new Map(entries.map(entry=>[entry.id,entry]));
  const origin = entry => byId.get(entry.reverses_entry_id) || entry;
  const manual = entries.filter(e=>['manual_available_funds','manual_reduction','total_correction'].includes(origin(e).source_kind));
  const legacy = entries.filter(e=>origin(e).operation_type==='legacy_import' || origin(e).source_kind==='legacy_import');
  const componentTotal = rows => money.sum(rows.map(row=>row.amount));
  const baseline = {
    legacy:componentTotal(legacy), manual:componentTotal(manual),
    carryover:componentTotal(entries.filter(e=>origin(e).operation_type==='carryover_in')),
    returned:componentTotal(entries.filter(e=>origin(e).operation_type==='unused_return_in')),
    posted:view.funding.posted, supported:view.funding.supported, allocated:view.funding.allocated,
    outstanding:view.funding.outstanding, spendable:view.funding.spendable,
  };
  const capacity = money.toMinorUnits(view.funding.spendable);
  const decrease = effect ? -money.toMinorUnits(effect.independent) : 0n;
  const blockers = [];
  if (view.last_state!=='draft') blockers.push('יש לשמור טיוטה לפני אישור או עדכון.');
  if (facts.funding.closed) blockers.push('החודש סגור ונדרשת סקירה היסטורית.');
  if ((!view.calculation.reliable || !view.origin.reliable) && (!reviewed.coverage_confirmed || !reviewed.note)) blockers.push('הכיסוי ההיסטורי חסר. יש לתעד ולאשר במפורש את ההערכה הידנית.');
  const retiredIds=new Set(replacement?.entries.map(e=>e.id) || []);
  const unresolvedLegacy=money.sum(sources.filter(e=>!e.replaced && !retiredIds.has(e.id)).map(e=>e.amount));
  if (money.compare(unresolvedLegacy)>0) blockers.push('נמצאה מסגרת היסטורית. לפני האישור נדרשת סקירת חפיפה והחלפה.');
  if (manual.length && input.independent_reviewed!==true) blockers.push('יש לבדוק את המימון הידני, לשייך כל מקדמה להכנסה הצפויה ולאשר שהיתרה עצמאית.');
  const discretionaryDecrease=decrease-money.toMinorUnits(replacement?.total ?? '0.00');
  if (discretionaryDecrease>capacity) blockers.push('יש לשחרר הקצאות או להשיב מימון בסך '+money.fromMinorUnits(discretionaryDecrease-capacity)+' ש״ח.');
  const replacementImpact=replacement && effect ? {
    posted_delta:money.subtract(effect.after,effect.before),
    supported:money.compare(effect.signed_target)>0 ? effect.signed_target : '0.00',
  } : null;
  return {reviewed,effect,manual,legacy,replacement,replacementImpact,baseline,blockers,actual:view.actual,activation_message:'פרסום המימון ייפתח לאחר אימות התאמות התקבולים והטיפול בשינויים עתידיים.'};
}

function verifyReceiptReview(state,preview,proof) {
  if (!proof || proof.fingerprint!==state.view.fingerprint || !Array.isArray(proof.decisions) ||
      proof.decisions.length!==preview.actual.length || new Set(proof.decisions.map(d=>d.id)).size!==preview.actual.length ||
      preview.actual.some(r=>!proof.decisions.some(d=>d.id===r.id))) invalid('נדרש בירור של כל התקבולים לפני יצירת מימון.',409);
  // Phase 5 certifies only approvals for which approved receipt decisions preserve the reviewed target.
  // A changed effective target requires the later reconciler and a new authoritative impact preview.
  if (proof.effective_target!==preview.reviewed.total) invalid('נדרשת סקירה חדשה של השפעת התקבולים על המימון.',409);
  const actualById = new Map(preview.actual.map(row => [row.id,row]));
  const approvedIds = new Set(preview.reviewed.lines.map(line => line.id));
  for (const decision of proof.decisions) {
    const receipt = actualById.get(decision.id);
    if (!receipt || receipt.classification!=='income' || decision.amount!==receipt.amount ||
        typeof decision.evidence!=='string' || !decision.evidence.trim() ||
        !['matched_partial','matched_complete','excluded'].includes(decision.disposition) ||
        (decision.disposition!=='excluded' && !approvedIds.has(decision.line_id))) {
      invalid('ראיית התקבול אינה תואמת לסקירת האישור.',409);
    }
  }
  const remaining = proof.remaining;
  if (!Array.isArray(remaining) || remaining.length!==approvedIds.size ||
      new Set(remaining.map(r=>r.line_id)).size!==approvedIds.size ||
      remaining.some(r=>!approvedIds.has(r.line_id) || typeof r.amount!=='string' || !/^(0|[1-9]\d{0,15})\.\d{2}$/.test(r.amount))) {
    invalid('חסרה יתרת צפי מאומתת לאחת משורות התחזית.',409);
  }
  // Verify conservation of the supplied review without deciding which receipt matches or when a source is complete.
  const totals = new Map(remaining.map(row=>[row.line_id,[row.amount]]));
  for (const decision of proof.decisions) {
    if (decision.disposition!=='excluded') totals.get(decision.line_id).push(decision.amount);
  }
  for (const line of preview.reviewed.lines) {
    const amounts = totals.get(line.id).map(value=>parseDecimalRatio(value,'reviewed income'));
    const scale = amounts.reduce((max,r)=>r.denominator>max ? r.denominator : max,100n);
    const units = amounts.reduce((sum,r)=>sum+r.numerator*(scale/r.denominator),0n);
    if (units !== money.toMinorUnits(line.amount)*(scale/100n)) {
      invalid('סכום התקבולים ויתרת הצפי של המקור אינו תואם לסכום שאושר בסקירה.',409);
    }
  }
}

module.exports = { impact, verifyReceiptReview };
