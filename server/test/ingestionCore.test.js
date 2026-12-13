'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalize,instantMicros,storedMinor}=require('../services/ingestion/normalization');
const core=require('../services/ingestion/core');
const {prepare}=require('../services/ingestion/policy');
const {match,protectedCash}=require('../services/ingestion/reconciliation');
const facts=()=>({hash:'opaque-postgres-hash',source_id:'1',sources:[{id:'1',source_kind:'external_api',instance_key:'unified:v1',is_active:true,revision:'1',configuration:{}}],
  payments:[{id:'6',name:'CAL',method:'debit_card',issuer:'CAL',last4:'2755',is_active:true},{id:'14',name:'Discount',method:'bank_account',last4:'5297',is_active:true}],
  categories:[{id:100,type:'expense',is_active:true,savings_role:null,keywords:['store']}],transactions:[],observations:[],events:[],installments:[]});
const request=(extra={})=>({type:'expense',amount:557.55,date:'2026-11-08',description:'Synthetic store',payment_source_id:6,currency:'ILS',external_id:'synthetic',...extra});
const scope=(extra={})=>{const r=request(extra);return{channel:'external',request:r,key:r.external_id || "synthetic-transport-key",hash_input:r,date:r.date};};
const observation=(extra={})=>({idempotency_key:'synthetic',merchant:'Synthetic',accounting_amount:'557.55',currency:'ILS',movement_type:'expense',transaction_date:'2026-11-08',payment_source_id:'6',...extra});

test('merchant canonicalization preserves the historical repertoire across ICU versions', () => {
  const { normalizeMerchant } = require('../services/ingestion/normalization');
  // Unicode 17 adds a symbol, a case pair and a compatibility letter here.
  // They were opaque in the historical SQL tables, not punctuation/lowercase/S.
  assert.equal(normalizeMerchant('  SHOP \u20c1 \uA7CE \uA7F1  '), 'shop \u20c1 \uA7CE \uA7F1');
  assert.equal(normalizeMerchant('A\u030A \u0130 \uFF21\uFF22\uFF23 \u2122!'), '\u00e5 i\u0307 abc tm');
  assert.equal(normalizeMerchant('a!\u20c1?b'), 'a \u20c1 b');
});

test('exact money and microsecond evidence never pass through floating-point arithmetic',()=>{
  const n=normalize(observation({accounting_amount:'90071992547409.91',occurred_at:'2026-11-08T12:00:00.000001+02:00'}));
  assert.equal(n.amount_minor,'9007199254740991');assert.equal(n.width_micros,'1');
  assert.equal(instantMicros('2026-11-08T12:00:00.000002+02:00')-instantMicros(n.instant),1n);
  assert.equal(n.input.original_amount,null);assert.equal(n.input.provider_reference,null);
});
test('stored NUMERIC scale is exact; sub-cent history is never rounded into a candidate',()=>{
  assert.equal(storedMinor('150.0000000000000000'),15000n);
  assert.equal(storedMinor('-557.55000000000000'),-55755n);
  assert.equal(storedMinor('150.001'),null);
  assert.equal(storedMinor('90071992547409.910000000'),9007199254740991n);
});
for(const change of [{accounting_amount:'-557.55'},{accounting_amount:'1.001'},{accounting_amount:557.55},{transaction_date:'2026-02-30'},
  {provider_reference:{provider:'a',scope:'b',value:'c'}},{payment_evidence:{account_number:'must-not-be-public'}},
  {source_metadata:{arbitrary:true}},{original_amount:'1.123',original_currency:'USD',original_scale:2}])
  test(`normalization rejects ambiguous/noncanonical evidence ${JSON.stringify(change)}`,()=>assert.throws(()=>normalize(observation(change))));

for(const method of ['bank_account','credit_card','debit_card','cash','bank_transfer','check','digital_wallet'])
  test(`explicit refund eligibility is independent of ${method}; income is separately restricted`,()=>{
    const f=facts();f.payments[0].method=method;
    const r=core.decideIngestion(f,scope({type:'refund'}));
    assert.equal(r.outcome,'created');assert.equal(r.normalized.amount_minor,'-55755');assert.equal(r.posting.bank_movement,'refund');
    assert.equal(r.posting.movement_type,'expense');assert.equal(r.posting.total_amount,'-557.55');assert.equal(r.posting.installment_count,undefined);
    const income=core.decideIngestion(f,scope({type:'income'}));assert.equal(income.outcome,method==='bank_account'?'created':'ambiguous');
  });

