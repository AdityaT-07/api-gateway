# DECISIONS.md — Architectural Decision Log

> Every significant architectural or technology decision is recorded here with context, alternatives, and rationale.
> AI agents: if you make a significant decision not listed here, ADD IT before finishing your task.

---

## Template

```
### ADR-XXX: [Decision Title]
**Date:** YYYY-MM-DD
**Status:** Accepted | Superseded | Deprecated
**Decided by:** [Agent/Developer]

#### Context
What problem were we solving? What were the constraints?

#### Decision
What did we decide?

#### Alternatives Considered
- Option A: [pros/cons]
- Option B: [pros/cons]

#### Rationale
Why did we choose this option over the alternatives?

#### Consequences
What does this mean for the rest of the system?

#### Interview Angle
What would an interviewer ask about this decision?
```

---

## ADR-001: PostgreSQL as Primary Database

**Date:** 2026-09-10
**Status:** Accepted

#### Context
We need a database to store users, projects, API keys, rate limit configurations, and usage logs.

#### Decision
Use PostgreSQL as the primary relational database.

#### Alternatives Considered
- **MySQL**: Also relational, similarly mature. Less strong on advanced SQL features. Could work.
- **MongoDB**: NoSQL document database. Flexible schema. But our data is highly relational (users ? projects ? keys ? logs). A relational model is cleaner.
- **SQLite**: Embedded, no separate server. Great for prototyping but not suitable for a platform that handles concurrent writes from a gateway.

#### Rationale
PostgreSQL is the industry-standard open-source relational database. Our data has clear relationships (users have projects, projects have keys, keys have rate limit configs). PostgreSQL's ACID guarantees (Atomicity, Consistency, Isolation, Durability) are important for financial-grade data like API usage and key management. It is also the most commonly asked-about DB in backend interviews.

#### Consequences
- We need PostgreSQL 15+ running locally and in production
- We write raw SQL first (for learning), add migration tooling later
- Schema changes require careful migrations

#### Interview Angle
"Why PostgreSQL over MongoDB for this use case?" — Know ACID, relational integrity, JOIN performance.

---

## ADR-002: Redis for Rate Limiting State

**Date:** 2026-09-10
**Status:** Accepted

