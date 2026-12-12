// The controller suite supplies an isolated Supabase fake for each test.
module.exports = {
  ...require('../../modules/budget/http/fundingHandlers'),
  ...require('../../modules/budget/http/monthHandlers'),
  ...require('../../modules/budget/http/allocationHandlers'),
  ...require('../../modules/budget/http/planningHandlers'),
  ...require('../../modules/budget/http/closeHandlers'),
  ...require('../../modules/budget/http/historyHandlers'),
  ...require('../../modules/budget/http/reportHandlers'),
};
