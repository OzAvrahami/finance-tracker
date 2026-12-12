'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {blocker,summary,reviewClose}=require('../modules/budget/close/review');
const {dispositionPreview}=require('../modules/budget/close/preview');
const {project}=require('../modules/budget/income/reconciliation');

test('every reachable month-close reason maps to a Hebrew explanation and an appropriate action',()=>{
  const groups={
    policy:['POLICY_UNCONFIGURED','SAVINGS_REFERENCE_INACTIVE'],
    categories:['CATEGORY_NOT_EXPENSE','CATEGORY_INACTIVE'],
    source:['SPENDING_PRECISION','SOURCE_BUDGET_INACTIVE','SOURCE_BUDGET_MISSING','NO_ELIGIBLE_BALANCE','SOURCE_DEFICIT','NO_READY_CATEGORIES'],
    destination:['CARRY_FORWARD_NOT_READY','DESTINATION_BUDGET_INACTIVE','DESTINATION_DEFICIT'],
    initialize:['MONTH_OVERRIDE_INITIALIZATION_REQUIRED','RECURRING_INITIALIZATION_REQUIRED'],
    'destination-unbudgeted':['UNBUDGETED_ACTUAL_EXISTS'],unbudgeted:['SOURCE_UNBUDGETED'],
    month:['IMMEDIATELY_COMPLETED_MONTH_ONLY','SOURCE_MONTH_MISSING'],funding:['FUNDING_OBLIGATION'],
    income:['PENDING_INCOME','FAILED_INCOME','HISTORICAL_INCOME','ACTIVATION_REQUIRED'],
    observation:['PENDING_APPROVAL','OBSERVATION_CHANGED'],receipt:['INCOME_REVIEW'],line:['INCOME_COMPLETION','INCOME_REMAINING'],
    advance:['ADVANCE_UNSUPPORTED'],refresh:['PREVIEW_STALE','FUTURE_REASON',null,undefined],
  };
  for(const [action,codes] of Object.entries(groups)) for(const code of codes) {
    const b=blocker(code);assert.equal(b.action,action,String(code));assert.match(b.label,/[א-ת]/);
    assert.match(b.explanation,/[א-ת]/);assert.doesNotMatch(b.explanation,/[A-Z_]/);
  }
});

test('Hebrew summaries count distinct categories and distinguish mixed causes',()=>{
  const b=(code,category_id)=>blocker(code,{category_id,name:'קטגוריה '+category_id});
  const four=[1,2,3,4].map(id=>b('POLICY_UNCONFIGURED',id));
  assert.equal(summary([]),null);
  assert.match(summary([four[0]]),/בקטגוריה אחת/);
  assert.match(summary([...four,four[2]]),/ב־4 קטגוריות/);
  const mixed=summary([...four,b('SOURCE_DEFICIT',2),blocker('PENDING_INCOME')]);
  assert.match(mixed,/ב־4 קטגוריות/);assert.doesNotMatch(mixed,/לא נבחר/);
});

const facts={source:'2026-11',destination:'2026-12',current:'2026-12',source_id:'1',actuals:[],closes:[],categories:[],
  source_available:'0.00',source_free:'0.00',destination_available:'0.00',destination_free:'0.00',savings:'0.00'};
const funding={posted:'0.00',allocated:'0.00',entries:[],allocations:[],obligation_events:[]};
const baseWork={generation:'3',processed:'3',original_total:'0.00',approval:{total:'0.00'},approval_revision:'1',decisions:[],
  last:{status:'reconciled',facts_digest:'verified',projection:project({month:facts.source,lines:[],actual:[],funding,asOf:'2026-12-01'})}};
