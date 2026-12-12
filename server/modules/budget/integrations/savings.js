const { monetaryCommand } = require('../http/commandMiddleware');
const { savingsReserveCommand } = require('./savingsCommands');
const { capture, captureClosePreviews } = require('../savings/transfer');

module.exports = {
  monetaryCommand,
  savingsReserveCommand,
  capture,
  captureClosePreviews
};
