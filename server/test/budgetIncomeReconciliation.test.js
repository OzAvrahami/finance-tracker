'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {project,quantizeMonth} = require('../modules/budget/income/reconciliation');
const {planFundingChange} = require('../modules/budget/funding/adjustment');

test('monthly quantization preserves signed remainders and floors once after summing exact values', () => {
  for (const [exact,target,remainder] of [
    ['10.004','10.00','0.004'],['10.005','10.00','0.005'],['10.009','10.00','0.009'],
    ['20.010','20.01','0.00'],['30.015','30.01','0.005'],['-80.005','-80.01','0.005'],
    ['-0.0001','-0.01','0.0099'],['99999999999999.9999','99999999999999.99','0.0099'],
  ]) {const q=quantizeMonth([exact]);assert.equal(q.target,target);assert.equal(q.remainder,remainder);}
  assert.equal(quantizeMonth(['10.005','10.005']).target,'20.01');
  assert.throws(()=>quantizeMonth([10.005]));
});

function setup(forecast, amounts) {
  const lines=[{id:'salary',source:'A',label:'Salary',amount:forecast,dates:[]}];
  const actual=amounts.map((amount,i)=>({id:String(i+1),created:'2026-12-01T00:00:00Z',date:'2026-12-01',category:'101',amount,association:{id:'A'},classification:'income'}));
  const funding={entries:[],obligation_events:[{source:'monthly_income_forecast',source_target:forecast,revision:'1'}]};
  return {month:'2026-12',lines,actual,funding};
}

test('complete and partial source funding replaces forecast support once',()=>{
  for(const [forecast, receipts, complete, target, delta] of [
    ['13163.00',['14000'],true,'14000.00','837.00'],['13163.00',['12000'],true,'12000.00','-1163.00'],
    ['12058.00',['12058'],true,'12058.00','0.00'],['10000.00',['4000'],false,'10000.00','0.00'],
    ['10000.00',['4000','5000'],false,'10000.00','0.00'],['10000.00',['4000','5000'],true,'9000.00','-1000.00'],
  ]) {
    const input=setup(forecast,receipts);
    if(complete) input.decisions=[{kind:'line',subject:'salary',action:'complete'}];
    assert.equal(project(input).target,target);assert.equal(project(input).delta,delta);
    input.funding.obligation_events.push({source:'monthly_income_forecast',source_target:target});
    assert.equal(project(input).delta,'0.00');
  }
});

test('two independently complete receipt sources retain exact income and produce sequential whole-agora deltas',()=>{
  const input=setup('0.00',['10.005']);
  input.decisions=[{kind:'line',subject:'salary',action:'complete'}];
  assert.equal(project(input).delta,'10.00');
  input.lines.push({...input.lines[0],id:'second',source:'B'});
  input.actual.push({...input.actual[0],id:'2',association:{id:'B'}});
  input.funding.obligation_events[0].source_target='10.00';
  assert.equal(project(input).delta,'10.01');
  assert.equal(project(input).actual,'20.01');
  input.actual.pop();
  assert.equal(project(input).remainder,'0.005');
});

test('uncertain identity and exceptional receipts require separate owner review',()=>{
  const input=setup('100.00',['40000']);
  input.actual[0].association=null;
  let state=project(input);
  assert.equal(state.actual,'0.00');assert.deepEqual(state.needs_review,['1']);
  input.decisions=[{kind:'receipt',subject:'1',action:'include',evidence:state.receipts[0].evidence}];
  assert.equal(project(input).actual,'40000.00');
  input.actual[0].amount='40001';
  assert.equal(project(input).receipts[0].state,'corrected');
  input.decisions=[];input.actual[0].association={id:'A'};
  input.lines.push({...input.lines[0],id:'another'});
  assert.equal(project(input).receipts[0].state,'ambiguous');
});

test('an authoritative income loss preserves an independent deduction and creates the exact obligation',()=>{
  const input=setup('100.00',[]);
  input.decisions=[{kind:'line',subject:'salary',action:'no_more'}];
  const facts={...input.funding,month:input.month,posted:'20.00',allocated:'0.00',allocations:[],
    entries:[{amount:'100.00'},{amount:'-80.00'}],obligation_events:[{...input.funding.obligation_events[0],change:'0.00'}]};
  const result=planFundingChange(facts,{kind:'source',source:'monthly_income_forecast',revision:'2',amount:project(input).target});
  assert.deepEqual([result.signed_target,result.after,result.outstanding,result.spendable],['-80.00','0.00','80.00','0.00']);
});

