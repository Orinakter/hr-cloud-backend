# HANDOFF.md

## Current status
- Phase: Phase 1 — Foundation (T-003 DONE)
- Latest commit: `8ec8f57 chore: scaffold express 5 typescript backend foundation` (branch `main`, remote `origin`)
- Verification: `npm run typecheck`, `npm run lint`, `npm test` (3/3) pass; Prisma validate/generate, migration `20261217161429_init` applied to existing Neon DB (was empty), seed completed (5 plans + prices).

## Completed work
- T-001 docs baseline; T-002 Express 5/TS scaffold, env validation, logger, error/response, security middleware, health/readiness.
- T-003: Full Prisma 7.10.1 schema (auth, org, plans/subscriptions, HR, payroll, recruitment, performance, documents, notifications, workflows, audit, webhook events), `prisma7.config.ts` (uses `DIRECT_URL` for CLI), `@prisma/adapter-pg` runtime client (`src/lib/prisma.ts`, pooled `DATABASE_URL`), generated client in `src/generated/prisma` (gitignored), idempotent `prisma/seed.ts` (Free/Starter/Growth/Business/Enterprise + USD monthly/yearly prices; optional platform owner via env), readiness switched to Prisma.

## Next task
- T-004: Auth core (register org + free plan + default leave types, login, refresh rotation/reuse detection, logout, me), Argon2id, JWT access tokens, HttpOnly cookies, RBAC permission matrix, auth/authorize middleware, audit helper, signup notifications config.

## Key decisions
- Prisma 7.10.1, `prisma7.config.ts`, `prisma-client` generator (`esm`, `importFileExtension = "js"`), `@prisma/adapter-pg` pool max 10, connection timeout 10s, idle 30s.
- Monetary amounts integer cents; leave days Decimal(6,2); dates `@db.Date` at UTC midnight; soft delete only Employee.
- Plan features: `core_hr, attendance, leave, documents, basic_reports, payroll, recruitment, performance, workflows, advanced_analytics, automation, audit_logs, integrations, api_access, sso, priority_support`.
