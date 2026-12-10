'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers/refundEnvironment');
const { planFundingChange } = require('../modules/budget/funding/adjustment');

test('authenticated forecast review preserves finer receipt precision than the canonical funding ledger', async () => {
  const env = await start({ postgresImage: 'postgres:17-alpine', retainSchemaPrivileges: true });
  try {
    env.sql(`INSERT INTO budget_command_authority(scope_id, actor_id)
      VALUES (gen_random_uuid(), '${env.session.user.id}');
      INSERT INTO transactions(id, transaction_date, movement_type, total_amount, category_id)
      VALUES (7901, '2026-12-01', 'income', 10.005, 101),
             (7902, '2026-12-02', 'income', 10.005, 101);`);

    const review = await env.api('/budgets/forecasts/2026-12');
    assert.equal(review.status, 200, JSON.stringify(review.body));
    const receipts = review.body.actual.map(({ id, amount, classification }) => ({ id, amount, classification }));
    assert.deepEqual(receipts.sort((a, b) => a.id.localeCompare(b.id)), [
      { id: '7901', amount: '10.005', classification: 'income' },
      { id: '7902', amount: '10.005', classification: 'income' },
    ]);
    assert.equal(env.sql('SELECT sum(total_amount)::text FROM transactions WHERE id IN (7901, 7902);'), '20.010');

    const facts = { month: '2026-12', posted: '0.00', allocated: '0.00', entries: [], allocations: [] };
    const source = { kind: 'source', source: 'income:2026-12', revision: '1' };
    assert.throws(() => planFundingChange(facts, { ...source, amount: '10.005' }), { code: '22023' });
    assert.equal(planFundingChange(facts, { ...source, amount: '20.01' }).after, '20.01');
    assert.equal(env.sql('SELECT count(*) FROM budget_funding_entries;'), '0');
  } finally {
    await env.stop();
  }
});
