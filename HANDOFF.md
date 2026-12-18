# HANDOFF.md

## Current status
- Phase: Phase 3 - Engagement & Insight (T-018 DONE); next T-019
- Latest commit: `0d96efa` (T-018)
- Verification: T-018 `npm run openapi:build` (179 operations, 182 schemas), `npm run openapi:validate` (OpenAPI 3.1 schema validation passed; 179 implemented routes documented, 0 missing, 0 extra), `npm run typecheck`, `npm run lint`, `npm run build`.

## Completed work
- T-001..T-018 done. T-018 adds:
  - Generated `api.json` (OpenAPI 3.1.0) covering all 179 implemented routes: every `/api/v1` module plus root `/health`, `/ready` and `POST /api/v1/webhooks/stripe`.
  - Reusable component schemas for the success/error envelopes and pagination, auth, organizations, users, plans/prices, subscriptions, billing, departments, designations, employees/history, shifts, holidays, attendance, leave types/balances/requests, workflows, salary components/salaries/payroll runs/payslips, recruitment jobs/applicants/funnel, performance reviews/goals/feedback, documents/upload forms/signed links/avatar, notifications, audit logs, analytics/reports/dashboard, and platform admin views.
  - Operation-level `security` using `bearerAuth`, `cookieAuth` and `refreshTokenCookie`, explicit public routes (`security: []`), request/response examples, wrapped success/error schemas, shared error responses (`components.responses`), `page`/`limit` pagination and count meta, multipart upload bodies, and the Stripe webhook raw JSON body + required `stripe-signature` header.
  - `scripts/openapi/helpers.ts` (schema/parameter/response/envelope/example helpers), `scripts/openapi/components.ts` (component schemas), `scripts/openapi/routes.ts` (typed definitions of every route), `scripts/build-openapi.ts` (deterministic builder writing `api.json`), and `scripts/validate-openapi.ts` (validates `api.json` with `@seriousme/openapi-schema-validator` and compares documented methods/paths against Express routes parsed from `src/modules/**/*.route.ts`, `src/routes/index.ts` and `src/app.ts` in both directions, plus operationId/path-parameter checks).
  - Package scripts `openapi:build` and `openapi:validate`; pinned devDependency `@seriousme/openapi-schema-validator@2.12.0`.
- Changed files: `api.json`, `scripts/build-openapi.ts`, `scripts/validate-openapi.ts`, `scripts/openapi/helpers.ts`, `scripts/openapi/components.ts`, `scripts/openapi/routes.ts`, `package.json`, `package-lock.json`, `ROADMAP.md`, `HANDOFF.md`, `AGENT.md`.

## Next task
- T-019: Automated test suite: unit + integration (auth, RBAC, tenant isolation, limits, stripe webhook signature/idempotency, mocked uploads, leave/workflow/payroll critical flows); `tests/**`, `vitest.config.ts`; `npm test` passes against dev DB with isolated unique org data and cleanup; no destructive operations.

## Key decisions
- `api.json` is generated from typed TypeScript definitions in `scripts/openapi/*`; do not hand-edit `api.json`. Run `npm run openapi:build` after route, validation schema, or response changes, then `npm run openapi:validate`.
- `scripts/validate-openapi.ts` derives implemented routes from source route files and router/app mounts rather than a hardcoded list, so any new endpoint must be documented (and unimplemented documented endpoints fail validation).
- OpenAPI server is `http://localhost:5000` with full paths carrying the `/api/v1` prefix; `/health` and `/ready` are documented at the application root.
- Error responses are shared under `components.responses`; every operation includes a `500` response by default in addition to route-specific errors. Public routes explicitly set `security: []`.
- Authenticated operations accept bearer access tokens or the access-token cookie; refresh uses only the `refreshToken` cookie. Optional-auth logout documents both anonymous and cookie/bearer security.
