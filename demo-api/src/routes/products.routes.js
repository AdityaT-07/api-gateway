// =============================================================================
// products.routes.js — Route Definitions for /api/products
// =============================================================================
//
// WHAT: Maps HTTP methods and paths to product controller functions.
//
// WHY:  Same modular pattern as users.routes.js. Each resource gets its own
//       route file so you can find, read, and modify routes independently.
//
// HOW:  Mounted at '/api/products' in app.js. The '/' route here resolves
//       to GET /api/products.
// =============================================================================

const express = require('express');
const { getAllProducts } = require('../controllers/products.controller');

const router = express.Router();

// GET /api/products → getAllProducts controller
router.get('/', getAllProducts);

module.exports = router;
