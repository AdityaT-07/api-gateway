# PROJECT_STATUS.md - Current Status

> Every AI agent must read this file before starting work. Update this file after completing any phase or meaningful task.

---

## Current Status: Phase 2 - PostgreSQL + API Key Foundation Implemented (DB integration tests pending local .env)

**Status:** IMPLEMENTED (awaiting local .env to run live PostgreSQL migration + integration tests)

---

## Phase Progress

| Phase | Name | Status |
|---|---|---|
| 0 | Architecture & Documentation | Completed |
| 0.5 | Demo API (Mock Data) | Completed |
| 0.8 | Gateway Basic Proxy (Port 5000 -> 6000) | Completed |
| 1/2 | Database Schema + PostgreSQL + API Key Foundation | Implemented (unit & HTTP checks passed; live DB test requires local .env) |
| 2b | Backend API (Full Auth: Signup/Login/JWT) | Not Started |
| 3 | Redis + Fixed Window Rate Limiting | Not Started |
| 4 | Gateway (Redis Rate Limit Enforcement + Caching) | Not Started |
| 5 | Frontend Dashboard | Not Started |
| 6 | Analytics Logging + Charts | Not Started |
| 7 | Sliding Window Rate Limiting | Not Started |
| 8 | Nginx Reverse Proxy | Not Started |
| 9 | Polish + Interview Prep | Not Started |

---

## Completed Checklists

### Phase 0 Checklist - Architecture & Documentation
- [x] Created PROJECT_SPEC.md (master specification)
- [x] Created AGENTS.md (agent rules)
- [x] Created DECISIONS.md (decision log)
- [x] Created PROJECT_STATUS.md (this file)
- [x] Created CHANGELOG.md
- [x] Created docs/00-project-overview.md
- [x] Created docs/01-architecture.md

### Phase 0.5 Checklist - Demo API (Port 6000)
- [x] Created demo-api/package.json
- [x] Created demo-api/src/server.js (port 6000)
- [x] Created demo-api/src/app.js (Express app, middleware)
- [x] Created routes and controllers for users, products, orders
- [x] Created demo-api/README.md
- [x] Verified: GET /health, GET /api/users, GET /api/products, POST /api/orders

### Gateway Basic Proxy Checklist (Port 5000)
- [x] Created gateway/package.json
- [x] Created gateway/src/server.js (port 5000, env configurable)
- [x] Created gateway/src/app.js (middleware pipeline, 404 handler, error handler)
- [x] Created gateway/src/routes/proxy.routes.js (router.all for /health and /api/*)
- [x] Created gateway/src/controllers/proxy.controller.js (transparent status & payload propagation)
- [x] Created gateway/src/services/proxy.service.js (Node http client, hop-by-hop header filtering, timeout handling)
- [x] Created gateway/README.md

### Phase 2 Checklist - PostgreSQL + API Key Foundation
- [x] Installed `pg` driver in `gateway/` (only new dependency)
- [x] Created `.gitignore` and `.env.example` (no real credentials committed)
- [x] Created `database/migrations/001_initial_schema.sql` (`users`, `projects`, `api_keys` + constraints, indexes, triggers)
- [x] Created `gateway/src/config/env.js` (Node built-in `process.loadEnvFile()` loader)
- [x] Created `gateway/src/db/pool.js` (lazy `pg.Pool`, parameterized `query()`, `checkConnection()`, `closePool()`)
- [x] Created `gateway/src/db/migrate.js` (transactional, idempotent SQL migration runner)
- [x] Created `gateway/src/db/seed.js` (idempotent non-loginable dev user seed, blocked in production)
- [x] Created `gateway/src/db/project.repository.js` and `gateway/src/db/apiKey.repository.js`
- [x] Created `gateway/src/services/project.service.js` and `gateway/src/services/apiKey.service.js` (CSPRNG + SHA-256 + `timingSafeEqual` + soft revocation)
- [x] Created `gateway/src/middleware/apiKeyAuth.middleware.js` and `gateway/src/middleware/devGuard.middleware.js`
- [x] Created temporary Phase 2 endpoints: `POST/GET /api/projects`, `POST/GET /api/projects/:projectId/keys`, `POST /api/keys/:keyId/revoke`
- [x] Added `GET /gateway/health` readiness check (reports PostgreSQL status without leaking secrets)
- [x] Integrated `apiKeyAuth` on proxied `/api/*` routes (kept `/health` public), stripped `X-API-Key` upstream, added non-secret context headers & optional per-project `target_url`
- [x] Added graceful shutdown (`SIGINT`/`SIGTERM` closing HTTP server + PostgreSQL pool)
- [x] Created `gateway/tests/apiKey.unit.test.js` (8/8 passed) and `gateway/tests/phase2.integration.test.js` (ready to run once `.env` is created)
- [x] Created `docs/02-database-design.md` and `docs/03-api-keys.md`
- [x] Updated `DECISIONS.md` (ADR-007 through ADR-010), `CHANGELOG.md`, and `PROJECT_STATUS.md`
- [ ] Run `npm run migrate`, `npm run seed`, and `npm run test:integration` locally with your `.env` configured

---

## What Is Next

1. Create local `.env` from `.env.example` with your `api_gateway_app` password and run `npm run migrate && npm run seed && npm test` inside `gateway/`.
2. Verify end-to-end flow: create project -> create key -> call `GET /api/users` with `X-API-Key` -> revoke key -> verify `401 API_KEY_REVOKED`.
3. Next feature phase: **Redis + Fixed Window Rate Limiting** (and/or full Backend JWT Auth per roadmap).

---

## Known Issues / Blockers

- Live PostgreSQL migration and integration tests could not be executed automatically because no `.env` file with `DATABASE_URL` exists in the workspace (credentials were intentionally not requested in chat).
- Temporary Phase 2 management endpoints (`/api/projects`, `/api/keys`) have no JWT authentication yet; guarded by `devOnly` so they return `403` in production.
- `npm install pg` reported 2 transitive advisories in existing packages; not modified during this phase.

---

## Environment Setup Required

- [x] Node.js 18+ installed (v24.16.0 confirmed)
- [x] PostgreSQL 18.6 installed locally (database `api_gateway_platform`, user `api_gateway_app`)
- [ ] Local `.env` created from `.env.example` with real `DATABASE_URL`
- [ ] Redis 7+ installed and running locally (needed in Phase 3)

---

*Last updated: 2026-12-20 - Phase 2 (PostgreSQL + API Key Foundation) implemented*
