# 02 — Database Design (PostgreSQL Foundation)

> Covers the Phase 2 PostgreSQL schema, connection pooling, parameterized raw SQL access, transactional migrations, least-privilege database users, and interview prep.

---

## 1. Why PostgreSQL?

Our platform data is strongly relational:

```text
users (1) ──── (N) projects (1) ──── (N) api_keys
```

PostgreSQL gives us:
- **ACID transactions** (migrations, key creation/revocation remain consistent).
- **Foreign key enforcement** (an API key cannot point to a non-existent project).
- **Constraints at the database layer** (`UNIQUE`, `CHECK`, `NOT NULL`) that protect integrity even if application code has a bug.
- **Mature indexing** (B-tree indexes for fast exact lookups on `key_hash`, `email`, and foreign keys).

We write **raw parameterized SQL** using `pg` rather than an ORM so every query is transparent and easy to reason about (`ADR-004`).

---

## 2. Schema Overview

Defined in [`database/migrations/001_initial_schema.sql`](../database/migrations/001_initial_schema.sql).

### `users`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `SERIAL` | `PRIMARY KEY` | Auto-incrementing unique user identifier |
| `email` | `VARCHAR(255)` | `NOT NULL UNIQUE`, `CHECK (trim <> '')` | Account identifier (unique across platform) |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` | Stores bcrypt hash once auth is added (Phase 2 uses non-loginable placeholder `!DISABLED_NO_LOGIN_PHASE_2!`) |
| `name` | `VARCHAR(255)` | Nullable | Display name |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp (UTC-aware) |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Auto-updated via trigger on every `UPDATE` |

### `projects`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `SERIAL` | `PRIMARY KEY` | Unique project identifier |
| `user_id` | `INTEGER` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Owning user |
| `name` | `VARCHAR(255)` | `NOT NULL`, `CHECK (trim <> '')`, `UNIQUE (user_id, name)` | Human-readable project name (unique per user) |
| `description` | `TEXT` | Nullable | Optional description |
| `target_url` | `VARCHAR(500)` | Nullable, `CHECK (~* '^https?://')` | Optional upstream URL; falls back to `TARGET_API_URL` when `NULL` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Auto-updated via trigger |

### `api_keys`

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `SERIAL` | `PRIMARY KEY` | Unique key record identifier |
| `project_id` | `INTEGER` | `NOT NULL REFERENCES projects(id) ON DELETE CASCADE` | Owning project |
| `name` | `VARCHAR(255)` | `NOT NULL`, `CHECK (trim <> '')` | Label (e.g., `"Production Key"`) |
| `key_prefix` | `VARCHAR(32)` | `NOT NULL`, `CHECK (trim <> '')` | Safe public prefix (e.g., `ak_live_9f3c2a1b`) for UI/logs |
| `key_hash` | `CHAR(64)` | `NOT NULL UNIQUE`, `CHECK (~ '^[0-9a-f]{64}$')` | Lowercase SHA-256 hex digest of the full key |
| `revoked_at` | `TIMESTAMPTZ` | Nullable | `NULL` = active; non-`NULL` = revoked timestamp (soft revocation) |
| `last_used_at` | `TIMESTAMPTZ` | Nullable | Updated after authenticated gateway requests |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Auto-updated via trigger |

### `schema_migrations` (created by `migrate.js`)

| Column | Type | Purpose |
|---|---|---|
| `filename` | `VARCHAR(255) PRIMARY KEY` | Applied migration filename (e.g., `001_initial_schema.sql`) |
| `applied_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | When the migration ran |

---

## 3. Core Database Concepts

### Primary Key vs. Foreign Key
- **Primary Key (`id`)**: Uniquely identifies a row within its own table and cannot be `NULL`.
- **Foreign Key (`user_id`, `project_id`)**: References the primary key of another table, enforcing referential integrity so orphan records cannot exist.
- **`ON DELETE CASCADE`**: Deleting a user removes their projects, and deleting a project removes its API keys automatically.

### Constraints
- **`UNIQUE`**: Prevents duplicate emails, duplicate project names under the same user (`(user_id, name)`), and duplicate `key_hash` values.
- **`CHECK`**: Enforces invariants directly inside PostgreSQL — most notably `key_hash ~ '^[0-9a-f]{64}$'`, which makes it impossible to accidentally store a plaintext API key in `key_hash`.
- **`NOT NULL`**: Guarantees required fields are always present.

