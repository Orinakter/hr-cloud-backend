# HANDOFF.md

## Current status
- Phase: Phase 1 — Foundation (T-002 DONE)
- Latest commit: `ac371aa docs: add agent guide, roadmap and handoff baseline` (branch `main`, remote `origin`)
- Verification: `npm run typecheck`, `npm run lint`, `npm run build` pass; `npm test` 3/3 passing (health, readiness against Neon, 404 envelope).

## Completed work
- T-001: Repo inspection, Prisma 7.10.1 version verification, official Prisma 7 docs review, pricing research, docs baseline.
- T-002: `package.json` (all deps pinned; Prisma 7.10.1 + adapter-pg; Express 5; zod 4; ESM), tsconfig/ESLint/Vitest configs, strict env validation (`src/config/env.ts`), pino logger with redaction, `AppError` + global error handler (Zod/Prisma/Multer mapping), `sendResponse`, health/readiness via `pg` (temporary until Prisma T-003), helmet/CORS allowlist/rate limits/origin guard, graceful shutdown, `.env.example`, updated `.gitignore`.
- Env: appended missing keys to `.env` (NODE_ENV, PORT, DIRECT_URL without pooler, generated ACCESS_TOKEN_SECRET, token TTLs, COOKIE_SAMESITE, CORS_ORIGINS, AUTH_DEV_EXPOSE_TOKENS=false). Existing values untouched.

## Next task
- T-003: Prisma 7.10.1 schema (core/auth/org/plans/audit), `prisma7.config.ts`, pg adapter client, initial non-destructive migration, generated client, signup seed plan data; replace readiness health check with Prisma.

## Key decisions
- Prisma 7.10.1 + `prisma7.config.ts` + generator output `src/generated/prisma` + `@prisma/adapter-pg` (long-running Express over Neon pooled TCP; `DIRECT_URL` for CLI migrations).
- Express 5 native async error propagation; no catchAsync wrapper needed. `req.requestId` (not `req.id`, which pino-http owns).
- Zod validation middleware uses `Object.defineProperty` for Express 5 read-only `req.query`.
- Plans/prices DB-backed, Stripe price IDs synced to DB, never hardcoded.
- Google OAuth uses existing `GOOGLE_REDIRECT_URI`; supports frontend callback exchange (`POST /auth/google/callback`) and backend GET callback.
