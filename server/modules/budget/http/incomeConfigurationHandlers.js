'use strict';

const { request: incomeRequest } = require('../income/configurationStore');

async function configuration(req,res) {
  res.set('Cache-Control','private, no-store');
  try {
    const {db,p_actor,p_scope}=req.budgetAccess;
    if (req.query.history && req.method==='GET') {
      const { history,subject,before }=req.query;
      if (!['category','source','receipt','coverage'].includes(history) || typeof subject!=='string' || subject.length>80 ||
        (before && !/^[1-9]\d{0,17}$/.test(before))) return res.status(400).json({error:'בחירת ההיסטוריה אינה תקינה.'});
      const {data,error}=await db.rpc('budget_income_history',{p_actor,p_scope,p_kind:history,p_subject:subject,p_before:before || null});
      if (error) throw error;
      if (!data) return res.status(403).json({error:'אין הרשאה להיסטוריה.'});
      return res.json(data);
    }
    const write=req.method==='PUT';
    const selection=write ? req.body : req.query;
    const ids=write ? selection.ids ?? [] : selection.ids ? String(selection.ids).split(',') : [];
    const result=await incomeRequest(db,{p_actor,p_scope},ids,selection.month || null,write ? selection.command || {} : null);
    return res.json(result);
  } catch (error) {
    if (error.status) return res.status(error.status).json({error:error.message});
    if (['23505','PT409','40001'].includes(error.code)) return res.status(409).json({error:'הנתונים השתנו. יש לרענן ולאשר שוב.'});
    if (error.code==='42501') return res.status(403).json({error:'אין הרשאה להגדרות התחזית.'});
    return res.status(503).json({error:'לא ניתן לאמת את ההגדרות כעת. יש לטעון אותן מחדש.'});
  }
}

module.exports = { configuration };
