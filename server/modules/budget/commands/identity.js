'use strict';

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function requestKey(value) {
  if (typeof value !== 'string' || !uuid.test(value) || /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(value)) {
    throw Object.assign(new Error('נדרש מזהה פעולה תקין לפני ביצוע הפעולה'), { code: 'BUDGET_REQUEST_KEY_INVALID', status: 400 });
  }
  return value.toLowerCase();
}

function wireIdentity(value) {
  const registered = typeof value === 'string' && value.startsWith('bi1.');
  return { registered, key: requestKey(registered ? value.slice(4) : value) };
}

function registrationNonce(value) {
  if (typeof value !== 'string' || !value.startsWith('reg1.')) return requestKey(null);
  return requestKey(value.slice(5));
}

module.exports = { requestKey, uuid, wireIdentity, registrationNonce };
