'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createClient}=require('@supabase/supabase-js');
const {start}=require('./helpers/refundEnvironment');
const {currentMonth,periods}=require('../modules/budget/forecast/calculation');
const {commandClient}=require('../modules/budget/commands/registry');

test('a funded forecast preserves both sides of an executed carryover, earmarked allocation and independent cash',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true});
  const actor=env.session.user.id,scope=randomUUID(),month=currentMonth(),previous=periods(month)[2];
  const ok=async response=>{const r=await response;assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
  try {
    env.sql(`INSERT INTO budget_command_authority(actor_id,scope_id) VALUES('${actor}','${scope}')`);
    async function monetary(route,body) {
      const intent=await ok(env.api(route+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()}));
      return ok(env.api(route,{...body,request_key:intent.request_key}));
    }
    await monetary('/budgets/funded/funding',{month:previous,amount:'30.00',source_label:'Previous month'});
    await monetary('/budgets/funded/categories',{month:previous,category_id:100,starting_amount:'30.00'});
    await ok(env.api('/settings/categories/100/unused-balance-policy',{policy:'carry_forward'},'PUT'));
    const close=await ok(env.api('/budgets/funded/month-close/preview?month='+previous));
    await monetary('/budgets/funded/month-close/apply',{source_month:previous,preview_fingerprint:close.fingerprint,reason:'Synthetic carryover'});
    await monetary('/budgets/funded/funding',{month,amount:'7.00',source_label:'Independent addition'});
    const original=()=>env.sql(`SELECT jsonb_build_array(
      (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM budget_funding_entries e WHERE source_kind IN ('carryover_transfer','manual_available_funds')),
      (SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM budget_operation_items i),
      (SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM budget_movements m),
      (SELECT jsonb_agg(to_jsonb(b) ORDER BY id) FROM budgets b))::text;`);
    const before=original();
    const route='/budgets/forecasts/'+month;
    let review=await ok(env.api(route));
    assert.equal(review.funding.posted,'37.00');assert.equal(review.funding.allocated,'30.00');
    const line={id:'monthly',label:'Manual expectation',source:null,category:'101',amount:'20.00',kind:'once',dates:[]};
    await ok(env.api(route+'/draft',{fingerprint:review.fingerprint,lines:[line],coverage_confirmed:true,note:'Reviewed incomplete history'},'PUT'));
    review=await ok(env.api(route));
    const input={fingerprint:review.fingerprint,independent_reviewed:true,confirmed:true};
    const preview=await ok(env.api(route+'/preview',input));
    assert.deepEqual(preview.blockers,[]);
    assert.equal(preview.baseline.carryover,'30.00');assert.equal(preview.baseline.manual,'7.00');
    const registration=await ok(env.api(route+'/approve?budget_intent=register',{...input,registration_nonce:'reg1.'+randomUUID()}));
    const ctx={p_actor:actor,p_scope:scope,p_key:registration.request_key.slice(4),p_hash:registration.digest};
    const client=commandClient(createClient(env.url,env.service,{auth:{persistSession:false}}),ctx,{
      forecastReceiptBoundary:async state=>({fingerprint:state.view.fingerprint,effective_target:'20.00',
        decisions:[],remaining:[{line_id:'monthly',amount:'20.00'}]}),
    });
    const result=await client.rpc('approve_budget_forecast',{p_month:month,p_request_key:ctx.p_key,input});
    assert.ifError(result.error);
    review=await ok(env.api(route));
    assert.equal(review.funding.posted,'57.00');assert.equal(review.funding.allocated,'30.00');
    assert.equal(before,original());
    assert.equal(env.sql('SELECT count(*) FROM transactions;'),'0');
  }finally{await env.stop();}
});
