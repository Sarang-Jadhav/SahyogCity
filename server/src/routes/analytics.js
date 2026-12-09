/**
 * SahyogCity Backend — Analytics Routes
 *
 * Mounts at /api/v1/analytics
 *
 * All endpoints require authentication and staff authority (Officer, Department Head, Admin).
 * Department Heads and Officers are automatically scoped to their department.
 * Citizens receive HTTP 403 Forbidden.
 */

'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { requireStaff } = require('../middleware/rbac');
const { validateAnalyticsFilters } = require('../validators/analyticsValidator');
const { validateAssistantQuery } = require('../validators/analyticsAssistantValidator');
const analyticsController = require('../controllers/analyticsController');

const router = Router();

// Apply global authentication and staff RBAC middleware
router.use(authenticate);
router.use(requireStaff);
router.use(validateAnalyticsFilters);

/**
 * POST /api/v1/analytics/assistant
 * Natural-language municipal analytics assistant query endpoint.
 */
router.post('/assistant', validateAssistantQuery, analyticsController.askAssistant);

/**
 * GET /api/v1/analytics
 * Returns consolidated analytics report (KPIs, categories, wards, departments, trends).
 */
router.get('/', analyticsController.getConsolidated);

/**
 * GET /api/v1/analytics/overview & /api/v1/analytics/summary
 * Returns KPI overview, citizen satisfaction, and status/priority/severity breakdown.
 */
router.get('/overview', analyticsController.getOverview);
router.get('/summary', analyticsController.getOverview);

/**
 * GET /api/v1/analytics/kpis
 * Returns core numerical KPI metrics.
 */
router.get('/kpis', analyticsController.getKpis);

/**
 * GET /api/v1/analytics/categories
 * Returns complaint distribution and resolution performance by category.
 */
router.get('/categories', analyticsController.getCategories);

/**
 * GET /api/v1/analytics/wards
 * Returns complaint distribution by geographic ward.
 */
router.get('/wards', analyticsController.getWards);

/**
 * GET /api/v1/analytics/departments
 * Returns department workload, backlog, and SLA compliance metrics.
 */
router.get('/departments', analyticsController.getDepartments);

/**
 * GET /api/v1/analytics/officers
 * Returns field officer workload roster and resolution efficiency.
 */
router.get('/officers', analyticsController.getOfficers);

/**
 * GET /api/v1/analytics/trends
 * Returns time-series trend analysis (intake vs resolution over time).
 */
router.get('/trends', analyticsController.getTrends);

/**
 * GET /api/v1/analytics/sla
 * Returns detailed SLA compliance and breach metrics.
 */
router.get('/sla', analyticsController.getSla);

module.exports = router;
