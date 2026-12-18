# AGENT.md — HR Cloud Backend

## Purpose & architecture
Multi-tenant Human Resource Management SaaS REST API for organizations (auth, employees, attendance, leave, payroll, recruitment, performance, documents, notifications, workflows, reports, subscriptions/billing, audit logs). Modular monolith: `route → validation middleware → controller → service → Prisma`. Services never depend on Express. Tenant scope always comes from the authenticated session, never from request bodies.

## Stack & exact dependency versions
Runtime: Node.js `>=20.19` (verified on v24.11.0), npm 11.
Production dependencies:
- `express@5.3.0`, `cors@2.8.6`, `helmet@9.0.0`, `express-rate-limit@8.7.6`, `cookie-parser@1.4.7`, `hpp` (if installed), `compression` optional
- `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `pg@8.23.1` (Prisma 7.10.1 pinned; no Prisma 8 packages)
- `zod@4.6.7`, `dotenv@18.0.10`, `jose@6.3.1`, `argon2@0.45.3`
- `stripe@23.3.0`, `cloudinary@2.12.0`, `multer@2.5.0`, `file-type@22.3.0`, `nodemailer@10.6.7`
- `pino@10.4.0`, `pino-http@11.0.0`
Dev dependencies: `prisma@7.10.1`, `typescript@5.9.3`, `tsx@4.23.16`, `vitest@5.1.2`, `supertest@7.3.2`, `eslint@10.17.0`, `@eslint/js@10.0.1`, `typescript-eslint@8.76.0`, `globals@17.15.0`, `@types/node@26.6.12`, `@types/express@5.0.6`, `@types/cors@2.8.19`, `@types/cookie-parser@1.4.10`, `@types/multer@2.3.0`, `@types/supertest@7.2.1`, `@types/pg@8.23.1`, `@seriousme/openapi-schema-validator@2.12.0` — exact versions in `package.json`.

## Folder structure
```
prisma/                 schema.prisma, migrations/, seed.ts
prisma7.config.ts       Prisma 7.10+ CLI config (schema, migrations, seed, DATABASE URL)
scripts/                stripe-sync.ts, build-openapi.ts, validate-openapi.ts, openapi/ (helpers, components, routes)
src/
  config/               env.ts (zod validation), constants, permissions
  generated/prisma/     generated Prisma client (custom output; gitignored/regenerated)
  lib/                  prisma.ts, logger.ts, errors.ts, response.ts, jwt.ts, cookies.ts, date.ts, i18n.ts
  middleware/           auth, authorize, tenant/scope, validate, rate-limit, csrf/origin, error, request-logger
  modules/<module>/     *.route.ts, *.controller.ts, *.service.ts, *.validation.ts, *.interface.ts
  routes/               /api/v1 router assembly
  app.ts, server.ts     Express app factory, HTTP server + graceful shutdown
  types/                express augmentation / shared types
tests/                  vitest integration/unit tests
api.json                OpenAPI 3.1.0 contract (source of truth for frontend)
```

## Coding rules
Follow `CODINGRULES.md` strictly: inspect before edit, reuse shared helpers, thin routes/controllers, business logic in services, validation at boundaries with zod, central error handler + `AppError`, consistent `sendResponse` shape `{ success, statusCode, message, code?, data?, meta? }`, strict TypeScript (no careless `any`/casts), transactions for multi-step business operations, pagination on collections, select/omit sensitive fields, tenant-scoped queries, no fake success/mock APIs.

## Environment variables (names only; values never committed/printed)
Existing in backend `.env`: `DATABASE_URL`, `REDIS_USER`, `REDIS_PASSWORD`, `REDIS_HOST`, `REDIS_PORT` (reserved/optional), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `BACKEND_URL`, `FRONTEND_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.
Required/optional keys to add (names only): `NODE_ENV`, `PORT`, `DIRECT_URL` (non-pooled Neon URL for Prisma CLI migrations), `ACCESS_TOKEN_SECRET`, `ACCESS_TOKEN_TTL_MINUTES`, `REFRESH_TOKEN_TTL_DAYS`, `COOKIE_SAMESITE` (`lax`/`none`), `CORS_ORIGINS` (optional comma list), `AUTH_DEV_EXPOSE_TOKENS` (dev/test only, default false), `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` (optional SMTP; without SMTP reset/verify links are logged in non-production), `PLATFORM_OWNER_EMAIL`, `PLATFORM_OWNER_PASSWORD` (optional seed), `STRIPE_PRICE_*` optional overrides (DB/Stripe sync is the primary source), `STRIPE_PORTAL_CONFIGURATION_ID` optional. `STRIPE_WEBHOOK_SECRET` must be a real Stripe signing secret for webhook processing (test mode locally via Stripe CLI); webhook endpoint returns 503 `WEBHOOK_NOT_CONFIGURED` when empty.

