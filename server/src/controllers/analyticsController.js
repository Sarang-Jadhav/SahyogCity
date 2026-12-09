/**
 * SahyogCity Backend — Analytics Controller
 *
 * Exposes municipal analytics and KPI aggregation REST endpoints.
 */

'use strict';

const analyticsService = require('../services/analyticsService');
const analyticsAssistantService = require('../services/analyticsAssistantService');

/**
 * GET /api/v1/analytics/overview or /api/v1/analytics/summary
 * Retrieves consolidated overview of KPIs, status, priority, and severity distributions.
 */
async function getOverview(req, res) {
  const data = await analyticsService.getAnalyticsOverview(req.query, req.user);
  return res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * GET /api/v1/analytics or /api/v1/analytics/consolidated
 * Retrieves complete consolidated analytics dataset (KPIs, categories, wards, departments, trends).
 */
async function getConsolidated(req, res) {
  const data = await analyticsService.getConsolidatedAnalytics(req.query, req.user);
  return res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * GET /api/v1/analytics/kpis
 * Retrieves core numerical KPIs only.
 */
async function getKpis(req, res) {
  const overview = await analyticsService.getAnalyticsOverview(req.query, req.user);
  return res.status(200).json({
    status: 'success',
    data: {
      filters: overview.filters,
      kpis: overview.kpis,
    },
  });
}

/**
 * GET /api/v1/analytics/categories
 * Retrieves complaint distribution and resolution performance by category.
 */
async function getCategories(req, res) {
  const data = await analyticsService.getCategoryAnalytics(req.query, req.user);
  return res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * GET /api/v1/analytics/wards
 * Retrieves complaint volume and resolution density by geographic ward.
 */
async function getWards(req, res) {
  const data = await analyticsService.getWardAnalytics(req.query, req.user);
  return res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * GET /api/v1/analytics/departments
 * Retrieves department workload, verification backlog, and SLA compliance metrics.
 */
async function getDepartments(req, res) {
  const data = await analyticsService.getDepartmentAnalytics(req.query, req.user);
  return res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * GET /api/v1/analytics/officers
 * Retrieves field officer workload roster and resolution efficiency.
 */
async function getOfficers(req, res) {
  const data = await analyticsService.getOfficerAnalytics(req.query, req.user);
  return res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * GET /api/v1/analytics/trends
 * Retrieves time-series trend analysis (intake vs resolution over time).
 */
async function getTrends(req, res) {
  const data = await analyticsService.getTrendsAnalytics(req.query, req.user);
  return res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * GET /api/v1/analytics/sla
 * Retrieves dedicated SLA compliance, breach breakdown, and performance metrics.
 */
async function getSla(req, res) {
  const data = await analyticsService.getSlaAnalytics(req.query, req.user);
  return res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * POST /api/v1/analytics/assistant
 * Controlled natural-language assistant query endpoint.
 */
async function askAssistant(req, res) {
  const result = await analyticsAssistantService.processAssistantQuery(req.body, req.user);
  return res.status(200).json({
    status: 'success',
    data: result,
  });
}

module.exports = {
  getOverview,
  getConsolidated,
  getKpis,
  getCategories,
  getWards,
  getDepartments,
  getOfficers,
  getTrends,
  getSla,
  askAssistant,
};
