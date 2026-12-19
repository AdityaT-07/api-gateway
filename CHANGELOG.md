# CHANGELOG.md

All notable changes to this project are documented here.
Format: [Date] - Phase X - Description

---

## [2026-12-20] - Phase 2 - PostgreSQL + API Key Foundation

### Added
- `.gitignore` - Ignores `.env` secrets, `node_modules/`, logs, and local editor files
- `.env.example` - Placeholder environment configuration for `DATABASE_URL`, pool settings, port, target URL, and dev user
- `database/migrations/001_initial_schema.sql` - Relational schema for `users`, `projects`, and `api_keys` with PKs, FKs (`ON DELETE CASCADE`), `UNIQUE`/`CHECK` constraints (enforcing SHA-256 hex format on `key_hash`), FK indexes, `TIMESTAMPTZ`, and `updated_at` triggers
- `gateway/src/config/env.js` - Centralized env loader using Node built-in `process.loadEnvFile()` (no `dotenv` dependency)
- `gateway/src/db/pool.js` - Lazy `pg.Pool` connection pool, parameterized `query()` helper, `checkConnection()`, `closePool()`, and DB-unavailability detection
- `gateway/src/db/migrate.js` - Transactional, idempotent SQL migration runner tracking applied files in `schema_migrations`
- `gateway/src/db/seed.js` - Idempotent development user seed with non-loginable password placeholder (blocked in production)
- `gateway/src/db/project.repository.js` and `gateway/src/db/apiKey.repository.js` - Parameterized raw SQL repositories (never expose `key_hash` in public queries)
- `gateway/src/services/project.service.js` and `gateway/src/services/apiKey.service.js` - Input validation, CSPRNG `ak_live_<64 hex>` generation, SHA-256 hashing, `crypto.timingSafeEqual` verification, soft revocation, and non-blocking `last_used_at` updates
- `gateway/src/middleware/apiKeyAuth.middleware.js` - `X-API-Key` authentication (401 on missing/invalid/revoked, fail-closed 503 on DB outage)
- `gateway/src/middleware/devGuard.middleware.js` - Disables temporary unauthenticated management endpoints when `NODE_ENV === 'production'`
- `gateway/src/controllers/project.controller.js`, `gateway/src/controllers/apiKey.controller.js`, `gateway/src/routes/project.routes.js`, `gateway/src/routes/apiKey.routes.js` - Minimal endpoints: `POST/GET /api/projects`, `POST/GET /api/projects/:projectId/keys`, `POST /api/keys/:keyId/revoke`
- `gateway/tests/apiKey.unit.test.js` and `gateway/tests/phase2.integration.test.js` - Built-in `node:test` unit and PostgreSQL/gateway integration tests
- `docs/02-database-design.md` and `docs/03-api-keys.md` - Learning-first documentation and interview Q&A
- `DECISIONS.md` - Added ADR-007 through ADR-010

### Modified
- `gateway/package.json` - Added `pg` dependency and `migrate`, `seed`, `test`, `test:unit`, `test:integration` scripts
- `gateway/src/services/proxy.service.js` - Uses centralized `config`, strips `X-API-Key` before forwarding upstream, supports optional per-project `targetUrl`
- `gateway/src/controllers/proxy.controller.js` - Attaches non-secret `X-Gateway-Project-Id` / `X-Gateway-Key-Id` headers and forwards project `targetUrl`
- `gateway/src/routes/proxy.routes.js` - Protects `/api` and `/api/*` with `apiKeyAuth`; keeps `/health` public
- `gateway/src/app.js` - Added `GET /gateway/health`, mounted management routes before wildcard proxy routes, added safe PostgreSQL error mapping (`23505`, `23503`, `22P02`, DB unavailable) without leaking secrets or stack traces
- `gateway/src/server.js` - Uses centralized `config`, checks DB status on startup, logs dev-route notice, and closes HTTP server + `pg.Pool` gracefully on `SIGINT`/`SIGTERM`

### Tested
- `npm test`: 8/8 unit tests passed; PostgreSQL integration suite skipped cleanly because `DATABASE_URL` is not configured in a local `.env` file yet
- Live HTTP smoke tests against `demo-api` and `gateway` verified public `/health` (200), `/gateway/health` (503 degraded without DB), missing key (401), malformed key (401), valid-format key without DB (503 fail-closed), unknown route (404), `POST /api/projects` validation (400), and `GET /api/projects` without DB (503)

---
## [2026-09-26] - Phase 1 - Gateway Basic Proxy Implementation

