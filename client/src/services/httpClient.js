import axios from 'axios';
import { supabase } from '../config/supabase';

// Site URL
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5050/api';

const api = axios.create({
  baseURL: API_URL,
});

// Attach Supabase auth token to every request
api.interceptors.request.use(async (config) => {
  if (/^\/(shopping(?:\/|$)|settings\/shopping(?:\/|$))/.test(config.url || '')) {
    config.headers['X-Shopping-Contract'] = 'hierarchy-v1';
  }
  const { data: { session } } = await supabase.auth.getSession();

  if (config.budgetActor && session?.user?.id !== config.budgetActor) throw new Error('החשבון הפעיל השתנה. יש לחזור לחשבון המקורי לבירור הפעולה.');
  if (session?.access_token) {
    config.headers.Authorization = `Bearer ${session.access_token}`;
  }

  return config;
});

// On 401 response, sign out and redirect to login
api.interceptors.response.use(
  (response) => {
    // Catalog/category mutations (including reusable items and receipt mappings)
    // invalidate the small mounted-entry caches; never cache authenticated data on disk.
    if (response.config.method !== 'get' && response.config.url?.startsWith('/shopping/')) {
      window.dispatchEvent(new Event('shopping-catalog-suggestions-changed'));
    }
    return response;
  },
  async (error) => {
    if (error.response?.status === 401 && !error.config?.preserveAuthDraft) {
      await supabase.auth.signOut();
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;
