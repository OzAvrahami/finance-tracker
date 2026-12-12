'use strict';

const { roundDivide, parseDecimalRatio } = require('../../../utils/transactionPricing');
const { fromMinorUnits } = require('../../../utils/money');
const { present: incomePresent, fingerprint: incomeFingerprint } = require('../income/configuration');

function invalid(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function periods(month) {
  if (typeof month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[012])$/.test(month)) invalid('יש לבחור חודש תקציב תקין.');
  const [year, number] = month.split('-').map(Number);
  return [3, 2, 1, 0].map(offset => {
    const index = year * 12 + number - 1 - offset;
    return String(Math.floor(index / 12)).padStart(4,'0') + '-' + String(index % 12 + 1).padStart(2,'0');
  });
}

const currentMonth = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone:'Asia/Jerusalem', year:'numeric', month:'2-digit',
}).format(new Date());

function decimal(n, scale) {
  const places = scale.toString().length - 1;
  if (!places) return n.toString();
  const fraction = (n % scale).toString().padStart(places, '0').replace(/0+$/, '');
  return (n / scale).toString() + (fraction ? '.' + fraction : '');
}

// Floor each leaf's share, then assign the residual agorot in descending remainder order.
// The stable category/source key breaks ties independently of input or database row order.
function distribute(buckets, denominator) {
  const shares = buckets.map(b => ({
    key:b.key, cents:b.units * 100n / denominator, remainder:b.units * 100n % denominator,
  }));
  const target = roundDivide(buckets.reduce((sum,b) => sum + b.units, 0n) * 100n, denominator);
  let remaining = target - shares.reduce((sum,b) => sum + b.cents, 0n);
  shares.sort((a,b) => a.remainder === b.remainder ? (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
    : a.remainder > b.remainder ? -1 : 1);
  for (const entry of shares) {
    if (!remaining) break;
    entry.cents++;
    remaining--;
  }
  return { total:fromMinorUnits(target), amounts:new Map(shares.map(row => [row.key,row.cents])) };
}

function calculate(month, facts, asOf = currentMonth()) {
  const months = periods(month);
  const groups = new Map();
  const seen = new Set();
  const monthsReviewed = [];
  let scale = 1n;
  const eligible = [];
  const sources = facts.periods[3].settings.filter(r => r.kind === 'source').map(r => ({
    ...r.value,id:r.subject,revision:r.revision,
  }));
  const bySource = new Map(sources.map(source => [source.id,source]));
  for (let i = 0; i < 3; i++) {
    const period = months[i];
    const f = facts.periods[i];
    const rows = f.cash;
    const view = incomePresent(f,rows.map(row => row.id),period);
    const decisions = new Map(view.receipts.map(row => [row.id,row]));
    const settings = new Map(f.settings.map(r => [r.kind+'/'+r.subject,r]));
    const coverageRevision = settings.get('coverage/'+period);
    const evidence = [];
    const complete = period < asOf && ['verified','attested'].includes(view.coverage.status);
    const monthReview = { month:period, ...view.coverage, completed:period < asOf,
      coverage_revision:coverageRevision?.revision || null, import_reference:coverageRevision?.value.import_reference || null,
      zero_income:period < asOf ? view.coverage.zero_income : null,
      reliable:complete, posted_count:rows.length, approved_count:rows.filter(row=>!row.voided).length, eligible_count:0, receipts:evidence };
    monthsReviewed.push(monthReview);
    for (const row of rows) {
      if (seen.has(row.id) || row.date.slice(0,7) !== period) invalid('נתוני התקופה אינם עקביים. נדרשת בדיקה.',409);
      seen.add(row.id);
      const state = decisions.get(row.id);
      const link = state.association;
      const source = link && bySource.get(link.id);
      const reason = state.classification !== 'income' ? state.classification : state.excluded ? 'excluded_receipt'
        : !state.historically_eligible ? 'category_excluded' : 'included';
      if (reason === 'unresolved') monthReview.reliable = false;
      const associated = source && !state.association_needs_review &&
        (!source.start || source.start <= row.date) && (!source.end || source.end >= row.date);
      const identity = associated ? source.id : null;
      evidence.push({id:row.id,date:row.date,created:row.created,category:row.category,amount:row.amount,
        movement:row.movement,voided:row.voided || null,bank_movement:row.bank || null,
        loan:row.loan || null,savings_event:row.savings || null,facts_digest:incomeFingerprint(row),
        reason,exclusion_reason:state.exclusion_reason,settings_revision:settings.get('receipt/'+row.id)?.revision || null,
        source:identity,association:link,needs_review:Boolean(link && !associated)});
      if (reason !== 'included') continue;
      const { numerator, denominator } = parseDecimalRatio(row.amount,'income');
      if (denominator > scale) scale = denominator;
      const key = row.category + '/' + (identity || 'unassigned');
      if (!groups.has(key)) groups.set(key,{key,category:row.category,source:identity,units:0n});
      eligible.push({i,key,numerator,denominator});
      monthReview.eligible_count++;
    }
    monthReview.categories = view.categories.map(c => {
      const decision = settings.get('category/'+c.id);
      return {id:c.id,name:c.name,savings_role:c.savings_role || null,included:c.included,revision:decision?.revision || null,
        actor:decision?.actor_id || null,reason:decision?.reason || null};
    });
  }
  const monthlyUnits = [0n,0n,0n];
  for (const row of eligible) {
    const units = row.numerator * (scale / row.denominator);
    groups.get(row.key).units += units;
    monthlyUnits[row.i] += units;
  }
  monthsReviewed.forEach((review,i) => { review.eligible_total_exact = decimal(monthlyUnits[i],scale); });
  const reliable = monthsReviewed.every(review => review.reliable);
  const all = [...groups.values()].sort((a,b) => a.key < b.key ? -1 : 1);
  const {total,amounts} = distribute(all,scale * 3n);
  const categoryCents = new Map();
  const sourceCents = new Map(sources.map(source=>[source.id,0n]));
  const lines = all.map(group => {
    const cents = amounts.get(group.key);
    categoryCents.set(group.category,(categoryCents.get(group.category) || 0n) + cents);
    const sourceKey = group.source || 'unassigned';
    sourceCents.set(sourceKey,(sourceCents.get(sourceKey) || 0n) + cents);
    const source = bySource.get(group.source);
    const available = !source || (source.active && (!source.end || source.end.slice(0,7) >= month) &&
      (!source.start || source.start.slice(0,7) <= month) && source.pattern !== 'once');
    return { id:group.key,category:group.category,source:group.source,
      label:source?.name || ('הכנסה ללא שיוך · '+(monthsReviewed[2].categories.find(c=>c.id===group.category)?.name || group.category)),
      historical_sum:decimal(group.units,scale), average:reliable ? fromMinorUnits(cents) : null,
      available,dates:[source?.expected,...(source?.additional_dates || [])].filter(d => d?.slice(0,7) === month) };
  });
  const format = map => Object.fromEntries([...map].map(([key,cents]) => [key,reliable ? fromMinorUnits(cents) : null]));
  return {month,months:monthsReviewed,reliable,suggested_total:reliable ? total : null,lines,sources,
    category_averages:format(categoryCents),source_averages:format(sourceCents)};
}

module.exports = { invalid, periods, currentMonth, calculate };