test('refund missing identity, unmapped payment and missing original FX evidence do not acquire posting authority',()=>{
  assert.equal(core.decideIngestion(facts(),scope({type:'refund',external_id:undefined})).reason,'identity_evidence_required');
  assert.equal(core.decideIngestion(facts(),scope({type:'refund',payment_source_id:999})).reason,'payment_source_not_found');
  assert.equal(core.decideIngestion(facts(),scope({type:'refund',currency:'USD'})).reason,'original_amount_required');
  const fx=core.decideIngestion(facts(),scope({type:'refund',currency:'USD',original_amount:10}));
  assert.equal(fx.posting.total_amount,'-557.55'); assert.equal(fx.posting.currency,'USD'); assert.equal(fx.posting.original_amount,10);
});
test('payment selection handles new records without issuer routing and rejects ambiguous last4',()=>{
  const f=facts();f.payments.push({id:'20',name:'New MAX',method:'credit_card',issuer:'MAX',last4:'2755',is_active:true});
  assert.equal(core.decideIngestion(f,scope({payment_source_id:20})).payment,'20');
  assert.equal(core.decideIngestion(f,scope({payment_source_id:undefined,payment_source_name:'2755'})).reason,'payment_source_ambiguous');
});
test('category policy excludes Savings and wrong financial direction, preserving keyword priority',()=>{
  const f=facts();assert.equal(prepare(f,scope()).row.category_id,100);
  f.categories[0].savings_role='contribution';assert.equal(prepare(f,scope()).row.category_id,undefined);
  assert.throws(()=>prepare(f,scope({category_id:100})),e=>e.reason==='invalid_category');
});
test('historical replay preserves category validation without acquiring a new source mapping',()=>{
  const f=facts();f.historical_replay={outcome:'already_observed',transaction_id:'7',replayed:true};f.sources=[];
  assert.deepEqual(core.decideIngestion(f,scope()).result,f.historical_replay);
  f.categories[0].is_active=false;
  assert.throws(()=>core.decideIngestion(f,scope({category_id:100})),e=>e.reason==='invalid_category');
});
test('overflow and pending cross-source evidence hold observations without a cash target',()=>{
  const f=facts(), draft=prepare(f,scope());
  assert.deepEqual(match({...f,overflow:true},draft),{outcome:'ambiguous',reason:'candidate_overflow',target:null,candidate_ids:[]});
  f.observations.push({source_id:'2',transaction_id:null,payment_source_id:'6',amount_minor:'55755',movement_type:'expense',source_transaction_date:'2026-11-08'});
  const r=match(f,draft);assert.equal(r.reason,'pending_observation_review');assert.equal(r.target,null);
});
test('an unrelated installment does not hold a standalone external bank income', () => {
  const f = facts();
  f.installments.push({ payment_source_id: '14', idempotency_key: 'other-purchase' });
  const income = scope({ type: 'income', amount: 450, payment_source_id: 14, external_id: 'bank-credit' });

  const created = core.decideIngestion(f, income);
  assert.equal(created.outcome, 'created');
  assert.equal(created.reason, 'no_candidate');
  assert.equal(created.posting.movement_type, 'income');
  assert.equal(created.posting.total_amount, '450');
  assert.deepEqual(created.candidate_ids, []);

  f.observations.push({ id: '42', source_id: '1', idempotency_key: 'bank-credit', payload_fingerprint: f.hash });
  assert.deepEqual(core.decideIngestion(f, income), { action: 'replay', observation_id: '42' });
  f.hash = 'different-payload-hash';
  assert.deepEqual(core.decideIngestion(f, income), { action: 'conflict', observation_id: '42' });
});

test('standalone bank income still checks existing cash and unposted observations', () => {
  const f = facts();
  f.installments.push({ payment_source_id: '14', idempotency_key: 'other-purchase' });
  const income = scope({ type: 'income', amount: 450, payment_source_id: 14 });
  f.transactions.push({ id: '9', payment_source_id: '14', movement_type: 'income', currency: 'ILS',
    total_amount: '450', transaction_date: income.date });
  const held = core.decideIngestion(f, income);
  assert.equal(held.outcome, 'ambiguous');
  assert.deepEqual(held.candidate_ids, [9]);

  f.transactions = [];
  f.observations.push({ source_id: '2', transaction_id: null, payment_source_id: '14', movement_type: 'income',
    amount_minor: '45000', source_transaction_date: income.date });
  assert.equal(core.decideIngestion(f, income).reason, 'pending_observation_review');
});

