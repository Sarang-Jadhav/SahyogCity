/**
 * SahyogCity Backend — Entry Point
 *
 * Starts the HTTP server, attaches Socket.IO, initializes the AI background worker
 * and reliability recovery sweepers.
 * Handles graceful shutdown on SIGTERM/SIGINT.
 */

'use strict';

require('./config/env');

const http = require('http');
const app = require('./app');
const config = require('./config/index');

const PORT = config.PORT || 3000;

// Fail fast if required security configuration (such as JWT signing secrets) is missing or insecure
config.validateSecurityConfig();

// Create HTTP server
const server = http.createServer(app);

const { initRealtime } = require('./realtime');
const { startWorker: startAIWorker, stopWorker: stopAIWorker } = require('./workers/aiWorker');
const { startRecoverySweeper, stopRecoverySweeper } = require('./services/aiRecoveryService');

// ─────────────────────────────────────────────────────────────────────────────
// Socket.IO Realtime Infrastructure (Phase 8A)
// Namespace: /realtime
// ─────────────────────────────────────────────────────────────────────────────
const { io, realtimeNamespace } = initRealtime(server);

// ─────────────────────────────────────────────────────────────────────────────
// Start server
// ─────────────────────────────────────────────────────────────────────────────
server.listen(PORT, '0.0.0.0', () => {
  console.log('╔════════════════════════════════════════════════════╗');
  console.log('║         SahyogCity Backend — Phase 9I              ║');
  console.log('╚════════════════════════════════════════════════════╝');
  console.log(`[Server]    Listening on port ${PORT}`);
  console.log(`[Server]    Environment: ${config.NODE_ENV}`);
  console.log(`[Server]    Health endpoint: http://0.0.0.0:${PORT}/health`);
  console.log(`[Database]  Connecting to: ${config.DATABASE_URL ? '(configured)' : 'NOT CONFIGURED'}`);
  console.log(`[Redis]     URL: ${config.REDIS_URL}`);
  console.log(`[MinIO]     Endpoint: ${config.MINIO_ENDPOINT}:${config.MINIO_PORT}`);
  console.log(`[AI]        Service URL: ${config.AI_SERVICE_URL}`);
  console.log(`[Socket.IO] Namespace: /realtime`);

  // Start background AI worker consumer (Phase 9H / 9I)
  try {
    startAIWorker();
  } catch (workerErr) {
    console.error('[Server] Failed to start AI background worker:', workerErr.message);
  }

  // Start background AI recovery and reconciliation sweepers (Phase 9I)
  try {
    startRecoverySweeper();
  } catch (sweeperErr) {
    console.error('[Server] Failed to start AI recovery sweeper:', sweeperErr.message);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Graceful shutdown
// ─────────────────────────────────────────────────────────────────────────────
function shutdown(signal) {
  console.log(`\n[Server] ${signal} received. Shutting down gracefully...`);
  try {
    stopAIWorker();
  } catch (_) {}
  try {
    stopRecoverySweeper();
  } catch (_) {}
  server.close(() => {
    console.log('[Server] HTTP server closed.');
    process.exit(0);
  });
  // Force exit after 10 seconds if something hangs
  setTimeout(() => {
    console.error('[Server] Forced exit after timeout.');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason, promise) => {
  console.error('[Server] Unhandled promise rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught exception:', err);
  process.exit(1);
});
