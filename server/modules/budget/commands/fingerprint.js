'use strict';

const { createHash } = require('node:crypto');

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(k => [k, ordered(value[k])]));
}

function signature(method, path, body) {
  const { request_key, registration_nonce, ...input } = body;
  return createHash('sha256').update(JSON.stringify([method, path, ordered(input)])).digest('hex');
}

// Preserve existing PostgreSQL jsonb-text fingerprints, including its UTF-8 key order.
function fingerprintText(value, key, numericIds = true) {
  if (Array.isArray(value)) return '[' + value.map(item => fingerprintText(item, undefined, numericIds)).join(', ') + ']';
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort((a, b) =>
      Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b)));
    return '{' + keys.map(k => JSON.stringify(k) + ': ' + fingerprintText(value[k], k, numericIds)).join(', ') + '}';
  }
  if (numericIds && ['budget_id', 'category_id', 'budget_month_id', 'source_budget_id', 'destination_budget_id'].includes(key) && typeof value === 'string' && /^\d+$/.test(value)) return value;
  return JSON.stringify(value);
}

module.exports = { signature, fingerprintText };
