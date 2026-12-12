'use strict';

const { invalid } = require('./state');
const { readFacts } = require('./facts');
const { planFundingChange } = require('./adjustment');

async function prepareAdjustment(db, identity, params) {
  const receipt = await db.rpc('owned_budget_receipt', { p_actor: identity.p_actor, p_scope: identity.p_scope, p_key: identity.p_key });
  if (receipt.error) throw receipt.error;
  if (receipt.data?.state === 'committed') {
    if (receipt.data.digest !== identity.p_hash) invalid('מזהה הפעולה משויך לבקשה אחרת.', '23505');
    return { cached: receipt.data.result };
  }
  const facts = await readFacts(db, params.p_month);
  const effect = planFundingChange(facts, params.input);
  return { args: { p_request_key: identity.p_key, p_month: facts.month, expected: facts, effect, fingerprint: identity.p_hash } };
}

module.exports = { prepareAdjustment };
