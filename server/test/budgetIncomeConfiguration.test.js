'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { present, plan, fingerprint } = require('../modules/budget/income/configuration');
const category={id:'7',name:'Synthetic salary',type:'income',savings_role:null,active:true};
const cash={id:'9',category:'7',movement:'income',amount:'40000.00',created:'2024-01-01',date:'2024-01-02'};
const facts={scope:'synthetic-scope',version:'0',settings:[],categories:[category],cash:[cash]};
function command(f,input) { return { ...input,reason:'Synthetic owner evidence',fingerprint:fingerprint(f) }; }

test('assigned category is counted once, conservative until opted in, and exclusion leaves the original salary intact',()=>{
  assert.equal(present(facts,['9'],null).receipts[0].historically_eligible,false);
  const enabled={...facts,settings:[{kind:'category',subject:'7',value:{included:true}}]};
  assert.equal(present(enabled,['9'],null).receipts[0].historically_eligible,true);
  const effect=plan(enabled,command(enabled,{kind:'exclusion',subject:'9',value:{excluded:true}}));
  const excluded={...enabled,settings:[...enabled.settings,{kind:'receipt',subject:'9',value:effect.p_value}]};
  const view=present(excluded,['9','9'],null);
  assert.equal(view.receipts.length,1);
  assert.equal(view.receipts[0].historically_eligible,false);
  assert.equal(plan(excluded,command(excluded,{kind:'exclusion',subject:'9',value:{excluded:false}})).p_value.excluded,false);
  assert.equal(cash.amount,'40000.00');
  assert.equal(present({...excluded,cash:[{...cash,created:'2025-01-01'}]},['9'],null).receipts[0].excluded,false);
});

test('posted principal, ordinary expense refunds and voids remain outside; incomplete provenance blocks a reliable zero',()=>{
  for(const overrides of [{savings:'withdrawal'},{voided:'2024-01-03'},{bank:'refund',movement:'expense'},{loan:'4'}]) {
    assert.equal(present({...facts,cash:[{...cash,...overrides}]},['9'],null).receipts[0].classification,'outside');
  }
  assert.equal(present({...facts,cash:[{...cash,savings:'interest_payout'}]},['9'],null).receipts[0].classification,'income');
  for(const status of ['unknown','incomplete','attested','verified']) {
    const f={...facts,cash:[],settings:[{kind:'coverage',subject:'2024-01',value:{status}}]};
    assert.equal(present(f,[],'2024-01').coverage.zero_income,['attested','verified'].includes(status)?true:null);
    assert.equal(present({...f,cash:[cash]},[],'2024-01').coverage.zero_income,false);
    assert.equal(present({...f,cash:[{...cash,category:null}]},[],'2024-01').coverage.zero_income,null);
  }
  const verified=command(facts,{kind:'coverage',subject:'2024-01',value:{status:'verified'}});
  assert.throws(()=>plan(facts,verified,'2024-01'));
  assert.throws(()=>plan(facts,verified,'2024-01',{month:'2024-02',wholeScope:true,reference:'Wrong month'}));
  assert.throws(()=>plan(facts,verified,'2024-01',{scope:'another-household',month:'2024-01',wholeScope:true,reference:'Wrong scope'}));
  assert.deepEqual(plan(facts,verified,'2024-01',{scope:facts.scope,month:'2024-01',wholeScope:true,reference:'Synthetic complete manifest'}).p_value,
    {status:'verified',import_reference:'Synthetic complete manifest'});
});

test('two sources in one category remain unresolved until the owner supplies evidence; associations retain the original revision',()=>{
  const ids=['aa32b262-4940-4f4c-b820-b19d368689ac','902f5411-9300-40ee-8728-10a651ba2736'];
  const rows=ids.map((id,i)=>({kind:'source',subject:id,revision:String(i+1),value:{name:'Salary '+i,category:'7',active:true}}));
  const f={...facts,settings:rows};
  const configure=extra=>plan(f,command(f,{kind:'source',subject:ids[0],value:{...rows[0].value,...extra}})).p_value;
  assert.equal(configure({}).pattern,null);
  assert.deepEqual(configure({expected:'2024-01-02',additional_dates:['2024-01-30','2024-01-10']}).additional_dates,['2024-01-10','2024-01-30']);
  assert.throws(()=>configure({end:'2024-01-10',additional_dates:['2024-01-30']}));
  assert.throws(()=>configure({expected:'2024-01-10',additional_dates:['2024-01-10']}));
  assert.equal(present(f,['9'],null).receipts[0].association,null);
  const effect=plan(f,command(f,{kind:'association',subject:'9',value:{source:ids[1]}}));
  assert.equal(effect.p_value.association.revision,'2');
  assert.equal(effect.p_value.association.id,ids[1]);
  const later={...f,settings:[rows[0],{...rows[1],revision:'3',value:{...rows[1].value,name:'Renamed',active:false}},{kind:'receipt',subject:'9',value:effect.p_value}]};
  assert.deepEqual(present(later,['9'],null).receipts[0].association,effect.p_value.association);
  assert.equal(present({...later,cash:[{...cash,date:'2024-02-02'}]},['9'],null).receipts[0].association_needs_review,true);
  assert.equal(present({...later,cash:[{...cash,description:'Corrected payer reference'}]},['9'],null).receipts[0].association_needs_review,true);
  assert.throws(()=>plan(f,command(f,{kind:'source',subject:ids[0],value:{...rows[0].value,pattern:'temporary',start:'2024-02-30'}})));
});
