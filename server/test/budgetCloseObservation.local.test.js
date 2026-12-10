'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createClient}=require('@supabase/supabase-js');
const {start}=require('./helpers/refundEnvironment');
const {processMonth}=require('../modules/budget/income/processing');

test('an unposted card income observation remains distinct from an excluded approved receipt at final close',async t=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,incomeFunding:true,browser:true});
  let browser;
  try {
    const actor=env.session.user.id,scope=randomUUID();
    env.sql("INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('"+scope+"','"+actor+"');");
    const db=createClient(env.url,env.service,{auth:{persistSession:false}});
    const month=env.sql("SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');");
    const route='/budgets/forecasts/'+month;
    const ok=async promise=>{const r=await promise;assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
    const close=()=>ok(env.api('/budgets/funded/month-close/preview?month='+month));
    const reconcile=()=>processMonth(db,{p_actor:actor,p_scope:scope},month,{allowFunding:true});
    let forecast=await ok(env.api(route));
    await ok(env.api(route+'/draft',{fingerprint:forecast.fingerprint,lines:[],note:'Owner reviewed zero expectations',coverage_confirmed:true},'PUT'));
    forecast=await ok(env.api(route));
    const input={fingerprint:forecast.fingerprint,independent_reviewed:true};
    const preview=await ok(env.api(route+'/preview',input));
    const body={...input,confirmed:true,receipt_fingerprint:preview.receipt_fingerprint};
    const intent=await ok(env.api(route+'/approve?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()}));
    await ok(env.api(route+'/approve',{...body,request_key:intent.request_key}));
    await reconcile();
    assert.equal((await close()).can_apply,true);
    const response=await fetch(env.apiUrl+'/v1/transactions',{method:'POST',headers:{Authorization:'Bearer synthetic-refund-external','Content-Type':'application/json'},
      body:JSON.stringify({type:'income',amount:50,date:month+'-12',description:'Synthetic unverified card credit',
        payment_source_id:6,external_id:'phase8-unverified-credit'})});
    const held=await response.json();
    const evidence=env.sql("SELECT jsonb_build_object('reason',reason_code,'movement',movement_type,'review',review_required,'posted',transaction_id IS NOT NULL) FROM transaction_source_observations WHERE movement_type='income';");
    const result=await reconcile();const p=await close(),v=await ok(env.api(route+'/receipts'));
    t.diagnostic(JSON.stringify({intake:held,observation:evidence,funding:p.final_income.snapshot.supported,approved_count:v.receipts.length,
      pending:v.pending.length,ready:result.final_review_ready,close:p.can_apply,blockers:p.blockers.map(b=>b.code)}));
    assert.equal(v.pending.length,1,JSON.stringify(held));
    assert.equal(v.receipts.length,0);assert.equal(result.final_review_ready,false);assert.equal(p.can_apply,false);
    assert.ok(p.blockers.some(b=>b.code==='PENDING_APPROVAL'));
    const excluded=await env.api(route+'/receipts/preview',{kind:'receipt',subject:v.pending[0].id,action:'exclude',fingerprint:v.fingerprint,
      reason:'Synthetic reviewed unposted credit',confirmed:true});
    assert.ok(excluded.status>=400,JSON.stringify(excluded));
    const subject=v.pending[0].id;
    const ledger=()=>env.sql("SELECT jsonb_build_array((SELECT count(*) FROM transactions),(SELECT count(*) FROM budget_funding_entries),(SELECT count(*) FROM budget_movements),(SELECT count(*) FROM savings_entries));");
    const before=ledger();
    async function registered(route,body) {
      const i=await ok(env.api(route+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()}));
      return {...body,request_key:i.request_key};
    }
    async function decide(action) {
      const review=await ok(env.api(route+'/receipts'));
      const body={kind:'observation',subject,action,fingerprint:review.fingerprint,reason:'Reviewed synthetic provider evidence',confirmed:true};
      const effect=await ok(env.api(route+'/receipts/preview',body));assert.equal(effect.effect,null);
      const cmd=await registered(route+'/receipts/review',{...body,impact_fingerprint:effect.impact_fingerprint});
      if(action==='revoke') {
        const audit=()=>env.sql("SELECT jsonb_build_array((SELECT count(*) FROM budget_income_reviews),(SELECT generation FROM budget_income_generations WHERE month_start='"+month+"-01'));");
        const history=audit();
        env.sql("CREATE FUNCTION synthetic_review_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic review rollback'; END $$; CREATE TRIGGER synthetic_review_failure BEFORE UPDATE ON budget_command_receipts FOR EACH ROW WHEN (NEW.command_type LIKE '%/receipts/review' AND NEW.result IS NOT NULL) EXECUTE FUNCTION synthetic_review_failure();");
        const failed=await env.api(route+'/receipts/review',cmd);
        assert.ok(failed.status>=400);assert.equal(ledger(),before);assert.equal(audit(),history);
        assert.equal((await close()).final_income.snapshot.pending[0].acknowledged,true);
        env.sql('DROP TRIGGER synthetic_review_failure ON budget_command_receipts;');
      }
      const a=await ok(env.api(route+'/receipts/review',cmd));assert.deepEqual(await ok(env.api(route+'/receipts/review',cmd)),a);
      assert.equal(ledger(),before);
      await reconcile();
    }
    assert.ok((await env.api(route+'/receipts/preview',{kind:'observation',subject,action:'acknowledge',fingerprint:v.fingerprint,reason:' '})).status>=400);
    const other=env.sql("SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now())),'YYYY-MM');");
    const otherRoute='/budgets/forecasts/'+other+'/receipts';
    const otherView=await ok(env.api(otherRoute));
    assert.ok(!otherView.pending.some(o=>o.id===subject));
    assert.ok((await env.api(otherRoute+'/preview',{kind:'observation',subject,action:'acknowledge',
      reason:'Wrong month',fingerprint:otherView.fingerprint})).status>=400);
    const signup=await fetch(env.url+'/auth/v1/signup',{method:'POST',headers:{apikey:env.anon,'Content-Type':'application/json'},
      body:JSON.stringify({email:'second-close-owner@example.test',password:'Synthetic-second-123!'})});
    const outsider=await signup.json();assert.ok(outsider.access_token);
    const unauthorized=await fetch(env.apiUrl+route+'/receipts/review?budget_intent=register',{method:'POST',headers:{
      Authorization:'Bearer '+outsider.access_token,'Content-Type':'application/json'},body:JSON.stringify({kind:'observation',subject,action:'acknowledge',
      reason:'Foreign review',registration_nonce:'reg1.'+randomUUID()})});
    assert.equal(unauthorized.status,403);
    browser=await require(process.env.BUDGET_PLAYWRIGHT_MODULE).chromium.launch({channel:'chrome',headless:true});
    env.sql('GRANT SELECT ON categories TO service_role;');
    const page=await browser.newPage({viewport:{width:390,height:850}});
    await page.addInitScript(session=>localStorage.setItem('sb-127-auth-token',JSON.stringify(session)),env.session);
    await page.goto(env.frontend+'/budget?month='+month);
    await page.getByRole('button',{name:/סקירת התצפית/}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('סיבה והראיה להחלטה').waitFor();
    assert.match(await dialog.innerText(),/50\.00 ₪/);
    assert.match(await dialog.innerText(),/זיכוי הממתין לבדיקת סיווג כהחזר/);
    await dialog.getByLabel('סיבה והראיה להחלטה').fill('בדיקת אסמכתה לתקציב החודש בלבד');
    await dialog.getByRole('button',{name:'סקירת השפעה'}).click();
    const confirm=dialog.getByRole('button',{name:'אישור ההחלטה'});
    await confirm.waitFor();
    if(process.env.BUDGET_CLOSE_SCREENSHOTS==='1') await page.screenshot({path:require('node:path').resolve(__dirname,'../../docs/architecture/evidence/budget-phase-8/observation-review.png')});
    await confirm.click();
    await dialog.getByText('אושר שאינה רלוונטית לתקציב החודש.').waitFor();
    assert.equal(ledger(),before);
    await page.close();await reconcile();
    let reviewed=await close();
    assert.equal(reviewed.can_apply,true);assert.equal(reviewed.final_income.snapshot.pending[0].acknowledged,true);
    const closeRoute='/budgets/funded/month-close/apply';
    const stale=await registered(closeRoute,{source_month:month,preview_fingerprint:reviewed.fingerprint});
    // Commit an observation change after JS authorizes the plan and before PostgreSQL receives its effects.
    const { commandClient } = require('../modules/budget/commands/registry');
    const { signature } = require('../modules/budget/commands/fingerprint');
    let crossed=false;
    const intercepted={supabaseUrl:db.supabaseUrl,rpc:async(name,args)=>{
      if(name==='commit_owned_budget_command' && !crossed){
        crossed=true;env.sql('UPDATE transaction_source_observations SET decision_revision=decision_revision+1 WHERE id='+subject+';');
      }
      return db.rpc(name,args);
    }};
    const raw=stale.request_key.slice(4);
    const client=commandClient(intercepted,{p_actor:actor,p_scope:scope,p_key:raw,p_hash:signature('POST','/api'+closeRoute,stale)},{allowIncomeFunding:true});
    try {
      const attempted=await client.rpc('apply_budget_month_disposition',{p_request_key:raw,p_source_month:month,p_preview_fingerprint:reviewed.fingerprint,p_cash_confirmations:[]});
      assert.ok(attempted.error);
    } catch(error) { assert.ok(['23514','40001','PT409'].includes(error.code),String(error)); }
    assert.ok(crossed);assert.equal((await env.api(closeRoute,stale)).status,409);
    await reconcile();reviewed=await close();
    assert.ok(reviewed.blockers.some(b=>b.code==='OBSERVATION_CHANGED'));
    await decide('acknowledge');await decide('revoke');assert.equal((await close()).can_apply,false);
    await decide('acknowledge');reviewed=await close();
    const confirmed=await registered(closeRoute,{source_month:month,preview_fingerprint:reviewed.fingerprint});
    const pendingView=await ok(env.api(route+'/receipts'));
    const revoke={kind:'observation',subject,action:'revoke',reason:'Synthetic revocation concurrent with close',
      confirmed:true,fingerprint:pendingView.fingerprint};
    const impact=await ok(env.api(route+'/receipts/preview',revoke));
    const revokeRoute=route+'/receipts/review';
    const delayed=await registered(revokeRoute,{...revoke,impact_fingerprint:impact.impact_fingerprint});
    let final;
    const closeFirst={supabaseUrl:db.supabaseUrl,rpc:async(name,args)=>{
      if(name==='commit_owned_budget_command' && !final) final=await ok(env.api(closeRoute,confirmed));
      return db.rpc(name,args);
    }};
    const revokeId=delayed.request_key.slice(4);
    const lateClient=commandClient(closeFirst,{p_actor:actor,p_scope:scope,p_key:revokeId,p_hash:signature('POST','/api'+revokeRoute,delayed)},{allowIncomeFunding:true});
    const reviewsBefore=env.sql('SELECT count(*) FROM budget_income_reviews;');
    const late=await lateClient.rpc('review_budget_income',{p_request_key:revokeId,p_month:month,input:delayed});
    assert.ok(final);assert.equal(late.error?.code,'PT409');
    assert.equal(env.sql('SELECT count(*) FROM budget_income_reviews;'),reviewsBefore);
    assert.equal(ledger(),before);
    assert.equal(env.sql('SELECT review_required AND transaction_id IS NULL FROM transaction_source_observations WHERE id='+subject+';'),'t');
    assert.equal(final.income_finalization.income.pending[0].acknowledged,true);
    assert.equal(final.income_finalization.income.decisions.at(-1).actor,actor);
    assert.ok(final.income_finalization.income.decisions.at(-1).recorded_at);
    env.sql("BEGIN; INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(7941,'"+month+"-12','income',50,101); UPDATE transaction_source_observations SET transaction_id=7941,review_required=false,decision_revision=decision_revision+1 WHERE id="+subject+"; COMMIT;");
    const later=await reconcile();
    assert.equal(later.status,'historical_review');assert.equal((await close()).close_lifecycle,'closed');
    assert.deepEqual((await close()).close_history[0].finalization,final.income_finalization);
    const historyRoute='/budgets/funded/month-close/historical/income';
    const inputCase={source_month:month,reason:'Review the late posting against its original November observation',choices:[
      {month,kind:'receipt',subject:'7941',action:'include'}]};
    const consequence=await ok(env.api(historyRoute+'/preview',inputCase));
    assert.equal(consequence.can_apply,true,JSON.stringify(consequence.blockers));
    assert.equal(consequence.months[0].effect.independent,'50.00');
    const submission={...inputCase,preview_fingerprint:consequence.fingerprint,confirmed:true};
    const registration=await ok(env.api(historyRoute+'?budget_intent=register',{...submission,registration_nonce:'reg1.'+randomUUID()}));
    const signed={...submission,request_key:registration.request_key};
    const applied=await ok(env.api(historyRoute,signed));
    assert.equal(applied.historical_income[month].effect.after,'50.00');
    assert.deepEqual(await ok(env.api(historyRoute,signed)),applied);
    assert.equal((await reconcile()).status,'reconciled');
    assert.equal((await processMonth(db,{p_actor:actor,p_scope:scope},month,{allowFunding:true,repair:true})).status,'reconciled');
    assert.equal(env.sql('SELECT sum(amount_delta)::text FROM budget_funding_entries;'),'50.00');
    assert.deepEqual((await close()).close_history[0].finalization,final.income_finalization);
    assert.equal((await close()).can_apply,false);
    assert.equal(env.sql("SELECT count(*) FROM budget_operations WHERE operation_type='month_close';"),'1');
  } catch (error) {
    try {
      const state=env.sql(`SELECT jsonb_build_object(
        'transactions',(SELECT count(*) FROM transactions),
        'funding_entries',(SELECT count(*) FROM budget_funding_entries),
        'closes',(SELECT count(*) FROM budget_operations WHERE operation_type='month_close'),
        'review_rows',(SELECT count(*) FROM budget_income_reviews),
        'review_intents',(SELECT count(*) FROM budget_command_receipts WHERE command_type LIKE '%/receipts/review'),
        'review_receipts',(SELECT count(*) FROM budget_command_receipts WHERE command_type LIKE '%/receipts/review' AND result IS NOT NULL))`);
      t.diagnostic(JSON.stringify({transport:error.cause?.code || null,disposable_state:JSON.parse(state)}));
    } catch (diagnosticError) { t.diagnostic('Disposable state unavailable: '+diagnosticError.message); }
    throw error;
  } finally {if(browser) await browser.close();await env.stop();}
});