## Database / Prisma conventions
- Prisma ORM **7.10.1** only (`prisma`, `@prisma/client`, `@prisma/adapter-pg` pinned together). ESM: `"type": "module"`.
- `prisma7.config.ts` at project root: loads `dotenv/config`, schema `prisma/schema.prisma`, migrations `prisma/migrations`, seed `tsx prisma/seed.ts`, datasource `DIRECT_URL ?? DATABASE_URL` for CLI/migrations.
- `prisma/schema.prisma`: `datasource db { provider = "postgresql" }` (no URL in schema), generator `prisma-client` with explicit output `../src/generated/prisma`, `moduleFormat = "esm"`, `importFileExtension = "js"`.
- Runtime client: `PrismaPg` adapter with pooled `DATABASE_URL`, explicit pool/timeouts (`max`, `connectionTimeoutMillis`, `idleTimeoutMillis`) for Neon; import `PrismaClient` from `src/generated/prisma/client.ts` path, never blindly from `@prisma/client`.
- Migrations: non-destructive `prisma migrate dev`/`deploy` only; never `reset`. Validate generate, migration, runtime connectivity.
- IDs: cuid/uuid strings. Tenant tables carry `organizationId` + indexes on hot query columns + org-scoped unique constraints. Money stored as integer cents (`*Cents Int`); leave days as `Decimal(6,2)`; dates (`@db.Date`) stored as UTC midnight.
- Enums for roles/statuses. Soft delete only `Employee.deletedAt`; document deletions remove Cloudinary asset + DB metadata. Transactions for org creation, leave approval/balance, payroll run generation, refresh token rotation, webhook processing, file upload rollback cleanup.
- Seed: plans/prices (Free/Starter/Growth/Business/Enterprise), optional platform owner from env, default leave types are created per organization at registration. Stripe price IDs live in `PlanPrice.stripePriceId` (DB), created by `scripts/stripe-sync.ts`, never hardcoded.

## Plans & pricing recommendation (DB-configurable; seeded values)
Research (Zoho People $1.25–4.50/user/mo annual; Keka $9–22 PEPM; BambooHR $10–25 PEPM or $250–650/mo flat ≤25 staff; Gusto $49+$6 to $180+$22). Recommended flat headcount bands in USD, 2 months free yearly (≈17% off):
- FREE: $0 — 5 active employees, 100 MB storage, 1 admin seat. Directory, basic leave/attendance, basic settings; no payroll/recruitment/performance/workflows/advanced analytics/automation/audit logs/integrations/API/SSO.
- STARTER: $19/mo or $190/yr — 20 active employees, 1 GB storage, 2 admin seats. Core HR, attendance, leave, documents, basic reports.
- GROWTH: $49/mo or $490/yr — 50 active employees, 5 GB storage, 5 admin seats. Starter + payroll, recruitment, performance, approval workflows.
- BUSINESS: $99/mo or $990/yr — 150 active employees, 25 GB storage, 10 admin seats. Growth + advanced analytics, automation, audit logs, integrations, API access.
- ENTERPRISE: custom (contact sales; limits/pricing configurable per contract) incl. SSO, custom workflows, priority support.
Rationale: flat bands undercut BambooHR/Gusto for small teams, sit above Zoho's per-user floor to fund payroll/workflow modules, and price Business below ~$1/employee/month at 150 seats while capturing analytics/API value. Prices, limits, features, currencies and monthly/yearly prices are DB rows; Stripe Price IDs are synced per plan/cycle/currency.

## Security standards
Helmet, CORS allowlist with credentials, global + auth/upload rate limits, secure HttpOnly cookies (`SameSite` configurable, `Secure` in production), access JWT (Bearer and/or cookie) + opaque hashed refresh tokens with rotation/reuse detection/revocation, Argon2id passwords, generic auth failure codes, Google OAuth state validation (DB nonce + HttpOnly cookie) and verified-email-only account linking, password reset/email verification hashed tokens with single use + expiry, zod validation on body/query/params, RBAC permission matrix + department/self scopes, tenant isolation on every query/update/delete/file access, no mass assignment, safe uploads (Multer memory limits + magic-byte/MIME/ext allowlist + generated Cloudinary IDs, private delivery for documents), Stripe signature verification + idempotent webhook events, pino redaction of secrets/tokens/cookies/passwords, no stack traces in production, graceful shutdown & unhandled error handlers.
Localization: `en` default, `bn`, `hi`; user locale stored on `User.locale` + org default; error responses carry stable `code` plus localized `message` from backend catalog (no business logic on strings); dates/amounts returned as ISO/numeric for locale-aware client formatting.

## PowerShell commands
```powershell
cd D:\projects\hr-cloud\hr-cloud-backend
npm install
npx prisma generate
npm run prisma:migrate:dev -- --name <name>    # non-destructive dev migration
npm run prisma:migrate:deploy
npm run db:seed
npm run stripe:sync
npm run dev                                     # tsx watch src/server.ts, port from PORT (5000)
npm run build
npm run start
npm run typecheck
npm run lint
npm run test
npm run openapi:build; npm run openapi:validate
```

## API contract & frontend integration
- Base URL `http://localhost:5000/api/v1` (per `BACKEND_URL`); OpenAPI 3.1 at `api.json` (keep in sync with implementation; planned endpoints only in ROADMAP).
- Success envelope: `{ success: true, statusCode, message, code?, data, meta? }`. Error envelope: `{ success: false, statusCode, message, code, errors?, requestId? }`.
- Auth: send `Authorization: Bearer <accessToken>`; refresh via `POST /auth/refresh` with credentials/cookie; cookies `accessToken` (optional HttpOnly) and `refreshToken` (HttpOnly, path `/api/v1/auth`). Frontend must call `fetch` with `credentials: 'include'` for auth/billing/upload requests and never store refresh tokens.
- Pagination: `page` (1-based, default 1), `limit` (default 20, max 100), response `meta: { page, limit, total, totalPages }`. Sorting `sortBy`/`sortOrder=asc|desc` on allowed fields. Dates `YYYY-MM-DD` for date filters/body dates, ISO-8601 for timestamps. IDs are strings. Tenant/role/plan come from token, never request body.
- Uploads: `multipart/form-data` field `file`; max 10 MB default; allowed image/PDF/DOC/DOCX types; plan storage enforced server-side. Webhooks: `POST /api/v1/webhooks/stripe` raw JSON body with `stripe-signature`, verified server-side, idempotent.
