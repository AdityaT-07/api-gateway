// =============================================================================
// users.routes.js — Route Definitions for /api/users
// =============================================================================
//
// WHAT: Defines which HTTP methods and paths map to which controller functions
//       for the users resource.
//
// WHY:  Routes are the "address book" of the API. They map incoming requests
//       to the correct handler. Keeping routes separate from controllers means:
//       - You can see all endpoints for a resource at a glance
//       - You can add middleware (auth, validation) to specific routes later
//         without touching controller logic
//       - Routes are thin — they only "wire things up"
//
// HOW:  express.Router() creates a mini-router. We define routes on it, then
//       export it. In app.js, it's mounted at a path prefix:
//         app.use('/api/users', usersRoutes)
//       So a route defined as router.get('/') here becomes GET /api/users.
//
// ALTERNATIVES:
//   - Define routes directly in app.js. Works for 2-3 routes, but with
//     20+ routes across multiple resources, app.js becomes unreadable.
//   - Use a single routes/index.js that imports everything. Some projects
//     do this. We keep per-resource files for clarity.
//
// INTERVIEW:
//   Q: What is an Express Router?
//   A: A Router is a mini Express application that handles its own set of
//      routes and middleware. It can be mounted at a path prefix using
//      app.use(). This is how Express achieves modular routing.
// =============================================================================

const express = require('express');
const { getAllUsers } = require('../controllers/users.controller');

const router = express.Router();

// GET /api/users → getAllUsers controller
router.get('/', getAllUsers);

// FUTURE: When we add PostgreSQL, we might add:
//   GET    /api/users/:id  → getUserById
//   POST   /api/users      → createUser
//   PUT    /api/users/:id  → updateUser
//   DELETE /api/users/:id  → deleteUser

module.exports = router;
