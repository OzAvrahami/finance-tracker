'use strict';

const { productionPolicy } = require('./productionPolicy');
const { access } = require('../commands/authority');

const runtimes = new WeakMap();
const grants = new WeakMap();
const protectedActions = new Set(['historicalIncome', 'reclose', 'attribution']);
const actions = new Set([...protectedActions, 'publish', 'replace', 'review', 'close', 'repair', 'worker']);

function current(db, runtime) {
  if (!runtime || runtimes.get(db) !== runtime) return false;
  const live = productionPolicy(process.env, db);
  return live && Object.keys(runtime.policy).every(k => live[k] === runtime.policy[k]);
}

async function authorized(db, policy) {
  if (await access(db, policy.actor) !== policy.scope) return false;
  const { data, error } = await db.auth.admin.getUserById(policy.actor);
  const owner = data?.user;
  return !error && owner?.id === policy.actor && !owner.deleted_at && !owner.is_anonymous &&
    (!owner.banned_until || Date.parse(owner.banned_until) <= Date.now());
}

// Each server process owns one runtime for its actual database client.
function attach(db) {
  const policy = productionPolicy(process.env, db);
  if (!policy) return null;
  if (runtimes.has(db)) throw new Error('Budget worker already attached');
  const runtime = { policy, readyUntil: 0 };
  runtimes.set(db, runtime);
  return {
    async eligible() {
      return current(db, runtime) && await authorized(db, policy);
    },
    matches: job => job.p_actor === policy.actor && job.p_scope === policy.scope,
    heartbeat(ok) {
      runtime.readyUntil = ok ? Date.now() + 90000 : 0;
    },
    detach() {
      if (runtimes.get(db) === runtime) runtimes.delete(db);
    },
  };
}

function allowed(db, runtime, principal, month, action) {
  if (!current(db, runtime) || !actions.has(action) || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return false;
  const { policy, readyUntil } = runtime;
  if (policy.actor !== principal.p_actor || policy.scope !== principal.p_scope) return false;
  if (action === 'worker') return true;
  if (readyUntil <= Date.now()) return false;
  if (protectedActions.has(action)) return policy[action] === month;
  if (action === 'replace') return policy.publish && month === policy.replacementMonth;
  return action !== 'publish' || policy.publish;
}

// Capabilities never leave the server. Object identity, operation, actor, scope,
// month and (for monetary commands) the registered key and canonical digest must match.
async function issue(db, principal, month, action) {
  const runtime = runtimes.get(db);
  if (!allowed(db, runtime, principal, month, action) || !await authorized(db, runtime.policy)) return null;
  const grant = Object.freeze({});
  grants.set(grant, { runtime, action, month, key: principal.p_key, hash: principal.p_hash });
  return grant;
}

function permits(grant, db, principal, month, action) {
  const data = grants.get(grant);
  return !!data && data.action === action && data.month === month && data.key === principal.p_key &&
    data.hash === principal.p_hash && !!allowed(db, data.runtime, principal, month, action);
}

function requireGrant(grant, db, principal, month, action) {
  if (!permits(grant, db, principal, month, action)) {
    throw Object.assign(new Error('הרשאת הביצוע אינה פעילה. יש לרענן את הסקירה.'), { status:409 });
  }
}

module.exports = { attach, issue, permits, requireGrant };
