'use strict';

const { actualCents } = require('../spending/actualSpending');
const { fromMinorUnits: money, toMinorUnits: cents } = require('../../../utils/money');
const { createHash } = require('node:crypto');

function fail(code,message) { throw Object.assign(new Error(message),{code}); }

function id(value) { return value == null || !Number.isSafeInteger(Number(value)) ? value ?? null : Number(value); }

const max = (a,b) => a>b ? a : b;

function sourceRows(facts, destination) {
  return facts.categories.filter(row => row.id !== destination && row.budget && row.lifecycle === 'active' && row.active && row.type === 'expense').map(row => {
    const raw = actualCents(row.expenses), effective = max(0n,raw);
    return { category_id:id(row.id), budget_id:id(row.budget), category_name:row.name, final_funded:row.funded,
      raw_actual:money(raw), effective_actual:money(effective), capacity:money(max(cents(row.funded)-effective,0n)) };
  });
}

function selectSources(args, facts, sources, mode) {
  const selected=[], seen=new Set();
  let material='', reason=null, total=0n;
  if (!Array.isArray(args.p_legs) || (mode==='deficit' && !args.p_legs.length)) fail('22023','Invalid funding legs');
  for (const leg of args.p_legs) {
    const kind=leg?.source_kind;
    if (!['savings','category','unallocated'].includes(kind) || typeof leg.amount!=='string' || !/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(leg.amount)) fail('22023','Invalid funding leg');
    const amount=cents(leg.amount);
    if (amount<=0n || amount>=10n**18n) fail('22023','Invalid leg amount');
    const key=kind+':'+(leg.category_id??'');
    if (seen.has(key)) fail('22023','Duplicate funding source');
    seen.add(key);
    let row;
    if (kind==='category') {
      row=sources.find(r=>String(r.category_id)===String(leg.category_id));
      if (!row) reason ||= mode==='deficit' ? 'SOURCE_BUDGET_NOT_ACTIVE' : 'UNBUDGETED_RESOLUTION_SOURCE_INSUFFICIENT';
      else {
        const source=facts.categories.find(c=>c.id===String(row.category_id));
        actualCents(source.expenses,{month:args.p_month,category:source.name});
      }
    }
    const capacity=row?.capacity ?? (kind==='savings' ? facts.savings : kind==='unallocated' ? facts.unallocated : '0');
    if (amount>cents(capacity)) reason ||= kind==='savings' ? 'SAVINGS_INSUFFICIENT' :
      mode==='deficit' ? 'DEFICIT_SOURCE_INSUFFICIENT' : 'UNBUDGETED_RESOLUTION_SOURCE_INSUFFICIENT';
    total+=amount;
    if (total>=10n**18n) fail('22003','Resolution exceeds NUMERIC(18,2)');
    selected.push({source_kind:kind,category_id:row?.category_id??null,source_budget_id:row?.budget_id??null,
      amount:money(amount),source_final_funded:row?.final_funded??null,source_raw_actual:row?.raw_actual??null,
      source_effective_actual:row?.effective_actual??null,source_capacity:money(cents(capacity))});
    material+='|'+[key,money(amount),capacity,row?.budget_id,row?.final_funded,row?.raw_actual,row?.effective_actual].join('|');
  }
  return {selected,total,material,reason};
}

