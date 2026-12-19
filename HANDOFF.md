# HANDOFF.md

## Current status
- Phase: all roadmap tasks DONE (T-001..T-020); no next task.
- Latest commit: `pending T-020 commit` (T-020)
- Verification (local, dev Neon DB):
  - `npm test`: 16 files, 82 tests passed (parallel workers, 233.47s).
  - `npm run typecheck`, `npm run lint`, `npm run build`: passed.
  - `npm run openapi:build` (179 operations, 182 schemas) and `npm run openapi:validate`: passed (179 implemented routes documented, 0 missing, 0 extra).
  - `npx prisma migrate status`: 1 migration, database schema up to date.
  - `npm run cloudinary:check`: private upload + signed download 200, temporary asset deleted.
  - `npm run stripe:sync -- --dry-run`: plans/prices readable; Stripe test-mode balance API read succeeded (`livemode: false`).
  - Server smoke on `PORT=5099`: `/health` 200 ok, `/ready` 200 database up, public `/api/v1/plans` 200, `/api/v1/auth/google?mode=json` 200 with Google URL and `oauthState` cookie.
  - Cleaned stale `@example.test` fixtures left by interrupted runs: 7 organizations (cascading users), 1 platform-owner test user, 1 temporary plan. Seeded plans remain FREE/STARTER/GROWTH/BUSINESS/ENTERPRISE.

## Completed work
- T-001..T-020 done. T-020 final verification:
  - Verified env validation via built server boot, DB connectivity/migrations, health/ready, OAuth start, Cloudinary upload/signed download, Stripe test-mode API and dry-run price sync, OpenAPI contract validity and full test suite.
  - Updated `ROADMAP.md` (T-020 DONE) and `HANDOFF.md` with final verification and known limitations.
- Changed files: `ROADMAP.md`, `HANDOFF.md`.

## Known limitations / production configuration
- Local `.env` has `STRIPE_WEBHOOK_SECRET` empty, so `POST /api/v1/webhooks/stripe` returns 503 `WEBHOOK_NOT_CONFIGURED` until a real signing secret is set; signed webhook signature/idempotency are covered by tests using a test secret.
- `STRIPE_PORTAL_CONFIGURATION_ID` is optional and unset locally; billing portal uses Stripe's default configuration until configured.
- SMTP variables are unset locally; verification/reset links are returned/logged only in non-production via `AUTH_DEV_EXPOSE_TOKENS` (tests only). Configure SMTP for real email delivery.
- `PLATFORM_OWNER_EMAIL` / `PLATFORM_OWNER_PASSWORD` are unset locally; provision the platform owner via seed/env before production use.
- `npm run stripe:sync` was run with `--dry-run` only to avoid mutating the Stripe account; real price sync still needs to be run when deploying with production Stripe keys.
- Tests run against the shared dev DB using unique fixtures and scoped cleanup (no reset/truncate), but remote DB latency makes a full run take ~4 minutes with 6 workers.

## Next task
- None; roadmap complete. Deploy manually after setting production env/secrets, running `npm run prisma:migrate:deploy`, seeding plans, and syncing Stripe prices.
