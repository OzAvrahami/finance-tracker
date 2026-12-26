'use strict';
const express = require('express');

// Mounted inside the authenticated Shopping router, behind its contract fence.
function createInventoryRouter({ service, authorize, authenticatedActor, identity, requireRule }) {
  const router = express.Router();
  router.use(async (req, res, next) => {
    requireRule(
      (await authorize({
        actor: authenticatedActor(req),
        operation: 'inventory.' + (req.method === 'GET' ? 'read' : 'write'),
      })) === true,
      'shopping_forbidden',
    );
    next();
  });
  router.get('/', async (req, res) => res.json(await service.list(req.query)));
  router.get('/purchases/:id', async (req, res) => res.json(await service.purchase(identity(req.params.id))));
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
