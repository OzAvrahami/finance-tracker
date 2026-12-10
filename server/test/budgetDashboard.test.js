'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {composeDashboard} = require('../modules/budget/reporting/dashboard');
const {project} = require('../modules/budget/income/reconciliation');
const money = require('../utils/money');

const month = '2026-12';
const salary = {id:'salary-line',source:'salary-id',category:'101',label:'Salary',amount:'13163.00',dates:['2026-12-04']};
const other = {id:'other-line',source:'other-id',category:'101',label:'Other salary',amount:'15134.00',dates:[]};
const receipt = (id,amount,source) => ({id,amount,date:month+'-04',category:'101',classification:'income',
  association:source ? {id:source,revision:'1'} : null});
async function dashboard({actual=[], decisions=[], approved=true, failure=null, balance='28297.00', outstanding='0.00', held=false, lines=[salary,other], extraEntries=[], copy=false, emptyFunding=false}={}) {
  const origin={months:[{month:'2026-11',reliable:true,status:'attested'}],suggested_total:'28000.00'};
  const entries=emptyFunding ? [] : [{id:'1',operation_type:'carryover_in',amount:'25802.12'},
    {id:'2',operation_type:'unused_return_in',amount:'1961.05'},
    {id:'3',source_kind:'source_reconciliation',operation_id:'3',amount:balance},...extraEntries];
  const allocations=emptyFunding ? [] : [{state:'active',amount:'49905.70'},{state:'active',amount:'6000.00'}];
  const funding={month,entries,allocations,allocated:money.sum(allocations.map(row=>row.amount)),posted:money.sum(entries.map(x=>x.amount)),
    obligation_events:[{source:'monthly_income_forecast',source_target:balance,operation_id:'3',change:outstanding,reason:'Reviewed correction'}]};
  const inputs={month,lines,actual,funding,decisions,asOf:'2026-12-08',sourcesConfig:[{id:salary.source,single_payment_complete:true,revision:'1'}]};
  const cash=actual.map(r=>({...r,movement:'income'}));
  const config={categories:[{id:'101'}],cash,settings:[]};
  const approval={origin,total:money.sum(lines.map(l=>l.amount))};
  const work={approval:approved ? approval : null,original_total:approved ? '28297.00' : null,
    last:{status:'reconciled'},generation:held?'2':'1',processed:'1',failure,related_closed_months:[]};
  const active=(id,base,final)=>({category_id:id,budget_id:id,is_active_budget:true,effective_base:base,remaining:final,final_funded:final,deficit:'0.00'});
  const state={month,categories:emptyFunding ? [] : [active(1,'24103.58','49905.70'),active(2,'6000.00','6000.00')],history:copy?[{operation_type:'copy'}]:[]};
  const s={closed:false,work,inputs,projection:project(inputs),forecastState:{facts:{periods:[null,null,null,config],funding},view:{origin}}};
  const plans=await require('../modules/budget/planning/spendingPlan').spendingPlans(state,async()=>({
    categories:state.categories.map(row=>({category:String(row.category_id),created:'1',operation:'establish_budget',
      kind:copy?'copied':'manual',opening:row.effective_base,lifecycle:[]})),copies:[],overrides:[]}));
  return composeDashboard(state,{budget_month_facts_v1:{cash_rows:['10.005','-0.001'],expenses:[]}},s,false,plans);
}
test('December separates signed carry and returned funding from current-month income and spending plans',async()=>{
  const initial=await dashboard();
  assert.deepEqual([initial.calculation.remaining,initial.planning.planned,initial.planning.expected_result],['28297.00','30103.58','-1806.58']);
  assert.deepEqual([initial.funding.incoming,initial.funding.supported],['27763.17','56060.17']);
  const next=await dashboard({balance:'29134.00',actual:[receipt('11','14000.00',salary.source)]});
  assert.deepEqual([next.calculation.original,next.calculation.actual,next.calculation.remaining],['28297.00','14000.00','15134.00']);
  assert.deepEqual([next.planning.effective,next.planning.expected_result,next.funding.supported],['29134.00','-969.58','56897.17']);
  assert.equal(money.sum(Object.values(next.funding.sources)),next.funding.posted);
  assert.equal(next.planning.actual_result,'13989.996');
  assert.equal(next.sources[0].status,'complete');
  assert.equal(next.calculation.funded_actual,'14000.00');
});
test('unallocated projections, pending and failed processing, and a draft cannot imply completed financial effects',async()=>{
  const receiptA=receipt('12','4000.005',other.source), unexpected=receipt('13','40000.00',null);
  const pending=await dashboard({actual:[receiptA,unexpected],held:true});
  assert.equal(pending.sources[1].status,'partial');
  assert.equal(pending.calculation.actual,'44000.005');
  assert.equal(pending.calculation.included,'4000.005');
  assert.equal(pending.calculation.undecided,'40000.00');
  assert.equal(pending.planning.expected_result,null);
  assert.equal(pending.funding.capacity,'0.00');
  assert.equal(pending.status,'pending');
  assert.equal(pending.calculation.funded_actual,null);
  assert.equal((await dashboard({approved:false})).calculation.funded_actual,'0.00');
  assert.equal((await dashboard({failure:'retry needed'})).status,'failed');
  assert.equal((await dashboard({approved:false})).calculation.remaining,null);
  assert.equal((await dashboard({copy:true})).planning.planned,null);
});
test('a reviewed exclusion stays in actual financial income while signed ledger and unsupported advances are preserved',async()=>{
  const extra=receipt('15','40000.00',null);
  const initial=await dashboard({actual:[extra]});
  const evidence=project({month,lines:[],actual:[extra],funding:{entries:[]},asOf:'2026-12-08'}).receipts[0].evidence;
  const confirmed=await dashboard({actual:[extra], decisions:[{kind:'receipt',subject:'15',action:'exclude',evidence},
    {kind:'advance',subject:'5',action:'link',receipt_id:'20',amount:'80.00'}],
    extraEntries:[{id:'5',operation_type:'manual_funding',source_kind:'manual_available_funds',amount:'90.00'},
      {id:'6',source_kind:'manual_reduction',amount:'-10.00'}]});
  assert.equal(initial.calculation.actual,confirmed.calculation.actual);
  assert.equal(confirmed.calculation.excluded,'40000.00');
  assert.equal(confirmed.calculation.included,'0.00');
  assert.equal(confirmed.planning.effective,'68297.00');
  assert.equal(confirmed.funding.sources.advances,'80.00');
  assert.equal(confirmed.funding.sources.manual,'10.00');
  assert.equal(confirmed.advances[0].unsupported,'80.00');
  assert.equal(money.sum(Object.values(confirmed.funding.sources)),confirmed.funding.posted);
});

test('a posted zero and zero allocations still expose the full obligation and required replacement',async()=>{
  const d=await dashboard({emptyFunding:true,lines:[],balance:'0.00',outstanding:'80.00'});
  assert.deepEqual([d.funding.posted,d.funding.allocated,d.funding.signed_target,d.funding.capacity],['0.00','0.00','-80.00','0.00']);
  assert.deepEqual([d.funding.outstanding,d.funding.release_required,d.funding.replacement_after_release],['80.00','0.00','80.00']);
});
