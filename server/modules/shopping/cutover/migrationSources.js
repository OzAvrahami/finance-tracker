'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Current raw inputs for the rehearsal and offline generator. The 063 decision
// and historical Gate 3E pin are recorded in SHOPPING_063_REQUALIFICATION.md.
const sources = Object.freeze([
  ['060_shopping_hierarchy_persistence.sql', '0d088ec3c0851c1f38badcef6afa32381cfc1b3b075226975af26a193e0aa66e', '20261110200708'],
  ['061_shopping_category_contract.sql', '4e19c45dc4f02c3c47ad7249f2752d587a4c6a45147047927307a2b940f545bb', '20261111175902'],
  ['062_shopping_administration_contract.sql', '00ffef70764d50661fd23b82fe262a4e0a165121b8540ef59ef23bc7e45d661d', '20261111190541'],
  ['063_shopping_workflow_persistence.sql', '82e28f1fc68a9273ecdc69d7274c885cf044b0664d4d03e22a67f070fe91171d', '20261111203921'],
].map(Object.freeze));

const workflowBodySha256 = '36694f3d1eaa1c31fe05e355f1fee93f223c0fc47906509dd5fde507364801ba';

function readMigration(file) {
  const source = sources.find(([name]) => name === file);
  assert.ok(source, 'Unknown Shopping cutover migration');
  const bytes = fs.readFileSync(path.join(__dirname, '../../../migrations', file));
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert.equal(digest, source[1], 'Migration source hash mismatch');
  return bytes.toString('utf8');
}

module.exports = { sources, readMigration, workflowBodySha256 };