function resolutionPreview(mode,args,facts) {
  const deficit=mode==='deficit', month=args.p_month, category=String(args.p_destination_category_id??args.p_category_id);
  const lifecycle=month===facts.current?'current':facts.closed?'closed':month===facts.previous?'immediately_completed_unclosed':month<facts.current?'historical_forbidden':'future_forbidden';
  const dest=facts.categories.find(c=>c.id===category);
  const active=dest?.budget && dest.lifecycle==='active' && dest.active && dest.type==='expense';
  const funded=cents(dest?.funded??'0'), actual=(!deficit||active) ? actualCents(dest?.expenses??[]) : 0n;
  const need=max(actual-funded,0n), pending=!dest?.budget && facts.pending_override;
  const resolution=!dest?.budget || dest.lifecycle==='active' ? 'created':'reactivated';
  const sources=sourceRows(facts,category);
  const legs=selectSources(args,facts,sources,mode);
  const amount=deficit ? legs.total : cents(args.p_requested_amount);
  if (amount<0n || amount>=10n**18n) fail('22023','Invalid requested allocation');
  let reason=null;
  if (deficit) {
    if (!dest?.budget) reason='NO_BUDGET_DESTINATION';
    else if (!active) reason='DESTINATION_BUDGET_NOT_ACTIVE';
    else if (need===0n) reason='NO_ACTIVE_DEFICIT';
    reason ||= legs.reason;
  } else {
    if (dest?.type!=='expense') reason='INVALID_BUDGET_CATEGORY';
    else if (!dest.active) reason='CATEGORY_NOT_ACTIVE';
    if (dest?.lifecycle==='active' || actual<=0n) reason ||= 'NO_UNBUDGETED_EXPENSE';
    if (pending) reason ||= 'UNBUDGETED_RESOLUTION_PENDING_OVERRIDE';
    if (!amount && (resolution==='created' || funded<actual)) reason ||= 'UNBUDGETED_RESOLUTION_REQUIRES_FUNDING';
  }
  if (lifecycle==='closed') reason='BUDGET_MONTH_ALREADY_CLOSED';
  else if (!['current','immediately_completed_unclosed'].includes(lifecycle)) reason='BUDGET_ACTION_MONTH_FORBIDDEN';
  if (deficit && amount>need) reason ||= 'DEFICIT_RESOLUTION_EXCEEDS_DEFICIT';
  if (!deficit) {
    reason ||= legs.reason;
    if (amount!==legs.total) reason ||= 'UNBUDGETED_RESOLUTION_LEG_TOTAL_MISMATCH';
  }
  const sum=funded+amount;
  if (sum>=10n**18n) fail('22003','Resolution exceeds NUMERIC(18,2)');
  const budgetLife=dest?.lifecycle??'no_budget';
  const material=[mode,month,lifecycle,category,...(deficit ?
    [dest?.budget,dest?.funded,money(actual),money(need),facts.unallocated,facts.savings]:
    [dest?.type,dest?.active,resolution,dest?.budget,budgetLife,money(actual),money(funded),money(amount),facts.unallocated,facts.savings,pending]),
    legs.material,reason].join('|');
  return { month,lifecycle,unallocated_capacity:facts.unallocated,savings_balance:facts.savings,
    eligible_source_categories:sources.filter(s=>cents(s.capacity)>0n),selected_legs:legs.selected,
    resulting_funded:money(sum),remaining_deficit:money(max(actual-sum,0n)),
    fingerprint:createHash('md5').update(material).digest('hex'),can_apply:reason===null,reason,
    ...(deficit ? {destination_category_id:id(category),destination_budget_id:id(dest?.budget),current_funded:money(funded),actual:money(actual),deficit:money(active?need:0n),requested_resolution:money(amount)} :
      {category_id:id(category),category:dest?{id:id(dest.id),name:dest.name,icon:dest.icon,type:dest.type,is_active:dest.active}:null,
      resolution_mode:resolution,budget_id:id(dest?.budget),budget_lifecycle:budgetLife,raw_actual:money(actual),existing_funded:money(funded),
      amount_needed_to_cover_actual:money(need),requested_allocation:money(amount),pending_override:pending}) };
}

async function capture(db,args) {
  const {data,error}=await db.rpc('budget_resolution_facts',{p_month:args.p_month,p_category:args.p_destination_category_id??args.p_category_id});
  if(error) throw error;
  return data;
}

async function readResolution(db,mode,args) { return resolutionPreview(mode,args,await capture(db,args)); }

async function prepareResolution(db,identity,mode,args) {
  const {data:receipt,error}=await db.rpc('owned_budget_receipt',{p_actor:identity.p_actor,p_scope:identity.p_scope,p_key:identity.p_key});
  if(error) throw error;
  if(receipt?.state==='committed') {
    if(receipt.digest!==identity.p_hash) fail('23505','Request key conflict');
    return {cached:receipt.result};
  }
  if(receipt?.state==='historical') {
    if(receipt.operation_type!==mode+'_resolution'||receipt.fingerprint!==args.p_preview_fingerprint) fail('23505','Request key conflict');
    return {args:{...args,historical:true}};
  }
  const facts=await capture(db,args);
  const plan=resolutionPreview(mode,args,facts);
  if(plan.fingerprint!==args.p_preview_fingerprint) fail('40001',mode.toUpperCase()+'_RESOLUTION_PREVIEW_STALE: refresh the preview');
  if(!plan.can_apply) fail('23514',plan.reason+': resolution cannot be applied');
  const reserve=plan.selected_legs.filter(l=>l.source_kind==='savings').reduce((n,l)=>n+cents(l.amount),0n);
  const date=mode==='deficit' ? args.p_month+'-01' : plan.lifecycle==='current' ? facts.today : facts.end_date;
  return {args:{...args,expected:facts,plan,reserve:money(reserve),effective_date:date}};
}

module.exports = { prepareResolution, readResolution };
