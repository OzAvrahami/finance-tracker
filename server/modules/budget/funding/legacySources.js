'use strict';

const money = require('../../../utils/money');
const { invalid } = require('../forecast/calculation');

function legacyFunding(facts) {
  const replaced = new Set((facts.baseline_replacements || [])
    .flatMap(review => review.replacement.entries.map(entry => entry.id)));
  const assigned = new Set(facts.assigned_imports || []);
  const byId = new Map(facts.funding.entries.map(entry => [entry.id, entry]));
  return facts.funding.entries.filter(entry => {
    const origin = byId.get(entry.reverses_entry_id) || entry;
    return origin.operation_type === 'legacy_import' || origin.source_kind === 'legacy_import';
  }).map(entry => ({
    id: entry.id, operation_id: entry.operation_id, amount: entry.amount, label: entry.label,
    effective_date: entry.effective_date, recorded_at: entry.recorded_at,
    replaced: replaced.has(entry.id),
    verified: assigned.has(entry.operation_id) && entry.operation_type === 'legacy_import' &&
      entry.source_kind === 'legacy_import' && !entry.parent_id && !entry.reverses_entry_id &&
      !entry.reversed_by_entry_id && money.compare(entry.amount, '0.00') > 0,
  }));
}

function reviewedReplacement(rows, input) {
  if (input == null) return null;
  if (!Array.isArray(input.entries) || !input.entries.length ||
      typeof input.reason !== 'string' || !input.reason.trim() || input.reason.length > 1000) {
    invalid('יש לבחור רישום מימון היסטורי ולתעד את הסיבה להחלפתו.');
  }
  const ids = new Set(input.entries);
  const selected = rows.filter(row => ids.has(row.id));
  if (selected.length !== ids.size || selected.length !== input.entries.length ||
      selected.some(row => !row.verified || row.replaced)) {
    invalid('הבעלות או מקור המימון לא אומתו, או שהרישום כבר הוחלף. יש לרענן את הסקירה.',409);
  }
  return {entries:selected, total:money.sum(selected.map(row => row.amount)),reason:input.reason.trim()};
}

module.exports = { legacyFunding, reviewedReplacement };
