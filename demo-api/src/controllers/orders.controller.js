// =============================================================================
// orders.controller.js — Handler Logic for Order Endpoints
// =============================================================================
//
// WHAT: Contains the function that handles POST /api/orders.
//       This is the only endpoint that accepts a request body.
//
// WHY:  Demonstrates how to handle POST requests: reading req.body, validating
//       required fields, and returning appropriate status codes.
//
// HOW:  1. Read the JSON body from req.body (parsed by express.json() middleware)
//       2. Validate that required fields exist and have valid values
//       3. Check that the userId and productId reference existing mock data
//       4. "Create" an order (in-memory — just build a response object)
//       5. Return 201 Created with the order details
//
// ALTERNATIVES:
//   - Skip validation entirely. The task says "simple", but skipping validation
//     means any garbage data is accepted. Basic validation is good practice.
//   - Use a validation library (Joi, Zod, express-validator). Overkill for
//     3 fields, but we'd use one if the API had many endpoints with complex
//     validation rules.
//
// INTERVIEW:
//   Q: Why return 201 instead of 200 for a POST that creates a resource?
//   A: HTTP 201 (Created) specifically means "the request succeeded and a new
//      resource was created." It's more semantically accurate than 200 (OK).
//      REST APIs use specific status codes to communicate what happened.
//
//   Q: Why validate on the server even if the client validates?
//   A: Client-side validation can be bypassed (curl, Postman, malicious users).
//      Server-side validation is the source of truth. Never trust client input.
// =============================================================================

// Import mock data to validate against
// WHAT: We reference the users and products arrays to check if IDs exist.
// WHY:  A real app would query the DB. Here we validate against mock data
//       to demonstrate the concept of referential integrity checking.
const users = [
  { id: 1, name: 'Aarav Sharma' },
  { id: 2, name: 'Priya Patel' },
  { id: 3, name: 'Rohan Mehta' },
  { id: 4, name: 'Sneha Gupta' },
  { id: 5, name: 'Vikram Singh' }
];

const products = [
  { id: 101, name: 'Wireless Mouse', price: 29.99 },
  { id: 102, name: 'Mechanical Keyboard', price: 79.99 },
  { id: 103, name: 'USB-C Hub', price: 49.99 },
  { id: 104, name: 'Monitor Stand', price: 39.99 },
  { id: 105, name: '27" 4K Monitor', price: 349.99 }
];

// Simple counter to generate order IDs
// WHAT: Increments each time an order is created.
// WHY:  In a real app, the database generates IDs (auto-increment or UUID).
//       This simulates that behavior for mock data.
let nextOrderId = 1;

/**
 * POST /api/orders
 *
 * Creates a new order from the request body.
 *
 * Expected body: { userId: number, productId: number, quantity: number }
 *
 * Validation:
 *   - userId, productId, quantity are required
 *   - All must be numbers
 *   - quantity must be a positive integer
 *   - userId must reference an existing mock user
 *   - productId must reference an existing mock product
 *
 * Response: 201 Created
 * Body: { data: { id, userId, productId, quantity, totalPrice, createdAt } }
 */
const createOrder = (req, res) => {
  const { userId, productId, quantity } = req.body;

  // --- Validate required fields ---
  // WHAT: Check that all three fields exist in the request body.
  // WHY:  Missing fields would cause undefined behavior downstream.
  //       Returning a clear error message helps the API consumer fix their request.
  // HOW:  We check each field individually so the error message names the
  //       specific missing field. A generic "invalid request" is unhelpful.
  const errors = [];

  if (userId === undefined || userId === null) {
    errors.push('userId is required');
  }
  if (productId === undefined || productId === null) {
    errors.push('productId is required');
  }
  if (quantity === undefined || quantity === null) {
    errors.push('quantity is required');
  }

  if (errors.length > 0) {
    return res.status(400).json({
      error: true,
      message: errors.join(', '),
      code: 'MISSING_FIELDS'
    });
  }

  // --- Validate field types ---
  // WHAT: Ensure all fields are numbers.
  // WHY:  JSON allows any type. Someone could send { userId: "hello" }.
  //       Type-checking prevents nonsensical data from being processed.
  if (typeof userId !== 'number' || typeof productId !== 'number' || typeof quantity !== 'number') {
    return res.status(400).json({
      error: true,
      message: 'userId, productId, and quantity must be numbers',
      code: 'INVALID_FIELD_TYPE'
    });
  }

  // --- Validate quantity ---
  if (!Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({
      error: true,
      message: 'quantity must be a positive integer',
      code: 'INVALID_QUANTITY'
    });
  }

  // --- Validate references ---
  // WHAT: Check that the userId and productId exist in our mock data.
  // WHY:  In a real app, this would be a foreign key constraint in the database.
  //       Here we simulate it to demonstrate input validation concepts.
  const user = users.find((u) => u.id === userId);
  if (!user) {
    return res.status(404).json({
      error: true,
      message: `User with id ${userId} not found`,
      code: 'USER_NOT_FOUND'
    });
  }

  const product = products.find((p) => p.id === productId);
  if (!product) {
    return res.status(404).json({
      error: true,
      message: `Product with id ${productId} not found`,
      code: 'PRODUCT_NOT_FOUND'
    });
  }

  // --- Create the order ---
  const order = {
    id: nextOrderId++,
    userId,
    productId,
    quantity,
    totalPrice: parseFloat((product.price * quantity).toFixed(2)),
    createdAt: new Date().toISOString()
  };

  // Return 201 Created
  // WHAT: 201 means "a new resource was successfully created".
  // WHY:  More specific than 200. REST convention for resource creation.
  res.status(201).json({
    data: order
  });
};

module.exports = {
  createOrder
};
