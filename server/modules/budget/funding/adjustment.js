'use strict';

const { fromMinorUnits, toMinorUnits } = require('../../../utils/money');
const { inputAmount, invalid, support, maxAmount, reconcileTarget, fundingState } = require('./state');
const { createHash } = require('node:crypto');
const { decideReversal: reversalDecideReversal } = require('./reversalPolicy');

function manualFundingEffect(params) {
  const amount = fromMinorUnits(inputAmount(params.p_amount));
  const label = typeof params.p_source_label === 'string' ? params.p_source_label.replace(/^ +| +$/g, '') : '';
  if (!label) invalid('יש לציין מקור מימון.');
  return { ...params, p_amount: amount, p_source_label: label,
    p_fingerprint: `manual_funding|${params.p_month}|${amount}|${label}` };
}

function adjustmentFingerprint(facts, kind, requested, reason) {
  return createHash('sha256').update(JSON.stringify([facts, kind, fromMinorUnits(requested), reason.trim()])).digest('hex');
}

function adjustmentPreview(facts, { kind, amount, reason }) {
  if (!['deduct','set_total'].includes(kind)) invalid('סוג התאמת המסגרת אינו תקין.');
  if (typeof reason !== 'string' || !reason.trim()) invalid('יש להזין סיבה להתאמה.');
  const requested = inputAmount(amount, kind === 'set_total');
  const before = support(facts);
  const target = kind === 'deduct' ? before.posted - requested : requested;
  if (target === before.posted) invalid('המסגרת המבוקשת זהה למסגרת הנוכחית.');
  if (target < 0n) invalid('ההפחתה עולה על כל המימון הרשום ב־' + fromMinorUnits(-target) + ' ש״ח. הסכום הזמין להפחתה הוא ' + fromMinorUnits(before.spendable) + ' ש״ח.');
  if (target > maxAmount) invalid('המסגרת המבוקשת מחוץ לטווח המותר.');
  const netDelta = target - before.posted;
  // Raising the posted total during a shortfall requires restoring support first.
  const independent = netDelta > 0n ? netDelta + before.outstanding : netDelta;
  if (independent > maxAmount) invalid('ההתאמה חורגת מסכום הרישום המרבי.');
  const after = reconcileTarget(before.net + independent, before.allocated);
  const shortOfCapacity = kind === 'deduct' ? before.allocated + requested - before.net : before.allocated - target;
  const release = shortOfCapacity <= 0n ? 0n : shortOfCapacity > before.allocated ? before.allocated : shortOfCapacity;
  const restore = shortOfCapacity > before.allocated ? shortOfCapacity - before.allocated : 0n;
  const blocked = independent < 0n && -independent > before.spendable;
  const fingerprint = adjustmentFingerprint(facts, kind, requested, reason);
  return { ...fundingState(facts), kind, month: facts.month, reason: reason.trim(), fingerprint,
    unallocated: fromMinorUnits(before.free), delta: fromMinorUnits(netDelta), proposed: fromMinorUnits(target),
    independent: fromMinorUnits(independent), settlement: fromMinorUnits(netDelta > 0n ? before.outstanding : 0n),
    proposed_spendable: fromMinorUnits(after.spendable),
    proposed_unallocated: fromMinorUnits(target - before.allocated), release_required: fromMinorUnits(release), support_required: fromMinorUnits(restore),
    can_apply: !blocked && !facts.closed };
}

function reversalPreview(facts, operationId, reason) {
  if (typeof reason !== 'string' || !reason.trim()) invalid('יש לציין סיבה לביטול.');
  const entry = facts.entries.find(row => row.operation_id === operationId);
  if (!entry || entry.parent_id) invalid('לא נמצא רישום מימון עצמאי מתאים לביטול.', 'P0002');
  const state = support(facts);
  const effect = reversalDecideReversal({
    type: entry.operation_type, source_kind: entry.source_kind, amount: entry.amount, label: entry.label, entry: entry.id,
    reversed: Boolean(entry.reversed_by_entry_id), closed: facts.closed, unallocated: fromMinorUnits(state.spendable),
  });
  const delta = toMinorUnits(effect.amount);
  const after = reconcileTarget(state.net + delta,state.allocated);
  return { ...fundingState(facts), month:facts.month, kind:'reverse', unallocated:fromMinorUnits(state.free),
    independent:effect.amount, settlement:fromMinorUnits(state.outstanding-after.outstanding),
    delta:fromMinorUnits(after.posted-state.posted), proposed:fromMinorUnits(after.posted),
    proposed_unallocated:fromMinorUnits(after.posted-state.allocated), proposed_spendable:fromMinorUnits(after.spendable),
    release_required:'0.00', can_apply:true, fingerprint:adjustmentFingerprint(facts,'reverse|'+operationId,delta,reason) };
}

