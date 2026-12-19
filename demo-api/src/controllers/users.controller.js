// =============================================================================
// users.controller.js — Handler Logic for User Endpoints
// =============================================================================
//
// WHAT: Contains the functions that handle requests to /api/users routes.
//       Each function receives (req, res) and sends a response.
//
// WHY:  Controllers hold the "business logic" — deciding WHAT to return.
//       Routes decide WHICH controller to call based on HTTP method and path.
//       This separation makes code easier to test, read, and maintain.
//
// HOW:  Each function is an Express "route handler". Express calls it with
//       the request object (req) and response object (res). The handler
//       reads from req (params, query, body) and writes to res (status, json).
//
// ALTERNATIVES:
//   - Inline handlers in the route file. Works for tiny APIs, but mixing
//     routing with logic gets messy as endpoints grow.
//   - Add a "service" layer between controller and data. Overkill here,
//     but common in larger apps (controller → service → repository/database).
//
// INTERVIEW:
//   Q: What is the difference between a route and a controller?
//   A: A route defines the HTTP method + URL pattern. A controller contains
//      the logic that runs when that route is matched. Routes are the "address",
//      controllers are the "handler at that address".
// =============================================================================

// --- Mock Data ---
// WHAT: In-memory array of fake users.
// WHY:  We don't have PostgreSQL connected yet (that's Phase 1).
//       Mock data lets us build and test the API layer independently.
//       When we add PostgreSQL later, we replace this array with a DB query.
// INTERVIEW: "Why use mock data instead of connecting to a database immediately?"
//            Answer: Separation of concerns. Build and test the HTTP layer first,
//            then add persistence. This also lets the Demo API run with zero
//            external dependencies.
const users = [
  { id: 1, name: 'Aarav Sharma', email: 'aarav.sharma@example.com' },
  { id: 2, name: 'Priya Patel', email: 'priya.patel@example.com' },
  { id: 3, name: 'Rohan Mehta', email: 'rohan.mehta@example.com' },
  { id: 4, name: 'Sneha Gupta', email: 'sneha.gupta@example.com' },
  { id: 5, name: 'Vikram Singh', email: 'vikram.singh@example.com' }
];

/**
 * GET /api/users
 *
 * Returns the full list of mock users.
 *
 * Response: 200 OK
 * Body: { data: [ { id, name, email }, ... ] }
 */
const getAllUsers = (req, res) => {
  res.status(200).json({
    data: users
  });
};

module.exports = {
  getAllUsers
};
