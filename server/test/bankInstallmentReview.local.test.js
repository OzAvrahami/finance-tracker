'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers/refundEnvironment');

// Exercise the shipped schema, Auth, PostgREST and the public HTTP controller.
test('standalone bank debits and refunds post once through single and bulk alongside loan installments', async t => {
  const env = await start({ postgresImage: 'postgres:17-alpine', retainSchemaPrivileges: true });
  t.after(() => env.stop());
  const post = async body => {
    const response = await fetch(env.apiUrl + '/v1/transactions', {
      method: 'POST', headers: { Authorization: 'Bearer synthetic-refund-external', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  const bulk = async items => (await post({ items })).body;
  const json = query => JSON.parse(env.sql(query));
  env.sql(`INSERT INTO loans(id,name,original_amount,current_balance,monthly_payment,total_installments,
    remaining_installments,start_date,next_payment_date,calculation_mode,payment_source_id)
    VALUES(1,'Synthetic loan',1800,1650,150,12,11,'2026-10-08','2026-11-08','loan_payments',14);
    INSERT INTO transactions(id,description,movement_type,total_amount,transaction_date,charge_date,
      payment_source_id,currency,loan_id,installment_number,installment_count)
    VALUES(901,'Loan installment','expense',150,'2026-10-08','2026-10-08',14,'ILS',1,1,12);
    INSERT INTO loan_payments(loan_id,transaction_id,installment_number,payment_date,payment_amount,
      principal_amount,interest_amount,source_kind) VALUES(1,901,1,'2026-10-08',150,150,0,'generated');`);
  const history = () => env.sql(`SELECT jsonb_build_array(to_jsonb(l),to_jsonb(p),to_jsonb(t))
    FROM loans l JOIN loan_payments p ON p.loan_id=l.id JOIN transactions t ON t.id=p.transaction_id;`);
  const before = history();
  assert.equal(JSON.parse(before).length, 3);
  const bank = (key, amount, type = 'expense') => ({
    external_id: key, date: '2026-11-08', description: key, payment_source_id: 14, amount, type,
  });
  const rows = [bank('Cheque', 1523), bank('Returned cheque', 1523, 'refund'), bank('Returned cheque fee', 68)];
  const first = await post(rows[0]);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.financial_posted, true);
  const rest = await bulk(rows.slice(1));
  assert.equal(rest.created, 2, JSON.stringify(rest));
  const replay = await bulk(rows);
  assert.equal(replay.already_exists, 3);
  assert.equal(replay.created, 0);
  const repeated = await post(rows[1]);
  assert.equal(repeated.body.error, 'already_exists');
  assert.equal((await post({ ...rows[0], amount: 1524 })).body.outcome, 'conflict');
  assert.deepEqual(json(`SELECT jsonb_build_array(count(*),sum(total_amount),
    count(*) FILTER (WHERE bank_movement='refund' AND total_amount=-1523),
    count(*) FILTER (WHERE movement_type='expense' AND category_id IS NULL AND installment_count IS NULL))
    FROM transactions WHERE transaction_date='2026-11-08';`), [3,68,1,3]);
  assert.deepEqual(json(`SELECT jsonb_build_array(count(DISTINCT transaction_id),count(*) FILTER (WHERE review_required))
    FROM transaction_source_observations WHERE evidence_origin='source';`), [3,0]);
  assert.equal(history(), before);
  const extra = await bulk([bank('Returned direct debit fee', 68), bank('Direct debit', 210), bank('Income', 210, 'income')]);
  assert.equal(extra.created, 3, JSON.stringify(extra));
  assert.equal(Number(env.sql('SELECT count(*) FROM transactions;')), 7);
  assert.deepEqual(json(`SELECT jsonb_build_array(count(DISTINCT external_id), count(DISTINCT id))
    FROM transactions WHERE total_amount=68;`), [2,2]);
  assert.equal(history(), before);

  // Single expenses can omit the external ID. A second request has a fresh
  // transport key and must find the first posting as a duplicate candidate.
  const keyless = bank('Unkeyed debit', 87);
  delete keyless.external_id;
  assert.equal((await post(keyless)).status, 201);
  const duplicate = await post(keyless);
  assert.equal(duplicate.status, 202);
  assert.equal(duplicate.body.reason_code, 'competing_candidates');
  assert.equal(Number(env.sql('SELECT count(*) FROM transactions WHERE total_amount=87;')), 1);
  assert.equal(history(), before);
});
