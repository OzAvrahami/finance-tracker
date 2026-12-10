'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {calculate,periods}=require('../modules/budget/forecast/calculation');
const { suggestedLines } = require('../modules/budget/forecast/review');
const { snapshot } = require('../modules/budget/forecast/draftSnapshot');
const { impact } = require('../modules/budget/forecast/impact');
const {fingerprint}=require('../modules/budget/income/configuration');

function facts(month='2026-12') {
  return {periods:periods(month).map((p,i)=>({scope:'a',version:'1',cash:[],
    categories:[{id:'1',name:'Salary',type:'income'},{id:'2',name:'Other',type:'income'}],
    settings:[{kind:'coverage',subject:p,reason:'historical evidence',value:{status:i===0?'verified':'attested'}},
      {kind:'category',subject:'1',value:{included:true}}]}))};
}
function cash(f,i,id,amount,opts={}) {
  const row={id,created:id,date:f.periods[i].settings[0].subject+'-01',amount,category:'1',movement:'income',...opts};
  f.periods[i].cash.push(row);
  return row;
}
function link(f,i,r,id,name,extra={}) {
  const s={kind:'source',subject:id,revision:'1',value:{category:'1',active:true,name,...extra}};
  for (const m of f.periods) if (!m.settings.some(x=>x.subject===id && x.kind==='source')) m.settings.push(s);
  f.periods[i].settings.push({kind:'receipt',subject:r.id,value:{created:r.created,association:{id,revision:'1',
    receipt_evidence:fingerprint([r.id,r.created,r.category,r.date,r.amount,r.payment,r.description,r.external_ref,r.savings])}}});
}

test('three exact calendar months, completed zero, year crossing and manual treatment of missing or unfinished coverage',()=>{
  assert.deepEqual(periods('2026-01'),['2025-10','2025-11','2025-12','2026-01']);
  const f=facts();cash(f,0,'1','27000');cash(f,1,'2','29000');cash(f,2,'3','28000');
  assert.equal(calculate('2026-12',f,'2026-12').suggested_total,'28000.00');
  f.periods[1].cash=[];
  let c=calculate('2026-12',f,'2026-12');
  assert.equal(c.suggested_total,'18333.33');assert.equal(c.months[1].zero_income,true);
  for(const status of ['unknown','incomplete']) {
    f.periods[1].settings[0].value.status=status;
    c=calculate('2026-12',f,'2026-12');
    assert.equal(c.suggested_total,null);assert.equal(c.months[1].zero_income,null);assert.deepEqual(suggestedLines(c),[]);
  }
  f.periods[1].settings[0].value.status='attested';
  assert.equal(calculate('2026-12',f,'2026-11').months[2].completed,false);
  assert.equal(calculate('2026-12',f,'2026-11').suggested_total,null);
});

test('exact arithmetic, reconciled category and source residuals, independent identities, unassigned and expiring income',()=>{
  const f=facts();
  const r=cash(f,0,'1','90071992547409.004');
  link(f,0,r,'a','Salary A');
  link(f,0,cash(f,0,'2','0.011'),'b','Salary B',{end:'2026-11-30'});
  cash(f,0,'3','0.015');
  const c=calculate('2026-12',f,'2026-12');
  assert.equal(c.months[0].eligible_total_exact,'90071992547409.03');
  assert.equal(c.suggested_total,'30023997515803.01');
  const {sum}=require('../utils/money');
  assert.equal(sum(Object.values(c.source_averages)),c.suggested_total);
  assert.equal(sum(Object.values(c.category_averages)),c.suggested_total);
  assert.equal(c.lines.find(l=>l.source==='b').available,false);
  assert.ok(c.lines.find(l=>l.source===null));
  f.periods[0].cash.reverse();
  assert.deepEqual(calculate('2026-12',f,'2026-12').source_averages,c.source_averages);
});

test('posted population, exclusions and financial classification are applied once and documented',()=>{
  const f=facts();
  const x=cash(f,0,'1','40000');
  f.periods[0].settings.push({kind:'receipt',subject:'1',value:{created:x.created,excluded:true,exclusion_reason:'exception'}});
  cash(f,0,'2','20',{voided:'cancelled'});cash(f,0,'3','20',{loan:'2'});cash(f,0,'4','20',{savings:'withdrawal'});
  cash(f,0,'5','20',{bank:'refund'});cash(f,0,'6','20',{category:'2'});
  cash(f,1,'7','3',{savings:'interest_payout'});
  const c=calculate('2026-12',f,'2026-12');
  assert.equal(c.suggested_total,'1.00');assert.equal(c.months[0].eligible_count,0);
  assert.equal(c.months[0].receipts[0].exclusion_reason,'exception');assert.equal(c.months[0].zero_income,false);
  assert.equal(c.months[0].receipts[5].reason,'category_excluded');
  f.periods[0].cash.push(x);assert.throws(()=>calculate('2026-12',f,'2026-12'),e=>e.status===409);
});

