// =============================================================================
// proxy.routes.js — Gateway Routing Definitions
// =============================================================================
//
// WHAT: Maps gateway endpoints to the proxy controller.
//
// WHY:  Defines which URL paths the API Gateway accepts and forwards to the target API.
//       Requests matching these routes are passed to handleProxy.
//       Requests NOT matching these paths fall through to the Gateway's 404 handler.
//
// HOW:  Uses express.Router().
//       - router.all('/health', handleProxy): Forwards health checks for all HTTP methods.
//       - router.all('/api*', handleProxy): Forwards all API resource requests (/api/users, etc.).
//
// INTERVIEW:
//   Q: Why use router.all() instead of router.get() or router.post()?
//   A: An API Gateway acts as a reverse proxy for multiple HTTP methods (GET, POST, PUT, DELETE).
//      Using router.all() allows the gateway to receive any HTTP method and forward it
//      transparently without hardcoding every method-route combination.
// =============================================================================

const express = require('express');
const { handleProxy } = require('../controllers/proxy.controller');
const { apiKeyAuth } = require('../middleware/apiKeyAuth.middleware');

const router = express.Router();

// Public health check endpoint (forwarded to target API without API key)
router.all('/health', handleProxy);

// Protected API proxy routes: require valid, non-revoked X-API-Key
router.all('/api', apiKeyAuth, handleProxy);
router.all('/api/*', apiKeyAuth, handleProxy);

module.exports = router;
