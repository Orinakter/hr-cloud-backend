# HANDOFF.md

## Current status
- Phase: Phase 2 — Billing & Core HR (T-007 DONE); next T-008
- Latest commit: `6c1374c feat(organizations): add org settings user management and localized errors`; T-007 commit follow-up
- Verification: T-007 `typecheck`, `lint`, `npx vitest run tests/subscriptions.test.ts` — 8/8 passing.

## Completed work
- T-001..T-007 done. T-007 adds: `src/config/features.ts`, public `/plans` + platform `/platform/plans` CRUD + nested prices + `/platform/prices/:id`, `/platform/subscriptions` + `/platform/organizations/:organizationId/subscription` manual assignment, `/subscription` overview with usage, `entitlements.service.ts` (ACTIVE/TRIALING, PAST_DUE grace 7d via gracePeriodEndsAt or currentPeriodEnd+7d, CANCELED/EXPIRED/trial-expired fallback FREE), `requireFeature` middleware, `plan-limits.service.ts` (employees, admin seats transactional, storage), admin seat enforcement wired into user invite/update.

## Next task
- T-008: Stripe billing: Checkout, Billing Portal, plan change/cancel, raw webhook verification + idempotency (`StripeWebhookEvent`), lifecycle states + grace, `scripts/stripe-sync.ts` DB price sync; `STRIPE_WEBHOOK_SECRET` empty -> 503 `WEBHOOK_NOT_CONFIGURED`.

## Key decisions
- Public plan response hides `stripePriceId`; platform responses include it. Plan code immutable after create; prices unique per (planId, billingCycle, currency). `stripePriceId` unique when set.
- Manual subscription assignment endpoint exists for Enterprise/offline deals. Entitlement fallback returns Free plan features/limits with `fallbackToFree=true`.
