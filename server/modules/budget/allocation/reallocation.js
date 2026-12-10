'use strict';

const { fromMinorUnits, toMinorUnits } = require('../../../utils/money');
const { actualCents } = require('../spending/actualSpending');
const { createHash } = require('node:crypto');

function reject(code,message) { throw Object.assign(new Error(message),{code}); }

function publicId(id) { return id == null || !Number.isSafeInteger(Number(id)) ? id : Number(id); }

const max = (a,b) => a>b ? a : b;

function bounded(cents) {
  if (cents <= -(10n**18n) || cents >= 10n**18n) reject('22003','Budget amount exceeds numeric(18,2)');
  return fromMinorUnits(cents);
}

function preview(args,facts) {
  const amount=toMinorUnits(args.p_amount);
  if (amount<=0n || amount>=10n**18n) reject('22023','Reallocation amount must be a positive two-decimal value');
  const source=args.p_source_kind, destination=args.p_destination_kind;
  const sourceId=args.p_source_category_id, destId=args.p_destination_category_id;
  if (![source,destination].every(k=>['category','unallocated'].includes(k)) ||
    (source==='category')!==(sourceId!=null) || (destination==='category')!==(destId!=null) || String(sourceId)===String(destId)) {
    reject('22023','Invalid reallocation endpoints');
  }
  const row=id=>facts.categories.find(c=>c.id===String(id));
  const src=row(sourceId), dst=row(destId);
  const active=c=>c && c.lifecycle==='active' && c.type==='expense' && c.active;
  const free=toMinorUnits(facts.unallocated);
  let reason=null, raw=0n, destRaw=0n, capacity=0n, destAfter=0n;
  if (source==='unallocated') capacity=free;
  else if (!active(src)) reason='SOURCE_BUDGET_NOT_ACTIVE';
  else {
    raw=actualCents(src.expenses, { month: args.p_month, category: src.name || sourceId });
    capacity=max(toMinorUnits(src.funded)-max(raw,0n),0n);
  }
  if (destination==='category') {
    if (!active(dst)) reason ||= 'DESTINATION_BUDGET_NOT_ACTIVE';
    else { destRaw=actualCents(dst.expenses); destAfter=toMinorUnits(dst.funded)+amount; }
  }
  const month=args.p_month;
  const lifecycle=month===facts.current ? 'current' : facts.closed ? 'closed'
    : month===facts.previous ? 'immediately_completed_unclosed' : month<facts.current ? 'historical_forbidden' : 'future_forbidden';
  if (lifecycle==='closed') reason='BUDGET_MONTH_ALREADY_CLOSED';
  else if (lifecycle==='immediately_completed_unclosed') reason='COMPLETED_MONTH_REALLOCATION_FORBIDDEN';
  else if (lifecycle!=='current') reason='BUDGET_ACTION_MONTH_FORBIDDEN';
  else if (amount>capacity) reason ||= 'REALLOCATION_SOURCE_INSUFFICIENT';
  const material=['reallocation',month,lifecycle,source,sourceId,destination,destId,bounded(amount),
    src?.budget,src?.funded,bounded(raw),bounded(max(raw,0n)),bounded(capacity),dst?.budget,dst?.funded,bounded(destRaw),facts.unallocated,reason].join('|');
  const gap = toMinorUnits(facts.outstanding ?? '0');
  const released = destination === 'unallocated' ? amount : 0n;
  const settled = released < gap ? released : gap;
  return {month,lifecycle,source_kind:source,source_category_id:publicId(sourceId),source_budget_id:publicId(src?.budget??null),
    source_funded:src?.funded??'0.00',source_raw_actual:bounded(raw),source_effective_actual:bounded(max(raw,0n)),source_capacity:bounded(capacity),
    destination_kind:destination,destination_category_id:publicId(destId),destination_budget_id:publicId(dst?.budget??null),
    destination_before:dst?.funded??'0.00',destination_after:bounded(destAfter),destination_raw_actual:bounded(destRaw),
    unallocated_before:facts.unallocated,unallocated_after:bounded(free+released-settled-(source==='unallocated'?amount:0n)),
    ...(settled>0n && {obligation_settlement:bounded(settled)}),
    requested_amount:bounded(amount),fingerprint:createHash('md5').update(material+(gap>0n?'|funding:'+fromMinorUnits(gap):'')).digest('hex'),can_apply:reason===null,reason};
}

async function capture(db,args) {
  const {data,error}=await db.rpc('budget_reallocation_facts',{p_month:args.p_month,p_source:args.p_source_category_id,p_destination:args.p_destination_category_id});
  if(error) throw error;
  return data;
}

async function readPreview(db,args) { return preview(args,await capture(db,args)); }

async function prepareReallocation(db,identity,args) {
  const receipt=await db.rpc('owned_budget_receipt',{p_actor:identity.p_actor,p_scope:identity.p_scope,p_key:identity.p_key});
  if (receipt.error) throw receipt.error;
  if (receipt.data?.state==='committed') {
    if (receipt.data.digest!==identity.p_hash) reject('23505','Request key conflict');
    return {cached:receipt.data.result};
  }
  const historical=receipt.data?.state==='historical';
  if (historical && (receipt.data.operation_type!=='budget_reallocation' || receipt.data.fingerprint!==args.p_preview_fingerprint)) reject('23505','Request key conflict');
  const facts=await capture(db,args);
  if(historical) return {args:{...args,expected:facts}};
  const plan=preview(args,facts);
  if(plan.fingerprint!==args.p_preview_fingerprint) reject('40001','BUDGET_REALLOCATION_PREVIEW_STALE: refresh the preview before applying');
  if(!plan.can_apply) reject('23514',plan.reason+': reallocation cannot be applied');
  const category=plan.destination_kind==='category';
  const deficit=funded=>category?bounded(max(toMinorUnits(plan.destination_raw_actual)-toMinorUnits(funded),0n)):null;
  return {args:{...args,expected:facts,effect:{...plan,deficit_before:deficit(plan.destination_before),deficit_after:deficit(plan.destination_after)}}};
}

module.exports = { prepareReallocation, readPreview };
