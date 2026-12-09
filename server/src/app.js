/**
 * SahyogCity Backend — Express Application
 *
 * Sets up middleware, routes, and error handlers.
 * Socket.IO is attached in index.js (needs the HTTP server).
 *
 * Phase 1: health endpoint only.
 * Later phases will add API routes under /api/v1.
 */

'use strict';

require('./config/env');
require('express-async-errors');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const config = require('./config/index');
const healthRouter = require('./routes/health');
const authRouter = require('./routes/auth');
const usersRouter = require('./routes/users');
const officersRouter = require('./routes/officers');
const categoriesRouter = require('./routes/categories');
const complaintsRouter = require('./routes/complaints');
const mediaRouter = require('./routes/media');
const aiRouter = require('./routes/ai');
const analyticsRouter = require('./routes/analytics');
const departmentsRouter = require('./routes/departments');
const wardsRouter = require('./routes/wards');
const slaRouter = require('./routes/sla');
const configRouter = require('./routes/config');
const auditRouter = require('./routes/audit');
const notificationsRouter = require('./routes/notifications');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// ─────────────────────────────────────────────────────────────────────────────
// Security middleware
// ─────────────────────────────────────────────────────────────────────────────
app.use(helmet());

// ─────────────────────────────────────────────────────────────────────────────
// CORS
// Allows only the configured frontend origin.
// Additional origins can be added via CORS_ORIGIN if needed.
// ─────────────────────────────────────────────────────────────────────────────
app.use(cors({
  origin: config.CORS_ORIGIN,
  credentials: true,
}));

// ─────────────────────────────────────────────────────────────────────────────
// Request logging
// ─────────────────────────────────────────────────────────────────────────────
app.use(morgan(config.NODE_ENV === 'development' ? 'dev' : 'combined'));

// ─────────────────────────────────────────────────────────────────────────────
// Body parsers
// ─────────────────────────────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ─────────────────────────────────────────────────────────────────────────────
// Routes
// ─────────────────────────────────────────────────────────────────────────────

// Health check — available without authentication at /health
app.use('/health', healthRouter);
// Also available as /api/v1/health for API clients
app.use('/api/v1/health', healthRouter);

// Authentication API (Phase 3B)
app.use('/api/v1/auth', authRouter);

// User Management API (Phase 3D)
app.use('/api/v1/users', usersRouter);

// Officer Management API (Phase 3D)
app.use('/api/v1/officers', officersRouter);

// Category API (Phase 4B)
app.use('/api/v1/categories', categoriesRouter);

// Complaint Core API (Phase 4B)
app.use('/api/v1/complaints', complaintsRouter);

// Media Management & Streaming API (Phase 5B)
app.use('/api/v1/media', mediaRouter);

// AI Analysis & Reanalysis API (Phase 9H)
app.use('/api/v1/ai', aiRouter);

// Analytics & KPI Reporting API (Phase 11)
app.use('/api/v1/analytics', analyticsRouter);

// Department Management API (Phase 11)
app.use('/api/v1/departments', departmentsRouter);

// Ward Management API (Phase 11)
app.use('/api/v1/wards', wardsRouter);

// SLA Rules Management API (Phase 11)
app.use('/api/v1/sla-rules', slaRouter);
app.use('/api/v1/sla', slaRouter);

// Platform Configuration API (Phase 11)
app.use('/api/v1/config', configRouter);
app.use('/api/v1/admin/config', configRouter);

// Platform Audit & Activity API (Phase 11)
app.use('/api/v1/audit', auditRouter);
app.use('/api/v1/audit/logs', auditRouter);

// In-App Notifications API (Phase 12F)
app.use('/api/v1/notifications', notificationsRouter);


// ─────────────────────────────────────────────────────────────────────────────
// 404 handler — must come after all routes
// ─────────────────────────────────────────────────────────────────────────────
app.use(notFound);

// ─────────────────────────────────────────────────────────────────────────────
// Global error handler — must be the last middleware
// ─────────────────────────────────────────────────────────────────────────────
app.use(errorHandler);

module.exports = app;
