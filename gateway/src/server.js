// =============================================================================
// server.js — Gateway HTTP Server Entry Point
// =============================================================================
//
// WHAT: Binds the Express application to an HTTP port and starts listening.
//
// WHY:  Separated from app.js so that tests or tooling can import the app
//       without automatically starting a network listener.
//
// HOW:  Reads PORT from process.env (default 5000) and displays active config.
// =============================================================================

const { config } = require('./config/env');
const app = require('./app');
const { TARGET_API_URL } = require('./services/proxy.service');
const { checkConnection, closePool } = require('./db/pool');

const PORT = config.port;

const server = app.listen(PORT, async () => {
  let dbStatus = 'not configured';
  if (config.databaseUrl) {
    try {
      await checkConnection();
      dbStatus = 'connected';
    } catch (err) {
      dbStatus = `unavailable (${err.code || 'error'})`;
    }
  }

  console.log(`
  ============================================
    Rate-Limited API Gateway
    Status:     Running
    Env:        ${config.nodeEnv}
    Port:       ${PORT}
    URL:        http://localhost:${PORT}
    Target API: ${TARGET_API_URL}
    PostgreSQL: ${dbStatus}
  ============================================
  `);

  if (config.nodeEnv !== 'production') {
    console.warn(
      '  [DEV NOTE] Temporary Phase 2 management routes (/api/projects, /api/keys) are enabled without JWT auth.'
    );
  }
});

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`\n[GATEWAY] Received ${signal}. Shutting down gracefully...`);

  server.close(async () => {
    try {
      await closePool();
      console.log('[GATEWAY] PostgreSQL pool closed. Exiting.');
      process.exit(0);
    } catch (err) {
      console.error(`[GATEWAY] Error closing PostgreSQL pool: ${err.code || err.message}`);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
