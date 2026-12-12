// Run explicitly with BUDGET_PLAYWRIGHT_MODULE pointing to an installed playwright-core.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('./helpers/refundEnvironment');

test('funding management confirms an exact correction in RTL and retains signed history on mobile', async () => {
  const { chromium } = require(process.env.BUDGET_PLAYWRIGHT_MODULE);
  const env = await start({ postgresImage: 'postgres:17-alpine', browser: true, retainSchemaPrivileges: true });
  let browser;
  try {
    const month = env.sql("SELECT to_char(timezone('Asia/Jerusalem',now()),'YYYY-MM');");
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES(gen_random_uuid(),'${env.session.user.id}');`);
    const funding = { month, amount:'35000.00', source_label:'מקור מימון לדוגמה' };
    const add = '/budgets/funded/funding';
    const registration = await env.api(add+'?budget_intent=register',{...funding,registration_nonce:'reg1.'+require('node:crypto').randomUUID()});
    assert.equal(registration.status,200);
    assert.equal((await env.api(add,{...funding,request_key:registration.body.request_key})).status,200);
    env.sql("INSERT INTO categories(id,name,type) VALUES(8701,'קטגוריה לדוגמה','expense');");
    const setup = { month, category_id:8701, starting_amount:'28000.00', starting_kind:'manual' };
    const category = '/budgets/funded/categories';
    const registered = await env.api(category+'?budget_intent=register',{...setup,registration_nonce:'reg1.'+require('node:crypto').randomUUID()});
    assert.equal(registered.status,200,JSON.stringify(registered.body));
    const established = await env.api(category,{...setup,request_key:registered.body.request_key});
    assert.equal(established.status,200,JSON.stringify(established.body));
    browser = await chromium.launch({ channel:'chrome',headless:true });
    const page = await browser.newPage({ viewport:{width:1366,height:920} });
    await page.addInitScript(session => {
      localStorage.setItem('sb-127-auth-token',JSON.stringify(session));
      if (!localStorage.getItem('theme')) localStorage.setItem('theme','light');
    },env.session);
    const screenshot = async (name) => {
      if (!process.env.BUDGET_SCREENSHOT_DIR) return;
      const target=path.resolve(process.env.BUDGET_SCREENSHOT_DIR);
      assert.ok(target.startsWith(path.resolve(__dirname,'../..')+path.sep));
      fs.mkdirSync(target,{recursive:true});
      await page.screenshot({path:path.join(target,name+'.png')});
    };
    await page.goto(env.frontend+'/budget?month='+month);
    const open = () => page.getByRole('button',{name:'ניהול מסגרת התקציב',exact:true}).click();
    await open();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button',{name:'קביעת מסגרת תקציב כוללת'}).click();
    await dialog.getByLabel('מסגרת כוללת מבוקשת').fill('30000');
    await dialog.getByLabel('סיבה להתאמה').fill('התאמת מסגרת לדוגמה');
    await dialog.getByRole('button',{name:'הצגת סקירה'}).click();
    await dialog.getByRole('heading',{name:'סקירה לפני אישור'}).waitFor();
    assert.equal(await dialog.locator('[dir=rtl]').first().evaluate(el=>getComputedStyle(el).direction),'rtl');
    await screenshot('funding-preview-desktop');
    let confirmedKey;
    await page.route('**/api/budgets/funded/funding/adjust', async route => {
      confirmedKey = route.request().postDataJSON().request_key;
      const posted = await route.fetch();
      assert.equal(posted.status(),200,await posted.text());
      await route.abort('failed');
    });
    await dialog.getByRole('button',{name:'אישור וביצוע ההתאמה'}).click();
    await dialog.getByRole('alert').waitFor();
    assert.ok(confirmedKey.startsWith('bi1.'));
    assert.equal(env.sql("SELECT count(*)||'/'||sum(amount_delta)::text FROM budget_funding_entries WHERE source_kind='total_correction';"),'1/-5000.00');
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>localStorage.setItem('theme','dark'));
    await page.reload();
    await page.getByRole('button',{name:'בדיקת מצב הפעולה'}).click();
    await page.getByText(/הפעולה נרשמה בתקציב/).waitFor();
    await open();
    await dialog.getByText('תיקון המסגרת הכוללת',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
    await screenshot('funding-history-mobile');
    await dialog.getByRole('button',{name:'הפחתת כסף זמין'}).click();
    await dialog.getByLabel('סכום להפחתה').fill('2001.25');
    await dialog.getByLabel('סיבה להתאמה').fill('בדיקת הגנת הקצאה');
    await dialog.getByRole('button',{name:'הצגת סקירה'}).click();
    await dialog.getByText(/יש לשחרר תחילה/).waitFor();
    assert.equal(await dialog.getByRole('button',{name:'אישור וביצוע ההתאמה'}).isDisabled(),true);
    const correctionRow=dialog.locator('li').filter({has:page.getByText('תיקון המסגרת הכוללת',{exact:true})});
    await correctionRow.getByRole('button',{name:/סקירת ביטול/}).click();
    await dialog.getByLabel('סיבה להתאמה').fill('ביטול מפורש של תיקון המסגרת');
    await dialog.getByRole('button',{name:'הצגת סקירה'}).click();
    await dialog.getByRole('button',{name:'אישור וביצוע ההתאמה'}).click();
    await dialog.getByText('ביטול פעולה',{exact:true}).waitFor();
    assert.equal(env.sql(`SELECT available::text FROM budget_month_funding_state WHERE month='${month}';`),'35000.00');
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button',{name:'ניהול מסגרת התקציב',exact:true}).evaluate(el=>el===document.activeElement),true);
  } finally {
    try { await browser?.close(); } finally { await env.stop(); }
  }
});