test('discretionary revision uses only the existing income delta and cannot release spent or allocated capacity',()=>{
  const f=facts();const c=calculate('2026-12',f,'2026-12');
  const line={id:'manual-1',category:null,source:null,kind:'once',label:'One time',dates:['2026-12-31'],amount:'10.00'};
  const view={month:'2026-12',revision:'2',last_state:'draft',fingerprint:'f',origin:c,calculation:c,
    lines:[line],coverage_confirmed:true,note:'reviewed',actual:[],funding:{spendable:'15.00'}};
  const finance={month:view.month,closed:false,posted:'35.00',allocated:'20.00',
    allocations:[{amount:'20.00',state:'retained'}],entries:[{amount:'35.00'}],
    obligation_events:[{source:'monthly_income_forecast',revision:'1',source_target:'35.00',change:'0.00'}]};
  const p=impact({view,facts:{funding:finance}},{fingerprint:'f'});
  assert.equal(p.effect.independent,'-25.00');assert.ok(p.blockers.some(s=>s.includes('10.00')));
  assert.throws(()=>snapshot(view,{fingerprint:'old'}),e=>e.status===409);
  assert.throws(()=>snapshot(view,{...view,lines:[{...line,amount:'1.001'}]}));
  assert.throws(()=>snapshot(view,{...view,lines:[{...line,dates:['2026-11-30']}]}));
});

test('legacy overlap, manual reversals and incoming transfer pairs remain distinct in the impact preview',()=>{
  const c=calculate('2026-12',facts(),'2026-12');
  const entries=[
    {id:'1',operation_type:'legacy_import',source_kind:'legacy_import',amount:'10.00'},
    {id:'2',operation_type:'carryover_in',source_kind:'carryover_transfer',amount:'9.00'},
    {id:'3',operation_type:'carryover_out',source_kind:'carryover_transfer',reverses_entry_id:'2',amount:'-9.00'},
    {id:'4',operation_type:'unused_return_in',source_kind:'unused_disposition_transfer',amount:'3.00'},
    {id:'5',operation_type:'manual_funding',source_kind:'manual_available_funds',amount:'8.00'},
  ];
  const f={month:c.month,posted:'21.00',allocated:'0.00',allocations:[],entries,obligation_events:[]};
  const view={month:c.month,revision:'1',last_state:'draft',fingerprint:'f',origin:c,calculation:c,
    lines:[],note:'review',coverage_confirmed:true,actual:[],funding:require('../modules/budget/funding/state').breakdown(f)};
  const p=impact({view,facts:{funding:f}},{fingerprint:'f',independent_reviewed:true});
  assert.deepEqual(p.baseline,{legacy:'10.00',carryover:'0.00',returned:'3.00',manual:'8.00',posted:'21.00',
    allocated:'0.00',outstanding:'0.00',supported:'21.00',spendable:'21.00'});
  assert.ok(p.blockers.some(s=>s.includes('חפיפה')));
  assert.equal(f.entries.length,5);
});

test('manual review can cover missing history and a historically excluded category without allowing Savings principal',()=>{
  const f=facts();
  f.periods[0].settings[0].value.status='incomplete';
  for(const p of f.periods)p.categories.push({id:'3',name:'principal',type:'income',savings_role:'withdrawal'});
  const c=calculate('2026-12',f,'2026-12');
  const line={id:'planned',kind:'once',label:'Expected gift',amount:'7.00',category:'2',source:null,dates:[]};
  const view={month:c.month,revision:'1',last_state:'draft',fingerprint:'f',origin:c,calculation:c,lines:[line],
    note:'reviewed manually',coverage_confirmed:false,actual:[],funding:{spendable:'0.00'}};
  const state={view,facts:{funding:{month:c.month,posted:'0.00',allocated:'0.00',entries:[],allocations:[],obligation_events:[]}}};
  assert.ok(impact(state,{fingerprint:'f'}).blockers.length);
  view.coverage_confirmed=true;
  assert.equal(impact(state,{fingerprint:'f'}).blockers.length,0);
  assert.throws(()=>snapshot(view,{...view,lines:[{...line,category:'3'}]}),e=>e.status===400);
  assert.equal(c.suggested_total,null);
});

test('forecast restoration pays an outstanding obligation before allocation and a zero legacy record has no overlap',()=>{
  const c=calculate('2026-12',facts(),'2026-12');
  const funding={month:c.month,posted:'0.00',allocated:'0.00',allocations:[],
    entries:[{id:'1',operation_type:'legacy_import',source_kind:'legacy_import',amount:'0.00'}],
    obligation_events:[{source:'previous support',revision:'2',source_target:'0.00',change:'80.00'}]};
  const view={month:c.month,revision:'1',last_state:'draft',fingerprint:'f',origin:c,calculation:c,
    lines:[{id:'one',category:'2',source:null,kind:'once',label:'Expected',amount:'50.00',dates:[]}],
    coverage_confirmed:true,note:'Reviewed support',actual:[],funding:require('../modules/budget/funding/state').breakdown(funding)};
  const preview=impact({view,facts:{funding}},{fingerprint:'f'});
  assert.deepEqual(preview.blockers,[]);
  assert.equal(preview.effect.outstanding,'30.00');
  assert.equal(preview.effect.signed_target,'-30.00');
  assert.equal(preview.effect.settlement,'-50.00');
  assert.equal(preview.effect.spendable,'0.00');
  assert.equal(preview.effect.after,'0.00');
});