function review(f,w=baseWork,ledger=funding) {
  return reviewClose(dispositionPreview(f),f,w,ledger);
}
test('zero-transfer close separately enforces source obligations, lifecycle, timing and reconciliation',()=>{
  const f={...facts,income_review:{generation:'3',processed:'3',result:{status:'reconciled',ready:true}}};
  assert.equal(review(f).can_apply,true);
  const obligations=[{month:f.source,outstanding:'80.00'}];
  const held=review({...f,funding_obligations:obligations});
  assert.equal(held.can_apply,false);assert.equal(held.blockers.find(b=>b.code==='FUNDING_OBLIGATION').amount,'80.00');
  assert.equal(review({...f,current:'2027-01'}).can_apply,false);
  assert.equal(review({...f,source_id:null}).can_apply,false);
  assert.equal(review({...f,closes:[{summary:'1',operation:'1',reversal:'2',legs:[]}]}).close_lifecycle,'fully_reversed');
  assert.equal(review(f,{...baseWork,failure:'retry'}).blockers[0].code,'FAILED_INCOME');
  assert.equal(review(f,{...baseWork,generation:'4'}).blockers[0].code,'PENDING_INCOME');
  assert.equal(review(f,{...baseWork,last:{...baseWork.last,status:'historical_review'}}).can_apply,false);
  assert.equal(review(f,{approval:null}).can_apply,false);
});

test('ready-only totals survive a blocked category, and destination state invalidates the close fingerprint',()=>{
  const category={src:'1',src_status:'active',type:'expense',active:true,src_funded:'30.00',role:null};
  const f={...facts,categories:[{...category,id:'1',name:'דלק',policy:null},{...category,id:'2',src:'2',name:'ועד בית',policy:'return_to_unallocated'}]};
  const p=review(f,{approval:null});
  assert.equal(p.return_to_unallocated_total,'30.00');assert.equal(p.can_apply,false);
  assert.equal(p.blockers[0].name,'דלק');assert.equal(p.blockers[0].action,'policy');
  assert.notEqual(review({...f,destination_available:'2.00'},{approval:null}).fingerprint,p.fingerprint);
});

test('a month-only observation acknowledgement leaves other income and funding blockers intact',()=>{
  const p=baseWork.last.projection;
  const work={...baseWork,last:{...baseWork.last,projection:{...p,pending:[{id:'9',acknowledged:true}],
    sources:[{id:'salary',label:'משכורת',remaining:'70.00',completion_confirmed:false}]}}};
  const result=review({...facts,funding_obligations:[{month:facts.source,outstanding:'80.00'}]},work);
  assert.deepEqual(result.blockers.map(b=>b.code),['INCOME_REMAINING','FUNDING_OBLIGATION']);
  assert.equal(result.can_apply,false);
});

test('sub-agora expense totals retain the spending guard and identify the affected category and period',()=>{
  for(const month of [facts.source,facts.destination]){
    const f={...facts,final_review_version:1,actuals:[{month,category:'9',amounts:['0.004']}],
      categories:[{id:'9',name:'נסיעות'}]};
    const p=review(f);
    assert.equal(p.can_apply,false);assert.equal(p.zero_transfer,false);
    assert.equal(p.destination_unallocated_after,undefined);
    assert.deepEqual([p.blockers[0].code,p.blockers[0].name,p.blockers[0].month],['SPENDING_PRECISION','נסיעות',month]);
  }
});

test('named Savings close review composes transfers per account at one verified balance revision',()=>{
  const {projectCloseBalances}=require('../modules/budget/savings/transferPreview');
  const row={account_id:'2',account_revision:'7',savings_before:'10.00',amount:'300.00',fingerprint:'original-leg'};
  const other={...row,account_id:'3',savings_before:'100.01',amount:'12.25'};
  const result=projectCloseBalances([row,other,{...row,amount:'50.01'}]);
  assert.deepEqual(result.map(p=>[p.savings_before,p.savings_after]),[['10.00','310.00'],['100.01','112.26'],['310.00','360.01']]);
  assert.equal(result[2].fingerprint,'original-leg');
  assert.throws(()=>projectCloseBalances([row,{...row,account_revision:'8'}]),{code:'40001'});
  assert.throws(()=>projectCloseBalances([row,{...row,savings_before:'10.01'}]),{code:'40001'});
});
