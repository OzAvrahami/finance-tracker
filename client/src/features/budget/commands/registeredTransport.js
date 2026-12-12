import { sendBudgetCommand } from './commandRecovery';
import { supabase } from '../../../config/supabase';
import api from '../../../services/httpClient';

const budgetCommand = async (method, url, body) => {
  const { data: { session } } = await supabase.auth.getSession();
  return sendBudgetCommand(api, session, method, url, body);
};

export { budgetCommand };
