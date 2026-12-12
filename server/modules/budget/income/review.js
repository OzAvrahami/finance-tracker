'use strict';

const { fingerprint } = require('./configuration');
const { invalid } = require('../forecast/calculation');
const { review: forecastReview } = require('../forecast/review');
const { project, sumExact } = require('./reconciliation');
const { fundingState } = require('../funding/state');
const { incomeEffect } = require('../funding/adjustment');

async function rpc(db,name,args) {
  const {data,error} = await db.rpc(name,args);
  if (error) throw error;
  return data;
}

function approvalDecisions(approval) {
  if (!approval || approval.reconciliation) return [];
  const byId = new Map((approval.actual_receipts || []).map(r=>[r.id,r]));
  const decisions = [];
  for (const d of approval.receipt_decisions || []) {
    const r = byId.get(d.id);
    if (!r) continue;
    const evidence = fingerprint([r.id,r.created,r.date,r.amount,r.category,r.association,r.classification]);
    decisions.push({kind:'receipt',subject:d.id,action:d.disposition==='excluded'?'exclude':'match',line_id:d.line_id,evidence});
    if (d.disposition==='matched_complete') decisions.push({kind:'line',subject:d.line_id,action:'complete'});
  }
  return decisions;
}

function correctionDigest(work,inputs,projection) {
  const sort=value=>Array.isArray(value)?value.map(sort):value && typeof value==='object'?
    Object.fromEntries(Object.keys(value).sort().map(k=>[k,sort(value[k])])):value;
  return fingerprint(sort([work.approval_revision,inputs.lines,inputs.actual,inputs.decisions,projection.sources,projection.advances,inputs.pending]));
}

function currentResult(row) {
  const last=row.work.last;
  return last?.historical_identity ? last.historical_identity===correctionDigest(row.work,row.inputs,row.projection) : last?.facts_digest===row.identity;
}

async function review(db,principal,month) {
  const args={...principal,p_month:month};
  const read=()=>rpc(db,'budget_income_work_facts',args);
  const before=await read();
  if (!before) invalid('אין הרשאה לסקירת ההכנסות.',403);
  const state=await forecastReview(db,principal,month);
  const work=await read();
  if (before.generation!==work.generation || before.approval_revision!==work.approval_revision) invalid('נתוני ההכנסה השתנו. יש לרענן את הסקירה.',409);
  // A completed move between open months stays settled if a peer closes later.
  // Keep an actual historical correction blocked across subsequent clean generations.
  const changedPeers=new Set(work.changes
    .filter(c=>c.relation_name==='transactions' && [c.coordinates?.before?.movement,c.coordinates?.after?.movement].includes('income'))
    .flatMap(c=>c.affected_months.map(day=>day.slice(0,7))));
  const heldPeers=work.last?.status==='historical_review' ? work.last.affected_closed_months : [];
  work.related_closed_months=[...new Set([...work.related_closed_months.filter(m=>changedPeers.has(m)),...(heldPeers || [])])].sort();
  const approval=work.approval;
  const inputs={month,sourcesConfig:state.view.calculation.sources,lines:approval?.lines || state.view.lines,actual:state.view.actual,funding:state.facts.funding,
    decisions:[...approvalDecisions(approval),...work.decisions.flatMap(d=>d.kind==='historical_batch'?d.choices:[d])],pending:work.pending.filter(p=>p.movement==='income'),
    asOf:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())};
  const projection=project(inputs);
  const corrections=new Map((work.last?.corrections || []).map(c=>[c.generation,c]));
  for(const change of work.changes) {
    const old=change.coordinates?.before, next=change.coordinates?.after;
    if(change.relation_name!=='transactions' || !old ||
        fingerprint(old)===fingerprint(next || null)) continue;
    corrections.set(String(change.generation),{generation:String(change.generation),before:old,after:next || null,months:change.affected_months});
  }
  const identity=fingerprint([work.approval_revision,inputs.lines,inputs.actual,inputs.decisions,projection.sources,projection.advances,inputs.pending]);
  const token=fingerprint([month,identity,work.generation,state.facts.funding]);
  return {forecastState:state,work,inputs,projection,corrections:[...corrections.values()],identity,token,closed:state.facts.funding.closed};
}

function publicReview(s) {
  let status = s.work.last?.status || 'awaiting_approval';
  if (s.work.approval || s.closed) {
    if (s.work.failure) status = 'failed';
    else if (s.work.generation!==s.work.processed) status = 'pending';
  }
  return {...s.projection,corrections:s.corrections,fingerprint:s.token,generation:s.work.generation,processed:s.work.processed,
    approval_revision:s.work.approval_revision,original_approved:s.work.original_total,
    forecast_difference:s.work.original_total ? sumExact([s.projection.exact,'-'+s.work.original_total]) : null,
    posted:s.inputs.funding.posted,spendable:fundingState(s.inputs.funding).spendable,
    outstanding:fundingState(s.inputs.funding).outstanding,status,closed:s.closed,last_result:s.work.last,
    approved:Boolean(s.work.approval), lines:s.inputs.lines.map(({id,label})=>({id,label})),
    manual:s.inputs.funding.entries.filter(e=>e.operation_type==='manual_funding' && !e.reversed_by_entry_id)};
}

function decision(s,input) {
  if(s.closed) invalid('החודש סגור. נדרשת סקירת תיקון היסטורית.',409);
  return reviewedDecision(s,input);
}

