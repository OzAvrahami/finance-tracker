'use strict';
const express = require('express');

// Mounted inside the authenticated Shopping router, behind its contract fence.
function createInventoryRouter({ service, authorize, authenticatedActor, identity, requireRule }) {
  const router = express.Router();
  router.use(async (req, res, next) => {
    const actor = authenticatedActor(req);
    requireRule(
      (await authorize({
        actor,
        operation: 'inventory.' + (req.method === 'GET' ? 'read' : 'write'),
      })) === true,
      'shopping_forbidden',
    );
    res.locals.inventoryActor = actor;
    next();
  });
  router.get('/', async (req, res) => res.json(await service.list(req.query)));
  router.get('/purchases/:id', async (req, res) => res.json(await service.purchase(identity(req.params.id))));
  const stockChange = (apply) => async (req, res) => {
    const key = req.get('Idempotency-Key');
    requireRule(key, 'shopping_idempotency_required');
    res.json(await apply(identity(req.params.id), req.body, res.locals.inventoryActor, key));
  };
  router.post('/products/:id/additions', stockChange(service.add));
  router.post('/products/:id/adjustments', stockChange(service.adjust));
  router.put('/products/:id', async (req, res) => {
    await service.count(identity(req.params.id), req.body);
    res.sendStatus(204);
  });
  router.put('/list-types/:id', async (req, res) => {
    await service.setting(identity(req.params.id), req.body);
    res.sendStatus(204);
  });
  router.put('/purchases/:id/receipt', async (req, res) => {
    await service.lateReceipt(identity(req.params.id), req.body);
    res.sendStatus(204);
  });
  router.put('/purchases/:id/lines/:line', async (req, res) => {
    requireRule(/^\d{1,4}$/.test(req.params.line), 'shopping_input_invalid');
    await service.resolve(identity(req.params.id), Number(req.params.line), req.body);
    res.sendStatus(204);
  });
  return router;
}
module.exports = { createInventoryRouter };
