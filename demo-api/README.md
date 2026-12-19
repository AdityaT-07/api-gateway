# Demo API

> A simple Node.js + Express API that acts as the **target backend** for the API Gateway. This is the service that the gateway will proxy requests **to** during development, testing, and demonstrations.

---

## Table of Contents

- [What Is This?](#what-is-this)
- [Why Does This Project Need a Demo API?](#why-does-this-project-need-a-demo-api)
- [Why Mock/In-Memory Data?](#why-mockin-memory-data)
- [Why Not PostgreSQL Yet?](#why-not-postgresql-yet)
- [How It Fits in the Architecture](#how-it-fits-in-the-architecture)
- [Available Endpoints](#available-endpoints)
- [Getting Started](#getting-started)
- [Example Requests and Responses](#example-requests-and-responses)
- [Project Structure](#project-structure)
- [Key Concepts](#key-concepts)
- [Interview Questions](#interview-questions)

---

## What Is This?

The Demo API is a simple REST API with a few endpoints that return mock data. It exists so that our API Gateway has a **controlled, predictable backend** to forward requests to.

In the final architecture:

```
Client → API Gateway → Demo API (this service)
```

The gateway receives a request, validates the API key, checks rate limits, and then **proxies** the request to this Demo API. The Demo API processes it and sends the response back through the gateway to the client.

---

## Why Does This Project Need a Demo API?

1. **We need a target to proxy to.** The API Gateway's job is to forward requests to a backend service. Without a backend, there's nothing to forward to.

2. **We control both sides.** By owning both the gateway and the target API, we can test edge cases: slow responses, errors, specific status codes — without depending on an external service.

3. **Interview demonstrations.** During interviews, we can start both services and demonstrate the full request flow live, without needing internet access or third-party APIs.

4. **Independent development.** We can build and test the Demo API before the gateway exists, and build the gateway before PostgreSQL exists. Each piece works independently.

---

## Why Mock/In-Memory Data?

We use hardcoded arrays of objects instead of a real database because:

- **Zero external dependencies.** The Demo API starts with just `node src/server.js`. No database setup, no connection strings, no migrations.
- **Focus on the HTTP layer.** This phase is about learning Express, routes, controllers, middleware, and HTTP concepts — not database queries.
- **Speed of development.** We skip the database setup overhead and build the API layer immediately.
- **Easy to replace.** When PostgreSQL is added (Phase 1), we swap the hardcoded arrays with `pool.query()` calls. The routes and HTTP behavior don't change.

> **Important:** In-memory data resets every time the server restarts. This is intentional — the Demo API is a testing tool, not a production data store.

---

## Why Not PostgreSQL Yet?

PostgreSQL is planned for Phase 1 of the project. We're deliberately building in layers:

1. **Phase 0:** Architecture and documentation (done)
2. **Phase 0.5 (this):** Demo API with mock data — proves Express works
3. **Phase 1:** PostgreSQL schema and connection
4. **Phase 2:** Backend API with auth, projects, API keys

Each phase builds on the previous one. Jumping straight to PostgreSQL would mean debugging Express routing issues AND database connection issues at the same time. By building the HTTP layer first with mock data, we isolate problems.

---

## How It Fits in the Architecture

```
┌──────────────────────────────────────────────────────────┐
│                    Full Architecture                      │
│                                                          │
│  [Developer Browser]                                     │
│         │                                                │
│         ▼                                                │
│  [React Frontend] ──► [Backend API] ──► [PostgreSQL]     │
│                                                          │
│  [Client App / curl / Postman]                           │
│         │                                                │
│         ▼                                                │
│  [API Gateway] ──► [Demo API] ◄── THIS SERVICE           │
│         │              (port 6000)                        │
│         │                                                │
│         ▼                                                │
│  [Redis] (rate limiting state)                           │
└──────────────────────────────────────────────────────────┘
```

The Demo API runs on **port 6000**. It is independent of all other services and can be started, tested, and developed on its own.

---

## Available Endpoints

| Method | Path             | Description                        | Status Code |
|--------|------------------|------------------------------------|-------------|
| GET    | `/health`        | Health check — is the API running? | 200         |
| GET    | `/api/users`     | Returns a list of mock users       | 200         |
| GET    | `/api/products`  | Returns a list of mock products    | 200         |
| POST   | `/api/orders`    | Creates a mock order               | 201         |

### Error Responses

| Scenario                          | Status Code | Error Code           |
|-----------------------------------|-------------|----------------------|
| Unknown route                     | 404         | `ROUTE_NOT_FOUND`    |
| Malformed JSON in request body    | 400         | `INVALID_JSON`       |
| Missing required fields (orders)  | 400         | `MISSING_FIELDS`     |
| Wrong field types (orders)        | 400         | `INVALID_FIELD_TYPE` |
| Invalid quantity (orders)         | 400         | `INVALID_QUANTITY`   |
| User ID not found (orders)        | 404         | `USER_NOT_FOUND`     |
| Product ID not found (orders)     | 404         | `PRODUCT_NOT_FOUND`  |
| Unhandled server error            | 500         | `INTERNAL_ERROR`     |

All error responses follow this shape:
```json
{
  "error": true,
  "message": "Human-readable description of the problem",
  "code": "MACHINE_READABLE_ERROR_CODE"
}
```

---

## Getting Started

### Prerequisites

- **Node.js 18+** (this project uses v24.16.0)
- **npm** (comes with Node.js)

### Install Dependencies

```bash
cd demo-api
npm install
```

This installs only one dependency: **Express** (the web framework).

### Start the Server

```bash
npm start
```

The server starts on `http://localhost:6000`.

### Start in Development Mode (Auto-Restart on File Changes)

```bash
npm run dev
```

Uses Node.js's built-in `--watch` flag (requires Node 18+). No extra dependencies needed.

---

## Example Requests and Responses

### GET /health

```bash
curl http://localhost:6000/health
```

Response (200 OK):
```json
{
  "status": "ok",
  "service": "demo-api",
  "timestamp": "2026-09-19T18:30:39.899Z"
}
```

### GET /api/users

```bash
curl http://localhost:6000/api/users
```

Response (200 OK):
```json
{
  "data": [
    { "id": 1, "name": "Aarav Sharma", "email": "aarav.sharma@example.com" },
    { "id": 2, "name": "Priya Patel", "email": "priya.patel@example.com" },
    { "id": 3, "name": "Rohan Mehta", "email": "rohan.mehta@example.com" },
    { "id": 4, "name": "Sneha Gupta", "email": "sneha.gupta@example.com" },
    { "id": 5, "name": "Vikram Singh", "email": "vikram.singh@example.com" }
  ]
}
```

### GET /api/products

```bash
curl http://localhost:6000/api/products
```

Response (200 OK):
```json
{
  "data": [
    { "id": 101, "name": "Wireless Mouse", "price": 29.99 },
    { "id": 102, "name": "Mechanical Keyboard", "price": 79.99 },
    { "id": 103, "name": "USB-C Hub", "price": 49.99 },
    { "id": 104, "name": "Monitor Stand", "price": 39.99 },
    { "id": 105, "name": "27\" 4K Monitor", "price": 349.99 }
  ]
}
```

### POST /api/orders (Success)

```bash
curl -X POST http://localhost:6000/api/orders \
  -H "Content-Type: application/json" \
  -d '{"userId": 1, "productId": 101, "quantity": 2}'
```

Response (201 Created):
```json
{
  "data": {
    "id": 1,
    "userId": 1,
    "productId": 101,
    "quantity": 2,
    "totalPrice": 59.98,
    "createdAt": "2026-09-19T18:31:11.904Z"
  }
}
```

### POST /api/orders (Validation Error — Missing Fields)

```bash
curl -X POST http://localhost:6000/api/orders \
  -H "Content-Type: application/json" \
  -d '{}'
```

Response (400 Bad Request):
```json
{
  "error": true,
  "message": "userId is required, productId is required, quantity is required",
  "code": "MISSING_FIELDS"
}
```

### POST /api/orders (Invalid User ID)

```bash
curl -X POST http://localhost:6000/api/orders \
  -H "Content-Type: application/json" \
  -d '{"userId": 999, "productId": 101, "quantity": 2}'
```

Response (404 Not Found):
```json
{
  "error": true,
  "message": "User with id 999 not found",
  "code": "USER_NOT_FOUND"
}
```

### Unknown Route

```bash
curl http://localhost:6000/nonexistent
```

Response (404 Not Found):
```json
{
  "error": true,
  "message": "Route GET /nonexistent not found",
  "code": "ROUTE_NOT_FOUND"
}
```

---

## Project Structure

```
demo-api/
├── src/
│   ├── controllers/
│   │   ├── users.controller.js      # Handler logic for user endpoints
│   │   ├── products.controller.js   # Handler logic for product endpoints
│   │   └── orders.controller.js     # Handler logic + validation for orders
│   ├── routes/
│   │   ├── users.routes.js          # GET /api/users route definition
│   │   ├── products.routes.js       # GET /api/products route definition
│   │   └── orders.routes.js         # POST /api/orders route definition
│   ├── app.js                       # Express app config, middleware, route mounting
│   └── server.js                    # HTTP server entry point (starts listening)
├── package.json                     # Dependencies and npm scripts
├── node_modules/                    # Installed packages (git-ignored)
└── README.md                        # This file
```

### Why this structure?

| Separation | Purpose |
|---|---|
| `server.js` vs `app.js` | Testability. Import app without starting a server. |
| `routes/` vs `controllers/` | Routes define the URL mapping. Controllers define the logic. Change one without touching the other. |
| One file per resource | Find code quickly. `users.routes.js` handles all user routes. |

---

## Key Concepts

### 1. Express Application

**What:** Express is a minimal Node.js web framework. `express()` creates an application object that handles HTTP requests.

**Why:** It provides routing, middleware support, and request/response helpers. You *could* use Node's raw `http` module, but Express handles URL parsing, body parsing, and route matching for you.

**Interview:** "Why use Express instead of Node's built-in http module?" — Express adds routing, middleware, and developer ergonomics. The raw http module gives you a single callback for ALL requests.

### 2. Routes

**What:** Routes map an HTTP method + URL path to a handler function. `router.get('/', handler)` means "when a GET request arrives at this path, run this function."

**Why:** Without routes, you'd write one giant if/else chain checking `req.method` and `req.url`. Routes make this declarative and readable.

**Interview:** "What is RESTful routing?" — REST uses HTTP methods (GET, POST, PUT, DELETE) to represent operations on resources identified by URLs.

### 3. Controllers

**What:** Functions that contain the business logic for handling a request. They receive `(req, res)` and decide what response to send.

**Why:** Separating controllers from routes means you can change the URL structure without touching the logic, or change the logic without touching the routing.

### 4. Middleware

**What:** Functions that run between receiving a request and sending a response. They have access to `req`, `res`, and a `next` function that passes control to the next middleware.

**How:** Middleware runs in the order it's registered. Our middleware stack:
1. `express.json()` — parses JSON request bodies
2. Custom request logger — logs every request to console
3. Route handlers — process the matched route
4. 404 handler — catches unmatched routes
5. Error handler — catches thrown errors

**Interview:** "What is middleware in Express?" — Functions that sit in the request/response pipeline. They can modify the request, modify the response, end the request-response cycle, or pass control to the next function.

### 5. HTTP Methods

| Method | Purpose | Has Body? | Idempotent? |
|--------|---------|-----------|-------------|
| GET    | Read/retrieve data | No | Yes |
| POST   | Create a new resource | Yes | No |
| PUT    | Replace an entire resource | Yes | Yes |
| PATCH  | Partially update a resource | Yes | No* |
| DELETE | Remove a resource | No | Yes |

**Idempotent** means making the same request multiple times produces the same result. GET /users always returns the same list. POST /orders creates a new order each time — not idempotent.

### 6. HTTP Status Codes

| Code | Meaning | When We Use It |
|------|---------|----------------|
| 200  | OK | Successful GET requests |
| 201  | Created | Successful POST that creates a resource |
| 400  | Bad Request | Invalid input from the client |
| 404  | Not Found | Route doesn't exist, or referenced resource doesn't exist |
| 500  | Internal Server Error | Unhandled server-side error |

**Interview:** "What's the difference between 400 and 404?" — 400 means the request was malformed (bad syntax, missing fields). 404 means the resource or route doesn't exist.

### 7. JSON Request/Response

**What:** JSON (JavaScript Object Notation) is the standard data format for REST APIs. Requests send JSON in the body, responses return JSON.

**How:** `express.json()` middleware parses incoming JSON. `res.json()` serializes an object to JSON and sets the `Content-Type: application/json` header automatically.

### 8. localhost and Ports

**What:** `localhost` (or `127.0.0.1`) refers to your own computer. A port is a number (0–65535) that identifies which application receives incoming network traffic.

**Why different ports?** Each service needs its own port because only one process can listen on a given port. Our architecture:
- Demo API: port 6000
- Backend API: port 4000 (future)
- Gateway: port 3000 (future)
- React frontend: port 5173 (future, Vite default)

### 9. Separation of Routes and Controllers

**What:** Routes answer "WHERE does this request go?" Controllers answer "WHAT happens when it gets there?"

**Why:** This separation is an application of the **Single Responsibility Principle**. Each file has one reason to change. If you need to add authentication to an endpoint, you modify the route file (add auth middleware). If you need to change the response format, you modify the controller.

---

## Interview Questions

1. **What is Express and why did you use it?** — Express is a minimal, flexible Node.js web framework. It handles routing, middleware, and HTTP helpers. Alternatives include Fastify (faster but less ecosystem) and Koa (more modern but less widely used).

2. **Why separate app.js from server.js?** — Testability. You can import the Express app into test files without starting an HTTP server. Also follows separation of concerns.

3. **What is middleware? Give an example.** — Functions in the request/response pipeline. `express.json()` parses request bodies. Custom logger middleware logs each request. Error-handling middleware catches errors.

4. **What is the difference between a route and a controller?** — A route maps an HTTP method + URL to a function. A controller IS that function — it contains the logic.

5. **Why return JSON error responses instead of HTML?** — APIs are consumed by programs, not browsers. Programs can parse JSON easily. HTML error pages are meant for human eyes.

6. **What status code would you return for a successful POST? Why not 200?** — 201 Created. It specifically communicates that a new resource was created, which is more semantically accurate than a generic 200 OK.

7. **How does Express know which handler to run for a given request?** — It matches the HTTP method and URL path against registered routes in order. The first match wins. If no match, it falls through to the 404 handler.

8. **What happens if you send malformed JSON to a POST endpoint?** — The `express.json()` middleware throws a parse error. Our global error handler catches it and returns a 400 response with `INVALID_JSON` error code.

9. **Why use in-memory mock data instead of a database?** — To build and test the HTTP layer independently. Zero external dependencies. When we add PostgreSQL, only the data access code changes — the routes, validation, and HTTP behavior stay the same.

10. **How would you add authentication to this API?** — Add an auth middleware function that checks for a JWT in the Authorization header. Register it before the route handlers (or on specific routes). Unauthenticated requests get a 401 response.

---

*Last updated: 2026-09-19 — Phase 0.5 (Demo API)*
