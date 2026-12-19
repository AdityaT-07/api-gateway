# 03 — API Keys (Generation, Hashing, Validation & Revocation)

> Covers the Phase 2 API-key security lifecycle, gateway middleware integration, temporary management endpoints, and interview prep.

---

## 1. What Is an API Key and Why Do We Need It?

An **API key** is a long, high-entropy random secret used by programs/clients to identify themselves to the API Gateway via the `X-API-Key` header:

```http
X-API-Key: ak_live_<64 hex characters>
```

- **Authentication**: Answers *"who is calling?"* (which project/key owns the request).
- **Future Rate Limiting (Phase 3)**: Rate limits cannot be enforced reliably until requests are tied to an authenticated API key.
- **Revocation**: Individual compromised keys can be disabled instantly without affecting other keys or projects.

---

## 2. Key Format & Cryptographic Randomness

Generated in [`gateway/src/services/apiKey.service.js`](../gateway/src/services/apiKey.service.js):

```text
ak_live_<64 lowercase hex characters>
\______/\___________________________/
namespace   32 random bytes (256 bits)
```

- **Generator**: `crypto.randomBytes(32)` — Node.js's OS-backed cryptographically secure pseudorandom number generator (CSPRNG).
- **Why NOT `Math.random()`?** `Math.random()` is a predictable pseudorandom generator designed for simulations/UI, not security. An attacker observing outputs can predict future keys.
- **Entropy**: 32 bytes = 256 bits ($2^{256}$ possible keys), making guessing or brute-forcing computationally infeasible.
- **Public Prefix (`key_prefix`)**: The first 16 characters (`ak_live_` + first 8 hex chars, e.g., `ak_live_9f3c2a1b`). Stored in plaintext because it reveals only 32 bits of the 256-bit secret and lets developers recognize which key is which in dashboards/logs without exposing the key itself.

---

## 3. Why Hash API Keys with SHA-256 (Not Plaintext, Not bcrypt)?

### Why NOT store plaintext API keys?
- If the database, backups, or logs are ever compromised, attackers immediately gain usable credentials for every project.
- By storing only a one-way cryptographic hash, the plaintext key is **unrecoverable** from PostgreSQL.
- The plaintext key is shown **exactly once** in the `201 Created` response when generated, along with a warning to save it.

### Why SHA-256 instead of bcrypt?
| Property | Human Password | Generated API Key |
|---|---|---|
| Entropy | Low (guessable words/patterns) | Very high (256 random bits) |
| Hash algorithm | Slow & salted (`bcrypt` / `argon2`) | Fast (`SHA-256`) |
| Lookup pattern | Fetch user by email, then compare | Direct indexed lookup by `key_hash` |
| Latency impact | Runs once at login (~100ms OK) | Runs on **every** API request (<1ms required) |

Using `bcrypt` on API keys would add ~100ms overhead to every proxied request and prevent direct B-tree lookup on `key_hash`. With 256 bits of CSPRNG randomness, SHA-256 resists brute-force completely.

Additionally, `validateApiKey()` verifies the retrieved hash with `crypto.timingSafeEqual()` as defense in depth against timing side-channels.

---

## 4. Validation Flow in the Gateway

```text
Client Request (with X-API-Key header)
        │
        ├── GET /health, GET /gateway/health  ──► Public (no API key required)
        │
        └── /api/* (proxied routes)
                  │
                  ▼
        [apiKeyAuth.middleware.js]
          1. Missing / blank X-API-Key     ──► 401 API_KEY_MISSING
          2. Fails ^ak_live_[0-9a-f]{64}$  ──► 401 API_KEY_INVALID (skips DB!)
          3. Hash with SHA-256
          4. Query PostgreSQL by key_hash (+ JOIN projects)
          5. DB unreachable                ──► 503 DATABASE_UNAVAILABLE (fail-closed)
          6. Not found / hash mismatch     ──► 401 API_KEY_INVALID
          7. revoked_at IS NOT NULL        ──► 401 API_KEY_REVOKED
          8. Update last_used_at (non-blocking)
          9. Attach req.apiKey = { id, projectId, projectName, targetUrl, keyPrefix, name }
                  │
                  ▼
        [proxy.controller.js] + [proxy.service.js]
          - Strips X-API-Key before forwarding (upstream never sees client secret!)
          - Attaches non-secret X-Gateway-Project-Id and X-Gateway-Key-Id headers
          - Uses project.target_url if set, else TARGET_API_URL env var
                  │
                  ▼
             Demo API (:6000)
```

