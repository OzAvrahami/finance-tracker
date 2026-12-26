'use strict';

// Inventory owns stock, purchase effects and its HTTP handlers. Shopping supplies
// catalog visibility, verified identities, authorization and error translation.
const { createInventoryRepository } = require('./inventoryRepository');
const { createInventoryService } = require('./inventoryService');
const { createInventoryRouter } = require('./http/inventoryRouter');

function createInventory({ supabase, catalogView, identity, authenticatedActor, authorize, requireRule, repositoryError }) {
  const repo = createInventoryRepository(supabase, repositoryError);
  const service = createInventoryService({ repo, catalogView, requireRule });
  return Object.freeze({
    eligibleProducts: service.eligibleProducts,
    confirmedPurchase: service.confirmedPurchase,
    confirm: repo.confirm,
    createRouter: () => createInventoryRouter({ service, authorize, authenticatedActor, identity, requireRule }),
  });
}

module.exports = { createInventory };
