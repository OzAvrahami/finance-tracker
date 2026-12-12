'use strict';

const { parseDecimalRatio } = require('../../../utils/transactionPricing');
const { fromMinorUnits, subtract } = require('../../../utils/money');
const { fingerprint } = require('./configuration');

function exact(values) {
  const ratios = values.map(value => {
    if (typeof value !== 'string' || !/^-?\d+(?:\.\d+)?$/.test(value)) throw new TypeError('Exact decimal text required');
    return parseDecimalRatio(value, 'income');
  });
  const scale = ratios.reduce((max, r) => r.denominator > max ? r.denominator : max, 100n);
  return { scale, units: ratios.reduce((sum, r) => sum + r.numerator * (scale / r.denominator), 0n) };
}

function decimal(units, scale) {
  const positive = units < 0n ? -units : units;
  const fraction = (positive % scale).toString().padStart(scale.toString().length - 1,'0').replace(/0+$/, '');
  return (units < 0n ? '-' : '') + (positive / scale).toString() + '.' + fraction.padEnd(2,'0');
}

function sumExact(values) {
  const {units, scale} = exact(values);
  return decimal(units, scale);
}

function quantizeMonth(values) {
  const {scale, units} = exact(values);
  const step = scale / 100n;
  const remainder = ((units % step) + step) % step;
  return {exact:decimal(units,scale), target:fromMinorUnits((units - remainder) / step), remainder:decimal(remainder,scale)};
}

function positiveDifference(limit, actual) {
  const diff = sumExact([limit, '-' + actual]);
  return diff.startsWith('-') ? '0.00' : diff;
}

function latestDecisions(rows) {
  const decisions = new Map();
  for (const row of rows) {
    const current = row.kind==='advance' && row.action==='independent' && row.remaining_link!=='0.00' ?
      {...row,action:'link',amount:row.remaining_link} : row;
    decisions.set(row.kind + ':' + row.subject,current);
  }
  return decisions;
}

