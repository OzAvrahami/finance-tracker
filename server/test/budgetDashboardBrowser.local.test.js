'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {createClient} = require('@supabase/supabase-js');
const {start} = require('./helpers/refundEnvironment');
const {processMonth} = require('../modules/budget/income/processing');

test('desktop and mobile show the reviewed monthly dashboard from the scoped API without writing on refresh',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',browser:true,retainSchemaPrivileges:true,incomeFunding:true});
  const month='2026-12', url='/budgets/forecasts/'+month;
  const principal={p_actor:env.session.user.id,p_scope:randomUUID()};
  const ok=async request=>{const r=await request;assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
  async function submit(route,body) {
    const i=await ok(env.api(route+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()}));
    return ok(env.api(route,{...body,request_key:i.request_key}));
  }
  let browser;
  try {
    // The ordinary Transactions category endpoint uses a service-role SELECT.
    // The isolated schema intentionally omits hosted default grants.
    env.sql('GRANT SELECT ON public.categories TO service_role;');
    assert.ok((await ok(env.api('/transactions/categories'))).some(category=>category.id===100));
    env.sql("INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('"+principal.p_scope+"','"+principal.p_actor+"');");
    let review=await ok(env.api(url));
    const lines=[{id:'salary',source:null,category:'101',label:'משכורת',amount:'13163.00',kind:'manual',dates:['2026-12-04']},
      {id:'second',source:null,category:'101',label:'הכנסה נוספת צפויה',amount:'15134.00',kind:'manual',dates:['2026-12-20']}];
    await ok(env.api(url+'/draft',{lines,note:'סקירת תקופת הבדיקה',coverage_confirmed:true,fingerprint:review.fingerprint},'PUT'));
    review=await ok(env.api(url));
    const input={fingerprint:review.fingerprint,independent_reviewed:true};
    const preview=await ok(env.api(url+'/preview',input));
    await submit(url+'/approve',{...input,confirmed:true,receipt_fingerprint:preview.receipt_fingerprint});
    const db=createClient(env.url,env.service,{auth:{persistSession:false}});
    await processMonth(db,principal,month,{allowFunding:true});
    await submit('/budgets/funded/categories',{month,category_id:100,starting_amount:'6000.00'});
    env.sql("INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(7541,'2026-12-04','income',14000,101),(7542,'2026-12-05','expense',1098.96,100);");
    async function decide(body) {
      const receiptView=await ok(env.api(url+'/receipts'));
      const choice={...body,reason:'בדיקת הדוגמה החודשית',confirmed:true,fingerprint:receiptView.fingerprint};
      const impact=await ok(env.api(url+'/receipts/preview',choice));
      return submit(url+'/receipts/review',{...choice,impact_fingerprint:impact.impact_fingerprint});
    }
    await decide({kind:'receipt',subject:'7541',action:'match',line_id:'salary'});
    await decide({kind:'line',subject:'salary',action:'complete'});
    await processMonth(db,principal,month,{allowFunding:true});
    const view=(await ok(env.api('/budgets/funded?dashboard=1&month='+month))).dashboard;
    assert.deepEqual([view.calculation.original,view.calculation.actual,view.calculation.remaining,view.funding.posted,view.funding.capacity],
      ['28297.00','14000.00','15134.00','29134.00','23134.00']);
    const history=()=>env.sql('SELECT jsonb_build_array((SELECT count(*) FROM budget_operations),(SELECT count(*) FROM budget_funding_entries),(SELECT count(*) FROM transactions));');
    const before=history();
    const dir=path.resolve(__dirname,'../../docs/architecture/evidence/budget-phase-7');
    if(process.env.BUDGET_DASHBOARD_SCREENSHOTS==='1') fs.mkdirSync(dir,{recursive:true});
    browser=await require(process.env.BUDGET_PLAYWRIGHT_MODULE).chromium.launch({channel:'chrome',headless:true});
    for(const width of [1366,390]) {
      for(const theme of ['light','dark']) {
        const page=await browser.newPage({viewport:{width,height:900}});
        await page.addInitScript(({session,theme})=>{localStorage.setItem('sb-127-auth-token',JSON.stringify(session));localStorage.setItem('theme',theme);},{session:env.session,theme});
        await page.goto(env.frontend+'/budget?month='+month);
        const panel=page.locator('.budget-owner-overview');
        await panel.getByText('כסף זמין להקצאה',{exact:true}).waitFor();
        assert.equal(await panel.evaluate(el=>getComputedStyle(el).direction),'rtl');
        assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
        assert.match(await panel.locator('dt').filter({hasText:'כסף זמין להקצאה'}).locator('..').innerText(),/23,134/);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2));
        if(process.env.BUDGET_DASHBOARD_SCREENSHOTS==='1') await page.screenshot({fullPage:true,path:path.join(dir,(width===390?'mobile':'desktop')+'-'+theme+'.png')});
        const details=panel.locator('summary').filter({hasText:'תחזית, תקבולים ומקורות הכנסה'});
        await details.focus();await page.keyboard.press('Enter');
        await panel.getByText('תחזית מאושרת מקורית',{exact:true}).waitFor();
        assert.match(await panel.locator('dt').filter({hasText:'תחזית מאושרת מקורית'}).locator('..').innerText(),/28,297/);
        await panel.locator('summary').filter({hasText:'משכורת'}).click();
        await panel.getByRole('button',{name:'בירור תקבול 7541'}).click();
        await page.getByRole('dialog').getByLabel('פעולה',{exact:true}).waitFor();
        await page.reload();await panel.waitFor();
        if (width===390 && theme==='dark') {
          await page.evaluate(actor => localStorage.setItem('finance:budget-command:v1:'+actor,
            JSON.stringify({key:'9ca368cd-1c8b-4355-9fa3-b48189d37705',digest:'unknown'})),principal.p_actor);
          await page.reload();
          await panel.getByText(/תוצאת פעולה בתקציב טרם אומתה/).waitFor();
          assert.match(await panel.locator('dt').filter({hasText:'כסף זמין להקצאה'}).locator('..').innerText(),/—/);
        }
        await page.close();
      }
    }
    assert.equal(history(),before);
    const source='2027-02';
    await submit('/budgets/funded/funding',{month:source,amount:'6100.00',source_label:'מימון לבדיקה'});
    await submit('/budgets/funded/categories',{month:source,category_id:100,starting_amount:'6100.00'});
    await submit('/budgets/copy',{fromMonth:source,toMonth:month});
    const copied=(await ok(env.api('/budgets/funded?dashboard=1&month='+month)));
    assert.deepEqual([copied.dashboard.planning.planned,copied.dashboard.planning.expected_result,
      copied.categories[0].spending_plan.allocation_difference],['6000.00','23134.00','100.00']);
    const uncertain='2027-03';
    await submit('/budgets/funded/funding',{month:uncertain,amount:'100.00',source_label:'מימון לבדיקה'});
    await submit('/budgets/funded/categories',{month:uncertain,category_id:100,starting_amount:'100.00',starting_kind:'copied'});
    const afterCopy=history();
    for (const [width,theme] of [[1366,'light'],[390,'dark']]) {
      const page=await browser.newPage({viewport:{width,height:900}});
      await page.addInitScript(({session,theme})=>{localStorage.setItem('sb-127-auth-token',JSON.stringify(session));localStorage.setItem('theme',theme);},{session:env.session,theme});
      await page.goto(env.frontend+'/budget?month='+month);
      await page.getByRole('button',{name:/פירוט התקציב/}).first().click();
      const composition=page.locator('.budget-composition:visible');
      await composition.getByText('תכנון ההוצאות לחודש',{exact:true}).waitFor();
      assert.match(await composition.locator('dt').filter({hasText:'תכנון ההוצאות לחודש'}).locator('..').innerText(),/6,000/);
      assert.match(await composition.locator('dt').filter({hasText:'הפרש בין ההקצאה לתכנון'}).locator('..').innerText(),/100/);
      if(process.env.BUDGET_DASHBOARD_SCREENSHOTS==='1') {
        await composition.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
        await composition.screenshot({path:path.join(dir,'copied-plan-'+(width===390?'mobile':'desktop')+'.png')});
      }
      await page.goto(env.frontend+'/budget?month='+uncertain);
      const reviewPlan=page.getByRole('button',{name:/לבדיקת התקציב של/});
      await reviewPlan.focus();await page.keyboard.press('Enter');
      await page.getByText(/מקור תכנון ההוצאות אינו מתועד במלואו/).filter({visible:true}).waitFor();
      assert.ok(await page.locator('.budget-composition:visible').evaluate(el=>el===document.activeElement));
      await page.close();
    }
    assert.equal(history(),afterCopy);
  } finally {try{await browser?.close();}finally{await env.stop();}}
});