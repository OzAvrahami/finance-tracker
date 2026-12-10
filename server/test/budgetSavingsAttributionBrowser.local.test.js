'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createClient}=require('@supabase/supabase-js');
const {start}=require('./helpers/refundEnvironment');
const {seed}=require('./helpers/budgetSavingsAttributionHousehold');

test('Hebrew owner confirms a reviewed attribution and can reopen its immutable history',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',browser:true,incomeFunding:true,retainSchemaPrivileges:true});
  let browser;
  try {
    env.sql("INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('"+randomUUID()+"','"+env.session.user.id+"');");
    // The signed-in dashboard reads the same synthetic financial tables as the owner rehearsal.
    env.sql('GRANT SELECT ON categories,payment_sources,loan_payments,transactions,transaction_items TO service_role;');
    const month=env.sql("SELECT to_char(timezone('Asia/Jerusalem',now())-interval '1 month','YYYY-MM');");
    const db=createClient(env.url,env.service,{auth:{persistSession:false}});
    const {route}=await seed(env,db,month);
    browser=await require(process.env.BUDGET_PLAYWRIGHT_MODULE).chromium.launch({channel:'chrome',headless:true});
    const page=await browser.newPage({viewport:{width:390,height:900},colorScheme:'dark'});
    const address=env.frontend+'/budget?month='+month;
    await page.goto(address);await page.locator('input[type=email]').fill('refund@example.test');
    await page.locator('input[type=password]').fill('Synthetic-refund-123!');
    await page.locator('button[type=submit]').click();await page.locator('input[type=email]').waitFor({state:'hidden'});
    await page.goto(address);
    const open=()=>page.getByRole('button',{name:'תיקון חודש סגור',exact:true}).first().click();
    await open();
    const panel=page.getByRole('region',{name:'תיקון שיוך תקציבי של הפקדה לחיסכון'});
    await panel.getByText('עד להסדרת החסימה', {exact:false}).waitFor();
    await panel.getByLabel('מקור איזון').selectOption('7802');
    await panel.getByLabel('סיבה לתיקון השיוך').fill('בדיקת תיקון השיוך באסמכתאות משק הבית');
    await panel.getByRole('button',{name:'סקירת השפעת השיוך'}).click();
    const confirm=panel.getByRole('button',{name:'אישור תיקון השיוך'});
    await confirm.waitFor();assert.equal(await confirm.isEnabled(),false);
    await panel.getByRole('checkbox').check();
    const submitted=page.waitForResponse(r=>r.url().endsWith('/api'+route) && r.request().method()==='POST');
    await confirm.click();
    const response=await submitted;assert.equal(response.status(),200);
    const receipt=await response.json();assert.equal(receipt.attribution.category_after,'70.00');
    await page.goto(address);await open();
    await panel.getByText('תיקון #'+receipt.operation,{exact:false}).waitFor();
    assert.equal(env.sql("SELECT count(*) FROM budget_savings_attribution_links;"),'1');
  } finally {if(browser)await browser.close();await env.stop();}
});
