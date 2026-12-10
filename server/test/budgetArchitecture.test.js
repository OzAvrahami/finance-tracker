'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const routes = require('./fixtures/budgetRoutes.json');
const { root, backend, frontend, isBudget, walk, readGraph, budgetCycles } = require('./helpers/budgetArchitecture');

const graph = readGraph();
const integrationImports = new Map([
  ['server/routes/savingsRoutes.js', [backend + 'integrations/savings.js']],
  ['server/controllers/savingsController.js', [backend + 'integrations/savings.js']],
  ['server/controllers/settingsController.js', [backend + 'integrations/settings.js']],
  ['server/scripts/budgetOwnerRehearsal.js', [backend + 'integrations/rehearsal.js']],
  ['client/src/services/api.js', [frontend + 'commands/registeredTransport.js', frontend + 'services/budgetApi.js']],
  ['client/src/utils/transactionsNavigation.js', [frontend + 'navigation/budgetOrigin.js']],
]);

test('Budget implementations and private imports respect the domain boundaries', () => {
  const violations = [];
  for (const [file, module] of graph) {
    if (/^(server\/(controllers|services|middleware|routes|utils)|client\/src\/(pages|components|services|utils))\//.test(file)
        && /(?:\/Budget\/|\/(?:budget|fundedBudget|IncomeConfigurationDialog|IncomeReceiptSettings)[^/]*\.[cm]?jsx?$)/i.test(file)) {
      violations.push(file + ' belongs under its domain root');
    }
    if (isBudget(file)) violations.push(...module.unresolved.map(spec => file + ' cannot resolve ' + spec));
    for (const dep of module.dependencies) {
      if (isBudget(file) && [frontend + 'index.js', backend + 'index.js', 'client/src/services/api.js'].includes(dep)) {
        violations.push(file + ' imports a public facade ' + dep);
      }
      if (!isBudget(file) && isBudget(dep) && dep !== backend + 'index.js' && dep !== frontend + 'index.js'
          && !integrationImports.get(file)?.includes(dep)) violations.push(file + ' imports private ' + dep);
    }
  }
  assert.deepEqual(violations, []);
  assert.deepEqual(budgetCycles(graph), []);
});

test('pure Budget calculations load independently of persistence, transport and the registry', () => {
  const roots = ['close/preview', 'forecast/calculation', 'forecast/draftSnapshot', 'forecast/impact',
    'funding/adjustment', 'funding/reversalPolicy', 'income/configuration', 'income/reconciliation', 'savings/transferPreview'];
  const pending = roots.map(file => backend + file + '.js');
  const seen = new Set();
  while (pending.length) {
    const file = pending.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    assert.doesNotMatch(file, /(?:\/http\/|\/config\/supabase\.js$|\/commands\/registry\.js$)/, file);
    const module = graph.get(file);
    if (!module) continue;
    for (const dependency of module.dependencies) pending.push(dependency);
    walk(module.ast, node => {
      if (node.type !== 'CallExpression') return;
      if (node.callee.name === 'require') {
        assert.ok(!['express', 'react', '@supabase/supabase-js', 'axios'].includes(node.arguments[0]?.value), file);
      }
      if (node.callee.property?.name === 'rpc' ||
          (node.callee.property?.name === 'from' && ['db', 'supabase'].includes(node.callee.object?.name))) {
        assert.fail(file + ' performs a database operation inside a calculation dependency');
      }
    });
  }
});

test('Budget route methods, ordered middleware, handlers and registered writer names match the approved contract', () => {
  const { ast, source } = graph.get(backend + 'http/router.js');
  const actual = [];
  walk(ast, node => {
    if (node.type !== 'CallExpression' || node.callee.object?.name !== 'router') return;
    const [route, ...handlers] = node.arguments;
    const bindings = handlers.map(handler => source.slice(handler.start, handler.end));
    actual.push(node.callee.property.name.toUpperCase() + ' ' + route.value + ' ' + bindings.join(', '));
  });
  assert.deepEqual(actual, routes);
});

