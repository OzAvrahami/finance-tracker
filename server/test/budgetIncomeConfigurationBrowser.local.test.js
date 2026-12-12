'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { start } = require('./helpers/refundEnvironment');

test('income settings and receipt exclusion work in the local application on desktop and mobile',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',browser:true});
  let browser;
  const previousOwners = process.env.FLOWLINK_OWNER_USER_IDS;
  try {
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES(gen_random_uuid(),'${env.session.user.id}');
      INSERT INTO categories(id,name,type) VALUES(7991,'משכורת לדוגמה','income');
      INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id,payment_source_id,description)
        VALUES(7991,current_date,'income',40000,7991,14,'תשלום שכר חריג');`);
    // The Transactions view also requests the independently authorized reconciliation summary.
    delete process.env.FLOWLINK_OWNER_USER_IDS;
    const summaryRoute = '/reconciliation/summary?ids=7991';
    assert.deepEqual(await env.api(summaryRoute), {
      status: 503, body: { error: 'owner_configuration_invalid' },
    });
    process.env.FLOWLINK_OWNER_USER_IDS = JSON.stringify([env.session.user.id]);
    const summary = await env.api(summaryRoute);
    assert.equal(summary.status, 200, JSON.stringify(summary.body));
    assert.ok(summary.body.transactions);
    const {chromium}=require(process.env.BUDGET_PLAYWRIGHT_MODULE);
    browser=await chromium.launch({channel:'chrome',headless:true});
    const page=await browser.newPage({viewport:{width:1320,height:900}});
    await page.addInitScript(session=>{
      localStorage.setItem('sb-127-auth-token',JSON.stringify(session));
      if (!localStorage.getItem('theme')) localStorage.setItem('theme','light');
    },env.session);
    async function capture(name) {
      if(!process.env.BUDGET_SCREENSHOT_DIR) return;
      const dir=path.resolve(process.env.BUDGET_SCREENSHOT_DIR);
      assert.ok(dir.startsWith(path.resolve(__dirname,'../..')+path.sep));
      fs.mkdirSync(dir,{recursive:true});
      await page.screenshot({path:path.join(dir,name+'.png')});
    }
    await page.goto(env.frontend+'/settings');
    await page.getByRole('button',{name:'הגדרות תחזית · משכורת לדוגמה'}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('כלול בחישוב תחזית ההכנסות').check();
    await dialog.getByLabel('סיבה לשינוי').fill('אישור קטגוריית שכר');
    await dialog.getByRole('button',{name:'אישור ושמירה'}).click();
    await dialog.getByText('הקטגוריה כלולה בתחזית.').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'מקורות הכנסה וכיסוי היסטורי'}).click();
    await dialog.getByLabel('שם מקור ההכנסה').fill('שכר ממעסיק א׳');
    await dialog.getByRole('combobox',{name:/קטגוריית הכנסה/}).selectOption('7991');
    await dialog.getByLabel('ראיה מאומתת לזיהוי המקור').fill('אסמכתת המעסיק בתלוש הסינתטי');
    await dialog.getByLabel('סיבה לשינוי').fill('סקירת מקור השכר');
    await dialog.getByRole('button',{name:'אישור ושמירה'}).click();
    await dialog.getByText('ההגדרה נשמרה.').waitFor();
    await dialog.getByLabel('שם מקור ההכנסה').waitFor();
    await capture('income-source-desktop');
    await dialog.getByRole('button',{name:'כיסוי היסטורי'}).click();
    await dialog.getByLabel('חודש לדיווח').fill('2024-03');
    await dialog.getByText('הכיסוי לא ידוע',{exact:true}).first().waitFor();
    await dialog.getByLabel('מקורות וחשבונות שנבדקו והבסיס לאישור').fill('בדקתי את כל המקורות והחשבונות במרץ');
    await dialog.getByLabel(/בדקתי את כל החשבונות ומקורות ההכנסה/).check();
    await dialog.getByRole('button',{name:'אישור ושמירה'}).click();
    await dialog.getByText('הכיסוי מלא ולא נרשמה הכנסה בחודש.').waitFor();
    await capture('attested-month-desktop');
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>localStorage.setItem('theme','dark'));
    await page.goto(env.frontend+'/transactions');
    const launcher=page.getByRole('button',{name:'הגדרות תחזית לתנועה 7991'});
    await launcher.click();
    await dialog.getByLabel('סיבה לשינוי').fill('תשלום חריג, נשאר הכנסה מדווחת');
    await dialog.getByRole('button',{name:'אישור החרגה'}).click();
    await dialog.getByText(/מוחרגת מתחזית ההכנסות ·/).waitFor();
    assert.equal(await dialog.locator('[dir=rtl]').evaluate(el=>getComputedStyle(el).direction),'rtl');
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
    await capture('excluded-income-mobile');
    await page.keyboard.press('Escape');
    assert.equal(await launcher.evaluate(el=>el===document.activeElement),true);
    await page.reload();
    await launcher.getByText('מוחרגת מהתחזית').waitFor();
    assert.equal(env.sql('SELECT total_amount::text FROM transactions WHERE id=7991;'),'40000');
    assert.equal(env.sql('SELECT count(*) FROM budget_funding_entries;'),'0');
  } finally {
    if (previousOwners === undefined) delete process.env.FLOWLINK_OWNER_USER_IDS;
    else process.env.FLOWLINK_OWNER_USER_IDS = previousOwners;
    try { await browser?.close(); } finally { await env.stop(); }
  }
});
