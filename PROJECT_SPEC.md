# PROJECT_SPEC.md — Rate-Limited API Gateway / Developer Platform

> **MANDATORY READ**: Every AI agent and developer must read this file before making any architectural decisions or code changes.

---

## Project Summary

This project is a **Rate-Limited API Gateway and Developer Platform** — a full-stack web application that allows developers to:

1. Register an account and log in (JWT-based authentication)
2. Create **projects** (logical groupings of API traffic)
3. Generate **API keys** scoped to a project
4. Configure **rate-limiting rules** (how many requests per time window)
5. Route their API traffic **through our gateway**, which enforces the rate limits
6. View **usage analytics** on a dashboard (charts, stats, request history)

---

## Problem This Solves

Many production services (like Stripe, Twilio, OpenAI, GitHub) expose APIs with rate limits. Building and managing this infrastructure from scratch is complex. This project simulates exactly that infrastructure — giving developers a self-serve portal to manage their API access.

---

## Technology Decisions (Final)

| Layer | Technology | Reason |
|---|---|---|
| Frontend | React + Tailwind CSS + Recharts | Industry-standard SPA with utility CSS and charting |
| API Gateway | Node.js + Express | Lightweight, fast, widely-known |
| Developer API (backend) | Node.js + Express | Same stack, shared knowledge |
| Database | PostgreSQL | Relational, strong consistency, industry-standard |
| Rate-limiting state | Redis | In-memory, extremely fast, atomic operations |
| Authentication | JWT (JSON Web Tokens) | Stateless, scalable, interview-relevant |
| Proxy/Load Balancer | Nginx | Production-grade (added in a later phase) |
| Containerization | Docker | NOT in current scope |

---

## What We Are NOT Building (Scope Boundary)

- We are NOT building a general-purpose API proxy for every website on the internet
- We are NOT using Docker or Kubernetes at this stage
- We are NOT using microservices — this is a monolith-friendly, phase-by-phase approach
- We are NOT building billing/payment features
- We are NOT building multi-region or distributed deployments

---

## Repository Structure

```
api-gateway-platform/
+-- frontend/            # React + Tailwind dashboard
+-- gateway/             # Node.js Express API Gateway (rate-limiting, proxying)
+-- backend/             # Node.js Express Developer API (auth, projects, keys)
+-- demo-api/            # Simple Node.js target API for testing the gateway
+-- database/            # SQL schema files, migrations
+-- docs/                # All learning and technical documentation
+-- PROJECT_SPEC.md      # THIS FILE — master spec (read first)
+-- AGENTS.md            # Rules all AI agents must follow
+-- DECISIONS.md         # Architectural decision log
+-- PROJECT_STATUS.md    # Current phase, what done, what next
+-- CHANGELOG.md         # Chronological change log
```

---

## Core Requirements (Functional)

### Authentication
- User registration with email + password (bcrypt hashed)
- Login returns a signed JWT
- All protected routes require `Authorization: Bearer <token>` header
- JWT expiry: configurable (default 24h)

### Projects
- A user can create multiple "projects"
- Each project has a name, description, optional target URL
- Projects are isolated — keys from Project A cannot be used for Project B

### API Keys
- Users generate API keys scoped to a project
- Keys are hashed before storing (like passwords) — we store the hash, not the raw key
- Raw key is shown once on creation and never again
- Keys can be revoked (soft-deleted)

### Rate Limiting
- Per API key, per time window
- Configuration: `max_requests`, `window_seconds`
- Algorithm: start with Fixed Window, evolve to Sliding Window
- When limit is exceeded: return `429 Too Many Requests`

### Gateway Routing
- Client sends request to our gateway with `X-API-Key: <key>` header
- Gateway validates key, looks up rate limit config, checks Redis, forwards to target API
- Gateway adds `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` headers to response

### Analytics
- Every request through the gateway is logged: timestamp, key ID, project ID, endpoint, status code, latency
- Dashboard shows: requests over time, error rate, top endpoints, current usage vs limit

---

## Core Requirements (Non-Functional)

- Gateway must handle at least 100 concurrent requests without falling over
- Redis operations must be atomic (use Lua scripts or Redis transactions)
- Graceful degradation if Redis is unavailable (configurable: fail-open or fail-closed)
- API key lookup should be O(1) using Redis caching
- All secrets in environment variables, never hardcoded

---

## Development Phases Overview

| Phase | Focus |
|---|---|
| 0 | Project setup, documentation, architecture understanding |
| 1 | Database schema + PostgreSQL connection |
| 2 | Backend API — auth, projects, API keys (CRUD) |
| 3 | Redis setup + Fixed Window rate limiting |
| 4 | Gateway — request proxying + rate limiting enforcement |
| 5 | Frontend dashboard (auth, projects, keys) |
| 6 | Analytics logging + dashboard charts |
| 7 | Sliding Window rate limiting (upgrade) |
| 8 | Nginx reverse proxy (production hardening) |
| 9 | Polish, error handling, interview prep |

---

*Last updated: Phase 0 — Architecture & Documentation*