function reviewedDecision(s,input) {
  if(input.fingerprint!==s.token) invalid('הסקירה השתנתה. יש לרענן ולאשר שוב.',409);
  if(typeof input.reason!=='string' || !input.reason.trim() || input.reason.length>1000) invalid('יש לתעד סיבה להחלטה.');
  const {kind,subject,action}=input;
  const common={kind,subject,action,reason:input.reason.trim()};
  const receipt=s.projection.receipts.find(r=>r.id===(kind==='advance'?input.receipt_id:subject));
  const line=s.projection.sources.find(l=>l.id===(kind==='line'?subject:input.line_id));
  if (kind==='observation') {
    const o=s.projection.pending.find(row=>row.id===subject);
    if (!s.work.approval || !o?.evidence || !o.revision || o.date.slice(0,7)!==s.inputs.month ||
        !['acknowledge','revoke'].includes(action) || (action==='revoke')!==o.acknowledged) {
      invalid('נדרשת תצפית ממתינה וסקירה עדכנית לחודש הנבחר.',409);
    }
    return {...common,month:s.inputs.month,evidence:o.evidence,revision:o.revision,source:o.source};
  }
  if(kind==='receipt' && receipt?.classification==='income' && ['include','exclude','match'].includes(action)) {
    if(action==='match') {
      if(!line) invalid('יש לבחור שורת תחזית קיימת.');
      const sourceId=s.inputs.lines.find(l=>l.id===line.id)?.source;
      const source=s.inputs.sourcesConfig.find(c=>c.id===sourceId);
      if(source && (source.category!==receipt.category || (source.start && receipt.date<source.start) || (source.end && receipt.date>source.end))) {
        invalid('התקבול מחוץ לקטגוריה או לתקופה שהוגדרה למקור.');
      }
    }
    return {...common,evidence:receipt.evidence,line_id:action==='match'?line.id:null};
  }
  if(kind==='line' && line && ['complete','no_more','more','reset'].includes(action)) {
    if(action==='more') {
      if(typeof input.remaining!=='string' || !/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(input.remaining)) invalid('יש להזין יתרת צפי תקינה.');
      return {...common,expected_total:sumExact([line.actual,input.remaining])};
    }
    return common;
  }
  if(kind==='advance') {
    const entry=s.inputs.funding.entries.find(e=>e.id===subject && e.operation_type==='manual_funding' && !e.reversed_by_entry_id);
    if(!entry) invalid('יש לבחור הוספה ידנית תקפה.');
    if(action==='independent') {
      if(!s.projection.advances.some(a=>a.entry===subject) || typeof input.independent_source!=='string' ||
         !input.independent_source.trim() || input.independent_source.length>240) invalid('יש לזהות מימון עצמאי מאומת למקדמה קיימת.');
      const advance=s.projection.advances.find(a=>a.entry===subject);
      const portion=input.amount;
      if(typeof portion!=='string' || !/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(portion) || /^0(?:\.0+)?$/.test(portion) ||
          sumExact([advance.unsupported,'-'+portion]).startsWith('-')) invalid('יש לבחור סכום חיובי עד לגובה המקדמה שאינה מכוסה.');
      return {...common,independent_source:input.independent_source.trim(),independent_amount:portion,
        remaining_link:sumExact([advance.amount,'-'+portion]),line_id:advance.line_id,receipt_id:advance.receipt};

    }
    if(action==='link' && (line || ['included','matched'].includes(receipt?.state))) {
      if(s.projection.advances.some(a=>a.entry===subject)) invalid('שינוי מקור למקדמה קיימת מחייב תחילה להסדיר את השיוך הקיים.');
      const linkedLine=line || s.projection.sources.find(l=>l.id===receipt?.line_id);
      if(line && receipt && receipt.line_id!==line.id) invalid('התקבול אינו משויך למקור שנבחר.');
      if(typeof input.amount!=='string' || !/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(input.amount) || /^0(?:\.0+)?$/.test(input.amount)) invalid('יש להזין סכום קיזוז חיובי.');
      const reserved=s.projection.advances.filter(a=>linkedLine ? a.coverage_line===linkedLine.id : a.receipt===receipt.id).map(a=>'-'+a.amount);
      if(sumExact([entry.amount,'-'+input.amount]).startsWith('-') ||
         sumExact([linkedLine?.effective || receipt.amount,'-'+input.amount,...reserved]).startsWith('-')) invalid('הקיזוז חורג מסכום התקבול או המקדמה.');
      return {...common,amount:input.amount,line_id:linkedLine?.id || null,receipt_id:receipt?.id || null,evidence:receipt?.evidence || s.token};
    }
  }
  invalid('יש לבחור תקבול, מקור ופעולת סקירה תקינים.');
}

function previewDecision(s,input) {
  const next=decision(s,input);
  const proposed=project({...s.inputs,decisions:[...s.inputs.decisions,next]});
  const impact_fingerprint=fingerprint([s.token,next,proposed]);
  const effect=s.work.approval && next.kind!=='observation' ? incomeEffect(s.inputs.funding,proposed) : null;
  return {current:s.projection,proposed,effect,impact_fingerprint,decision:next};
}

module.exports = { publicReview, review, correctionDigest, reviewedDecision, decision, previewDecision, currentResult, rpc };
