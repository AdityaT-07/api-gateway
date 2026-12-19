// =============================================================================
// db/pool.js — PostgreSQL Connection Pool
// =============================================================================
//
// WHAT: Manages a reusable pool of PostgreSQL connections via `pg.Pool`.
//
// WHY:  Opening a brand-new TCP + auth connection to PostgreSQL on every HTTP
//       request adds latency and exhausts database connection limits under load.
//       A connection pool keeps a bounded set of connections open and reuses
//       them across concurrent requests.
//
// HOW:  The pool is created lazily on first use (so unit tests that don't touch
//       the database never fail on missing DATABASE_URL). All queries MUST use
//       parameterized placeholders ($1, $2, ...) to prevent SQL injection.
// =============================================================================

const { Pool } = require('pg');
const { config, requireDatabaseUrl } = require('../config/env');

let pool = null;

/**
 * Returns the shared pg.Pool instance, initializing it lazily on first call.
 */
function getPool() {
  if (pool) {
    return pool;
  }

  const connectionString = requireDatabaseUrl();

  pool = new Pool({
    connectionString,
    max: config.dbPoolMax,
    idleTimeoutMillis: config.dbIdleTimeoutMs,
    connectionTimeoutMillis: config.dbConnectionTimeoutMs
  });

  // Catch errors on idle clients so they do not crash the Node.js process
  pool.on('error', (err) => {
    console.error('[DB POOL ERROR] Unexpected error on idle PostgreSQL client:', err.code || err.message);
  });

  return pool;
}

/**
 * Executes a parameterized SQL query against the shared connection pool.
 *
 * @param {string} text - SQL query with $1, $2, ... placeholders
 * @param {Array} [params] - Parameter values bound safely by PostgreSQL
 */
async function query(text, params) {
  return getPool().query(text, params);
}

/**
 * Verifies database connectivity with a lightweight query.
 * Does NOT leak connection strings or passwords in errors.
 */
async function checkConnection() {
  const result = await query('SELECT 1 AS ok');
  return result.rows[0]?.ok === 1;
}

/**
 * Gracefully drains and closes all pooled connections (for shutdown / scripts).
 */
async function closePool() {
  if (!pool) {
    return;
  }
  const activePool = pool;
  pool = null;
  await activePool.end();
}

/**
 * Returns true if the error represents PostgreSQL unavailability or bad config.
 */
function isDatabaseUnavailableError(err) {
  if (!err) return false;
  const unavailableCodes = new Set([
    'MISSING_DATABASE_URL',
    'ECONNREFUSED',
    'ENOTFOUND',
    'EAI_AGAIN',
    'ETIMEDOUT',
    '57P01', // admin_shutdown
    '57P02', // crash_shutdown
    '57P03', // cannot_connect_now
    '08001', // sqlclient_unable_to_establish_sqlconnection
    '08006'  // connection_failure
  ]);
  return unavailableCodes.has(err.code);
}

module.exports = {
  getPool,
  query,
  checkConnection,
  closePool,
  isDatabaseUnavailableError
};
