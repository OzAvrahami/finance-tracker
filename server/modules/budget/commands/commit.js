'use strict';

const { actualCents } = require('../spending/actualSpending');
const { existingCommandSettlements, commandMovements: fundingCommandMovements } = require('../funding/settlements');
const { toMinorUnits: toMinor } = require('../../../utils/money');

async function commitPrepared(db, identity, name, args) {
  if (!['apply_savings_surplus','reverse_savings_surplus','create_savings_account','correct_savings_event'].includes(name)) {
    const {data:actuals,error} = await db.rpc('budget_current_carry_actual_facts',{});
    if (error) throw error;
    let exact = true;
    try {
      for (const group of actuals) actualCents(group.amounts,'existing_exact_guard');
    } catch (error) {
      if (error.code !== '22003') throw error;
      exact = false;
    }
    args = {...args,carry_validation:{actuals,exact}};
  }
  const persist = input => db.rpc('commit_owned_budget_command', { ...identity, p_name: name, p_args: input });
  // Both request-for-facts codes occur before any financial write. A transport failure
  // or unknown outcome always returns through the original receipt recovery path.
  for (;;) {
    const result=await persist(args);
    if (result.error?.code==='PBF01' && !Object.hasOwn(args,'funding_expected')) {
      const {data:pending,error}=await db.rpc('budget_pending_funding_facts',{});
      if(error) throw error;
      args={...args,funding_expected:pending,funding_settlements:existingCommandSettlements(pending,name,args)};
      continue;
    }
    if (result.error?.code!=='PBI01' || Object.hasOwn(args,'income_versions')) return result;
    const {data:rows,error}=await db.rpc('budget_income_write_versions',{});
    if(error) throw error;
    const pending=rows.filter(r=>r.generation!==r.processed || r.status!=='reconciled');
    const movements=fundingCommandMovements([],name,args);
    for(const row of pending) {
      const [funding,allocation]=movements.get(row.month) || [0n,0n];
      if(allocation>0n || funding<0n || (['apply_budget_month_disposition','apply_budget_carryover'].includes(name) && args.expected?.source===row.month) ||
         (name==='adjust_budget_funding' && args.p_month===row.month && toMinor(args.effect?.independent)<0n)) {
        throw Object.assign(new Error('נדרשת התאמת הכנסות לפני שימוש במסגרת של חודש '+row.month),{code:'23514',status:409});
      }
    }
    args={...args,income_versions:rows};
  }
}

module.exports = { commitPrepared };
