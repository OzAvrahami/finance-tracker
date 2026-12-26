'use strict';

const { createInventory } = require('../../inventory');
const { catalogView } = require('./repository');
const { identity } = require('./contracts');
const { authenticatedActor } = require('./httpContracts');
const { requireRule } = require('./errors');
const { repositoryError } = require('./persistenceErrors');

// Each Shopping workflow uses its own client and owner policy.
function createShoppingInventory({ supabase, authorize }) {
  requireRule(typeof authorize === 'function', 'shopping_authorizer_required');
  return createInventory({ supabase, authorize, catalogView, identity, authenticatedActor, requireRule, repositoryError });
}

module.exports = { createShoppingInventory };
