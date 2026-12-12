'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { sources, readMigration } = require('../modules/shopping/cutover/migrationSources');
const { derivedBodies } = require('../scripts/shoppingProductionBundle');
const { migrationText } = require('./helpers/shoppingCutoverRehearsal');

test('both offline Shopping cutover guards require the exact registered source bytes', t => {
  const root = path.resolve(__dirname, '../..');
  const dir = path.join(root, 'server/migrations');
  const fixtures = new Map();
  for (const [file, expected] of sources) {
    // Materialize the LF test fixture on Windows too. Production readers hash raw bytes.
    const input = Buffer.from(fs.readFileSync(path.join(dir, file), 'utf8').replaceAll('\r\n', '\n'));
    assert.equal(createHash('sha256').update(input).digest('hex'), expected);
    fixtures.set(path.join(dir, file), input);
  }
  const originalRead = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', function (filename, ...args) {
    return fixtures.get(filename) ?? originalRead.call(this, filename, ...args);
  });
  assert.throws(() => readMigration('unknown.sql'), /Unknown Shopping cutover migration/);
  assert.throws(() => migrationText(4));
  assert.equal(createHash('sha256').update(derivedBodies()[3]).digest('hex'), '36694f3d1eaa1c31fe05e355f1fee93f223c0fc47906509dd5fde507364801ba');

  for (const [index, [file]] of sources.entries()) {
    const filename = path.join(dir, file);
    const exact = fixtures.get(filename);
    assert.equal(migrationText(index), exact.toString('utf8'));
    const offsets = index === 3 ? [0, 548, exact.length - 1] : [0];
    for (const offset of offsets) {
      const altered = Buffer.from(exact);
      altered[offset] ^= 1;
      fixtures.set(filename, altered);
      assert.throws(() => migrationText(index), /Migration source hash mismatch/);
      assert.throws(derivedBodies, /Migration source hash mismatch/);
    }
    fixtures.set(filename, exact);
  }
  const filename = path.join(dir, sources[3][0]);
  const exact = fixtures.get(filename);
  for (const unauthorized of [Buffer.from(exact.toString().replaceAll('\n', '\r\n')), fixtures.get(path.join(dir, sources[2][0]))]) {
    fixtures.set(filename, unauthorized);
    assert.throws(() => migrationText(3), /Migration source hash mismatch/);
    assert.throws(derivedBodies, /Migration source hash mismatch/);
  }
});
