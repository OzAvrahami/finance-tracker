// Run explicitly with BUDGET_PLAYWRIGHT_MODULE pointing to an installed playwright-core.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('./helpers/refundEnvironment');

test('a lost funding response survives browser restart and resolves from the original authorized receipt', async () => {
  const { chromium } = require(process.env.BUDGET_PLAYWRIGHT_MODULE);
  const cache = path.join(__dirname, '../node_modules/.cache/budget-phase2');
  fs.mkdirSync(cache, { recursive: true });
  const profile = fs.mkdtempSync(path.join(cache, 'synthetic-browser-'));
  const env = await start({ postgresImage: 'postgres:17-alpine', browser: true, retainSchemaPrivileges: true });
  let context;
  const open = () => chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true });
  try {
    env.sql(`INSERT INTO budget_command_authority(scope_id,actor_id) VALUES(gen_random_uuid(),'${env.session.user.id}');`);
    context = await open();
    const first = await context.newPage();
    await first.addInitScript(session => localStorage.setItem('sb-127-auth-token',JSON.stringify(session)),env.session);
    await first.goto(env.frontend + '/budget');
    const label = 'הוספת כסף זמין';
    await first.getByRole('button', { name: label, exact: true }).click();
    await first.locator('#budget-funding-source').fill('Synthetic lost response');
    await first.locator('#budget-funding-amount').fill('10');
    let requestKey,registrationNonce;
    first.on('request', req => { if (req.url().includes('budget_intent=register')) registrationNonce=req.postDataJSON()?.registration_nonce; });
    await first.route('**/api/budgets/funded/funding', async route => {
      requestKey = route.request().postDataJSON().request_key;
      const posted = await route.fetch();
      assert.equal(posted.status(),200,await posted.text());
      await route.abort('failed');
    });
    await first.getByRole('button',{name:label,exact:true}).last().click();
    await first.getByRole('button',{name:'בדיקת מצב הפעולה'}).waitFor();
    await first.waitForFunction(() => !!document.querySelector('[id="budget-funding-source"]') && !document.querySelector('#budget-funding-source').disabled);
    assert.ok(requestKey);
    const evidence = () => env.sql("SELECT count(*)||'/'||sum(amount_delta)::text FROM budget_funding_entries WHERE source_label='Synthetic lost response';");
    assert.equal(evidence(),'1/10.00');
    await context.close();
    context = await open();
    const reopened = await context.newPage();
    await reopened.goto(env.frontend + '/budget');
    const check = reopened.getByRole('button',{name:'בדיקת מצב הפעולה'});
    await check.waitFor();
    const receipt = reopened.waitForResponse(r => r.url().endsWith('/intents/' + registrationNonce) && r.request().method()==='GET');
    await check.click();
    assert.equal((await (await receipt).json()).state,'committed');
    await reopened.getByText(/הפעולה נרשמה בתקציב/).waitFor();
    assert.equal(evidence(),'1/10.00');
  } finally {
    try { await context?.close(); } finally { await env.stop(); }
  }
});
