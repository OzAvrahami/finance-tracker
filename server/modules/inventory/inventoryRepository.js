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
