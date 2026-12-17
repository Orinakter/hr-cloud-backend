# HANDOFF.md

## Current status
- Phase: Phase 1 — Identity & Org (T-006 DONE); next T-007
- Latest commit: `f5bbb0a feat(auth): add google oauth email verification password reset and sessions`; T-006 commit follow-up
- Verification: `npm run typecheck`, `npm run lint`, `npm test` — 20/20 passing (adds org profile/settings CRUD, invite, users list/filter, tenant isolation, self/last-admin guards, session revocation on deactivate, locale persistence + localized errors en/bn/hi).

## Completed work
- T-001..T-006 done: docs, scaffold, Prisma 7 schema/seed, auth core, OAuth/verification/reset/sessions, org profile/settings + user management + i18n (`src/lib/i18n.ts`, error handler localizes by `req.auth.locale`, `x-locale`, or `Accept-Language`).

## Next task
- T-007: Subscription config & entitlements: platform plan/price CRUD, effective plan resolution (ACTIVE/TRIALING, PAST_DUE 7-day grace, fallback FREE), feature guard middleware, employee/storage/admin-seat limit helpers (transactional enforcement), Free plan default.

## Key decisions
- Org users: invited users get a 7-day password-set token (PASSWORD_RESET type) and email; admins cannot deactivate/demote themselves; at least one active admin (COMPANY_ADMIN/HR_MANAGER) must remain. Admin seat roles = COMPANY_ADMIN + HR_MANAGER.
- Error messages localized from stable `code` catalog; unknown codes fall back to English AppError message.
