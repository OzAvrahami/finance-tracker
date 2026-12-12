// Persist only a random operation ID and a digest. Financial input stays in the form.
const prefix = 'finance:budget-command:v1:';

const event = 'budget-command-changed';

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(k => [k, ordered(value[k])]));
}

function pendingBudgetCommand(actor) {
  return JSON.parse(localStorage.getItem(prefix + actor) || 'null');
}

function watchBudgetCommand(actor, callback) {
  const update = e => { if (!e.key || e.key === prefix + actor) callback(); };
  window.addEventListener(event, update);
  window.addEventListener('storage', update);
  return () => { window.removeEventListener(event, update); window.removeEventListener('storage', update); };
}

function locked(actor, fn) {
  if (!navigator.locks) throw new Error('הדפדפן אינו מאפשר לשמור מזהה פעולה בבטחה. יש לפתוח בחיבור מאובטח בדפדפן נתמך.');
  return navigator.locks.request(prefix + actor, fn);
}

function notify() { window.dispatchEvent(new Event(event)); }

async function acknowledgeBudgetCommand(actor, key) {
  await locked(actor, () => {
    if (pendingBudgetCommand(actor)?.key === key) localStorage.removeItem(prefix + actor);
  });
  notify();
}

async function sendBudgetCommand(api, session, method, url, body = {}) {
  const actor = session?.user?.id;
  if (!actor || !session.access_token) throw new Error('נדרשת כניסה לחשבון לפני ביצוע פעולה בתקציב.');
  const { request_key, registration_nonce, ...input } = body;
  if (request_key && registration_nonce) throw new Error('מזהה היסטורי אינו ניתן לרישום כפעולה חדשה.');
  const raw = new TextEncoder().encode(JSON.stringify([method.toUpperCase(), '/api' + url, ordered(input)]));
  const bytes = await crypto.subtle.digest('SHA-256', raw);
  const digest = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
  const saved = await locked(actor, () => {
    const prior = pendingBudgetCommand(actor);
    if (prior) {
      if (prior.digest !== digest) throw new Error('ממתינה פעולה קודמת לבירור. בדקו את מצבה לפני שליחת שינוי נוסף.');
      return prior;
    }
    // Unversioned client keys are historical execution-only identities. Never enroll one.
    const key = request_key || ('reg1.' + (registration_nonce || crypto.randomUUID()));
    const intent = { key, digest };
    localStorage.setItem(prefix + actor, JSON.stringify(intent));
    return intent;
  });
  notify();
  try {
    let key = saved.key;
    if (key.startsWith('reg1.')) {
      const registration = await api.request({ method, url, params: { budget_intent: 'register' },
        data: { ...input, registration_nonce: key }, budgetActor: actor, preserveAuthDraft: true });
      if (!registration.data?.request_key?.startsWith('bi1.') || registration.data.digest !== digest) {
        throw new Error('לא ניתן לאמת את רישום הפעולה. יש לבדוק את המזהה המקורי.');
      }
      key = registration.data.request_key;
    }
    const result = await api.request({ method, url, data: { ...input, request_key: key }, budgetActor: actor, preserveAuthDraft: true });
    await acknowledgeBudgetCommand(actor, saved.key);
    return result;
  } catch (error) {
    // A later GET can still observe no receipt while a database commit is in flight.
    // Only a positive receipt or a serialized server cancellation can clear the intent.
    const message = error.response?.data?.error;
    throw Object.assign(new Error((message ? message + ' ' : '') + 'יש לבדוק את מצב הפעולה לפני שליחת פעולה אחרת.'), { response: error.response });
  }
}

export { pendingBudgetCommand, watchBudgetCommand, acknowledgeBudgetCommand, sendBudgetCommand };
