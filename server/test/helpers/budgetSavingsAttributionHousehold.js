'use strict';

// A single historical expense was assigned to B and later identified as spending by A.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { capture } = require('../../modules/budget/savings/transfer');
const close='/budgets/funded/month-close';

async function seed(env,db,month) {
  async function api(route,body,method) {
    const r=await env.api(route,body,method);
    assert.ok([200,201].includes(r.status),route+' '+JSON.stringify(r.body));
    return r.body;
  }
  async function command(route,body) {
    const i=await api(route+'?budget_intent=register',{...body,registration_nonce:'reg1.'+randomUUID()});
    return api(route,{...body,request_key:i.request_key});
  }
  env.sql("INSERT INTO categories(id,type,name) VALUES(7801,'expense','מחיה א׳'),(7802,'expense','תחבורה ב׳');");
  const account=await api('/savings',{request_key:randomUUID(),account:{name:'חיסכון משפחתי',opened_on:'2020-01-01',tracking_start_date:'2020-01-01'},opening_amount:'0.00',legacy_overlap_amount:'0.00'});
  await command('/budgets/funded/funding',{month,amount:'170.00',source_label:'מקור משפחתי מאומת'});
  await command('/budgets/funded/categories',{month,category_id:7801,starting_amount:'120.00'});
  await command('/budgets/funded/categories',{month,category_id:7802,starting_amount:'50.00'});
  await api('/settings/categories/7801/unused-balance-policy',{policy:'savings_account',savings_account_id:String(account.account.id)},'PUT');
  env.sql(`INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id,description) VALUES
    (9701,'${month}-10','expense',20,7801,'הוצאת מחיה'),
    (9702,'${month}-11','expense',30,7802,'הוצאה ששויכה לתחבורה'),
    (9703,'${month}-12','expense',20,7802,'הוצאת תחבורה');`);
  const p=await api(close+'/preview?month='+month);
  const cash={category_id:'7801',amount:'100.00',account_id:String(account.account.id),payment_source_id:'14',
    cash_date:env.sql("SELECT timezone('Asia/Jerusalem',now())::date;")};
  const transfer=await capture(db,{source_month:month,...cash});
  const applied=await command(close+'/apply',{source_month:month,preview_fingerprint:p.fingerprint,
    cash_confirmations:[{...cash,preview_fingerprint:transfer.preview.fingerprint}]});
  env.sql("UPDATE transactions SET category_id=7801 WHERE id=9702;");
  const historical=await api(close+'/historical?month='+month);
  const leg=historical.original_legs.find(l=>l.kind==='savings_transfer');
  const input={month,leg:leg.item,balancing_source:'7802',reason:'בדיקת שיוך ההוצאה למסגרת המחיה במקום לתחבורה'};
  const route=close+'/historical/savings-attribution';
  const preview=await api(route+'/preview',input);
  assert.deepEqual([preview.deposited,preview.category_after,preview.source_after,preview.can_apply],['100.00','70.00','30.00',true],JSON.stringify(preview.blockers));
  return {input,route,leg,preview,batch:applied.batch_id};
}
module.exports={seed};
