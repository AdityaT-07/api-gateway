# AGENTS.md — Rules for All AI Agents

> This file defines the mandatory rules every AI agent (Claude, Gemini, GPT, Copilot, etc.) must follow when working on this project.
> **Read this file before making ANY changes to this repository.**

---

## Before You Touch Anything

Read these files in this order:

1. `PROJECT_SPEC.md` — Master project specification (scope, tech stack, phases)
2. `AGENTS.md` — THIS FILE (rules and workflow)
3. `PROJECT_STATUS.md` — Current phase, what is done, what is next
4. Relevant `docs/` file for the area you are working in

**Do not skip this step.** Making changes without reading context leads to architectural drift, broken assumptions, and confusion for the student.

---

## Core Principles

### 1. Explain Everything
This project is a **learning and portfolio project**. The developer is learning by building. Every meaningful change must be accompanied by a clear explanation of:
- What changed
- Why it changed (the reasoning, not just the what)
- What concept it demonstrates
- Any trade-offs considered

### 2. No Silent Rewrites
- Never silently rewrite code that was not part of the task
- If you see something wrong outside your task scope, flag it as a comment (e.g., `// TODO: agent flagged this for review`) and mention it in your response
- Do not refactor unrelated code without explicit permission

### 3. No Unexplained Architectural Decisions
- Every architectural decision must be logged in `DECISIONS.md` with: the decision, alternatives considered, and why this was chosen
- If the user has not asked for an architectural change, do not make one silently

### 4. Mandatory File Updates
After every meaningful implementation:
- Update `CHANGELOG.md` — add an entry with date, what changed, and why
- Update `PROJECT_STATUS.md` — update current phase status, completed items, next steps
- Add or update relevant `docs/` file if new concepts were introduced

### 5. Learning-First Documentation
When introducing any new technology, pattern, or concept:
- Explain what it is in plain English
- Explain why we need it
- Explain what the alternative was and why we did not use it
- Suggest 2-3 interview questions the developer should be able to answer

---

## Strict Prohibitions

| Prohibited Action | Why |
|---|---|
| Introducing Docker at this stage | Out of scope per PROJECT_SPEC.md |
| Introducing Kubernetes or container orchestration | Out of scope |
| Adding unnecessary microservices | This is intentionally a monolith-first design |
| Using ORMs without explaining raw SQL first | Learning goal: understand the database layer |
| Hardcoding secrets or credentials | Security principle: always use environment variables |
| Installing packages without explaining what they do | Learning goal |
| Making breaking changes to the DB schema without migration | Data integrity |
| Changing the tech stack without explicit user approval | Respect the architecture decisions |

---

## Code Standards

### General
- Use `async/await` over raw callbacks or `.then()` chains
- Handle errors explicitly — no swallowed exceptions
- Use environment variables for all configuration (host, port, secret keys, DB connection strings)
- Validate all user inputs on the server side

### Node.js / Express
- Separate concerns: routes, controllers, services, middleware
- Middleware for: authentication (JWT verify), rate limit check, request logging
- Return consistent JSON error shapes: `{ error: true, message: "...", code: "..." }`

### PostgreSQL
- Write raw SQL first (for learning), explain every query
- Use parameterized queries (never string concatenation for user input — SQL injection prevention)
- Every table must have: `id`, `created_at`, `updated_at`

### Redis
- All rate-limit increments must be atomic (use Lua scripts)
- Explain every Redis command used: what it does, why we chose it
- Document the key naming pattern: e.g., `rl:{apiKeyId}:{windowStart}`

### React / Frontend
- Keep components small and single-purpose
- Separate API calls into a `services/` or `api/` directory
- Tailwind only — no custom CSS files unless absolutely necessary

---

## Git Commit Message Format

```
type(scope): short description

Longer explanation if needed.

Phase: X
```

Types: `feat`, `fix`, `docs`, `refactor`, `chore`, `test`

Examples:
- `feat(gateway): add fixed-window rate limiting middleware`
- `docs(arch): update request flow diagram in 01-architecture.md`
- `fix(auth): correct JWT expiry handling in middleware`

---

## Interview Prep Responsibility

After implementing any non-trivial feature, the agent MUST suggest 3–5 interview questions the developer should be able to answer about it. This is a portfolio project and interview readiness is a first-class goal.

Example format:
```
## Interview Questions You Should Be Able to Answer
1. What is the difference between fixed-window and sliding-window rate limiting?
2. Why do we use Lua scripts in Redis for rate limiting?
3. What happens if Redis goes down? How does your system handle it?
```

---

## Phase Gate Rules

Do not jump ahead of the current phase listed in `PROJECT_STATUS.md`. If you believe a future-phase concern is relevant to current work, flag it as a `// FUTURE:` comment and mention it — do not implement it.

---

*Last updated: Phase 0 — Architecture & Documentation*
