# HANDOFF.md

## Current status
- Phase: Phase 1 — Identity (T-004 DONE); next T-005
- Latest commit: `54c8429 feat(db): configure prisma 7.10 with adapter-pg schema and seed`
- Verification: `npm run typecheck`, `npm run lint`, `npm test` — 10/10 passing (health, readiness, auth register/login/logout/refresh rotation + replay revocation, permission matrix). Argon2id + Neon transactions verified (interactive transactions use `runTransaction` with maxWait 10s for Neon cold starts).

## Completed work
- T-004: `src/config/permissions.ts` (permission constants + role matrix), `src/lib/{jwt,password,cookies,audit,transaction}.ts`, org bootstrap (`createOrganizationWithAdmin`: org + settings + FREE subscription + 4 default leave types + COMPANY_ADMIN), auth module (register, login with lockout after 5 failures/15 min, refresh rotation + family reuse revocation, logout, me), `requireAuth`/`authorize`/`requireOrganization`/`requirePlatformOwner` middleware, auth routes mounted at `/api/v1/auth`.

## Next task
- T-005: Google OAuth (GET `/auth/google` state + cookie, POST `/auth/google/callback` code exchange + safe linking, GET callback redirect), email verification, forgot/reset password, sessions list/revoke; mail helper (SMTP optional; dev logs link; `AUTH_DEV_EXPOSE_TOKENS` in non-prod only for tests).

## Key decisions
- Auth tokens: short-lived HS256 access JWT (Bearer and HttpOnly cookie path `/api/v1`), opaque 48-byte refresh token in HttpOnly cookie path `/api/v1/auth`, hashed SHA-256 in DB with family rotation. `GOOGLE_REDIRECT_URI` is currently `http://localhost:3000`, so SPA exchanges code/state via POST callback; GET callback also supported for backend redirect URI deployments.
- Access token payload includes org/role; `requireAuth` re-reads user from DB each request so deactivation/role changes take effect immediately.
- Platform owner has no organization; org-scoped endpoints require `requireOrganization`.
