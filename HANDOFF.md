# HANDOFF.md

## Current status
- Phase: Phase 0 — Documentation baseline (T-001 DONE)
- Latest commit: `f1b28f8 initial setup done` (branch `main`, remote `origin`)
- Verification: repository inspection only; no application code yet.

## Completed work
- T-001: Inspected repo (empty except `CODINGRULES.md`, `.env`, `.gitignore`), confirmed Prisma 7.10.1 is latest stable 7.x (npm `latest` is Prisma 8 RC — not used), confirmed Neon PostgreSQL pooled TCP DATABASE_URL + Stripe test key, read official Prisma 7 docs, researched HR SaaS pricing.
- Created `AGENT.md`, `ROADMAP.md`, `HANDOFF.md`.

## Environment findings (names only)
- Backend `.env` has DATABASE_URL (Neon pooled), Redis vars (unused/optional), Cloudinary credentials, Google OAuth client/redirect URI (`http://localhost:3000`), BACKEND_URL (`http://localhost:5000`), FRONTEND_URL (`http://localhost:3000`), Stripe test secret key; `STRIPE_WEBHOOK_SECRET` is empty.
- Frontend repo inspected only; it is also empty (no files to integrate with yet) and must not be modified.

## Next task
- T-002: scaffold package.json/tsconfig/ESLint/Vitest, env validation, logger, error/response utilities, Express 5 app skeleton, health/readiness, graceful shutdown; add missing env keys (names per AGENT.md) without overwriting existing values.

## Key decisions
- Prisma 7.10.1 + `prisma7.config.ts` + `prisma-client` generator output `src/generated/prisma` + `@prisma/adapter-pg` (long-running Express over Neon pooled TCP; `DIRECT_URL` for CLI migrations).
- Express 5 native async error propagation + centralized error handler and `sendResponse`; zod validation.
- Plans/prices DB-backed, Stripe price IDs synced to DB, never hardcoded.
- Google OAuth uses existing `GOOGLE_REDIRECT_URI`; supports frontend callback exchange (`POST /auth/google/callback`) and backend GET callback.
- Local dev without SMTP logs verification/reset links (non-production) or exposes tokens only when `AUTH_DEV_EXPOSE_TOKENS=true` in non-production.
