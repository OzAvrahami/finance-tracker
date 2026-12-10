'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('@babel/parser');

const root = path.resolve(__dirname, '../../..');
const backend = 'server/modules/budget/';
const frontend = 'client/src/features/budget/';
const isBudget = file => file.startsWith(backend) || file.startsWith(frontend);

function sourceFiles(directory) {
  const files = [];
  for (const item of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
    const file = directory + '/' + item.name;
    if (item.isDirectory()) {
      if (!['node_modules', 'test', '__tests__', 'fixtures', 'dist', '.git'].includes(item.name)) {
        files.push(...sourceFiles(file));
      }
    } else if (!item.name.includes('.test.') && /\.(?:[cm]?js|jsx|json|css)$/.test(item.name)) {
      files.push(file);
    }
  }
  return files;
}

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(child => walk(child, visit));
    else if (value && typeof value === 'object') walk(value, visit);
  }
}

function readGraph() {
  const files = new Set(['server', 'client/src', 'shared'].flatMap(sourceFiles));
  const modules = new Map();
  for (const file of files) {
    if (!/\.[cm]?jsx?$/.test(file)) continue;
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    const ast = parse(source, { sourceType: 'unambiguous', plugins: ['jsx'] });
    const dependencies = new Set();
    const unresolved = [];
    walk(ast.program, node => {
      let literal;
      if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type)) {
        literal = node.source;
      } else if (node.type === 'CallExpression' && (node.callee.name === 'require' || node.callee.type === 'Import')) {
        literal = node.arguments[0];
        if (literal?.type !== 'StringLiteral') unresolved.push('computed import at line ' + node.loc.start.line);
      }
      if (literal?.type !== 'StringLiteral' || !literal.value.startsWith('.')) return;
      const candidate = path.posix.join(path.posix.dirname(file), literal.value);
      const target = ['', '.js', '.jsx', '.mjs', '.cjs', '.json', '/index.js', '/index.jsx']
        .map(suffix => candidate + suffix).find(name => files.has(name));
      if (target) dependencies.add(target);
      else unresolved.push(literal.value);
    });
    modules.set(file, { dependencies, unresolved, ast: ast.program, source });
  }
  return modules;
}

// Check reachability back to each Budget file, including paths that leave the domain.
function budgetCycles(graph) {
  const cycles = [];
  for (const start of [...graph.keys()].filter(isBudget)) {
    const paths = [[start]];
    const seen = new Set([start]);
    for (let i = 0; i < paths.length; i++) {
      const chain = paths[i];
      for (const next of graph.get(chain.at(-1))?.dependencies || []) {
        if (next === start) cycles.push([...chain, start].join(' -> '));
        if (!seen.has(next)) {
          seen.add(next);
          paths.push([...chain, next]);
        }
      }
    }
  }
  return cycles;
}

module.exports = { root, backend, frontend, isBudget, sourceFiles, walk, readGraph, budgetCycles };
