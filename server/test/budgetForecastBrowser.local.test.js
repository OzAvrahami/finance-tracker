'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {start}=require('./helpers/refundEnvironment');
const {periods,currentMonth}=require('../modules/budget/forecast/calculation');

test('owner inspects three months, saves and reopens a one-time forecast, and reviews the gated funding impact in RTL',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',browser:true,retainSchemaPrivileges:true});
  let browser;
  try {
    const actor=env.session.user.id;
    const month=currentMonth(),months=periods(month);
    const scope=env.sql('SELECT gen_random_uuid();');
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${scope}','${actor}');
      INSERT INTO categories(id,name,type) VALUES(7990,'משכורת לדוגמה','income');
      INSERT INTO budget_income_revisions(scope_id,sequence,kind,subject,actor_id,value,reason)
        VALUES('${scope}',1,'category','7990','${actor}','{"included":true}','אישור הקטגוריה');`);
    for(let i=0;i<3;i++) env.sql(`INSERT INTO budget_income_revisions(scope_id,sequence,kind,subject,actor_id,value,reason)
      VALUES('${scope}',${i+2},'coverage','${months[i]}','${actor}','{"status":"attested"}','כל החשבונות נבדקו');
      INSERT INTO transactions(transaction_date,movement_type,total_amount,category_id) VALUES('${months[i]}-01','income',${[27000,29000,28000][i]},7990);`);
    const {chromium}=require(process.env.BUDGET_PLAYWRIGHT_MODULE);
    browser=await chromium.launch({channel:'chrome',headless:true});
    const page=await browser.newPage({viewport:{width:1366,height:920}});
    await page.addInitScript(s=>{localStorage.setItem('sb-127-auth-token',JSON.stringify(s));if(!localStorage.getItem('theme'))localStorage.setItem('theme','light');},env.session);
    const capture=async name=>{
      if(!process.env.BUDGET_SCREENSHOT_DIR)return;
      const location=path.resolve(process.env.BUDGET_SCREENSHOT_DIR);
      assert.ok(location.startsWith(path.resolve(__dirname,'../..')+path.sep));
      fs.mkdirSync(location,{recursive:true});
      await page.screenshot({path:path.join(location,name+'.png')});
    };
    await page.goto(env.frontend+'/budget?month='+month);
    const open=page.getByRole('button',{name:'תחזית הכנסות',exact:true});
    await open.click();
    const dialog=page.getByRole('dialog');
    await dialog.getByText('פרטי חישוב התחזית',{exact:true}).click();
    await dialog.getByText(/הצעה אוטומטית לחודש.*28000.00/).waitFor();
    await capture('forecast-calculation-desktop');
    await dialog.getByText('פרטי חישוב התחזית',{exact:true}).click();
    await dialog.getByRole('button',{name:/הוספת הכנסה צפויה/}).click();
    await dialog.getByLabel('שם ההכנסה').last().fill('מענק חד־פעמי');
    await dialog.getByLabel('סכום צפוי בשקלים').last().fill('297.00');
    await dialog.getByRole('button',{name:'שמירת טיוטה'}).click();
    await dialog.getByText('הטיוטה נשמרה.').waitFor();
    await page.keyboard.press('Escape');
    assert.ok(await open.evaluate(el=>el===document.activeElement));
    await page.evaluate(()=>localStorage.setItem('theme','dark'));
    await page.setViewportSize({width:390,height:844});await page.reload();
    await open.click();
    await dialog.getByText(/סכום התחזית בסקירה האחרונה 28297.00/).waitFor();
    await dialog.getByRole('button',{name:/אישור התחזית · סקירת השפעה/}).click();
    const confirm=dialog.getByRole('button',{name:'אישור מפורש ופרסום המימון'});
    await confirm.scrollIntoViewIfNeeded();
    assert.equal(await confirm.isDisabled(),true);
    assert.equal(await dialog.locator('[dir=rtl]').evaluate(el=>getComputedStyle(el).direction),'rtl');
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
    await capture('forecast-impact-mobile');
    assert.equal(env.sql('SELECT count(*) FROM budget_funding_entries;'),'0');
  } finally {try{await browser?.close();}finally{await env.stop();}}
});
