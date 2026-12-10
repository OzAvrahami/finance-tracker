'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {recordedPlan}=require('../modules/budget/history/closeCorrection');

function example() {
  const category={id:'17',name:'נסיעות',type:'expense',active:true,role:null,src:'11',src_status:'active',
    src_funded:'100.00',dst:'12',dst_status:'active',dst_funded:'30.00',policy:'savings_account',account:{id:'44',status:'active'}};
  const facts={source:'2024-11',destination:'2024-12',current:'2026-12',source_id:'1',destination_id:'2',
    categories:[category],actuals:[{month:'2024-11',category:'17',amounts:['30.00']}],savings:'0.00',
    source_available:'100.00',source_free:'0.00',destination_available:'30.00',destination_free:'0.00',
    closes:[{operation:'8',summary:'81',reversal:'9',legs:[{id:'82',reversed:true}]}]};
  const leg={category:'17',kind:'unused_disposition',policy:'return_to_unallocated',source_budget:'11',
    destination_id:'2',destination_month:'2024-12',original:'100.00'};
  return {facts,history:{roots:[{operation:'8',owned:true,reversal_owned:true,destination_id:'2',legs:[leg]}],
    months:[{month:'2024-11',history:facts.closes},{month:'2024-12',history:[]}]}};
}
test('historical eligibility uses the recorded root, destination and recomputed exact expenses',()=>{
  const {facts,history}=example();
  const {plan,blockers}=recordedPlan(facts,history);
  assert.deepEqual(blockers,[]);assert.equal(plan.can_apply,true);
  assert.equal(plan.return_to_unallocated_total,'70.00');
  assert.equal(facts.categories[0].policy,'savings_account');
});
test('missing, ambiguous or incompatible disposition evidence and partial reversals stop historical execution',()=>{
  for(const [change,code] of [
    [(_,h)=>h.roots[0].legs.pop(),'new_category'],
    [(_,h)=>h.roots[0].legs.push({...h.roots[0].legs[0]}),'destination'],
    [(_,h)=>{h.roots[0].legs[0].destination_id='99';},'destination'],
    [(_,h)=>{h.roots[0].legs[0].policy='unrecognized';},'destination'],
    [(f)=>{f.closes[0].legs[0].reversed=false;},'reversal'],
    [(_,h)=>{h.roots[0].reversal_owned=false;},'ownership'],
    [(_,h)=>h.months.push({month:'2025-01',history:[{operation:'18'}]}),'downstream']
  ]) {
    const {facts,history}=example();change(facts,history);
    assert.ok(recordedPlan(facts,history).blockers.some(b=>b.code===code),code);
  }
});
test('a newly configured return cannot redirect an original Savings leg or retire an outstanding obligation',()=>{
  const {facts,history}=example();
  facts.categories[0].policy='return_to_unallocated';facts.funding_obligations=[{month:facts.source,outstanding:'80.00'}];
  Object.assign(history.roots[0].legs[0],{policy:null,kind:'savings_transfer',account:{id:'71',status:'inactive'}});
  const {plan,blockers}=recordedPlan(facts,history);
  assert.equal(plan.categories[0].policy,'savings_account');
  assert.equal(plan.categories[0].savings_account.id,'71');
  assert.equal(plan.return_to_unallocated_total,'0.00');
  for(const code of ['SAVINGS_REFERENCE_INACTIVE','savings','FUNDING_OBLIGATION'])assert.ok(blockers.some(b=>b.code===code));
});
