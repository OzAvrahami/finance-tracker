'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {start}=require('./helpers/refundEnvironment');
test('the owner can resolve a named close blocker in Settings and return to a fresh review',async()=>{
  const env=await start({postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true,browser:true});
  let browser;
  try {
    const month=env.sql("SELECT to_char(date_trunc('month',timezone('Asia/Jerusalem',now()))-interval '1 month','YYYY-MM');");
    env.sql("GRANT SELECT ON categories TO service_role; INSERT INTO budget_command_authority(scope_id,actor_id) VALUES('"+randomUUID()+"','"+env.session.user.id+"'); INSERT INTO categories(id,type,name) VALUES (7801,'expense','ועד בית לדוגמה');");
    const ok=async p=>{const v=await p;assert.equal(v.status,200,JSON.stringify(v.body));return v.body;};
    async function submit(route,body) {
      const i=await ok(env.api(route+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()}));
      return ok(env.api(route,{...body,request_key:i.request_key}));
    }
    await submit('/budgets/funded/funding',{month,amount:'100.00',source_label:'Synthetic manual funding'});
    await submit('/budgets/funded/categories',{month,category_id:7801,starting_amount:'90.00'});
    browser=await require(process.env.BUDGET_PLAYWRIGHT_MODULE).chromium.launch({channel:'chrome',headless:true});
    const dir=path.resolve(__dirname,'../../docs/architecture/evidence/budget-phase-8');
    if(process.env.BUDGET_CLOSE_SCREENSHOTS==='1') fs.mkdirSync(dir,{recursive:true});
    for(const [width,theme] of [[1366,'light'],[1366,'dark'],[390,'light'],[390,'dark']]) {
      const page=await browser.newPage({viewport:{width,height:900}});
      await page.addInitScript(({session,theme})=>{localStorage.setItem('sb-127-auth-token',JSON.stringify(session));localStorage.setItem('theme',theme);},{session:env.session,theme});
      await page.goto(env.frontend+'/budget?month='+month);
      const panel=page.locator('#budget-close-review');
      const action=panel.getByRole('button',{name:/הגדרת הטיפול ביתרה.*ועד בית/});
      await action.waitFor();assert.ok(!(await panel.innerText()).includes('POLICY_UNCONFIGURED'));
      assert.match(await panel.innerText(),/בקטגוריה אחת/);
      assert.equal(await panel.evaluate(el=>getComputedStyle(el).direction),'rtl');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2));
      if(process.env.BUDGET_CLOSE_SCREENSHOTS==='1') await panel.screenshot({path:path.join(dir,theme+'-'+width+'.png')});
      await action.focus();await page.keyboard.press('Enter');
      const select=page.locator('#unused-policy-7801');await select.waitFor();
      await page.waitForFunction(()=>document.activeElement?.id==='unused-policy-7801');
      await page.getByRole('button',{name:/חזרה לסקירת סגירת חודש/}).click();
      await action.waitFor();
      assert.equal(new URL(page.url()).searchParams.get('month'),month);
      if(width===390 && theme==='dark') {
        await action.click();await select.waitFor();
        await page.route('**/settings/categories/7801/unused-balance-policy',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));
        await select.selectOption('return_to_unallocated');
        await page.getByText(/שמירת מדיניות היתרה נכשלה/).waitFor();
        await page.unroute('**/settings/categories/7801/unused-balance-policy');
        await select.selectOption('return_to_unallocated');
        await panel.getByRole('button',{name:'אישור וסגירת החודש'}).waitFor();
        assert.equal(await action.count(),0);
        if(process.env.BUDGET_CLOSE_SCREENSHOTS==='1') await panel.screenshot({path:path.join(dir,'ready-mobile.png')});
        assert.match(await panel.innerText(),/ההעברות טרם בוצעו/);
        assert.equal(env.sql("SELECT count(*) FROM budget_operations WHERE operation_type='month_close';"),'0');
        await page.route('**/funded/month-close/preview?*',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));
        await page.reload();await page.getByText('לא ניתן לטעון את סקירת סגירת החודש.').waitFor();
        assert.equal(await page.getByRole('button',{name:'אישור וסגירת החודש'}).count(),0);
        await page.unroute('**/funded/month-close/preview?*');
        await page.getByRole('button',{name:'רענון הסקירה',exact:true}).click();
        await panel.getByRole('button',{name:'אישור וסגירת החודש'}).click();
        await panel.getByRole('heading',{name:'היסטוריית סגירת חודש'}).waitFor();
        if(process.env.BUDGET_CLOSE_SCREENSHOTS==='1') await panel.screenshot({path:path.join(dir,'completed-mobile.png')});
        assert.equal(env.sql("SELECT count(*) FROM budget_operations WHERE operation_type='month_close';"),'1');
      }
      await page.close();
    }
  } finally {if(browser) await browser.close();await env.stop();}
});
