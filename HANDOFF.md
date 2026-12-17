# HANDOFF.md

## Current status
- Phase: Phase 2 — Billing & Core HR (T-008 DONE); next T-009
- Latest commit: pending T-008 commit
- Verification: T-008 `typecheck`, `lint`, `npx vitest run tests/billing.test.ts` — 3/3 passing; `npm run stripe:sync -- --dry-run` lists 6 paid prices.

## Completed work
- T-001..T-008 done. T-008 adds: `src/lib/stripe.ts` (lazy Stripe client + 502 STRIPE_ERROR wrapper), `/api/v1/billing/*` admin-only routes (`POST /checkout`, `/portal`, `/change-plan`, `/cancel`, `/resume`) gated by `BILLING_MANAGE` (COMPANY_ADMIN only), `src/modules/webhooks/*` mounted before JSON parsing with raw body + signature verification + transactional idempotency (`StripeWebhookEvent.stripeEventId` unique, replay returns `duplicate: true`), handlers for `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.payment_failed|succeeded` (status mapping, 7-day PAST_DUE grace, CANCELED fallback to Free), `scripts/stripe-sync.ts` + `npm run stripe:sync` (idempotent Stripe product/price sync; DB is source of truth for `PlanPrice.stripePriceId`), new localized error codes.
- Billing never trusts client success; only verified webhooks or platform owner assignment update subscription state. `STRIPE_WEBHOOK_SECRET` empty -> 503 `WEBHOOK_NOT_CONFIGURED`. Free/Enterprise (contact sales) plans rejected from checkout (`BILLING_PLAN_NOT_PURCHASABLE`); unsynced price -> 503 `BILLING_PRICE_NOT_SYNCED`.
- `tests/setup.ts` sets a deterministic `STRIPE_WEBHOOK_SECRET` for tests.

## Next task
- T-009: Employees, departments, designations, employment history; soft delete; employee limits; pagination/filter/sort; self/manager scopes (`src/modules/employees/*`, `departments/*`, `designations/*`, `src/lib/scope.ts`).

## Key decisions
- Stripe prices synced by `scripts/stripe-sync.ts` (dry-run supported); Free/contact-sales/zero-amount prices skipped. Changing DB amount/interval results in new Stripe price + old price deactivated.
- Webhook processing is one DB transaction: event row insert first (unique), domain updates + audit log (`SUBSCRIPTION_SYNCED`, etc.), event organizationId update; failures roll back so Stripe retries.
- Webhook test signing uses `Stripe.webhooks.generateTestHeaderString`; no live Stripe API calls in tests (network paths tested via validation/auth gates).
