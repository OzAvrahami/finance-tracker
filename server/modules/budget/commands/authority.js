'use strict';

const { uuid } = require('./identity');

async function access(db, actor) {
  if (!actor || !uuid.test(actor)) return null;
  const { data, error } = await db.rpc('budget_command_scope', { p_actor: actor });
  if (error) throw error;
  return data;
}

module.exports = { access };