### Fail-Closed for Authentication vs. Fail-Open for Rate Limiting
- **Authentication (this phase)**: If PostgreSQL is down, `apiKeyAuth` returns **`503 Service Unavailable`** (fail-closed). We **never** bypass authentication during a DB outage.
- **Rate Limiting (Phase 3/4)**: Redis downtime can be configured as fail-open (prioritizing availability for already-authenticated callers).

---

## 5. Soft Revocation (`revoked_at`) vs. Hard Delete

When `POST /api/keys/:keyId/revoke` is called:

```sql
UPDATE api_keys
SET revoked_at = NOW()
WHERE id = $1 AND revoked_at IS NULL
```

Why soft revocation instead of `DELETE FROM api_keys`?
- Preserves **audit history** (when a key existed and exactly when it was revoked).
- Keeps future **foreign key integrity** for `request_logs` / analytics tied to that `api_key_id`.
- Gives clear error semantics: an already-revoked key returns `401 API_KEY_REVOKED` (and re-revoking returns `409 API_KEY_ALREADY_REVOKED`).

---

## 6. Authentication (`401`) vs. Authorization (`403`)

- **`401 Unauthorized`** (really means *unauthenticated*): Missing, invalid, or revoked `X-API-Key`. The gateway cannot verify a valid identity.
- **`403 Forbidden`**: Caller is identified, or the action itself is disallowed (for example, our `devOnly` guard returns `403 DEV_ENDPOINT_DISABLED` in production).

---

## 7. Temporary Phase 2 Management Endpoints

Because JWT signup/login is outside Phase 2 scope, these minimal routes are mounted directly on the gateway and scoped to a single seeded dev user (`DEV_USER_EMAIL`):

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/projects` | Create a project (`name`, optional `description`, optional `targetUrl`) |
| `GET` | `/api/projects` | List projects for the dev user |
| `POST` | `/api/projects/:projectId/keys` | Create API key — **returns plaintext `api_key` once** |
| `GET` | `/api/projects/:projectId/keys` | List non-secret key metadata (never `api_key` or `key_hash`) |
| `POST` | `/api/keys/:keyId/revoke` | Soft-revoke an API key (`revoked_at = NOW()`) |

> **Security Safeguard**: All five endpoints use `devOnly` middleware, which returns `403 DEV_ENDPOINT_DISABLED` whenever `NODE_ENV === 'production'`. The dev user's `password_hash` is `!DISABLED_NO_LOGIN_PHASE_2!`, which cannot match any bcrypt password check. These endpoints will move behind JWT auth in the Backend API phase.

### Security Hygiene Checklist
- Plaintext API keys are never stored in PostgreSQL or logged.
- `key_hash` is never returned by any HTTP endpoint.
- `X-API-Key` is stripped before forwarding to the upstream target API.
- Database errors and stack traces are never leaked in HTTP responses.

---

## 8. How This Connects to Phase 3 (Redis + Rate Limiting)

In the next phase:
- Redis will cache `{ keyId, projectId, targetUrl, revoked }` to avoid hitting PostgreSQL on every request.
- Revoking a key will immediately invalidate its Redis cache entry.
- Rate-limiting middleware will run **right after** `apiKeyAuth`, keyed by `req.apiKey.id`.

---

## 9. Interview Questions & Concise Answers

1. **Why do you store SHA-256 hashes of API keys instead of plaintext or bcrypt?**
   Plaintext leaks expose every client credential if the DB is breached. API keys have 256 bits of CSPRNG entropy, so slow bcrypt isn't needed for brute-force resistance and would hurt per-request latency and prevent indexed lookups. SHA-256 is fast, one-way, and indexable.
2. **Why store a `key_prefix` alongside `key_hash`?**
   So users and operators can identify keys in UI/logs (e.g., `ak_live_9f3c2a1b`) without exposing or recovering the secret.
3. **Why should the gateway strip `X-API-Key` before proxying to the upstream API?**
   The API key is a credential for the gateway, not the backend service. Forwarding it increases blast radius if the upstream logs headers or is compromised.
4. **Why fail-closed (`503`) if PostgreSQL is down during API-key validation?**
   Letting unauthenticated requests through during a database outage breaks the core security boundary of the gateway.
5. **What is the difference between `401` and `403`?**
   `401` means credentials are missing, invalid, or revoked (identity not established). `403` means the request/action is forbidden even without missing credentials (e.g., insufficient permissions or disabled endpoint).
