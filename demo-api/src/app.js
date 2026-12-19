// =============================================================================
// app.js — Express Application Configuration
// =============================================================================
//
// WHAT: This file creates and configures the Express application.
//       It sets up middleware and mounts all route files.
//
// WHY:  We separate the Express "app" from the HTTP "server" (server.js).
//       This separation lets us:
//       1. Import the app into tests without starting an HTTP server
//       2. Keep server startup logic (port, listening) separate from app logic
//       3. Follow a pattern used by almost every production Express project
//
// HOW:  express() creates an application object. We attach middleware to it
//       (functions that run on every request), then attach route handlers.
//       Requests flow through middleware in the ORDER they are registered.
//
// ALTERNATIVES:
//   - Put everything in one file (server.js). Simpler for tiny projects,
//     but becomes messy quickly and prevents testability.
//   - Use a framework like Fastify or Koa. Express is the most widely-known
//     and interview-relevant Node.js framework.
//
// INTERVIEW:
//   Q: Why separate app.js from server.js?
//   A: Testability and separation of concerns. The app handles routing/middleware,
//      the server handles listening on a port. Tests can import the app without
//      binding to a port.
// =============================================================================

const express = require('express');

// Import route modules
const usersRoutes = require('./routes/users.routes');
const productsRoutes = require('./routes/products.routes');
const ordersRoutes = require('./routes/orders.routes');

// Create the Express application
const app = express();

// =============================================================================
// Middleware
// =============================================================================

// --- JSON Body Parser ---
// WHAT: Parses incoming request bodies with JSON content type.
// WHY:  POST /api/orders sends JSON in the request body. Without this,
//       req.body would be undefined.
// HOW:  Express checks the Content-Type header. If it's application/json,
//       it reads the raw body stream, parses it with JSON.parse(), and
//       attaches the result to req.body.
// INTERVIEW: "What happens if you forget app.use(express.json())?"
//            Answer: req.body is undefined for JSON POST requests.
app.use(express.json());

// --- Request Logger ---
// WHAT: Logs every incoming request to the console.
// WHY:  During development, seeing each request helps debug issues.
//       In production, you'd use a proper logging library (winston, pino).
// HOW:  This is a custom middleware function. Express calls it for every
//       request. We log the method and URL, then call next() to pass
//       control to the next middleware or route handler.
// ALTERNATIVES:
//   - morgan: Popular HTTP request logger middleware. We skip it to avoid
//     an unnecessary dependency for this simple demo.
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.url}`);
  next();
});

// =============================================================================
// Routes
// =============================================================================

// --- Health Check ---
// WHAT: A simple endpoint that confirms the API is running.
// WHY:  Health checks are used by load balancers, monitoring tools, and
//       our API Gateway to verify that the target service is alive.
// HOW:  Returns a 200 OK with a JSON body. No middleware, no controller —
//       it's simple enough to define inline.
// INTERVIEW: "Why do APIs have health check endpoints?"
//            Answer: So load balancers and orchestrators can detect if a
//            service is down and stop routing traffic to it.
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'demo-api',
    timestamp: new Date().toISOString()
  });
});

// Mount resource routes
// WHAT: Each app.use() call mounts a router at a path prefix.
// WHY:  Keeps route definitions modular. Each resource (users, products, orders)
//       has its own file. The prefix '/api/users' means every route defined
//       in usersRoutes is relative to that path.
// HOW:  Express routers are "mini-applications" that handle their own routes.
//       When a request matches the prefix, Express delegates to the router.
app.use('/api/users', usersRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/orders', ordersRoutes);

// =============================================================================
// Error Handling
// =============================================================================

// --- 404 Handler (Unknown Route) ---
// WHAT: Catches any request that didn't match a defined route.
// WHY:  Without this, Express returns an HTML error page by default.
//       APIs should return JSON errors, not HTML.
// HOW:  This middleware is registered AFTER all routes. If no route matched,
//       Express falls through to here.
// INTERVIEW: "Why is the 404 handler registered last?"
//            Answer: Express processes middleware/routes in registration order.
//            If this were first, it would catch everything.
app.use((req, res) => {
  res.status(404).json({
    error: true,
    message: `Route ${req.method} ${req.url} not found`,
    code: 'ROUTE_NOT_FOUND'
  });
});

// --- Global Error Handler ---
// WHAT: Catches any errors thrown or passed via next(err) in route handlers.
// WHY:  Prevents the server from crashing on unhandled errors and returns
//       a consistent JSON error response.
// HOW:  Express recognizes a middleware with 4 parameters (err, req, res, next)
//       as an error-handling middleware. It only runs when an error is passed.
// NOTE: The 'next' parameter MUST be included even though we don't use it.
//       Express uses the function's .length (parameter count) to identify
//       error handlers. Without it, this would be treated as a normal middleware.
// INTERVIEW: "How does Express distinguish error-handling middleware from
//            regular middleware?"
//            Answer: Error-handling middleware has exactly 4 parameters.
//            Express checks the function's argument count.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(`[ERROR] ${err.message}`);

  // Handle JSON parse errors (malformed request body)
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: true,
      message: 'Invalid JSON in request body',
      code: 'INVALID_JSON'
    });
  }

  // Generic server error
  res.status(err.status || 500).json({
    error: true,
    message: err.message || 'Internal server error',
    code: 'INTERNAL_ERROR'
  });
});

module.exports = app;