### Added
- gateway/package.json - Project configuration with Express dependency and npm scripts (start, dev)
- gateway/src/server.js - Gateway entry point listening on port 5000 (configurable via PORT env var)
- gateway/src/app.js - Express application setup with JSON body parser, request logger, route mounting, 404 handler, and global error handler
- gateway/src/routes/proxy.routes.js - Reverse proxy route declarations for /health and /api/* using router.all()
- gateway/src/controllers/proxy.controller.js - Proxy controller transparently preserving HTTP status codes and responses
- gateway/src/services/proxy.service.js - Forwarding engine with hop-by-hop header filtering, timeout handling, and network error classification
- gateway/README.md - Complete documentation covering architecture, reverse proxy mechanics, configuration, error handling, and interview Q&A

### Endpoints Verified Via Gateway (Port 5000)
- GET /health - Proxied to Demo API :6000, returns 200 OK
- GET /api/users - Proxied to Demo API :6000, returns 200 OK (5 mock users)
- GET /api/products - Proxied to Demo API :6000, returns 200 OK (5 mock products)
- POST /api/orders - Proxied to Demo API :6000, returns 201 Created with order payload

### Error Handling Implemented & Tested
- Target API Unavailable - Catches connection failure and returns 502 Bad Gateway (BAD_GATEWAY)
- Target API Timeout - Triggers after 5000ms and returns 504 Gateway Timeout (GATEWAY_TIMEOUT)
- Unknown Gateway Route - Unmatched paths return 404 (GATEWAY_ROUTE_NOT_FOUND)
- Target API 400 Bad Request - Propagated verbatim with target status code and error body (MISSING_FIELDS)
- Target API 404 Not Found - Propagated verbatim with target status code and error body (ROUTE_NOT_FOUND / USER_NOT_FOUND)
- Malformed JSON Body - Returns 400 Bad Request (INVALID_JSON)

### Key Decisions
- Used Node.js core http/https module instead of global etch because port 6000 is classified as a restricted/bad port in WHATWG Fetch specification (reserved for X11).
- Stripped hop-by-hop headers (Host, Connection, Keep-Alive, Content-Length) to prevent upstream connection confusion.
- Configurable TARGET_API_URL and PROXY_TIMEOUT_MS via environment variables.

---

## [2026-12-20] - Phase 2 - PostgreSQL + API Key Foundation

### Added
- `.gitignore` - Ignores `.env` secrets, `node_modules/`, logs, and local editor files
- `.env.example` - Placeholder environment configuration for `DATABASE_URL`, pool settings, port, target URL, and dev user
- `database/migrations/001_initial_schema.sql` - Relational schema for `users`, `projects`, and `api_keys` with PKs, FKs (`ON DELETE CASCADE`), `UNIQUE`/`CHECK` constraints (enforcing SHA-256 hex format on `key_hash`), FK indexes, `TIMESTAMPTZ`, and `updated_at` triggers
- `gateway/src/config/env.js` - Centralized env loader using Node built-in `process.loadEnvFile()` (no `dotenv` dependency)
- `gateway/src/db/pool.js` - Lazy `pg.Pool` connection pool, parameterized `query()` helper, `checkConnection()`, `closePool()`, and DB-unavailability detection
- `gateway/src/db/migrate.js` - Transactional, idempotent SQL migration runner tracking applied files in `schema_migrations`
- `gateway/src/db/seed.js` - Idempotent development user seed with non-loginable password placeholder (blocked in production)
- `gateway/src/db/project.repository.js` and `gateway/src/db/apiKey.repository.js` - Parameterized raw SQL repositories (never expose `key_hash` in public queries)
- `gateway/src/services/project.service.js` and `gateway/src/services/apiKey.service.js` - Input validation, CSPRNG `ak_live_<64 hex>` generation, SHA-256 hashing, `crypto.timingSafeEqual` verification, soft revocation, and non-blocking `last_used_at` updates
- `gateway/src/middleware/apiKeyAuth.middleware.js` - `X-API-Key` authentication (401 on missing/invalid/revoked, fail-closed 503 on DB outage)
- `gateway/src/middleware/devGuard.middleware.js` - Disables temporary unauthenticated management endpoints when `NODE_ENV === 'production'`
- `gateway/src/controllers/project.controller.js`, `gateway/src/controllers/apiKey.controller.js`, `gateway/src/routes/project.routes.js`, `gateway/src/routes/apiKey.routes.js` - Minimal endpoints: `POST/GET /api/projects`, `POST/GET /api/projects/:projectId/keys`, `POST /api/keys/:keyId/revoke`
- `gateway/tests/apiKey.unit.test.js` and `gateway/tests/phase2.integration.test.js` - Built-in `node:test` unit and PostgreSQL/gateway integration tests
- `docs/02-database-design.md` and `docs/03-api-keys.md` - Learning-first documentation and interview Q&A
- `DECISIONS.md` - Added ADR-007 through ADR-010

### Modified
- `gateway/package.json` - Added `pg` dependency and `migrate`, `seed`, `test`, `test:unit`, `test:integration` scripts
- `gateway/src/services/proxy.service.js` - Uses centralized `config`, strips `X-API-Key` before forwarding upstream, supports optional per-project `targetUrl`
- `gateway/src/controllers/proxy.controller.js` - Attaches non-secret `X-Gateway-Project-Id` / `X-Gateway-Key-Id` headers and forwards project `targetUrl`
- `gateway/src/routes/proxy.routes.js` - Protects `/api` and `/api/*` with `apiKeyAuth`; keeps `/health` public
- `gateway/src/app.js` - Added `GET /gateway/health`, mounted management routes before wildcard proxy routes, added safe PostgreSQL error mapping (`23505`, `23503`, `22P02`, DB unavailable) without leaking secrets or stack traces
- `gateway/src/server.js` - Uses centralized `config`, checks DB status on startup, logs dev-route notice, and closes HTTP server + `pg.Pool` gracefully on `SIGINT`/`SIGTERM`

### Tested
- `npm test`: 8/8 unit tests passed; PostgreSQL integration suite skipped cleanly because `DATABASE_URL` is not configured in a local `.env` file yet
- Live HTTP smoke tests against `demo-api` and `gateway` verified public `/health` (200), `/gateway/health` (503 degraded without DB), missing key (401), malformed key (401), valid-format key without DB (503 fail-closed), unknown route (404), `POST /api/projects` validation (400), and `GET /api/projects` without DB (503)

---
## [2026-09-19] - Phase 0.5 - Demo API Implementation

### Added
- demo-api/package.json - Project configuration with Express dependency and npm scripts
- demo-api/src/server.js - HTTP server entry point, listens on port 6000 (configurable via PORT env var)
- demo-api/src/app.js - Express application setup with JSON parsing, request logging, route mounting, 404 handler, and global error handler
- demo-api/src/routes/users.routes.js - Route definitions for GET /api/users
- demo-api/src/routes/products.routes.js - Route definitions for GET /api/products
- demo-api/src/routes/orders.routes.js - Route definitions for POST /api/orders
- demo-api/src/controllers/users.controller.js - Handler returning 5 mock users
- demo-api/src/controllers/products.controller.js - Handler returning 5 mock products
- demo-api/src/controllers/orders.controller.js - Handler with field-level validation (required fields, type checking, quantity range, referential integrity against mock data), returns 201 with calculated totalPrice
- demo-api/README.md - Full documentation including purpose, architecture context, endpoints, setup instructions, example requests/responses, key concepts, and interview questions

### Endpoints Implemented
- GET /health - Returns { status: "ok", service: "demo-api", timestamp } (200)
- GET /api/users - Returns array of 5 mock users with id, name, email (200)
- GET /api/products - Returns array of 5 mock products with id, name, price (200)
- POST /api/orders - Accepts { userId, productId, quantity }, validates, returns order with totalPrice (201)

### Error Handling
- Unknown routes return 404 JSON with ROUTE_NOT_FOUND code
- Malformed JSON returns 400 with INVALID_JSON code
- Missing fields return 400 with MISSING_FIELDS code
- Wrong field types return 400 with INVALID_FIELD_TYPE code
- Invalid quantity return 400 with INVALID_QUANTITY code
- Invalid user/product IDs return 404 with USER_NOT_FOUND / PRODUCT_NOT_FOUND code
- All errors follow the { error: true, message, code } shape from AGENTS.md

### Key Decisions
- Only one dependency: Express. No morgan, nodemon, dotenv, or other packages.
- Used Node.js built-in --watch flag for dev mode instead of adding nodemon.
- Separated app.js from server.js for testability.
- Separated routes from controllers for modularity.
- Error shape follows AGENTS.md standard: { error: true, message: "...", code: "..." }

### Tested
- All 4 endpoints return correct responses
- All 7 error scenarios return correct status codes and JSON error responses

### Notes
- Mock data is in-memory and resets on server restart. This is intentional.
- PostgreSQL will replace mock data in Phase 1.
- The Demo API will later be the target backend for the API Gateway (Phase 4).

---

## [2026-12-20] - Phase 2 - PostgreSQL + API Key Foundation

### Added
- `.gitignore` - Ignores `.env` secrets, `node_modules/`, logs, and local editor files
- `.env.example` - Placeholder environment configuration for `DATABASE_URL`, pool settings, port, target URL, and dev user
- `database/migrations/001_initial_schema.sql` - Relational schema for `users`, `projects`, and `api_keys` with PKs, FKs (`ON DELETE CASCADE`), `UNIQUE`/`CHECK` constraints (enforcing SHA-256 hex format on `key_hash`), FK indexes, `TIMESTAMPTZ`, and `updated_at` triggers
- `gateway/src/config/env.js` - Centralized env loader using Node built-in `process.loadEnvFile()` (no `dotenv` dependency)
- `gateway/src/db/pool.js` - Lazy `pg.Pool` connection pool, parameterized `query()` helper, `checkConnection()`, `closePool()`, and DB-unavailability detection
- `gateway/src/db/migrate.js` - Transactional, idempotent SQL migration runner tracking applied files in `schema_migrations`
- `gateway/src/db/seed.js` - Idempotent development user seed with non-loginable password placeholder (blocked in production)
- `gateway/src/db/project.repository.js` and `gateway/src/db/apiKey.repository.js` - Parameterized raw SQL repositories (never expose `key_hash` in public queries)
- `gateway/src/services/project.service.js` and `gateway/src/services/apiKey.service.js` - Input validation, CSPRNG `ak_live_<64 hex>` generation, SHA-256 hashing, `crypto.timingSafeEqual` verification, soft revocation, and non-blocking `last_used_at` updates
- `gateway/src/middleware/apiKeyAuth.middleware.js` - `X-API-Key` authentication (401 on missing/invalid/revoked, fail-closed 503 on DB outage)
- `gateway/src/middleware/devGuard.middleware.js` - Disables temporary unauthenticated management endpoints when `NODE_ENV === 'production'`
- `gateway/src/controllers/project.controller.js`, `gateway/src/controllers/apiKey.controller.js`, `gateway/src/routes/project.routes.js`, `gateway/src/routes/apiKey.routes.js` - Minimal endpoints: `POST/GET /api/projects`, `POST/GET /api/projects/:projectId/keys`, `POST /api/keys/:keyId/revoke`
- `gateway/tests/apiKey.unit.test.js` and `gateway/tests/phase2.integration.test.js` - Built-in `node:test` unit and PostgreSQL/gateway integration tests
- `docs/02-database-design.md` and `docs/03-api-keys.md` - Learning-first documentation and interview Q&A
- `DECISIONS.md` - Added ADR-007 through ADR-010

### Modified
- `gateway/package.json` - Added `pg` dependency and `migrate`, `seed`, `test`, `test:unit`, `test:integration` scripts
- `gateway/src/services/proxy.service.js` - Uses centralized `config`, strips `X-API-Key` before forwarding upstream, supports optional per-project `targetUrl`
- `gateway/src/controllers/proxy.controller.js` - Attaches non-secret `X-Gateway-Project-Id` / `X-Gateway-Key-Id` headers and forwards project `targetUrl`
- `gateway/src/routes/proxy.routes.js` - Protects `/api` and `/api/*` with `apiKeyAuth`; keeps `/health` public
- `gateway/src/app.js` - Added `GET /gateway/health`, mounted management routes before wildcard proxy routes, added safe PostgreSQL error mapping (`23505`, `23503`, `22P02`, DB unavailable) without leaking secrets or stack traces
- `gateway/src/server.js` - Uses centralized `config`, checks DB status on startup, logs dev-route notice, and closes HTTP server + `pg.Pool` gracefully on `SIGINT`/`SIGTERM`

### Tested
- `npm test`: 8/8 unit tests passed; PostgreSQL integration suite skipped cleanly because `DATABASE_URL` is not configured in a local `.env` file yet
- Live HTTP smoke tests against `demo-api` and `gateway` verified public `/health` (200), `/gateway/health` (503 degraded without DB), missing key (401), malformed key (401), valid-format key without DB (503 fail-closed), unknown route (404), `POST /api/projects` validation (400), and `GET /api/projects` without DB (503)

---
## [2026-09-10] - Phase 0 - Project Foundation

### Added
- PROJECT_SPEC.md - Master project specification defining scope, tech stack, requirements, and phase plan
- AGENTS.md - Mandatory rules for all AI agents working on this project
- PROJECT_STATUS.md - Live status tracker for all phases and tasks
- DECISIONS.md - Architectural decision log with rationale
- docs/00-project-overview.md - Beginner-friendly overview of every component and concept
- docs/01-architecture.md - Detailed system architecture with request flows, data models, and algorithm comparisons

### Decisions Made
- Chose Fixed Window rate limiting as the starting algorithm (simplest, most teachable, easy to upgrade)
- Chose raw SQL over ORM for learning purposes in early phases
- Established fail-open as the default Redis unavailability strategy (configurable)
- Established monolith-first architecture (no microservices until justified)

### Notes
- No application code written yet - this is the architecture and documentation phase
- All technology decisions are documented with alternatives and rationale

---

*Future entries should follow this format.*

