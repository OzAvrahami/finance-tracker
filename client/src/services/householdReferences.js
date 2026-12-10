import api from './httpClient';

const getSavingsAccounts = () => api.get('/savings');

const getSavingsSurplusPreview = body => api.post('/savings/surplus/preview', body);

const getCategories = () => api.get('/transactions/categories');

const getPaymentSources = () => api.get('/transactions/payment-sources');

// Settings — Categories
const getSettingsCategories = () => api.get('/settings/categories');

export { getSavingsAccounts, getSavingsSurplusPreview, getCategories, getPaymentSources, getSettingsCategories };