// Each receipt contributes once. Only an explicit receipt association or an owner-reviewed
// line decision identifies a payer. Forecasting exclusions concern a different reporting question.
function project({month, lines, actual, funding, decisions = [], asOf, pending = [], sourcesConfig = []}) {
  const choices = latestDecisions(decisions);
  const bySource = new Map();
  const byLine = new Map();
  for (const line of lines) {
    if (byLine.has(line.id)) throw new Error('Duplicate forecast line');
    byLine.set(line.id, { ...line, receipts: [] });
    if (line.source) bySource.set(line.source, [...(bySource.get(line.source) || []),line.id]);
  }
  const receipts = [], unexpected = [], seen = new Set();
  for (const receipt of actual) {
    if (receipt.date.slice(0,7) !== month || seen.has(receipt.id)) throw new Error('Inconsistent receipt population');
    seen.add(receipt.id);
    const evidence = fingerprint([receipt.id,receipt.created,receipt.date,receipt.amount,receipt.category,receipt.association,receipt.classification]);
    const decision = choices.get('receipt:' + receipt.id);
    let state = 'unexpected', lineId = null;
    if (receipt.classification !== 'income') state = 'ambiguous';
    else if (decision) {
      if (decision.evidence !== evidence) state = 'corrected';
      else if (decision.action === 'match' && byLine.has(decision.line_id)) { state = 'matched'; lineId = decision.line_id; }
      else if (decision.action === 'include') state = 'included';
      else if (decision.action === 'exclude') state = 'excluded';
      else state = 'ambiguous';
    } else if (receipt.needs_review) state = 'ambiguous';
    else if (receipt.association) {
      const candidates = bySource.get(receipt.association.id) || [];
      if (candidates.length === 1) {
        const config=sourcesConfig.find(s=>s.id===receipt.association.id);
        const outside=config && ((config.start && receipt.date<config.start) || (config.end && receipt.date>config.end) ||
          (config.category && config.category!==receipt.category));
        if(outside) state='ambiguous';
        else { lineId=candidates[0]; state='matched'; }
      }
      if (candidates.length > 1) state = 'ambiguous';
    }
    if (lineId !== null) byLine.get(lineId).receipts.push(receipt);
    if (state === 'included') unexpected.push(receipt.amount);
    receipts.push({...receipt, evidence, state, line_id:lineId});
  }
  const sources = [];
  for (const line of byLine.values()) {
    const received = sumExact(line.receipts.map(r => r.amount));
    const decision = choices.get('line:' + line.id);
    const source = sourcesConfig.find(s => s.id === line.source);
    const automatic = !decision && source?.single_payment_complete === true && line.receipts.length===1 &&
      line.receipts[0].association?.id===source.id && line.receipts[0].association.revision===source.revision && !line.receipts[0].needs_review &&
      (!source.start || source.start<=line.receipts[0].date) && (!source.end || line.receipts[0].date<=source.end);
    const complete = automatic || decision?.action === 'complete' || decision?.action === 'no_more';
    const remaining = complete ? '0.00' : positiveDifference(decision?.expected_total ?? line.amount,received);
    const overdue = line.dates?.length > 0 && line.dates.every(date => date < asOf);
    const status = complete ? (automatic ? 'complete' : decision.action) : line.receipts.length ? 'partial' : overdue ? 'overdue' : 'awaiting';
    sources.push({id:line.id, label:line.label, forecast:line.amount, actual:received, remaining, effective:sumExact([received,remaining]),
      status, completion_confirmed:complete, remaining_confirmed:complete || decision?.expected_total != null,
      receipt_ids:line.receipts.map(r=>r.id)});
  }
  // The ledger already contains each advance. Offset its complete designated portion even if its
  // support disappears. Only confirmed independent funding can release the offset.
  const pools = new Map(sources.map(s=>['line:'+s.id,s.effective]));
  for (const r of receipts.filter(r=>r.state==='included')) pools.set('receipt:'+r.id,r.amount);
  const advances = [], offsets = [];
  const linked = [...choices.values()].filter(d=>d.kind==='advance' && d.action==='link');
  linked.sort((a,b)=>BigInt(a.subject)<BigInt(b.subject)?-1:1);
  for (const choice of linked) {
    const entry = funding.entries.find(row => row.id === choice.subject && row.operation_type==='manual_funding' && !row.reversed_by_entry_id);
    if (!entry) continue;
    const receipt = receipts.find(r=>r.id===choice.receipt_id);
    // A separately included receipt can later be matched to a forecast. Its original
    // advance association then shares that source's coverage with other advances.
    const coverageLine = choice.line_id || receipt?.line_id || null;
    const key = coverageLine ? 'line:'+coverageLine : 'receipt:'+choice.receipt_id;
    const available=pools.get(key) || '0.00';
    const unsupported=positiveDifference(choice.amount,available);
    const covered=positiveDifference(choice.amount,unsupported);
    pools.set(key,positiveDifference(available,covered));
    advances.push({entry:entry.id,receipt:choice.receipt_id,line_id:choice.line_id,coverage_line:coverageLine,amount:choice.amount,covered,unsupported,
      applied:receipt?.state==='included' || receipt?.state==='matched'});
    offsets.push('-'+choice.amount);
  }
  const monthly = quantizeMonth([...sources.map(s=>s.effective), ...unexpected]);
  const component = quantizeMonth([monthly.exact,...offsets]);
  const previous = (funding.obligation_events || []).filter(e=>e.source==='monthly_income_forecast').at(-1)?.source_target || '0.00';
  const observations=pending.map(o=>{
    const choice=choices.get('observation:'+o.id);
    const same=choice?.evidence && choice.month===month && choice.revision===o.revision && choice.evidence===o.evidence;
    const acknowledged=Boolean(same && choice.action==='acknowledge');
    const status=acknowledged?'acknowledged':choice?.action==='acknowledge'?'changed':'awaiting_review';
    return {...o,acknowledged,status};
  });
  return {month,sources,receipts,pending:observations,advances,...monthly,component_target:component.target,delta:subtract(component.target,previous),
    actual:sumExact([...sources.map(s=>s.actual),...unexpected]), remaining:sumExact(sources.map(s=>s.remaining)),
    needs_review:receipts.filter(r=>['ambiguous','unexpected','corrected'].includes(r.state)).map(r=>r.id)};
}

module.exports = { sumExact, project, quantizeMonth };