test('external bank movements do not inherit unrelated installment history', () => {
  const f = facts();
  f.payments.push({ id: '73', method: 'bank_account', is_active: true, name: 'Secondary' });
  f.installments.push({ payment_source_id: '73', idempotency_key: null });
  f.transactions.push({ id: '901', payment_source_id: '73', movement_type: 'expense', currency: 'ILS',
    transaction_date: '2026-10-08', total_amount: '150.00', installment_count: 10, installment_number: 2, loan_id: 1 });
  for (const [description, type] of [['Cheque', 'expense'], ['Returned cheque fee', 'expense'],
    ['Returned debit fee', 'expense'], ['Direct debit', 'expense'], ['Cheque credit', 'refund'], ['Salary', 'income']]) {
    const result = core.decideIngestion(f, scope({ description, type, payment_source_id: 73, external_id: description }));
    assert.equal(result.outcome, 'created', description + ': ' + result.reason);
    assert.equal(result.posting.category_id, undefined);
    assert.equal(result.posting.total_amount, type === 'refund' ? '-557.55' : '557.55');
  }
  const decide = extra => core.decideIngestion(f, scope({ description: 'Debit', payment_source_id: 73, ...extra }));
  assert.equal(decide({ external_id: undefined }).outcome, 'created');
  assert.equal(decide({ payment_source_id: undefined, payment_source_name: 'Secondary' }).outcome, 'created');
  assert.equal(decide({ payment_source_id: 14 }).outcome, 'created');
  assert.equal(decide({ payment_source_id: 999 }).reason, 'payment_source_not_found');
  assert.throws(() => decide({ category_id: 999 }), { reason: 'invalid_category' });
  f.historical_reserved = true;
  assert.equal(decide({}).reason, 'historical_identity_reserved');
  assert.equal(decide({ external_id: undefined }).reason, 'historical_identity_reserved');
  f.historical_reserved = false;
  f.installments.push({ payment_source_id: '6', idempotency_key: null });
  assert.equal(decide({ payment_source_id: 6 }).reason, 'installment_series_review');
});

test('bank series arithmetic alone cannot connect a fee to furniture installments', () => {
  const f = facts();
  const part = { id: '81', payment_source_id: '14', movement_type: 'expense', currency: 'ILS',
    description: 'Furniture Store', external_id: 'purchase-part', transaction_date: '2026-11-08',
    total_amount: '34.00', installment_number: 1, installment_count: 2 };
  f.transactions.push(part);
  f.installments.push({ payment_source_id: '14', idempotency_key: part.external_id });
  const decide = description => core.decideIngestion(f, scope({ payment_source_id: 14, amount: 68,
    description, external_id: 'independent' }));
  const fee = decide('Bank fee');
  assert.deepEqual(fee.candidate_ids, []);
  assert.equal(fee.outcome, 'created', fee.reason);
  assert.equal(decide('Other shop').reason, 'no_candidate');
  assert.equal(decide('FURNITURE-store').reason, 'installment_series_review');
  const keyless = scope({ payment_source_id: 14, amount: 68, description: 'Furniture Store', external_id: undefined });
  assert.equal(core.decideIngestion(f, keyless).reason, 'installment_series_review');
  assert.equal(decide(undefined).reason, 'no_candidate');
  f.sources[0].configuration.aliases = ['Furniture Store', 'Home Outlet'].map(merchant =>
    ({ merchant, key: 'furniture', payment_source_id: 14 }));
  assert.equal(decide('Home Outlet').reason, 'installment_series_review');
  f.sources[0].configuration.aliases[0].payment_source_id = 6;
  assert.equal(decide('Home Outlet').reason, 'no_candidate');
  part.description = null;
  assert.equal(decide('Bank fee').reason, 'no_candidate');
  part.description = '(description not supplied)';
  assert.equal(decide(undefined).reason, 'no_candidate');
});

test('bank series observations require corroboration, including legacy installments without counts', () => {
  const f = facts();
  const o = { payment_source_id: '14', source_id: '2', movement_type: 'expense',
    source_transaction_date: '2026-11-08', amount_minor: '3400', normalized_merchant: 'furniture store',
    source_metadata: { channel: 'general_v1_installment' } };
  f.observations.push(o);
  const decide = description => core.decideIngestion(f, scope({ payment_source_id: 14, amount: 68, description }));
  assert.equal(decide('Bank fee').reason, 'no_candidate');
  assert.equal(decide('Furniture Store').reason, 'installment_series_review');
  o.amount_minor = '7000';
  assert.equal(decide('Furniture Store').reason, 'no_candidate');
  o.amount_minor = '3400';
  o.source_metadata.channel = 'external_v1';
  assert.equal(decide('Furniture Store').reason, 'no_candidate');
  o.accepted_payload = { _creation: { installment_count: 2 } };
  assert.equal(decide('Bank fee').reason, 'no_candidate');
  f.sources[0].configuration.aliases = [{ merchant: 'Outlet', key: 'shop' }];
  o.merchant_key = 'alias:shop';
  assert.equal(decide('Outlet').reason, 'installment_series_review');
  const draft = prepare(f, scope({ payment_source_id: 14, amount: 68, description: 'Different' }));
  o.provider_reference = { provider: 'synthetic', type: 'purchase', scope: 'account', value: 'A' };
  draft.n.input.provider_reference = { ...o.provider_reference };
  draft.reference_verified = true;
  assert.equal(match(f, draft).reason, 'no_candidate');
  o.reference_verified = true;
  assert.equal(match(f, draft).reason, 'installment_series_review');
  draft.n.input.provider_reference.value = 'B';
  assert.equal(match(f, draft).reason, 'no_candidate');
});

