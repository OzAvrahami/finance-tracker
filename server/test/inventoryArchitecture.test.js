'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { root, readGraph } = require('./helpers/budgetArchitecture');

const graph = readGraph();
const inventory = 'server/modules/inventory/';
const composition = 'server/modules/shopping/shared/inventory.js';
const runtime = [...graph.keys()].filter(file => file.startsWith(inventory));

test('Shopping composes Inventory only through its public entry point', () => {
  const callers = [];
  for (const [file, module] of graph) {
    if (file.startsWith(inventory)) continue;
    for (const dep of module.dependencies) {
      if (dep.startsWith(inventory)) callers.push([file, dep]);
    }
  }
  assert.deepEqual(callers, [[composition, inventory + 'index.js']]);
});

test('Inventory runtime is acyclic and depends only on Inventory and shared modules', () => {
  const visited = new Set();
  function visit(file, stack) {
    assert.ok(!stack.includes(file), [...stack, file].join(' -> '));
    if (visited.has(file)) return;
    const module = graph.get(file);
    assert.deepEqual(module.unresolved, [], file);
    for (const dep of module.dependencies) {
      assert.ok(dep.startsWith(inventory) || dep.startsWith('shared/'), file + ' -> ' + dep);
      visit(dep, [...stack, file]);
    }
    visited.add(file);
  }
  visit(inventory + 'index.js', []);
  for (const file of runtime) assert.ok(visited.has(file), 'unreachable ' + file);
});

test('backend image allowlists the exact Inventory runtime and Shopping composition', () => {
  const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile.backend'), 'utf8');
  for (const dir of ['server', 'shared']) {
    assert.ok(dockerfile.includes('COPY ' + dir + '/ ./' + dir + '/'));
  }
  const rules = fs.readFileSync(path.join(root, '.dockerignore'), 'utf8').split(/\r?\n/);
  for (const rule of ['**', '!server/', '!server/modules/', 'server/modules/*',
    '!server/modules/shopping/shared/*.js', '!shared/*.mjs', 'server/**/*.test.js',
    'server/**/__tests__/**', 'server/**/fixtures/**']) {
    assert.ok(rules.includes(rule), rule);
  }
  const allowed = rules.filter(rule => rule.startsWith('!' + inventory) && !rule.endsWith('/'));
  assert.deepEqual(allowed.sort(), runtime.map(file => '!' + file).sort());
  for (const dir of new Set(runtime.map(file => path.posix.dirname(file)))) {
    const include = rules.indexOf('!' + dir + '/');
    const deny = rules.indexOf(dir + '/*');
    assert.ok(include >= 0 && deny > include, dir);
    for (const file of runtime.filter(file => path.posix.dirname(file) === dir)) {
      assert.ok(rules.indexOf('!' + file) > deny, file);
    }
  }
});
