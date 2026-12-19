// =============================================================================
// orders.routes.js — Route Definitions for /api/orders
// =============================================================================
//
// WHAT: Maps HTTP methods and paths to order controller functions.
//
// WHY:  POST /api/orders is the only endpoint that accepts a request body.
//       Having it in its own route file keeps the pattern consistent and
//       makes it easy to add middleware (e.g., auth) to order routes later.
//
// HOW:  Mounted at '/api/orders' in app.js. The POST '/' route here resolves
//       to POST /api/orders.
// =============================================================================

const express = require('express');
const { createOrder } = require('../controllers/orders.controller');

const router = express.Router();

// POST /api/orders → createOrder controller
router.post('/', createOrder);

module.exports = router;