#### Context
Rate limiting requires counting requests per API key within a time window. This counter must be:
- Extremely fast (sub-millisecond, since it runs on EVERY request)
- Shared across multiple gateway instances (so in-memory variables won't work)
- Atomic (so two simultaneous requests don't both see "limit not reached" and both get through)

#### Decision
Use Redis as the rate-limiting state store.

#### Alternatives Considered
- **In-memory (Node.js variable)**: Fast, but not shared across processes. If we run two gateway instances, limits are not enforced correctly.
- **PostgreSQL**: Could work for low traffic. But a DB round-trip on every request adds 5–20ms latency. Unacceptable for a gateway.
- **Memcached**: Similar to Redis, but Redis supports atomic Lua scripts, sorted sets (needed for sliding window), and has better tooling.

#### Rationale
Redis is purpose-built for this: in-memory (microsecond latency), supports atomic operations via Lua scripts, has native data structures (hashes, sorted sets) that map perfectly to rate limiting algorithms.

#### Consequences
- Redis must be running for rate limiting to work
- We must handle Redis downtime gracefully (fail-open or fail-closed, configurable)
- All rate limit operations must use atomic Lua scripts to prevent race conditions

#### Interview Angle
"Why Redis over PostgreSQL for rate limiting?" — Know latency requirements and atomic operations.

---

## ADR-003: Fixed Window Rate Limiting First

**Date:** 2026-09-10
**Status:** Accepted

#### Context
We need to choose which rate limiting algorithm to implement first. Options: Fixed Window, Sliding Window, Token Bucket.

#### Decision
Implement Fixed Window first.

#### Alternatives Considered
- **Sliding Window Log**: Most accurate, but requires storing every request timestamp in Redis. Memory-intensive.
- **Sliding Window Counter**: Better accuracy than fixed window, reasonable memory. More complex to implement.
- **Token Bucket**: Industry-standard for production systems (used by AWS, Stripe). Handles bursts gracefully. But more complex to explain and implement correctly.

#### Rationale
Fixed Window is the simplest algorithm to understand, implement, and explain. It has a well-known weakness (boundary burst problem — users can double their limit by sending requests at the end of one window and the start of the next). This weakness is a great interview talking point. We implement it first, then upgrade to Sliding Window to "fix" the problem, which demonstrates understanding of algorithm trade-offs.

#### Consequences
- Temporary vulnerability to boundary burst attacks (acceptable at this stage)
- Very easy to implement atomically in Redis (INCR + EXPIRE)
- Phase 7 will upgrade to Sliding Window

#### Interview Angle
"What is the boundary burst problem in fixed-window rate limiting and how would you fix it?"

---

## ADR-004: No ORM in Early Phases

**Date:** 2026-09-10
**Status:** Accepted

#### Context
Should we use an ORM (like Sequelize, Prisma, or TypeORM) or write raw SQL?

#### Decision
Write raw SQL with parameterized queries for Phases 1–3. Evaluate ORM introduction in Phase 9+.

#### Alternatives Considered
- **Prisma**: Type-safe, auto-generates client. Excellent DX. But hides SQL — you do not learn what queries are actually running.
- **Sequelize**: Classic Node.js ORM. Complex configuration, generates suboptimal SQL sometimes.
- **Knex.js**: Query builder (not full ORM). Good middle ground. Could be introduced later.

#### Rationale
This is a learning project. Understanding what SQL is actually executing is essential for interviews and for debugging production issues. Interviewers frequently ask "what SQL does this ORM generate?" — if you have never written SQL, you cannot answer. Write SQL first. An ORM can be layered on top later.

#### Consequences
- More verbose code, but fully transparent
- SQL injection prevention requires discipline (parameterized queries ALWAYS)
- Schema changes require manual migration SQL files

#### Interview Angle
"What are the trade-offs between using an ORM and raw SQL?"

---

## ADR-005: JWT for Authentication

**Date:** 2026-09-10
**Status:** Accepted

#### Context
We need to authenticate developers using our platform (not gateway consumers — those use API keys).

#### Decision
Use JWT (JSON Web Tokens) for developer authentication.

#### Alternatives Considered
- **Sessions + Cookies**: Server-side sessions stored in DB or Redis. Stateful. Requires session store. Works well but adds dependency.
- **OAuth2**: For third-party login (Google, GitHub). More complex than needed for this project.
- **API Keys for developer login**: Confusing — we also use API keys for the gateway. Keep auth mechanisms separate.

#### Rationale
JWT is stateless — the server does not need to look up a session in the database on every request. The token contains the user's identity (user ID, email) and is cryptographically signed. Any server with the secret key can verify the token. This is extremely common in modern backends and is a required interview topic.

#### Consequences
- Tokens cannot be invalidated before expiry (unless we add a revocation list — document this as a known limitation)
- Token secret must be kept safe — rotation strategy should be documented
- Token expiry must be balanced (too short = bad UX, too long = security risk)

#### Interview Angle
"What are the security implications of JWT? Can you revoke a JWT before it expires?"

---

## ADR-006: Monolith-First Architecture

**Date:** 2026-09-10
**Status:** Accepted

#### Context
Should we build separate microservices from the start, or a monolith?

#### Decision
Monolith-first. Two separate Node.js processes only: `backend` (developer API) and `gateway` (traffic proxy). No further splitting until justified.

#### Alternatives Considered
- **Full microservices**: Auth service, key management service, analytics service, gateway service. Common in large companies. But huge operational overhead for a team of one.
- **Serverless functions**: No persistent state. Harder to reason about rate limiting. Not suitable.

#### Rationale
Monolith is faster to build, easier to debug, easier to understand end-to-end. Martin Fowler's "MonolithFirst" pattern: build a monolith, understand the domain, then extract services when you have a real reason to. This is the correct approach for a new project.

#### Consequences
- Easier development and debugging
- The backend and gateway are separate processes (they will have different ports) but NOT separate deployed services at this stage
- Future: could extract analytics into its own service in Phase 9

#### Interview Angle
"How did you decide on your service architecture? What would you change if this needed to scale to 10x traffic?"

---

## ADR-007: SHA-256 Hashing for API Keys (Not Plaintext, Not bcrypt)

**Date:** 2026-12-20
**Status:** Accepted

#### Context
API keys must be stored securely in PostgreSQL and verified on every incoming gateway request.

#### Decision
Generate 32 bytes (256 bits) of CSPRNG randomness via `crypto.randomBytes(32)`, format keys as `ak_live_<64 hex>`, store a non-secret `key_prefix` (first 16 chars), and store only the lowercase SHA-256 hex digest in `api_keys.key_hash`. Verify with `crypto.timingSafeEqual`.

#### Alternatives Considered
- **Plaintext storage**: Exposes every client key if the database or backups leak. Rejected.
- **bcrypt / argon2**: Designed for low-entropy human passwords; intentionally slow (~100ms/check) and salted, which breaks direct B-tree index lookups and adds unacceptable latency on every gateway request.

#### Rationale
With 256 bits of cryptographic entropy, brute-forcing a SHA-256 hash is infeasible. SHA-256 is fast, deterministic (enabling indexed lookup on `key_hash`), and prevents secret recovery from PostgreSQL.

#### Consequences
- Plaintext API keys are shown only once at creation time.
- A PostgreSQL `CHECK` constraint enforces `^[0-9a-f]{64}# DECISIONS.md — Architectural Decision Log

> Every significant architectural or technology decision is recorded here with context, alternatives, and rationale.
> AI agents: if you make a significant decision not listed here, ADD IT before finishing your task.

---

## Template

```
### ADR-XXX: [Decision Title]
**Date:** YYYY-MM-DD
**Status:** Accepted | Superseded | Deprecated
**Decided by:** [Agent/Developer]

#### Context
What problem were we solving? What were the constraints?

#### Decision
What did we decide?

#### Alternatives Considered
- Option A: [pros/cons]
- Option B: [pros/cons]

#### Rationale
Why did we choose this option over the alternatives?

#### Consequences
What does this mean for the rest of the system?

#### Interview Angle
What would an interviewer ask about this decision?
```

---

## ADR-001: PostgreSQL as Primary Database

**Date:** 2026-09-10
**Status:** Accepted

#### Context
We need a database to store users, projects, API keys, rate limit configurations, and usage logs.

#### Decision
Use PostgreSQL as the primary relational database.

#### Alternatives Considered
- **MySQL**: Also relational, similarly mature. Less strong on advanced SQL features. Could work.
- **MongoDB**: NoSQL document database. Flexible schema. But our data is highly relational (users ? projects ? keys ? logs). A relational model is cleaner.
- **SQLite**: Embedded, no separate server. Great for prototyping but not suitable for a platform that handles concurrent writes from a gateway.

#### Rationale
PostgreSQL is the industry-standard open-source relational database. Our data has clear relationships (users have projects, projects have keys, keys have rate limit configs). PostgreSQL's ACID guarantees (Atomicity, Consistency, Isolation, Durability) are important for financial-grade data like API usage and key management. It is also the most commonly asked-about DB in backend interviews.

#### Consequences
- We need PostgreSQL 15+ running locally and in production
- We write raw SQL first (for learning), add migration tooling later
- Schema changes require careful migrations

#### Interview Angle
"Why PostgreSQL over MongoDB for this use case?" — Know ACID, relational integrity, JOIN performance.

---

## ADR-002: Redis for Rate Limiting State

**Date:** 2026-09-10
**Status:** Accepted

#### Context
Rate limiting requires counting requests per API key within a time window. This counter must be:
- Extremely fast (sub-millisecond, since it runs on EVERY request)
- Shared across multiple gateway instances (so in-memory variables won't work)
- Atomic (so two simultaneous requests don't both see "limit not reached" and both get through)

#### Decision
Use Redis as the rate-limiting state store.

#### Alternatives Considered
- **In-memory (Node.js variable)**: Fast, but not shared across processes. If we run two gateway instances, limits are not enforced correctly.
- **PostgreSQL**: Could work for low traffic. But a DB round-trip on every request adds 5–20ms latency. Unacceptable for a gateway.
- **Memcached**: Similar to Redis, but Redis supports atomic Lua scripts, sorted sets (needed for sliding window), and has better tooling.

#### Rationale
Redis is purpose-built for this: in-memory (microsecond latency), supports atomic operations via Lua scripts, has native data structures (hashes, sorted sets) that map perfectly to rate limiting algorithms.

#### Consequences
- Redis must be running for rate limiting to work
- We must handle Redis downtime gracefully (fail-open or fail-closed, configurable)
- All rate limit operations must use atomic Lua scripts to prevent race conditions

#### Interview Angle
"Why Redis over PostgreSQL for rate limiting?" — Know latency requirements and atomic operations.

---

## ADR-003: Fixed Window Rate Limiting First

**Date:** 2026-09-10
**Status:** Accepted

#### Context
We need to choose which rate limiting algorithm to implement first. Options: Fixed Window, Sliding Window, Token Bucket.

#### Decision
Implement Fixed Window first.

#### Alternatives Considered
- **Sliding Window Log**: Most accurate, but requires storing every request timestamp in Redis. Memory-intensive.
- **Sliding Window Counter**: Better accuracy than fixed window, reasonable memory. More complex to implement.
- **Token Bucket**: Industry-standard for production systems (used by AWS, Stripe). Handles bursts gracefully. But more complex to explain and implement correctly.

#### Rationale
Fixed Window is the simplest algorithm to understand, implement, and explain. It has a well-known weakness (boundary burst problem — users can double their limit by sending requests at the end of one window and the start of the next). This weakness is a great interview talking point. We implement it first, then upgrade to Sliding Window to "fix" the problem, which demonstrates understanding of algorithm trade-offs.

#### Consequences
- Temporary vulnerability to boundary burst attacks (acceptable at this stage)
- Very easy to implement atomically in Redis (INCR + EXPIRE)
- Phase 7 will upgrade to Sliding Window

#### Interview Angle
"What is the boundary burst problem in fixed-window rate limiting and how would you fix it?"

---

## ADR-004: No ORM in Early Phases

**Date:** 2026-09-10
**Status:** Accepted

#### Context
Should we use an ORM (like Sequelize, Prisma, or TypeORM) or write raw SQL?

#### Decision
Write raw SQL with parameterized queries for Phases 1–3. Evaluate ORM introduction in Phase 9+.

#### Alternatives Considered
- **Prisma**: Type-safe, auto-generates client. Excellent DX. But hides SQL — you do not learn what queries are actually running.
- **Sequelize**: Classic Node.js ORM. Complex configuration, generates suboptimal SQL sometimes.
- **Knex.js**: Query builder (not full ORM). Good middle ground. Could be introduced later.

#### Rationale
This is a learning project. Understanding what SQL is actually executing is essential for interviews and for debugging production issues. Interviewers frequently ask "what SQL does this ORM generate?" — if you have never written SQL, you cannot answer. Write SQL first. An ORM can be layered on top later.

#### Consequences
- More verbose code, but fully transparent
- SQL injection prevention requires discipline (parameterized queries ALWAYS)
- Schema changes require manual migration SQL files

#### Interview Angle
"What are the trade-offs between using an ORM and raw SQL?"

---

## ADR-005: JWT for Authentication

**Date:** 2026-09-10
**Status:** Accepted

#### Context
We need to authenticate developers using our platform (not gateway consumers — those use API keys).

#### Decision
Use JWT (JSON Web Tokens) for developer authentication.

#### Alternatives Considered
- **Sessions + Cookies**: Server-side sessions stored in DB or Redis. Stateful. Requires session store. Works well but adds dependency.
- **OAuth2**: For third-party login (Google, GitHub). More complex than needed for this project.
- **API Keys for developer login**: Confusing — we also use API keys for the gateway. Keep auth mechanisms separate.

#### Rationale
JWT is stateless — the server does not need to look up a session in the database on every request. The token contains the user's identity (user ID, email) and is cryptographically signed. Any server with the secret key can verify the token. This is extremely common in modern backends and is a required interview topic.

#### Consequences
- Tokens cannot be invalidated before expiry (unless we add a revocation list — document this as a known limitation)
- Token secret must be kept safe — rotation strategy should be documented
- Token expiry must be balanced (too short = bad UX, too long = security risk)

#### Interview Angle
"What are the security implications of JWT? Can you revoke a JWT before it expires?"

---

## ADR-006: Monolith-First Architecture

**Date:** 2026-09-10
**Status:** Accepted

#### Context
Should we build separate microservices from the start, or a monolith?

#### Decision
Monolith-first. Two separate Node.js processes only: `backend` (developer API) and `gateway` (traffic proxy). No further splitting until justified.

#### Alternatives Considered
- **Full microservices**: Auth service, key management service, analytics service, gateway service. Common in large companies. But huge operational overhead for a team of one.
- **Serverless functions**: No persistent state. Harder to reason about rate limiting. Not suitable.

#### Rationale
Monolith is faster to build, easier to debug, easier to understand end-to-end. Martin Fowler's "MonolithFirst" pattern: build a monolith, understand the domain, then extract services when you have a real reason to. This is the correct approach for a new project.

#### Consequences
- Easier development and debugging
- The backend and gateway are separate processes (they will have different ports) but NOT separate deployed services at this stage
- Future: could extract analytics into its own service in Phase 9

#### Interview Angle
"How did you decide on your service architecture? What would you change if this needed to scale to 10x traffic?"

---

 on `key_hash`.

#### Interview Angle
"Why use bcrypt for passwords but SHA-256 for API keys?"

---

## ADR-008: Soft Revocation Using `revoked_at` Timestamp

**Date:** 2026-12-20
**Status:** Accepted

#### Context
Revoking an API key must immediately block future requests. `docs/01-architecture.md` sketched `is_active BOOLEAN` while Phase 2 requirements specified `revoked_at`.

#### Decision
Use a single nullable `revoked_at TIMESTAMPTZ` column (`NULL` = active, non-`NULL` = revoked) and omit `is_active`.

#### Alternatives Considered
- **Hard `DELETE`**: Destroys audit history and breaks future `request_logs` foreign keys.
- **Both `is_active` and `revoked_at`**: Creates two sources of truth that can drift out of sync.

#### Rationale
A single `revoked_at` timestamp captures both active/revoked status and the exact moment of revocation with zero redundant state.

#### Consequences
- Validation checks `record.revoked_at !== null` and returns `401 API_KEY_REVOKED`.
- Re-revoking an already revoked key returns `409 API_KEY_ALREADY_REVOKED`.

#### Interview Angle
"Why soft-revoke API keys instead of deleting rows?"

---

## ADR-009: Lightweight Transactional SQL Migration Runner

**Date:** 2026-12-20
**Status:** Accepted

#### Context
Schema changes must be reproducible from an empty PostgreSQL database and committed to Git without relying on manual pgAdmin edits.

#### Decision
Maintain ordered raw SQL files in `database/migrations/` and apply them via `gateway/src/db/migrate.js` using a `schema_migrations` table, wrapping each migration in `BEGIN` / `COMMIT` / `ROLLBACK`.

#### Alternatives Considered
- **Manual SQL in pgAdmin**: Not reproducible and prone to schema drift.
- **Prisma / Knex / node-pg-migrate**: Adds extra dependencies and abstractions that conflict with our raw-SQL-first learning goal (ADR-004).

#### Rationale
Zero extra dependencies, full visibility into PostgreSQL transactional DDL, and idempotent re-runs via `npm run migrate`.

#### Consequences
- Every future schema change must be added as a new numbered SQL file (e.g., `002_rate_limit_configs.sql`).

#### Interview Angle
"How do database migrations prevent schema drift across environments?"

---

## ADR-010: Fail-Closed Authentication & Zero Extra Env/Test Dependencies

**Date:** 2026-12-20
**Status:** Accepted

#### Context
Phase 2 introduces PostgreSQL-backed API key validation, `.env` configuration, and automated tests.

#### Decision
1. Return `503 DATABASE_UNAVAILABLE` (fail-closed) if PostgreSQL is unreachable during API-key validation.
2. Strip `X-API-Key` before forwarding requests to upstream targets so backend services never receive gateway credentials.
3. Guard temporary unauthenticated management routes (`/api/projects`, `/api/keys`) with `devOnly` (returns `403` in production).
4. Use Node.js v24 built-in `process.loadEnvFile()` and `node:test` instead of adding `dotenv`, `jest`, or `supertest`.

#### Alternatives Considered
- **Fail-open on DB outage**: Would allow completely unauthenticated requests through during outages. Rejected.
- **Installing `dotenv` / `jest`**: Unnecessary on Node 24; `pg` is the only new runtime dependency.

#### Rationale
Security boundary remains intact during database outages (unlike Redis rate limiting, which can optionally fail open later). Temporary dev management endpoints cannot accidentally run in production.

#### Consequences
- `pg` is the only runtime dependency added in Phase 2.

#### Interview Angle
"When should a gateway fail-closed versus fail-open?"

---

*Last updated: Phase 2 - PostgreSQL + API Key Foundation*