test('bank whole-purchase overlap uses explicit series facts and exact residual cents', () => {
  const f = facts();
  const part = { id: '51', payment_source_id: '14', movement_type: 'expense', currency: 'ILS',
    transaction_date: '2026-11-08', description: 'Synthetic Store', total_amount: '16.67', installment_count: 6 };
  f.transactions.push(part);
  const reason = () => core.decideIngestion(f, scope({ payment_source_id: 14, amount: 100 })).reason;
  assert.equal(reason(), 'installment_series_review');
  part.total_amount = '16.65'; // 100.00 less five payments of 16.67
  assert.equal(reason(), 'installment_series_review');
  part.links = ['loan'];
  f.observations.push({ transaction_id: part.id, payment_source_id: '14', movement_type: 'expense',
    normalized_merchant: 'synthetic store', amount_minor: '1665', source_transaction_date: part.transaction_date, accepted_payload: { _creation: { installment_count: 6 } } });
  assert.equal(reason(), 'no_candidate');
  f.observations = [];
  part.links = [];
  part.payment_source_id = '6';
  assert.equal(reason(), 'no_candidate');
  part.payment_source_id = '14';
  part.transaction_date = '2026-10-08';
  assert.equal(reason(), 'no_candidate');
  part.transaction_date = '2026-11-08';
  part.installment_count = null;
  assert.equal(reason(), 'no_candidate');
});

test('unrelated bank schedules cannot mask a pending review, cash candidate or protected loan', () => {
  const f = facts(), bank = scope({ payment_source_id: 14 });
  f.installments.push({ payment_source_id: '14', idempotency_key: null });
  f.observations.push({ source_id: '2', payment_source_id: '14', movement_type: 'expense',
    amount_minor: '55755', source_transaction_date: bank.date, transaction_id: null });
  assert.equal(core.decideIngestion(f, bank).reason, 'pending_observation_review');
  f.observations = [];
  const cash = { id: '83', payment_source_id: '14', movement_type: 'expense', currency: 'ILS',
    transaction_date: bank.date, total_amount: '557.55' };
  f.transactions.push(cash);
  assert.equal(core.decideIngestion(f, bank).reason, 'competing_candidates');
  cash.loan_id = 1;
  cash.installment_count = 6;
  assert.equal(core.decideIngestion(f, bank).reason, 'protected_transaction');
});

test('standalone bank matching preserves installment, source and identity checks', () => {
  const f = facts();
  f.installments.push({ payment_source_id: '14', idempotency_key: 'other-purchase' });
  const reason = fields => core.decideIngestion(f, scope({ payment_source_id: 14, ...fields })).reason;
  assert.equal(reason({ type: 'expense' }), 'no_candidate');
  assert.equal(reason({ type: 'refund' }), 'no_candidate');
  assert.equal(reason({ type: 'expense', installment_number: 1, installment_count: 3 }), 'installment_series_required');
  assert.equal(reason({ type: 'income', external_id: undefined }), 'identity_evidence_required');
  assert.equal(reason({ type: 'income', payment_source_id: 6 }), 'refund_semantics_required');
});

test('domain-linked, FX and installment cash is protected from generic reconciliation',()=>{
  const plain={total_amount:'557.55',currency:'ILS',links:[]};assert.equal(protectedCash(plain),false);
  for(const extra of [{links:['loan']},{links:['lego']},{links:['shopping']},{links:['savings']},{installment_count:3},{original_amount:'1.00'},{loan_id:1}])
    assert.equal(protectedCash({...plain,...extra}),true);
});
test('unknown commit returns once without fallback or a second posting attempt',async()=>{
  const f=facts(),calls=[];
  const db={rpc:async(name)=>{calls.push(name);if(name==='ingestion_core_snapshot')return{data:{token:'opaque',facts:f}};throw Error('lost acknowledgement');}};
  const r=await core.external(db,request());assert.equal(r.commit_state,'unknown');
  assert.deepEqual(calls,['ingestion_core_snapshot','ingestion_core_commit']);
});
test('a bounded timeout is unknown, never a claim of rollback or an automatic second post',async()=>{
  const calls=[],db={rpc:name=>{calls.push(name);return name==='ingestion_core_snapshot'?{data:{token:'opaque',facts:facts()}}:new Promise(()=>{});}};
  const r=await core.external(db,request(),false,{commandMs:5});
  assert.equal(r.commit_state,'unknown');assert.equal(r.financial_posted,null);
  assert.deepEqual(calls,['ingestion_core_snapshot','ingestion_core_commit']);
});
