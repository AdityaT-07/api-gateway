# API Gateway

> A lightweight, transparent Node.js + Express reverse proxy and API Gateway running on port **5000**.
> In this phase, the Gateway receives client requests, inspects the routing, forwards the traffic to the target backend service (**Demo API** on port **6000**), and returns the backend's response transparently to the client.

---

## Table of Contents

- [What is an API Gateway?](#what-is-an-api-gateway)
- [Why Do We Need an API Gateway?](#why-do-we-need-an-api-gateway)
- [Reverse Proxy vs. API Gateway](#reverse-proxy-vs-api-gateway)
- [Architecture & Request Flow](#architecture--request-flow)
- [Relationship with Demo API](#relationship-with-demo-api)
- [Configuration & Environment Variables](#configuration--environment-variables)
- [How Proxying Works Internally](#how-proxying-works-internally)
- [Error Handling Strategy](#error-handling-strategy)
- [Available Endpoints & Example Requests](#available-endpoints--example-requests)
- [Key Concepts Introduced](#key-concepts-introduced)
- [Interview Questions & Answers](#interview-questions--answers)

---

## What is an API Gateway?

An **API Gateway** is a single entry point (a reverse proxy) that sits between external clients (mobile apps, web apps, third-party developers) and internal backend services. 

Instead of clients making direct requests to internal microservices or target APIs, all client traffic enters through the Gateway:

```
[ Client ] ──► [ API Gateway :5000 ] ──► [ Target Backend :6000 ]
```

In future phases, this Gateway will enforce authentication (API keys), evaluate rate limits in Redis, and record analytics logs in PostgreSQL before forwarding requests. In this foundational phase, we build and test the **core request forwarding and proxy engine**.

---

## Why Do We Need an API Gateway?

1. **Centralized Cross-Cutting Concerns**: Without a gateway, every backend service would have to independently implement rate limiting, API key validation, CORS, request logging, and SSL termination.
2. **Security & Abstraction**: Internal backend topologies and ports (e.g. port 6000) are hidden from the outside world. External consumers only ever interact with port 5000.
3. **Decoupling**: Backend services can be refactored, moved, or scaled across different ports or servers without requiring clients to update their URLs.
4. **Traffic Management**: Enables rate limiting, circuit breaking, request retries, and canary deployments at a single control point.

---

## Reverse Proxy vs. API Gateway

| Feature | Reverse Proxy (e.g. Nginx, HAProxy) | API Gateway (Our Gateway) |
|---|---|---|
| **Primary Role** | Directs network traffic, SSL termination, load balancing, static file serving. | Application-level traffic controller tailored for REST/GraphQL APIs. |
| **Awareness** | Operates primarily at Layer 4 (TCP) or Layer 7 (HTTP) routing. | Deep Layer 7 awareness (API keys, user tiers, rate-limit quotas, JSON payloads). |
| **Logic** | Static configuration rules. | Dynamic application logic (database lookups, Redis atomic counters, custom auth pipelines). |

*Note:* Every API Gateway is a reverse proxy, but not every reverse proxy is an API Gateway.

---

## Architecture & Request Flow

```
Client (e.g. curl / Browser / Postman)
      │
      │ 1. HTTP Request (e.g. GET http://localhost:5000/api/users)
      ▼
┌─────────────────────────────────────────────────────────────┐
│  API Gateway (:5000)                                        │
│                                                             │
│  [app.js]               Middleware pipeline (JSON parsing,  │
│                         request logging)                    │
│      │                                                      │
│      ▼                                                      │
│  [proxy.routes.js]      Matches route pattern (/health,     │
│                         /api/*)                             │
│      │                                                      │
│      ▼                                                      │
│  [proxy.controller.js]  Extracts method, path, headers,     │
│                         body                                │
│      │                                                      │
│      ▼                                                      │
│  [proxy.service.js]     Sanitizes headers, configures       │
│                         native fetch with AbortSignal       │
└──────┬──────────────────────────────────────────────────────┘
       │
       │ 2. HTTP Forward (e.g. GET http://localhost:6000/api/users)
       ▼
┌─────────────────────────────────────────────────────────────┐
│  Demo API Target (:6000)                                    │
│  Processes request, retrieves mock data, returns 200 OK     │
└──────┬──────────────────────────────────────────────────────┘
       │
       │ 3. HTTP Response (Status: 200, Body: { data: [...] })
       ▼
┌─────────────────────────────────────────────────────────────┐
│  API Gateway (:5000)                                        │
│  Receives response, preserves status code and body,         │
│  forwards back to client                                    │
└──────┬──────────────────────────────────────────────────────┘
       │
       │ 4. Final Response delivered to Client
       ▼
     Client
```

---

## Relationship with Demo API

- The **Demo API** (`demo-api/`) runs on port `6000` and simulates a company's internal services (Users, Products, Orders).
- The **Gateway** (`gateway/`) runs on port `5000`.
- The client should **never** need to call port `6000` directly. The Gateway provides the unified URL interface.
- If the Demo API is stopped or crashes, the Gateway catches the network connection refusal and returns an informative `502 Bad Gateway` error instead of hanging or crashing.

---

## Configuration & Environment Variables

All configuration is managed through environment variables with sensible defaults:

| Variable | Default Value | Description |
|---|---|---|
| `PORT` | `5000` | Port on which the Gateway listens |
| `TARGET_API_URL` | `http://localhost:6000` | Base URL of the target backend service |
| `PROXY_TIMEOUT_MS` | `5000` | Maximum milliseconds to wait for backend response before timing out |

Example running with custom configuration:
```bash
PORT=5050 TARGET_API_URL=http://localhost:6000 PROXY_TIMEOUT_MS=3000 npm start
```

---

## How Proxying Works Internally

### 1. Route Matching
In `proxy.routes.js`, the gateway registers:
```javascript
router.all('/health', handleProxy);
router.all('/api', handleProxy);
router.all('/api/*', handleProxy);
```
Using `router.all()` ensures that any valid HTTP verb (`GET`, `POST`, `PUT`, `DELETE`, `PATCH`) is caught and forwarded without having to define redundant route listeners.

### 2. Header Sanitization
When a client contacts the gateway, its `Host` header is `localhost:5000`. If this `Host` header were forwarded to the target API, the target could become confused or reject the request. The gateway strips **hop-by-hop headers** (such as `Host`, `Connection`, `Transfer-Encoding`, and `Content-Length`) and allows the HTTP client to set connection-specific values appropriate for the target upstream.

### 3. Payload Preservation
For `POST`, `PUT`, and `PATCH` requests, the parsed JSON body (`req.body`) is re-serialized and attached to the outgoing `fetch` request, preserving `Content-Type: application/json`.

### 4. Transparent Status Code Propagation
The gateway does **not** assume every successful network connection warrants a `200 OK`. If the Demo API returns `404 Not Found` (e.g. for an unknown user ID) or `400 Bad Request` (e.g. missing fields in an order), the Gateway faithfully propagates that exact status code and JSON payload back to the client.

---

## Error Handling Strategy

| Scenario | HTTP Status | Error Code | Description |
|---|---|---|---|
| **Target API Down** | `502 Bad Gateway` | `BAD_GATEWAY` | Gateway attempted connection to `TARGET_API_URL` but connection was refused (`ECONNREFUSED`). |
| **Target API Timeout** | `504 Gateway Timeout` | `GATEWAY_TIMEOUT` | Target API did not respond within `PROXY_TIMEOUT_MS` (5000ms). Triggered via `AbortSignal.timeout()`. |
| **Unknown Gateway Route** | `404 Not Found` | `GATEWAY_ROUTE_NOT_FOUND` | Client requested a route outside the gateway's routing boundaries (e.g. `GET /unsupported-path`). |
| **Malformed JSON** | `400 Bad Request` | `INVALID_JSON` | Client sent invalid JSON in the request body. |
| **Target API 400/404** | `400` / `404` | *(Passed through)* | Target API validation errors are passed directly to client with original error codes (e.g. `USER_NOT_FOUND`). |

All gateway-originated errors conform strictly to the project standard:
```json
{
  "error": true,
  "message": "Target API unavailable: Connection refused at http://localhost:6000",
  "code": "BAD_GATEWAY"
}
```

---

## Available Endpoints & Example Requests

### 1. Health Check
```bash
curl http://localhost:5000/health
```
**Response (200 OK):**
```json
{
  "status": "ok",
  "service": "demo-api",
  "timestamp": "2026-09-25T21:30:00.000Z"
}
```

### 2. Fetch Users
```bash
curl http://localhost:5000/api/users
```
**Response (200 OK):**
```json
{
  "data": [
    { "id": 1, "name": "Aarav Sharma", "email": "aarav.sharma@example.com" },
    { "id": 2, "name": "Priya Patel", "email": "priya.patel@example.com" }
  ]
}
```

### 3. Fetch Products
```bash
curl http://localhost:5000/api/products
```
**Response (200 OK):**
```json
{
  "data": [
    { "id": 101, "name": "Wireless Mouse", "price": 29.99 },
    { "id": 102, "name": "Mechanical Keyboard", "price": 79.99 }
  ]
}
```

### 4. Create Order (POST)
```bash
curl -X POST http://localhost:5000/api/orders \
  -H "Content-Type: application/json" \
  -d '{"userId": 1, "productId": 101, "quantity": 2}'
```
**Response (201 Created):**
```json
{
  "data": {
    "id": 1,
    "userId": 1,
    "productId": 101,
    "quantity": 2,
    "totalPrice": 59.98,
    "createdAt": "2026-09-25T21:30:00.000Z"
  }
}
```

### 5. Target API Error Propagation (Missing Fields)
```bash
curl -X POST http://localhost:5000/api/orders \
  -H "Content-Type: application/json" \
  -d '{}'
```
**Response (400 Bad Request):**
```json
{
  "error": true,
  "message": "userId is required, productId is required, quantity is required",
  "code": "MISSING_FIELDS"
}
```

### 6. Unknown Gateway Route
```bash
curl http://localhost:5000/random-route
```
**Response (404 Not Found):**
```json
{
  "error": true,
  "message": "Gateway route GET /random-route not found",
  "code": "GATEWAY_ROUTE_NOT_FOUND"
}
```

### 7. Target API Unavailable (When Demo API is Stopped)
```bash
curl http://localhost:5000/api/users
```
**Response (502 Bad Gateway):**
```json
{
  "error": true,
  "message": "Target API unavailable: Connection refused at http://localhost:6000",
  "code": "BAD_GATEWAY"
}
```

---

## Key Concepts Introduced

1. **Reverse Proxying**: Relaying incoming client requests to backend servers and returning the backend's response back to the client as if the proxy were the original service.
2. **Hop-by-Hop vs. End-to-End Headers**: Certain headers (like `Connection`, `Keep-Alive`, and `Host`) only apply to a single transport link and must not be blindly re-transmitted across intermediate proxy hops.
3. **Transparent Proxying**: Maintaining semantic fidelity — preserving request verbs, query params, headers, status codes, and bodies without unwarranted alterations.
4. **Timeouts & `AbortSignal`**: Without an explicit timeout, a stalled backend could hold open client connections indefinitely, exhausting server sockets and memory.
5. **Gateway Error Classifications (502 vs. 504)**:
   - `502 Bad Gateway`: The upstream service actively failed or could not be reached (connection refused / DNS error).
   - `504 Gateway Timeout`: The upstream server was contacted, but failed to complete its response within the allotted timeout window.

---

## Interview Questions & Answers

#### Q1: What is the difference between a Forward Proxy and a Reverse Proxy?
**Answer:** A **forward proxy** sits in front of clients (e.g., inside a corporate network) and intercepts outgoing requests to the internet, often for content filtering or anonymity. A **reverse proxy** sits in front of servers and intercepts incoming requests from clients to distribute traffic, protect backend topology, and enforce security policies.

#### Q2: What happens if the target backend is down or unresponsive?
**Answer:** The gateway attempts to establish a TCP connection to the backend. If the connection is refused (`ECONNREFUSED`), the gateway catches the network exception and returns `502 Bad Gateway`. If the backend accepts the connection but hangs processing the request, the gateway's timeout signal triggers after 5000ms, aborts the request, and returns `504 Gateway Timeout`.

#### Q3: Why should an API Gateway never blindly return 200 OK?
**Answer:** The gateway's job is to reflect the outcome of the business operation. If a client attempts to create an order with missing data, the target API will respond with `400 Bad Request`. If the gateway returned `200 OK` simply because the gateway successfully talked to the target, the client's software would falsely assume the order was created.

#### Q4: Why is `AbortSignal.timeout()` crucial in reverse proxies?
**Answer:** In Node.js, network sockets and file descriptors are finite resources. If downstream backends suffer latency spikes or deadlocks, thousands of incoming client requests would pile up, causing socket starvation and crashing the gateway. `AbortSignal.timeout()` guarantees that resources are released after a predictable threshold.

#### Q5: Why shouldn't we blindly forward the `Host` header received from the client?
**Answer:** The incoming `Host` header contains `localhost:5000` (the gateway's address). If forwarded as-is to `localhost:6000`, backend frameworks or virtual hosts may reject the request or construct invalid redirect URLs pointing to the wrong internal service.
