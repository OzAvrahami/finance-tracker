'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {start} = require('./helpers/refundEnvironment');
const {createClient} = require('@supabase/supabase-js');
const {processMonth} = require('../modules/budget/income/processing');

test('source-linked replacement preserves December carryover, allocations and exact ledger conservation',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,incomeFunding:true,browser:true,schemaBoundary:'-- Migration 075:'});
  let browser;
  const ok=async response=>{const r=await response;assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
  async function registered(url,body) {
    const i=await ok(env.api(url+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()}));
    return {...body,request_key:i.request_key};
  }
  const submit=async(url,body)=>ok(env.api(url,await registered(url,body)));
  try {
    const scope=randomUUID(), actor=env.session.user.id, key=randomUUID();
    const [prev,month]=env.sql("SELECT to_char(timezone('Asia/Jerusalem',now())-interval '1 month','YYYY-MM') || '|' || to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM');").split('|');
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');
      INSERT INTO categories(id,type,name) VALUES(7901,'expense','דיור'),(7902,'expense','שירותים'),(7903,'expense','הוצאות שוטפות');
      INSERT INTO budget_months(month_start) VALUES('${month}-01');
      INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
        SELECT id,'${key}','legacy_import|${month}','legacy_import',month_start,'Synthetic 017 import' FROM budget_months WHERE month_start='${month}-01';
      INSERT INTO budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
        SELECT id,40172,'legacy_import','Unverified historical funding source' FROM budget_operations WHERE request_key='${key}';
      INSERT INTO budget_command_receipts(request_key,is_legacy) VALUES('${key}',true);
      INSERT INTO budget_legacy_command_bindings(request_key,operation_id,command_type,fingerprint)
        SELECT request_key,id,operation_type,request_fingerprint FROM budget_operations WHERE request_key='${key}';`);
    await submit('/budgets/funded/funding',{month:prev,amount:'27763.17',source_label:'Synthetic prior-month funding'});
    for (const [category_id,amount,policy] of [[7901,'25802.12','carry_forward'],[7902,'1961.05','return_to_unallocated']]) {
      await submit('/budgets/funded/categories',{month:prev,category_id,starting_amount:amount});
      await ok(env.api('/settings/categories/'+category_id+'/unused-balance-policy',{policy},'PUT'));
    }
    const close='/budgets/funded/month-close';
    const p=await ok(env.api(close+'/preview?month='+prev));
    assert.equal(p.can_apply,true,JSON.stringify(p.blockers));
    await submit(close+'/apply',{source_month:prev,preview_fingerprint:p.fingerprint});
    await submit('/budgets/funded/categories',{month,category_id:7903,starting_amount:'39672.00'});
    const counts=()=>env.sql("SELECT jsonb_build_array((SELECT count(*) FROM transactions),(SELECT count(*) FROM savings_entries),(SELECT count(*) FROM budget_movements));");
    const original=counts();
    const migration=fs.readFileSync(path.join(__dirname,'../migrations/075_budget_historical_funding_facts.sql'),'utf8');
    env.sql(migration.replace('COMMIT;','ROLLBACK;'));assert.equal(counts(),original);env.sql(migration);
    const url='/budgets/forecasts/'+month;
    let state=await ok(env.api(url));
    assert.deepEqual([state.funding.posted,state.funding.allocated,state.funding.spendable],['67935.17','65474.12','2461.05']);
    assert.equal(state.legacy_sources[0].verified,false);
    const id=state.legacy_sources[0].id;
    const replacement={entries:[id],reason:'Verified legacy baseline replaced with reviewed monthly income'};
    const makeInput=s=>({fingerprint:s.fingerprint,independent_reviewed:true,legacy_replacement:replacement});
    assert.ok((await env.api(url+'/preview',makeInput(state))).status>=400);
    env.sql(`SELECT assign_verified_legacy_budget_owner('${scope}','${actor}',ARRAY['${key}'::uuid],'Synthetic evidence of designated authority');`);
    state=await ok(env.api(url));
    await ok(env.api(url+'/draft',{fingerprint:state.fingerprint,coverage_confirmed:true,note:'Reviewed synthetic December forecast',
      lines:[{id:'salary',source:null,category:'101',label:'משכורת',amount:'28297.00',kind:'manual',dates:[]}]},'PUT'));
    state=await ok(env.api(url));
    const impact=await ok(env.api(url+'/preview',makeInput(state)));
    assert.equal(impact.can_publish,true,JSON.stringify(impact.blockers));
    assert.deepEqual([impact.effect.independent,impact.effect.principal,impact.effect.signed_target,impact.effect.after,
      impact.effect.outstanding,impact.effect.spendable],['-11875.00','-2461.05','56060.17','65474.12','9413.95','0.00']);
    env.sql('GRANT SELECT ON categories TO service_role;');
    browser=await require(process.env.BUDGET_PLAYWRIGHT_MODULE).chromium.launch({channel:'chrome',headless:true});
    for (const [width,theme] of [[1366,'light'],[390,'dark']]) {
      const page=await browser.newPage({viewport:{width,height:920}});
      await page.addInitScript(({session,theme})=>{localStorage.setItem('sb-127-auth-token',JSON.stringify(session));localStorage.setItem('theme',theme);},{session:env.session,theme});
      await page.goto(env.frontend+'/budget?month='+month);
      await page.getByRole('button',{name:'תחזית הכנסות',exact:true}).first().click();
      const dialog=page.getByRole('dialog');
      const choice=dialog.getByRole('checkbox',{name:/רישום.*פעולה/});
      await choice.focus();
      await page.keyboard.press('Space');assert.equal(await choice.isChecked(),true);
      await dialog.getByLabel('סיבה להחלפת המימון ההיסטורי').fill(replacement.reason);
      await dialog.getByRole('button',{name:/אישור התחזית.*סקירת השפעה/}).click();
      const details=dialog.getByRole('region',{name:'תצוגה מקדימה של השפעת התיקון'});
      await details.waitFor();assert.match(await details.innerText(),/9413\.95/);
      assert.equal(await details.evaluate(el=>getComputedStyle(el).direction),'rtl');
      if(process.env.BUDGET_HISTORY_SCREENSHOTS==='1'){
        const dir=path.resolve(__dirname,'../../docs/architecture/evidence/budget-phase-9');
        fs.mkdirSync(dir,{recursive:true});await details.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,'legacy-'+theme+'-'+width+'.png')});
      }
      await page.close();
    }
    const stale=await registered(url+'/approve',{...makeInput(state),confirmed:true,receipt_fingerprint:impact.receipt_fingerprint});
    await ok(env.api(url+'/draft',{fingerprint:state.fingerprint,coverage_confirmed:true,lines:state.lines,note:'Freshly reviewed original financial assumptions'},'PUT'));
    assert.equal((await env.api(url+'/approve',stale)).status,409);
    state=await ok(env.api(url));assert.equal(state.baseline_replacements.length,0);assert.equal(state.funding.posted,'67935.17');
    const refreshed=await ok(env.api(url+'/preview',makeInput(state)));
    const cmd=await registered(url+'/approve',{...makeInput(state),confirmed:true,receipt_fingerprint:refreshed.receipt_fingerprint});
    env.sql("CREATE FUNCTION fail_legacy_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic legacy interruption'; END $$; CREATE TRIGGER fail_legacy_receipt BEFORE UPDATE ON budget_command_receipts FOR EACH ROW WHEN (NEW.command_type LIKE '%/approve' AND NEW.result IS NOT NULL) EXECUTE FUNCTION fail_legacy_receipt();");
    assert.ok((await env.api(url+'/approve',cmd)).status>=400);
    assert.equal((await ok(env.api(url))).funding.posted,'67935.17');
    assert.equal((await ok(env.api(url))).baseline_replacements.length,0);
    env.sql('DROP TRIGGER fail_legacy_receipt ON budget_command_receipts;');
    const [first,second]=await Promise.all([ok(env.api(url+'/approve',cmd)),ok(env.api(url+'/approve',cmd))]);
    assert.deepEqual(first,second);
    const db=createClient(env.url,env.service,{auth:{persistSession:false}});
    await processMonth(db,{p_actor:actor,p_scope:scope},month,{allowFunding:true});
    state=await ok(env.api(url));
    assert.deepEqual([state.funding.posted,state.funding.allocated,state.funding.supported,state.funding.outstanding,state.funding.spendable],
      ['65474.12','65474.12','56060.17','9413.95','0.00']);
    assert.equal(state.baseline_replacements.length,1);assert.equal(state.legacy_sources[0].replaced,true);
    assert.equal(state.funding.entries.find(e=>e.id===id).amount,'40172.00');
    assert.deepEqual(state.funding.entries.filter(e=>['carryover_in','unused_return_in'].includes(e.operation_type)).map(e=>e.amount).sort(),['1961.05','25802.12']);
    assert.ok((await env.api(url+'/preview',makeInput(state))).status>=400);
    assert.equal(counts(),original);
    const link=state.funding.obligation_events.find(e=>e.legacy_replacement);
    assert.equal(link.legacy_replacement.entries[0].id,id);
    assert.equal(link.source_target,'28297.00');
    await submit('/budgets/funded/funding',{month,amount:'9000.00',source_label:'Legitimate independent funding'});
    const partial=(await ok(env.api(url))).funding;
    assert.deepEqual([partial.outstanding,partial.spendable],['413.95','0.00']);
    await submit('/budgets/funded/funding',{month,amount:'500.00',source_label:'Additional independent funding'});
    const settled=(await ok(env.api(url))).funding;
    assert.deepEqual([settled.outstanding,settled.spendable,settled.allocated],['0.00','86.05','65474.12']);
    state=await ok(env.api(url));
    await ok(env.api(url+'/draft',{fingerprint:state.fingerprint,coverage_confirmed:true,
      lines:state.lines.map(line=>({...line,amount:'28500.00'})),note:'Synthetic revision after baseline replacement'},'PUT'));
    const draft=await ok(env.api(url));
    const revisionInput={fingerprint:draft.fingerprint,independent_reviewed:true};
    const revisionImpact=await ok(env.api(url+'/preview',revisionInput));
    assert.equal(revisionImpact.can_publish,true,JSON.stringify(revisionImpact.blockers));
    assert.equal(revisionImpact.effect.independent,'203.00');
    await submit(url+'/approve',{...revisionInput,confirmed:true,receipt_fingerprint:revisionImpact.receipt_fingerprint});
    const revised=await ok(env.api(url));
    assert.equal(revised.baseline_replacements.length,1);
    assert.equal(revised.funding.spendable,'289.05');assert.equal(revised.funding.allocated,'65474.12');
    assert.equal(counts(),original);
  } finally {if(browser) await browser.close();await env.stop();}
});