### Indexes
- PostgreSQL **automatically** creates B-tree indexes for every `PRIMARY KEY` and `UNIQUE` constraint (so `users.email`, `projects(user_id, name)`, and `api_keys.key_hash` are already indexed!).
- PostgreSQL does **not** automatically index foreign key columns, so we explicitly added:
  - `idx_projects_user_id ON projects(user_id)`
  - `idx_api_keys_project_id ON api_keys(project_id)`
- **Trade-off**: Indexes speed up reads (`SELECT ... WHERE ...`) at the cost of extra disk space and slightly slower writes (`INSERT`/`UPDATE`). We avoid redundant indexes.

### Connection Pooling (`gateway/src/db/pool.js`)
- Opening a fresh TCP connection + PostgreSQL authentication handshake on every HTTP request adds latency and quickly hits `max_connections`.
- `pg.Pool` keeps a bounded pool of reusable connections (`DB_POOL_MAX`, default `10`). Concurrent requests borrow an idle client, run a query, and return it to the pool.
- `pool.on('error', ...)` catches unexpected idle-client disconnects so the Node process does not crash.
- Graceful shutdown (`SIGINT` / `SIGTERM` in `server.js`) calls `closePool()` (`pool.end()`) so connections drain cleanly.

### Parameterized Queries
```javascript
await query('SELECT * FROM projects WHERE id = $1', [projectId]);
```
PostgreSQL parses the SQL structure and parameter values separately. User input in `$1` is **never** interpreted as executable SQL, preventing SQL injection.

### Migrations (`gateway/src/db/migrate.js`)
- SQL files in `database/migrations/` are numbered (`001_initial_schema.sql`, `002_...sql`) and committed to Git.
- `migrate.js` reads unapplied files in sorted order and executes each inside a transaction (`BEGIN` → SQL → `INSERT INTO schema_migrations` → `COMMIT`). If anything fails, `ROLLBACK` restores the previous state.
- Re-running `npm run migrate` is **idempotent**: already-applied migrations are skipped.
- **Alternative**: Heavy migration frameworks (Prisma Migrate, Knex, Flyway). A tiny transaction-wrapped runner keeps dependencies minimal and behavior 100% transparent.

### Why NOT Use the `postgres` Superuser?
- The `postgres` superuser can bypass all permissions, drop any database, read arbitrary files/tables, and alter server configuration.
- Using a dedicated least-privilege application role (`api_gateway_app`) scoped strictly to `api_gateway_platform` limits the blast radius if the application or its credentials are ever compromised.

---

## 4. Setup & Verification Commands

1. Copy `.env.example` to `.env` at the project root (or `gateway/.env`) and fill in your password for `api_gateway_app`:
   ```env
   DATABASE_URL=postgresql://api_gateway_app:<YOUR_PASSWORD>@localhost:5432/api_gateway_platform
   ```
2. Run migrations (and optional dev seed):
   ```powershell
   cd gateway
   npm run migrate
   npm run seed
   ```
3. Run tests:
   ```powershell
   npm test
   ```
   (Runs unit tests always, and runs PostgreSQL integration tests automatically when `DATABASE_URL` is configured.)
4. Verify tables manually in `psql`:
   ```powershell
   & 'C:\Program Files\PostgreSQL\18\bin\psql.exe' -U api_gateway_app -d api_gateway_platform -h localhost -p 5432 -c "\dt"
   ```

---

## 5. Interview Questions & Concise Answers

1. **Why use a connection pool instead of creating a new DB connection per request?**
   TCP + TLS + auth handshakes per request add milliseconds of overhead and exhaust PostgreSQL's connection limit under concurrent load. A pool reuses a bounded set of open connections.
2. **Why doesn't `api_keys.key_hash` need a separate `CREATE INDEX`?**
   Its `UNIQUE` constraint automatically creates a B-tree index in PostgreSQL. Adding a second index would waste space and slow writes.
3. **Why wrap each migration in a transaction (`BEGIN` / `COMMIT` / `ROLLBACK`)?**
   PostgreSQL supports transactional DDL. If a migration fails halfway through, `ROLLBACK` leaves the schema clean instead of partially modified.
4. **How do parameterized queries stop SQL injection?**
   The SQL text and data values travel separately in the wire protocol. The database treats bound values strictly as literals, never as SQL syntax.
5. **Why shouldn't the app connect as the `postgres` superuser?**
   Principle of least privilege: if app credentials leak or a vulnerability occurs, a scoped role (`api_gateway_app`) cannot drop unrelated databases or execute superuser commands.
