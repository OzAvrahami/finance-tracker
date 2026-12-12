'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {start}=require('./helpers/refundEnvironment');
const {dispositionPreview}=require('../modules/budget/close/preview');

test('a reversed historical return and a later named Savings policy have distinct financial destinations',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,incomeFunding:true,browser:true});
  let browser;
  const ok=async promise=>{const r=await promise;assert.ok([200,201].includes(r.status),JSON.stringify(r.body));return r.body;};
  async function submit(route,body) {
    const i=await ok(env.api(route+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()}));
    return ok(env.api(route,{...body,request_key:i.request_key}));
  }
  try {
    const month=env.sql("SELECT to_char(timezone('Asia/Jerusalem',now())-interval '1 month','YYYY-MM');");
    env.sql("INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('"+randomUUID()+"','"+env.session.user.id+"'); INSERT INTO categories(id,name,type) VALUES(7971,'תחבורה','expense');");
    const account=await ok(env.api('/savings',{request_key:randomUUID(),account:{name:'Synthetic later destination',opened_on:'2020-01-01',tracking_start_date:'2020-01-01'},opening_amount:'0.00',legacy_overlap_amount:'0.00'}));
    const category=7971, policy='/settings/categories/'+category+'/unused-balance-policy',close='/budgets/funded/month-close';
    await submit('/budgets/funded/funding',{month,amount:'100.00',source_label:'Independent support'});
    await submit('/budgets/funded/categories',{month,category_id:category,starting_amount:'100.00'});
    await ok(env.api(policy,{policy:'return_to_unallocated'},'PUT'));
    let p=await ok(env.api(close+'/preview?month='+month));
    const applied=await submit(close+'/apply',{source_month:month,preview_fingerprint:p.fingerprint});
    assert.equal(applied.destination.funding.unallocated,'100.00');
    const beforeReversal=await ok(env.api(close+'/historical?month='+month));
    assert.equal(beforeReversal.reversal_impact.supported,true);
    assert.equal(beforeReversal.reversal_impact.items[0].corrected_unused,'100.00');
    assert.equal(beforeReversal.can_apply,false);
    await submit(close+'/batches/'+applied.batch_id+'/reverse',{reason:'Synthetic full reversal'});
    await ok(env.api(policy,{policy:'savings_account',savings_account_id:String(account.account.id)},'PUT'));
    env.sql("INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES('"+month+"-14','expense',30,"+category+");");
    const original=env.sql("SELECT policy FROM budget_operation_items WHERE operation_id="+applied.batch_id+" AND item_kind='unused_disposition' AND action_kind='apply';");
    assert.equal(original,'return_to_unallocated');
    const facts=JSON.parse(env.sql("SELECT budget_close_facts('"+month+"');"));
    const plan=dispositionPreview(facts);
    const row=plan.categories.find(row=>String(row.category_id)===String(category));
    assert.equal(plan.close_lifecycle,'fully_reversed');assert.equal(plan.can_apply,false);
    assert.equal(row.policy,'savings_account');assert.equal(row.cash_confirmation_required,true);
    assert.equal(row.eligible_unused,'70.00');
    const originalPlan=dispositionPreview({...facts,categories:facts.categories.map(row=>String(row.id)===String(category)?{...row,policy:original,account:null}:row)});
    assert.equal(originalPlan.return_to_unallocated_total,'70.00');
    assert.equal(originalPlan.can_apply,false);
    assert.equal(env.sql("SELECT count(*) FROM savings_entries WHERE source_kind='budget_surplus';"),'0');
    p=await ok(env.api(close+'/preview?month='+month));assert.equal(p.can_apply,false);
    const historical=close+'/historical';
    let h=await ok(env.api(historical+'?month='+month));
    assert.equal(h.can_apply,true,JSON.stringify(h.blockers));
    assert.equal(h.plan.return_to_unallocated_total,'70.00');
    const stale={source_month:month,preview_fingerprint:h.fingerprint,reason:'Before destination changed',confirmed:true};
    const staleReg=await ok(env.api(historical+'?budget_intent=register',{...stale,registration_nonce:'reg1.'+randomUUID()}));
    await submit('/budgets/funded/funding',{month:h.destination,amount:'5.00',source_label:'Explicit destination funding'});
    assert.equal((await env.api(historical,{...stale,request_key:staleReg.request_key})).status,409);
    h=await ok(env.api(historical+'?month='+month));
    assert.equal(h.plan.return_to_unallocated_total,'70.00');
    browser=await require(process.env.BUDGET_PLAYWRIGHT_MODULE).chromium.launch({channel:'chrome',headless:true});
    for(const [width,theme] of [[1366,'light'],[390,'dark']]) {
      const page=await browser.newPage({viewport:{width,height:900},colorScheme:theme});
      await page.addInitScript(({session,theme})=>{localStorage.setItem('sb-127-auth-token',JSON.stringify(session));localStorage.setItem('theme',theme);},{session:env.session,theme});
      await page.goto(env.frontend+'/budget?month='+month);
      const open=page.getByRole('button',{name:'תיקון חודש סגור',exact:true});
      await open.focus();await page.keyboard.press('Enter');
      const dialog=page.getByRole('dialog');
      await dialog.getByText(/סגירה מקורית/).waitFor();
      assert.match(await dialog.innerText(),/מימון הפנוי/);
      assert.ok(await dialog.getByRole('button',{name:'אישור וסגירה חוזרת'}).isDisabled());
      assert.equal(await dialog.locator('[dir="rtl"]').first().evaluate(el=>getComputedStyle(el).direction),'rtl');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2));
      if(process.env.BUDGET_HISTORY_SCREENSHOTS==='1') await page.screenshot({path:require('node:path').resolve(__dirname,'../../docs/architecture/evidence/budget-phase-9/reclose-'+theme+'-'+width+'.png')});
      await page.keyboard.press('Escape');await page.close();
    }
    const command={source_month:month,preview_fingerprint:h.fingerprint,reason:'Late historical expense',confirmed:true};
    const intent=await ok(env.api(historical+'?budget_intent=register',{...command,registration_nonce:'reg1.'+randomUUID()}));
    const body={...command,request_key:intent.request_key};
    env.sql("CREATE FUNCTION abort_historical_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic historical rollback'; END $$; CREATE TRIGGER abort_historical_receipt BEFORE UPDATE ON budget_command_receipts FOR EACH ROW WHEN (NEW.command_type LIKE '%/month-close/historical' AND NEW.result IS NOT NULL) EXECUTE FUNCTION abort_historical_receipt();");
    assert.ok((await env.api(historical,body)).status>=400);
    assert.equal(env.sql("SELECT count(*) FROM budget_operations WHERE operation_type='month_close';"),'1');
    env.sql('DROP TRIGGER abort_historical_receipt ON budget_command_receipts;');
    const [done,replay]=await Promise.all([ok(env.api(historical,body)),ok(env.api(historical,body))]);
    assert.deepEqual(done,replay);
    assert.equal(done.destination.funding.unallocated,'75.00');
    assert.equal(env.sql("SELECT sum(f.amount_delta)::text FROM budget_funding_entries f JOIN budget_operations o ON o.id=f.operation_id WHERE o.parent_operation_id="+done.batch_id+" AND o.operation_type='unused_return_in';"),'70.00');
    assert.equal(done.historical_correction.original,String(applied.batch_id));
    assert.deepEqual(await ok(env.api(historical,body)),done);
    assert.equal(env.sql("SELECT count(*) FROM savings_entries WHERE source_kind='budget_surplus';"),'0');
    assert.equal(env.sql("SELECT count(*) FROM transactions;"),'1');
    p=await ok(env.api(close+'/preview?month='+month));
    assert.equal(p.close_lifecycle,'reclosed'); assert.equal(p.can_apply,false);
    // Represent a later completed close using persisted, synthetic historical evidence.
    // Its destination follows the same month links as the original November correction.
    env.sql(`WITH nxt AS (INSERT INTO budget_months(month_start) VALUES(('${h.destination}-01'::date+interval '1 month')::date) RETURNING id),
      root AS (INSERT INTO budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
        SELECT id,gen_random_uuid(),'historical-later-close','month_close',month_start,'Synthetic downstream close' FROM budget_months
        WHERE month_start='${h.destination}-01' RETURNING id,budget_month_id)
      INSERT INTO budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,destination_budget_month_id)
      SELECT root.id,'month_close','apply',root.budget_month_id,nxt.id FROM root,nxt;`);
    const downstream=await ok(env.api(historical+'?month='+month));
    assert.equal(downstream.months.length,3);assert.ok(downstream.blockers.some(b=>b.code==='downstream'));
    const reverse=close+'/batches/'+done.batch_id+'/reverse';
    const reversal={reason:'Check protected downstream close'};
    const registered=await ok(env.api(reverse+'?budget_intent=register',{...reversal,registration_nonce:'reg1.'+randomUUID()}));
    const blocked=await env.api(reverse,{...reversal,request_key:registered.request_key});
    assert.equal(blocked.status,409);assert.match(blocked.body.error,/חודש היעד נסגר/);
    assert.equal((await ok(env.api(close+'/preview?month='+month))).close_lifecycle,'reclosed');
    // A later classification change uses the original financial month and cannot rewrite the replacement close.
    const entry=env.sql("INSERT INTO transactions(transaction_date,movement_type,total_amount,description) VALUES('"+month+"-18','income',10,'Synthetic refund review') RETURNING id;").split(/\s+/)[0];
    const snapshot=()=>env.sql("SELECT result::text FROM budget_command_receipts WHERE operation_id="+done.batch_id+" AND result IS NOT NULL;");
    const settled=snapshot();
    env.sql("UPDATE transactions SET movement_type='expense',bank_movement='refund',total_amount=-10,category_id="+category+" WHERE id="+entry+";");
    const refundReview=await ok(env.api(historical+'?month='+month));
    assert.equal(refundReview.plan.categories.find(c=>String(c.category_id)===String(category)).source_raw_actual,'20.00');
    assert.ok(refundReview.blockers.some(b=>b.code==='downstream'));
    assert.equal(refundReview.can_apply,false);
    assert.equal(snapshot(),settled);
    assert.equal(env.sql("SELECT sum(f.amount_delta)::text FROM budget_funding_entries f JOIN budget_operations o ON o.id=f.operation_id WHERE o.parent_operation_id="+done.batch_id+" AND o.operation_type='unused_return_in';"),'70.00');
  } finally {if(browser) await browser.close();await env.stop();}
});
