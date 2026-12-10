'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {start}=require('./helpers/refundEnvironment');

test('owner reviews an unexpected exact receipt in the RTL Budget on desktop and mobile',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',browser:true,retainSchemaPrivileges:true});
  let browser;
  try {
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('${randomUUID()}','${env.session.user.id}');
      INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(7591,'2026-12-03','income',10.005,101);`);
    browser=await require(process.env.BUDGET_PLAYWRIGHT_MODULE).chromium.launch({channel:'chrome',headless:true});
    const page=await browser.newPage({viewport:{width:1366,height:920}});
    await page.addInitScript(s=>{localStorage.setItem('sb-127-auth-token',JSON.stringify(s));},env.session);
    const dir=path.resolve(__dirname,'../../docs/architecture/evidence/budget-phase-6');
    if(process.env.BUDGET_INCOME_SCREENSHOTS==='1') fs.mkdirSync(dir,{recursive:true});
    for(const [name,width,theme] of [['desktop',1366,'light'],['mobile',390,'dark']]) {
      await page.setViewportSize({width,height:840});
      await page.goto(env.frontend+'/budget?month=2026-12');
      await page.evaluate(value=>localStorage.setItem('theme',value),theme);await page.reload();
      await page.getByRole('button',{name:'התאמת הכנסות',exact:true}).click();
      const d=page.getByRole('dialog');
      await d.getByText('אפשר לסקור את התקבולים. יצירת מימון מחייבת אישור תחזית.').waitFor();
      const edit=d.getByRole('button',{name:'סקירת תקבול 7591'});
      await edit.focus();await page.keyboard.press('Enter');
      await d.getByLabel('פעולה',{exact:true}).selectOption('include');
      await d.getByLabel('סיבה והראיה להחלטה').fill('תקבול מאושר לסקירה בחודש הנבחר');
      await d.getByRole('button',{name:'סקירת השפעה'}).click();
      await d.getByText(/לפני 0.00 ₪ · אחרי 10.00 ₪/).waitFor();
      assert.equal(await d.locator('[dir=rtl]').evaluate(el=>getComputedStyle(el).direction),'rtl');
      assert.ok(await d.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
      await d.getByRole('button',{name:'אישור ההחלטה'}).scrollIntoViewIfNeeded();
      if(process.env.BUDGET_INCOME_SCREENSHOTS==='1') await page.screenshot({path:path.join(dir,name+'.png')});
      if(name==='mobile') {
        await d.getByRole('button',{name:'אישור ההחלטה'}).click();
        await d.getByText(/ההחלטה נרשמה/).waitFor();
        await page.reload();
        await page.getByRole('button',{name:'התאמת הכנסות',exact:true}).click();
        await d.getByText(/נכלל במימון החודש/).waitFor();
      }
    }
    assert.equal(env.sql('SELECT count(*) FROM budget_funding_entries;'),'0');
    assert.equal(env.sql('SELECT total_amount::text FROM transactions WHERE id=7591;'),'10.005');
  } finally {try{await browser?.close();}finally{await env.stop();}}
});
