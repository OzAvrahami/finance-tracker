'use strict';

const { attach, issue } = require('../activation/executionAuthority');
const { rpc } = require('./review');
const { processMonth } = require('./processing');

// The startup probe is read-only. Only the scheduled pass can claim a generation.
function startWorker(db) {
  const authority = attach(db);
  if (!authority) return null;
  let stopped = false;
  let running;
  async function pass(probe) {
    if (!await authority.eligible()) throw new Error('Budget household unavailable');
    const jobs = await rpc(db, 'budget_income_jobs', {});
    if (!Array.isArray(jobs)) throw new Error('Invalid Budget job enumeration');
    let failures = 0;
    if (!probe) {
      for (const job of jobs) {
        if (stopped) break;
        if (!authority.matches(job)) continue;
        const { month, p_actor, p_scope } = job;
        const principal = { p_actor, p_scope };
        try {
          const grant = await issue(db, principal, month, 'worker');
          if (!grant) throw new Error('Budget worker authority unavailable');
          if (stopped) break;
          await processMonth(db, principal, month, { grant });
        } catch {
          failures++;
        }
      }
    }
    return !failures;
  }
  function tick(probe = false) {
    if (stopped) return Promise.resolve(false);
    if (!running) {
      running = pass(probe).catch(() => false).then(ok => {
        authority.heartbeat(ok && !stopped);
        if (!ok) console.error('Budget reconciliation unavailable. Check authority and pending generations.');
        return ok;
      }).finally(() => { running = null; });
    }
    return running;
  }
  const ready = tick(true);
  const timer = setInterval(() => void tick(), 30000);
  timer.unref();
  return { ready, tick, async stop() {
    stopped = true;
    clearInterval(timer);
    authority.heartbeat(false);
    await running;
    authority.detach();
  } };
}

module.exports = { startWorker };
