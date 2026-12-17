# HANDOFF.md

## Current status
- Phase: Phase 1 — Identity (T-005 DONE); next T-006
- Latest commit: `TBD` (T-005)
- Verification: `npm run typecheck`, `npm run lint`, `npm test` — 15/15 passing (health, auth core, permission matrix, email verification, password reset single-use + session revocation, sessions list/revoke, Google OAuth state + linking mocks).

## Completed work
- T-001 docs baseline, T-002 scaffold, T-003 Prisma 7.10.1 schema/migration/seed.
- T-004 auth core: register/login/refresh rotation + reuse detection/logout/me, Argon2id, JWT, cookies, RBAC, audit.
- T-005: Google OAuth (`GET /auth/google` state + HttpOnly `oauthState` cookie, `POST /auth/google/callback`, `GET /auth/google/callback` redirect), verified-email safe account linking and org bootstrap for new Google users; single-use hashed email verification and password reset tokens (password reset revokes all sessions); session listing/revocation by family; optional SMTP mail with non-prod logging; `AUTH_DEV_EXPOSE_TOKENS` only non-prod.

## Next task
- T-006: Organization profile/settings, users list/invite/update role/deactivate, locale preference, localized error messages (`en`/`bn`/`hi`).

## Key decisions
- Auth tokens: short-lived HS256 access JWT (Bearer and HttpOnly cookie path `/api/v1`), opaque 48-byte refresh token in HttpOnly cookie path `/api/v1/auth`, hashed SHA-256 in DB with family rotation. Google OAuth uses `GOOGLE_REDIRECT_URI`; supports both SPA code/state exchange and backend redirect.
- `requireAuth` re-reads user from DB each request so deactivation/role changes take effect immediately.
