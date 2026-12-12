'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { backend, root, readGraph } = require('./helpers/budgetArchitecture');
const routes = require('./fixtures/budgetRoutes.json');

// Runs inside the freshly built image with only loopback and synthetic environment values.
async function probe(manifest) {
  const fs = require('node:fs');
  const crypto = require('node:crypto');
  const assert = require('node:assert/strict');
  for (const [file, hash] of Object.entries(manifest.files)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), hash, file);
    if (file.endsWith('.js')) require('/app/' + file);
  }
  const budgetRoot = 'server/modules/budget/';
  const packaged = fs.readdirSync(budgetRoot, { recursive: true })
    .map(file => budgetRoot + file).filter(file => fs.statSync(file).isFile()).sort();
  assert.deepEqual(packaged, Object.keys(manifest.files).filter(file => file.startsWith(budgetRoot)).sort());
  for (const file of ['server/test', 'server/.env', 'server/node_modules/.cache', 'server/migrations', 'docs']) {
    assert.equal(fs.existsSync(file), false, file);
  }
  const { router, scan } = require('/app/server/modules/budget');
  assert.equal(typeof scan, 'function');
  const actual = router.stack.filter(layer => layer.route).map(({ route }) =>
    Object.keys(route.methods)[0].toUpperCase() + ' ' + route.path);
  assert.deepEqual(actual, manifest.routes);
  assert.equal(require('/app/server/modules/budget/shared/localFundingEnvironment').localFundingEnvironment(), false);
  const { spawn } = require('node:child_process');
  const server = spawn('npm', ['--prefix', 'server', 'start'], { stdio: 'inherit' });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100 && server.exitCode === null; attempt++) {
      try { ready = (await fetch('http://127.0.0.1:5050/health')).status === 200; } catch {}
      if (ready) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, 'normal production startup');
    assert.equal((await fetch('http://127.0.0.1:5050/api/budgets/funded')).status, 401);
  } finally {
    server.kill('SIGTERM');
  }
}

test('the Linux production image contains the exact Budget dependency closure and mounts all routes', () => {
  const graph = readGraph();
  const files = {};
  function add(file) {
    if (Object.hasOwn(files, file)) return;
    files[file] = createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
    for (const dep of graph.get(file)?.dependencies || []) add(dep);
  }
  for (const name of graph.keys()) if (name.startsWith(backend)) add(name);
  const tag = 'finance-budget-structure-local:verification';
  function docker(args, input) {
    const result = spawnSync('docker', args, { cwd: root, encoding: 'utf8', input, maxBuffer: 20e6 });
    assert.equal(result.status, 0, result.error?.message || result.stderr + result.stdout);
  }
  docker(['build', '-f', 'Dockerfile.backend', '-t', tag, '.']);
  const manifest = JSON.stringify({ files, routes: routes.map(route => route.split(' ').slice(0, 2).join(' ')) });
  const source = '(' + probe.toString() + ')(' + manifest + ').catch(error => { console.error(error); process.exitCode = 1; });';
  docker(['run', '--rm', '-i', '--network', 'none', '-e', 'SUPABASE_URL=http://127.0.0.1:1',
    '-e', 'SUPABASE_KEY=synthetic-image-check', '-e', 'EXTERNAL_API_KEY=synthetic-image-check',
    '-e', 'LOAN_JOB_SECRET=synthetic-image-check', '-e', 'BUDGET_LOCAL_RECONCILIATION=1', tag, 'node', '-'], source);
});