test('advance coverage follows all matched receipts and remaining support after a correction',()=>{
  const input=setup('100.00',['20','50']);
  input.funding.entries=[{id:'9',amount:'80.00',operation_type:'manual_funding'}];
  input.decisions=[{kind:'advance',subject:'9',action:'link',line_id:'salary',receipt_id:'1',amount:'80.00'},
    {kind:'line',subject:'salary',action:'no_more'}];
  let v=project(input);
  assert.deepEqual([v.component_target,v.advances[0].covered,v.advances[0].unsupported],['-10.00','70.00','10.00']);
  input.actual.shift();
  assert.equal(project(input).advances[0].unsupported,'30.00');
  input.actual=[];
  assert.equal(project(input).component_target,'-80.00');
  input.decisions.push({kind:'line',subject:'salary',action:'more',expected_total:'40.00'});
  assert.equal(project(input).advances[0].unsupported,'40.00');
  input.decisions.push({kind:'advance',subject:'9',action:'independent',remaining_link:'50.00',independent_amount:'30.00',
    independent_source:'Synthetic own funds',line_id:'salary',receipt_id:'1'});
  input.actual=setup('100.00',['100']).actual;
  v=project(input);
  assert.deepEqual([v.component_target,v.target,v.advances[0].unsupported],['50.00','100.00','0.00']);
});

test('two advances cannot each claim the same portion and an allocated advance loss stays outstanding',()=>{
  const input=setup('0.00',['50']);
  input.funding.entries=['1','2'].map(id=>({id,amount:'40.00',operation_type:'manual_funding'}));
  input.decisions=input.funding.entries.map(e=>({kind:'advance',subject:e.id,action:'link',line_id:'salary',amount:'40.00'}));
  const v=project(input);
  assert.deepEqual(v.advances.map(a=>a.covered),['40.00','10.00']);
  const facts={month:'2026-12',entries:[{amount:'80.00'},{amount:'20.00'}],posted:'100.00',allocated:'70.00',
    allocations:[{amount:'70.00'}],obligation_events:[{source:'monthly_income_forecast',revision:'1',source_target:'20.00',change:'0.00'}]};
  const e=planFundingChange(facts,{kind:'source',source:'monthly_income_forecast',revision:'2',amount:'-80.00'});
  assert.deepEqual([e.after,e.outstanding,e.spendable],['70.00','70.00','0.00']);
});

test('single-payment completion needs configured current evidence and an owner can correct it',()=>{
  const input=setup('100.00',['60']);
  input.actual[0].association.revision='7';
  input.sourcesConfig=[{id:'A',revision:'7',single_payment_complete:true}];
  assert.equal(project(input).target,'60.00');
  input.sourcesConfig[0].revision='8';
  assert.equal(project(input).target,'100.00');
  input.sourcesConfig[0].revision='7';
  input.decisions=[{kind:'line',subject:'salary',action:'more',expected_total:'120.00'}];
  assert.equal(project(input).remaining,'60.00');
  input.actual.push({...input.actual[0],id:'next',amount:'10'});
  assert.equal(project(input).remaining,'50.00');
});

test('a reviewed unexpected receipt later matched to an expected source shares one advance coverage pool',()=>{
  const input=setup('0.00',['100.00']);
  input.funding.entries=['1','2'].map(id=>({id,amount:'80.00',operation_type:'manual_funding'}));
  input.decisions=[
    {kind:'advance',subject:'1',action:'link',receipt_id:'1',amount:'80.00'},
    {kind:'advance',subject:'2',action:'link',line_id:'salary',amount:'80.00'},
  ];
  const projection=project(input);
  assert.deepEqual(projection.advances.map(a=>[a.coverage_line,a.covered,a.unsupported]),
    [['salary','80.00','0.00'],['salary','20.00','60.00']]);
  assert.equal(projection.component_target,'-60.00');
});

test('funded rehearsal requires both the configured deployment and the service connection to be local',()=>{
  const {localFundingEnvironment}=require('../modules/budget/shared/localFundingEnvironment');
  const env={NODE_ENV:'test',SUPABASE_URL:'http://127.0.0.1:54321'};
  assert.equal(localFundingEnvironment({supabaseUrl:'http://localhost:54321'},env),true);
  assert.equal(localFundingEnvironment({supabaseUrl:'https://synthetic.invalid'},env),false);
  assert.equal(localFundingEnvironment({}, {...env,NODE_ENV:'production'}),false);
  assert.equal(localFundingEnvironment({}, {...env,SUPABASE_URL:'invalid'}),false);
});