// Recover the path shape of literal, interpolated and concatenated Axios URLs.
function pathShape(node) {
  if (node?.type === 'StringLiteral') return node.value;
  if (node?.type === 'TemplateLiteral') return node.quasis.map(part => part.value.cooked).join(':value');
  if (node?.type === 'BinaryExpression' && node.operator === '+') return pathShape(node.left) + pathShape(node.right);
  return ':value';
}

test('Budget monetary writes retain one registration, commit and browser execution boundary', () => {
  const owners = new Map([
    ['register_budget_intent', backend + 'http/commandMiddleware.js'],
    ['commit_owned_budget_command', backend + 'commands/commit.js'],
    ['finance:budget-command:v1:', frontend + 'commands/commandRecovery.js'],
  ]);
  const found = new Map();
  const violations = [];
  const writers = new Set(routes.flatMap(route =>
    [...route.matchAll(/monetaryCommand\(([^)]*)\)/g)].flatMap(match =>
      [...match[1].matchAll(/'([^']+)'/g)].map(name => name[1]))));
  const monetaryRoutes = new Set(routes.filter(line => line.includes('monetaryCommand(')).map(line => {
    const [method, path] = line.split(' ');
    return method + ' /budgets' + (path === '/' ? '' : path.replace(/:\w+/g, ':value'));
  }));
  const registeredTransport = frontend + 'commands/registeredTransport.js';
  for (const [file, { ast, source }] of graph) {
    if (file.startsWith('server/scripts/')) continue;
    walk(ast, node => {
      if (node.type === 'StringLiteral' && owners.has(node.value)) {
        const entries = found.get(node.value) || [];
        entries.push(file);
        found.set(node.value, entries);
      }
      if (node.type === 'CallExpression' && node.callee.name === 'sendBudgetCommand' && file !== registeredTransport) {
        violations.push(file + ' bypasses the actor-bound registered transport');
      }
      if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') return;
      const method = node.callee.property.name;
      const receiver = node.callee.object;
      const arg = node.arguments[0];
      if (file.startsWith(backend) && method === 'rpc' && arg?.type === 'StringLiteral'
          && writers.has(arg.value) && source.slice(receiver.start, receiver.end) !== 'req.budgetDb') {
        violations.push(file + ' invokes a registered writer with a raw client: ' + arg.value);
      }
      if (file.startsWith(backend) && ['insert', 'update', 'upsert', 'delete'].includes(method)
          && receiver.type === 'CallExpression' && receiver.callee.property?.name === 'from') {
        violations.push(file + ' directly mutates a database table');
      }
      if (file.startsWith('client/src/') && ['put', 'post', 'patch', 'delete'].includes(method)) {
        const shape = pathShape(arg).split('?')[0];
        if (monetaryRoutes.has(method.toUpperCase() + ' ' + shape)) {
          violations.push(file + ' uses direct HTTP for a registered monetary route: ' + shape);
        }
      }
    });
  }
  assert.deepEqual(violations, []);
  for (const [name, owner] of owners) assert.deepEqual(found.get(name), [owner], name);
});

test('the deny-by-default image allowlist admits every Budget runtime directory and excludes tests', () => {
  const rules = fs.readFileSync(path.join(root, '.dockerignore'), 'utf8').split(/\r?\n/);
  const dirs = new Set([...graph.keys()].filter(f => f.startsWith(backend)).map(f => path.posix.dirname(f)));
  assert.ok(rules.includes('**') && rules.includes('!server/modules/budget/index.js'));
  for (const dir of dirs) {
    assert.ok(rules.includes('!' + dir + '/'), dir);
    if (dir !== backend.slice(0, -1)) assert.ok(rules.includes('!' + dir + '/*.js'), dir);
  }
  for (const rule of ['server/modules/budget/**/*.test.js', 'server/modules/budget/**/fixtures/**']) {
    assert.ok(rules.includes(rule), rule);
  }
});
