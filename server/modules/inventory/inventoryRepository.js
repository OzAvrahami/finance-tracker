'use strict';

function createInventoryRepository(supabase, repositoryError) {
  async function rpc(name, args, committing = false) {
    let response;
    try {
      response = await supabase.rpc(name, args);
    } catch (error) {
      throw repositoryError(error, { committing });
    }
    if (response.error) throw repositoryError(response.error, { committing });
    return response.data;
  }
  return {
    // The outer Shopping command retains its established HTTP result and error mapping.
    confirm: (command, plan) => supabase.rpc('shopping_inventory_confirm', { ...command, p_inventory: plan }),
    state: (list) => rpc('shopping_inventory_state', { p_list: list }),
    additionState: (actor, key) =>
      rpc('shopping_inventory_addition_state', { p_actor: actor, p_key: key }),
    add: (actor, key, intent, token) =>
      rpc('shopping_inventory_add', { p_actor: actor, p_key: key, p_intent: intent, p_token: token }, true),
    commit: (operation, id, token, plan) =>
      rpc(
        'shopping_inventory_commit',
        {
          p_operation: operation,
          p_id: id,
          p_token: token,
          p_plan: plan,
        },
        true,
      ),
  };
}
module.exports = { createInventoryRepository };
