'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

// Runs inside the image using its installed production dependencies.
function probe() {
  const fs = require('node:fs');
  const assert = require('node:assert/strict');
  const dir = 'server/modules/inventory';
  const files = fs.readdirSync(dir, { recursive: true }).filter(file => fs.statSync(dir + '/' + file).isFile());
  assert.deepEqual(files.sort(), [
    'http/inventoryRouter.js', 'index.js', 'inventoryRepository.js', 'inventoryService.js',
  ]);
  assert.equal(fs.existsSync('server/test'), false);
  assert.equal(typeof require('./server/modules/shopping/http/productionRouter').createProductionRouter, 'function');
  const { createShoppingInventory } = require('./server/modules/shopping/shared/inventory');
  const inventory = createShoppingInventory({ supabase: {}, authorize: async () => false });
  assert.equal(typeof inventory.createRouter(), 'function');
}

test('backend image loads the Shopping workflow with only Inventory runtime files', () => {
  const cwd = path.resolve(__dirname, '../..');
  const image = execFileSync('docker', ['build', '-q', '-f', 'Dockerfile.backend', '.'],
    { cwd, encoding: 'utf8' }).trim();
  assert.match(image, /^sha256:[0-9a-f]{64}$/);
  execFileSync('docker', ['run', '--rm', '--network', 'none', '-i', image, 'node', '-'], {
    cwd, input: '(' + probe.toString() + ')();',
  });
});
