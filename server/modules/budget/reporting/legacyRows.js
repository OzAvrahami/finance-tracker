'use strict';

const toCompatibilityRows = (state) => (state?.categories || [])
  .filter((category) => category.budget_id && category.lifecycle_state === 'active')
  .map((category) => ({
    id: category.budget_id,
    category_id: category.category_id,
    month: state.month,
    amount: category.final_funded,
    starting_amount: category.starting_amount,
    starting_kind: category.starting_kind,
    adjustment_total: category.adjustment_total,
    fallback_base: category.fallback_base,
    fallback_source: category.fallback_source,
    recurring_default: category.recurring_default,
    month_override: category.month_override,
    override_adjustment_total: category.override_adjustment_total,
    effective_base: category.effective_base,
    incoming_carryover: category.incoming_carryover,
    outgoing_carryover: category.outgoing_carryover,
    incoming_reallocation_resolution: category.incoming_reallocation_resolution,
    outgoing_reallocation: category.outgoing_reallocation,
    funding_action_adjustment_total: category.funding_action_adjustment_total,
    incoming_unbudgeted_resolution: category.incoming_unbudgeted_resolution,
    outgoing_unbudgeted_resolution: category.outgoing_unbudgeted_resolution,
    other_adjustments: category.other_adjustments,
    actual_spent: category.actual_spent,
    remaining: category.remaining,
    deficit: category.deficit,
    lifecycle_state: category.lifecycle_state,
    categories: category.categories,
  }));

module.exports = { toCompatibilityRows };
