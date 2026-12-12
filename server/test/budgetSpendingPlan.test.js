'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {spendingPlans} = require('../modules/budget/planning/spendingPlan');

const src='2026-12', dst='2027-01';
const row=(kind,opening,op,operation)=>({category:'7',kind,opening,created:op,operation,lifecycle:[{op,state:'active'}]});
const facts=(category,overrides=[],copies=[])=>({categories:[category],overrides,copies});
const copied=(op,settings=[])=>({op,fingerprint:'copy|'+src+'|'+dst,skipped:[],
  configuration:{month:dst,current_month:src,initialized:false,configured:settings}});
const state={month:dst,categories:[{category_id:7,budget_id:8,is_active_budget:true,final_funded:'140.00',categories:{name:'Living'}}]};
const edit=(op,amount,mode=null)=>({category:'7',action:'set',op,amount,mode});
const view=(source,destination)=>spendingPlans(state,async m=>m===src?source:destination);

test('copies capture the source recurring plan, override or propagation at the copy operation',async()=>{
  const opening=row('recurring_default','100.00','1','month_initialization');
  const dest=facts(row('copied','140.00','10','copy'),[],[copied('10')]);
  for(const [changes,expected] of [[[],'100.00'],[[edit('2','80.00'),edit('12','91.00')],'80.00'],
    [[edit('9','21.00','recurring_propagation')],'21.00']]) {
    const result=await view(facts(opening,changes),dest);
    assert.equal(result.total,expected);
    assert.equal(result.categories['7'].basis,'copied');
  }
});

test('an applicable destination recurring plan, including explicit zero, survives repeated allocation copies',async()=>{
  const source=facts(row('manual','100.00','1','establish_budget'));
  for (const amount of ['0.00','60.00']) {
    const config=[{category_id:'7',type:'expense',is_active:true,override:null,recurring:amount}];
    const dest=facts(row('copied','140.00','10','copy'),[],[copied('10',config),copied('11')]);
    assert.equal((await view(source,dest)).total,amount);
  }
});

test('unknown opening provenance is distinct from a true zero and survives allocation-only changes',async()=>{
  const source=facts(row('legacy_import','140.00','1','legacy_import'));
  const dest=facts(row('copied','140.00','10','copy'),[],[copied('10')]);
  const unresolved=await view(source,dest);
  assert.equal(unresolved.total,null);
  assert.deepEqual(unresolved.unresolved,[{category:'7',name:'Living'}]);
  const confirmed=await view(source,{...dest,overrides:[edit('11','0.00')]});
  assert.equal(confirmed.total,'0.00');
  assert.equal(confirmed.categories['7'].allocation_difference,'140.00');
  const noSnapshot={...copied('10'),configuration:null};
  assert.equal((await view(facts(row('manual','100.00','1','establish_budget')),
    {...dest,copies:[noSnapshot]})).total,null);
});

test('a plan established on a carry-only destination via copy is kept on later copies and restored after override removal',async()=>{
  const source=facts(row('manual','100.00','1','establish_budget'),[edit('11','125.00')]);
  const dest=facts(row('carryover_only','0.00','5','carryover_in'),
    [edit('12','75.00'),{category:'7',action:'remove',op:'14',fallback:'0.00',fallback_kind:'carryover_only'}],
    [copied('10'),copied('13'),copied('15')]);
  assert.equal((await view(source,dest)).total,'100.00');
});

test('copying a verified carry-only source records that it has no spending plan', async () => {
  const source=facts(row('carryover_only','0.00','2','carryover_in'));
  const dest=facts(row('copied','140.00','10','copy'),[],[copied('10')]);
  const result=await view(source,dest);
  assert.deepEqual(result.categories['7'],{status:'absent',amount:null,source_month:src,operation:'10'});
  assert.deepEqual(result.unresolved,[]);
  assert.equal(result.total,'0.00');
});
