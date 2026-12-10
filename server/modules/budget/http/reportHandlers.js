'use strict';

const { annualSummary: reportingAnnualSummary } = require('../reporting/annualSummary');
const supabase = require('../../../config/supabase');
const { monthlyCategoryBreakdown: reportingMonthlyCategoryBreakdown } = require('../reporting/monthlyBreakdown');

// GET /api/budgets/annual-summary?year=YYYY
const getAnnualSummary = async (req, res) => {
  try {
    const { year } = req.query;

    if (!year || !/^\d{4}$/.test(year)) {
      return res.status(400).json({ error: 'year must be a 4-digit integer' });
    }
    return res.json(await reportingAnnualSummary(supabase, year));
  } catch (error) {
    console.error('getAnnualSummary Error:', error);
    res.status(500).json({ error: error.message });
  }
};

// GET /api/budgets/monthly-category-breakdown?year=YYYY
const getMonthlyCategoryBreakdown = async (req, res) => {
  try {
    const { year } = req.query;
    if (!year || !/^\d{4}$/.test(year)) {
      return res.status(400).json({ error: 'year must be a 4-digit integer' });
    }
    return res.json(await reportingMonthlyCategoryBreakdown(supabase, year));
  } catch (error) {
    console.error('getMonthlyCategoryBreakdown Error:', error);
    res.status(500).json({ error: error.message });
  }
};

module.exports = { getAnnualSummary, getMonthlyCategoryBreakdown };
