// =============================================================================
// app.js — Gateway Application Configuration
// =============================================================================
//
// WHAT: Creates and configures the Express application for the API Gateway.
//
// WHY:  Separating app setup from server.listen() (in server.js) preserves testability.
//       This file defines the middleware pipeline:
//       1. Body parsing (express.json)
//       2. Request logging
//       3. Proxy route mounting
//       4. Gateway 404 handler (unknown gateway routes)
//       5. Global error handling (malformed JSON, unhandled exceptions)
//
// HOW:  Standard Express pipeline pattern adhering to AGENTS.md conventions.
// =============================================================================

const express = require('express');
const { checkConnection, isDatabaseUnavailableError } = require('./db/pool');
const projectRoutes = require('./routes/project.routes');
const apiKeyRoutes = require('./routes/apiKey.routes');
const proxyRoutes = require('./routes/proxy.routes');

const app = express();

// =============================================================================
// Middleware Pipeline
// =============================================================================

// Parse JSON request bodies
app.use(express.json());

// Request logging middleware (logs method + path only — NEVER headers/API keys)
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [GATEWAY] ${req.method} ${req.originalUrl}`);
  next();
});

// =============================================================================
// Routes
// =============================================================================

// Gateway readiness check (verifies PostgreSQL connectivity without exposing secrets)
app.get('/gateway/health', async (req, res) => {
  try {
    await checkConnection();
    return res.status(200).json({
      status: 'ok',
      service: 'api-gateway',
      database: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error(`[GATEWAY HEALTH] Database check failed: ${err.code || 'UNKNOWN'}`);
    return res.status(503).json({
      status: 'degraded',
      service: 'api-gateway',
      database: 'unavailable',
      timestamp: new Date().toISOString()
    });
  }
});

// Temporary Phase 2 management routes MUST be mounted before proxy wildcard routes
app.use('/api/projects', projectRoutes);
app.use('/api/keys', apiKeyRoutes);

// Mount proxy routes (/health public, /api/* protected by X-API-Key)
app.use('/', proxyRoutes);

// =============================================================================
// Error Handling
// =============================================================================

// 404 Handler for Unknown Gateway Routes
app.use((req, res) => {
  res.status(404).json({
    error: true,
    message: `Gateway route ${req.method} ${req.originalUrl} not found`,
    code: 'GATEWAY_ROUTE_NOT_FOUND'
  });
});

// Global Error Handler — never leak DB errors, hashes, or stack traces
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Handle malformed JSON request bodies
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: true,
      message: 'Invalid JSON in request body',
      code: 'INVALID_JSON'
    });
  }

  // Explicit application errors (validation, 404, 409)
  if (err.statusCode && err.statusCode < 500) {
    return res.status(err.statusCode).json({
      error: true,
      message: err.message,
      code: err.code || 'REQUEST_ERROR'
    });
  }

  // PostgreSQL constraint/syntax error codes (mapped without exposing SQL details)
  if (err.code === '23505') {
    return res.status(409).json({
      error: true,
      message: 'A record with the provided unique value already exists',
      code: 'CONFLICT'
    });
  }

  if (err.code === '23503') {
    return res.status(400).json({
      error: true,
      message: 'Referenced resource does not exist',
      code: 'INVALID_REFERENCE'
    });
  }

  if (err.code === '22P02') {
    return res.status(400).json({
      error: true,
      message: 'Invalid input format',
      code: 'INVALID_INPUT'
    });
  }

  if (isDatabaseUnavailableError(err)) {
    console.error(`[GATEWAY ERROR] Database unavailable: ${err.code || 'UNKNOWN'}`);
    return res.status(503).json({
      error: true,
      message: 'Database service temporarily unavailable',
      code: 'DATABASE_UNAVAILABLE'
    });
  }

  console.error(`[GATEWAY ERROR] ${err.code || err.name || 'INTERNAL'}`);
  return res.status(500).json({
    error: true,
    message: 'Internal gateway error',
    code: 'GATEWAY_INTERNAL_ERROR'
  });
});

module.exports = app;
