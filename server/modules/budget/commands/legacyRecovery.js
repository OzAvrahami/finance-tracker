'use strict';

const { requestKey } = require('./identity');

function conflict(code, message) {
  return Object.assign(new Error(message), { code, status: 409 });
}

async function recover(db, principal, key, command, fingerprint) {
  const hasEvidence = typeof command === 'string' && command.length > 0 &&
    typeof fingerprint === 'string' && fingerprint.length > 0;
  const { data, error } = await db.rpc('budget_legacy_receipt_facts', {
    ...principal,
    p_key: requestKey(key),
    p_type: hasEvidence ? command : null,
    p_fingerprint: hasEvidence ? fingerprint : null,
  });
  if (error) throw error;
  if (!data?.owned) {
    throw conflict('BUDGET_HISTORICAL_UNRESOLVED', 'לא נמצאה פעולה היסטורית עם שיוך בעלות מאומת. יש לבדוק את רישומי הפעולה.');
  }
  if (!hasEvidence) {
    const code = data.candidate_count > 1 ? 'BUDGET_HISTORICAL_AMBIGUOUS' : 'BUDGET_HISTORICAL_EVIDENCE_REQUIRED';
    throw conflict(code, 'לבירור הפעולה יש להזין את סוג הפעולה ואת טביעת הבקשה המקורית מתוך היסטוריית הפעולות.');
  }
  if (data.matching_count > 1) {
    throw conflict('BUDGET_HISTORICAL_AMBIGUOUS', 'נמצאו מספר רשומות תואמות. נדרשת בדיקה פרטנית של היסטוריית הפעולות.');
  }
  if (data.matching_count !== 1 || data.matches.length !== 1) {
    throw conflict('BUDGET_HISTORICAL_EVIDENCE_MISMATCH', 'לא נמצאה פעולה מאומתת התואמת לפרטי הבקשה המקורית.');
  }
  return {
    state: 'historical',
    request_key: key,
    original_response_recorded: false,
    recorded_operation: data.matches[0],
  };
}

module.exports = { recover };