function planFundingChange(facts, { kind, amount, reason, fingerprint, source, revision, sourceLabel }, retiredLegacy = null) {
  if (facts.closed) invalid('שינוי של חודש שנסגר מחייב סקירה היסטורית.', '55000');
  return fundingChange(facts,{kind,amount,reason,fingerprint,source,revision,sourceLabel},retiredLegacy);
}

function historicalIncomeChange(facts,projection,reason) {
  const source='monthly_income_forecast';
  const previous=facts.obligation_events.filter(event=>event.source===source).at(-1);
  return fundingChange(facts,{kind:'source',amount:projection.component_target,reason,source,
    revision:String(BigInt(previous?.revision || 0)+1n),sourceLabel:'תיקון מימון הכנסה לאחר סגירת חודש'});
}

function fundingChange(facts,{kind,amount,reason,fingerprint,source,revision,sourceLabel},retiredLegacy) {
  const before = support(facts);
  let independent;
  let proposal;
  if (kind === 'add') {
    independent = inputAmount(amount);
  } else if (kind === 'source') {
    if (typeof source !== 'string' || !source.trim()) invalid('נדרשת אסמכתה למקור המימון.');
    const previous = (facts.obligation_events || []).filter(event => event.source === source).at(-1);
    if (typeof revision !== 'string' || !/^[1-9]\d{0,18}$/.test(revision) || BigInt(revision) > 9223372036854775807n) invalid('נדרשת גרסה מאומתת של מקור המימון.');
    const signedIncome = source==='monthly_income_forecast' && typeof amount==='string' && amount.startsWith('-');
    const target = signedIncome ? -inputAmount(amount.slice(1)) : inputAmount(amount,true);
    const previousTarget = toMinorUnits(previous?.source_target ?? '0.00');
    if (previous && (BigInt(revision) < BigInt(previous.revision) ||
      (revision === previous.revision && target !== previousTarget))) invalid('גרסת מקור המימון השתנתה. נדרש בירור עדכני.', '40001');
    // Forecast approval may atomically retire specifically reviewed import entries.
    independent = target - previousTarget - toMinorUnits(retiredLegacy?.total ?? '0.00');
  } else {
    if (typeof reason !== 'string' || !reason.trim()) invalid('יש להזין סיבה להתאמה.');
    if (adjustmentFingerprint(facts, kind, inputAmount(amount, kind === 'set_total'), reason) !== fingerprint) invalid('המסגרת השתנתה. יש לרענן את הסקירה ולאשר שוב.', '40001');
    proposal = adjustmentPreview(facts, { kind, amount, reason });
    if (!proposal.can_apply) invalid('יש לשחרר הקצאה בסך ' + proposal.release_required + ' ש״ח ולבדוק את המימון הנתמך.', '23514');
    independent = toMinorUnits(proposal.independent);
  }
  const after = reconcileTarget(before.net + independent, before.allocated);
  const postedChange = after.posted - before.posted;
  const obligationChange = after.outstanding - before.outstanding;
  const principal = kind === 'source' && independent < 0n ? postedChange : independent;
  const settlement = postedChange - principal;
  if ([after.posted, principal, -principal, -settlement].some(value => value > maxAmount)) invalid('סכום המימון חורג מהטווח המותר.');
  const labels = { deduct: 'הפחתת כסף זמין', set_total: 'קביעת מסגרת תקציב כוללת', source: 'התאמת מקור מימון' };
  return { kind, month: facts.month, reason: proposal?.reason ?? reason ?? null, label: sourceLabel || labels[kind],
    operation_type: { add:'manual_funding', deduct:'funding_reduction', set_total:'funding_total_correction', source:'funding_source_reconciliation' }[kind],
    source_kind: { add: 'manual_available_funds', deduct: 'manual_reduction', set_total: 'total_correction', source: 'source_reconciliation' }[kind],
    source: source ?? null, revision: kind === 'source' ? revision : null, source_target: kind === 'source' ? fromMinorUnits(toMinorUnits(amount)) : null,
    before: fromMinorUnits(before.posted), after: fromMinorUnits(after.posted),
    independent: fromMinorUnits(independent), principal: fromMinorUnits(principal), settlement: fromMinorUnits(settlement),
    obligation_change: fromMinorUnits(obligationChange), outstanding: fromMinorUnits(after.outstanding),
    signed_target: fromMinorUnits(after.net), spendable: fromMinorUnits(after.spendable) };
}

function incomeEffect(facts,projection) {
  const previous=facts.obligation_events.filter(e=>e.source==='monthly_income_forecast').at(-1);
  return planFundingChange(facts,{kind:'source',amount:projection.component_target,source:'monthly_income_forecast',
    revision:String(BigInt(previous?.revision || 0)+1n),reason:'התאמת הכנסות בפועל',sourceLabel:'מימון הכנסות מעודכן'});
}

module.exports = { incomeEffect, manualFundingEffect, planFundingChange, adjustmentPreview, reversalPreview, historicalIncomeChange };
