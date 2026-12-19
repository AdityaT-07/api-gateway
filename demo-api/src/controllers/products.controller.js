// =============================================================================
// products.controller.js — Handler Logic for Product Endpoints
// =============================================================================
//
// WHAT: Contains the functions that handle requests to /api/products routes.
//
// WHY:  Same pattern as users.controller.js. Each resource (users, products,
//       orders) gets its own controller to keep files focused and small.
//
// HOW:  Mock data is defined as a module-level constant. The handler reads
//       from it and returns JSON. When PostgreSQL is added, this constant
//       is replaced with a database query.
//
// INTERVIEW:
//   Q: How would you refactor this when adding a database?
//   A: Replace the in-memory array with an async function that queries
//      PostgreSQL. The controller function becomes async, and we use
//      try/catch for error handling. The route file doesn't change at all.
// =============================================================================

// --- Mock Data ---
const products = [
  { id: 101, name: 'Wireless Mouse', price: 29.99 },
  { id: 102, name: 'Mechanical Keyboard', price: 79.99 },
  { id: 103, name: 'USB-C Hub', price: 49.99 },
  { id: 104, name: 'Monitor Stand', price: 39.99 },
  { id: 105, name: '27" 4K Monitor', price: 349.99 }
];

/**
 * GET /api/products
 *
 * Returns the full list of mock products.
 *
 * Response: 200 OK
 * Body: { data: [ { id, name, price }, ... ] }
 */
const getAllProducts = (req, res) => {
  res.status(200).json({
    data: products
  });
};

module.exports = {
  getAllProducts
};
