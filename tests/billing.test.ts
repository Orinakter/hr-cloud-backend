import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/lib/password.js";
import { prisma } from "../src/lib/prisma.js";
import { verifyStripeWebhook } from "../src/modules/webhooks/stripe-webhook.service.js";
import { getEntitlements, hasFeature } from "../src/modules/subscriptions/entitlements.service.js";

const app = createApp();
const WEBHOOK_SECRET = "whsec_test_hr_cloud_webhook_secret";
const unique = `${Date.now()}-${randomBytes(4).toString("hex")}`;
const password = "StrongPass123";
const platformEmail = `billing-platform-${unique}@example.test`;
const adminEmail = `billing-admin-${unique}@example.test`;
const hrEmail = `billing-hr-${unique}@example.test`;
const planCode = `B${Date.now().toString(36).toUpperCase()}`;
const stripePriceId = `price_test_${unique.replace(/[^a-zA-Z0-9]/g, "")}`;
const stripeCustomerId = `cus_test_${unique.replace(/[^a-zA-Z0-9]/g, "")}`;
const stripeSubscriptionId = `sub_test_${unique.replace(/[^a-zA-Z0-9]/g, "")}`;
const checkoutEventId = `evt_checkout_${unique}`;
const syncEventId = `evt_sync_${unique}`;
const pastDueEventId = `evt_past_due_${unique}`;
const deletedEventId = `evt_deleted_${unique}`;
let organizationId = "";
let adminToken = "";
let hrToken = "";
let platformToken = "";
let planId = "";
let priceId = "";

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

function signedPayload(event: Record<string, unknown>): { payload: string; signature: string } {
  const payload = JSON.stringify(event);
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  return { payload, signature };
}

function subscriptionObject(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  return {
    id: stripeSubscriptionId,
    object: "subscription",
    customer: stripeCustomerId,
    status: "active",
    currency: "usd",
    metadata: { organizationId, planCode, billingCycle: "MONTHLY", currency: "USD" },
    cancel_at_period_end: false,
    canceled_at: null,
    trial_end: null,
    items: {
      object: "list",
      data: [
        {
          id: `si_test_${unique}`,
          object: "subscription_item",
          current_period_start: nowSeconds,
          current_period_end: nowSeconds + 30 * 24 * 60 * 60,
          price: {
            id: stripePriceId,
            object: "price",
            product: `prod_test_${unique}`,
            currency: "usd",
            unit_amount: 1234,
            recurring: { interval: "month" },
          },
        },
      ],
    },
    ...overrides,
  };
}

function eventEnvelope(id: string, type: string, object: Record<string, unknown>): Record<string, unknown> {
  return {
    id,
    object: "event",
    api_version: "2025-08-27.basil",
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type,
    data: { object },
  };
}

describe("billing, Stripe webhooks and price sync rules", () => {
  afterAll(async () => {
    await prisma.stripeWebhookEvent.deleteMany({
      where: { stripeEventId: { in: [checkoutEventId, syncEventId, pastDueEventId, deletedEventId] } },
    });
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.plan.deleteMany({ where: { code: planCode } });
    await prisma.user.deleteMany({ where: { email: { in: [platformEmail, adminEmail, hrEmail] } } });
    await prisma.$disconnect();
  });

  it("sets up a platform owner, organization admin and HR manager", async () => {
    const passwordHash = await hashPassword(password);
    await prisma.user.create({
      data: {
        email: platformEmail,
        name: "Billing Platform Owner",
        passwordHash,
        role: "PLATFORM_OWNER",
        organizationId: null,
        emailVerifiedAt: new Date(),
      },
    });
    const platformLogin = await request(app).post("/api/v1/auth/login").send({ email: platformEmail, password });
    expect(platformLogin.status).toBe(200);
    platformToken = platformLogin.body.data.accessToken as string;

    const register = await request(app).post("/api/v1/auth/register").send({
      name: "Billing Admin",
      email: adminEmail,
      password,
      organizationName: `Billing Org ${unique}`,
    });
    expect(register.status).toBe(201);
    adminToken = register.body.data.accessToken as string;
    organizationId = register.body.data.organization.id as string;

    await prisma.user.create({
      data: {
        email: hrEmail,
        name: "Billing HR Manager",
        passwordHash,
        role: "HR_MANAGER",
        organizationId,
        emailVerifiedAt: new Date(),
      },
    });
    const hrLogin = await request(app).post("/api/v1/auth/login").send({ email: hrEmail, password });
    expect(hrLogin.status).toBe(200);
    hrToken = hrLogin.body.data.accessToken as string;

    const created = await request(app)
      .post("/api/v1/platform/plans")
      .set(bearer(platformToken))
      .send({
        code: planCode,
        name: "Billing Test Plan",
        maxEmployees: 30,
        maxStorageMb: 2048,
        maxAdminSeats: 4,
        features: ["core_hr", "attendance", "leave", "payroll"],
        prices: [{ billingCycle: "MONTHLY", currency: "USD", amountCents: 1234 }],
      });
    expect(created.status).toBe(201);
    planId = created.body.data.id as string;
    priceId = created.body.data.prices[0].id as string;
  });

  it("requires an active organization admin for checkout, portal and subscription actions", async () => {
    const anonymous = await request(app)
      .post("/api/v1/billing/checkout")
      .send({ planCode, billingCycle: "MONTHLY" });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.code).toBe("AUTH_REQUIRED");

    const hrCheckout = await request(app)
      .post("/api/v1/billing/checkout")
      .set(bearer(hrToken))
      .send({ planCode, billingCycle: "MONTHLY" });
    expect(hrCheckout.status).toBe(403);

    const hrPortal = await request(app).post("/api/v1/billing/portal").set(bearer(hrToken));
    expect(hrPortal.status).toBe(403);

    const invalidBody = await request(app)
      .post("/api/v1/billing/checkout")
      .set(bearer(adminToken))
      .send({ planCode, billingCycle: "WEEKLY" });
    expect(invalidBody.status).toBe(400);
    expect(invalidBody.body.code).toBe("VALIDATION_ERROR");

    const freeCheckout = await request(app)
      .post("/api/v1/billing/checkout")
      .set(bearer(adminToken))
      .send({ planCode: "FREE", billingCycle: "MONTHLY" });
    expect(freeCheckout.status).toBe(400);
    expect(freeCheckout.body.code).toBe("BILLING_PLAN_NOT_PURCHASABLE");

    const notSynced = await request(app)
      .post("/api/v1/billing/checkout")
      .set(bearer(adminToken))
      .send({ planCode, billingCycle: "MONTHLY" });
    expect(notSynced.status).toBe(503);
    expect(notSynced.body.code).toBe("BILLING_PRICE_NOT_SYNCED");

    const portal = await request(app).post("/api/v1/billing/portal").set(bearer(adminToken));
    expect(portal.status).toBe(409);
    expect(portal.body.code).toBe("BILLING_CUSTOMER_NOT_FOUND");

    const change = await request(app)
      .post("/api/v1/billing/change-plan")
      .set(bearer(adminToken))
      .send({ planCode, billingCycle: "MONTHLY" });
    expect(change.status).toBe(409);
    expect(change.body.code).toBe("SUBSCRIPTION_NOT_ACTIVE");

    const cancel = await request(app)
      .post("/api/v1/billing/cancel")
      .set(bearer(adminToken))
      .send({ immediate: false });
    expect(cancel.status).toBe(409);
    expect(cancel.body.code).toBe("SUBSCRIPTION_NOT_ACTIVE");
  });

  it("verifies webhook signatures, requires configuration and processes signed events idempotently", async () => {
    const rawPayload = Buffer.from(JSON.stringify({ id: "evt_ping", object: "event" }));
    expect(() => verifyStripeWebhook(rawPayload, "t=1,v1=bad", "")).toThrowError(
      expect.objectContaining({ statusCode: 503, code: "WEBHOOK_NOT_CONFIGURED" }),
    );
    expect(() => verifyStripeWebhook(rawPayload, "t=1,v1=bad", WEBHOOK_SECRET)).toThrowError(
      expect.objectContaining({ statusCode: 400, code: "WEBHOOK_SIGNATURE_INVALID" }),
    );

    const missingSignature = await request(app)
      .post("/api/v1/webhooks/stripe")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ id: "evt_missing" }));
    expect(missingSignature.status).toBe(400);
    expect(missingSignature.body.code).toBe("WEBHOOK_SIGNATURE_INVALID");

    const badSignature = await request(app)
      .post("/api/v1/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", "t=1,v1=invalid")
      .send(JSON.stringify({ id: "evt_bad" }));
    expect(badSignature.status).toBe(400);
    expect(badSignature.body.code).toBe("WEBHOOK_SIGNATURE_INVALID");

    const unchanged = await getEntitlements(organizationId);
    expect(unchanged.plan.code).toBe("FREE");

    const linked = await request(app)
      .patch(`/api/v1/platform/prices/${priceId}`)
      .set(bearer(platformToken))
      .send({ stripePriceId });
    expect(linked.status).toBe(200);

    const checkoutEvent = eventEnvelope(checkoutEventId, "checkout.session.completed", {
      id: `cs_test_${unique}`,
      object: "checkout.session",
      mode: "subscription",
      customer: stripeCustomerId,
      subscription: stripeSubscriptionId,
      client_reference_id: organizationId,
      metadata: { organizationId, planCode, billingCycle: "MONTHLY", currency: "USD" },
    });
    const signedCheckout = signedPayload(checkoutEvent);
    const checkoutResponse = await request(app)
      .post("/api/v1/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", signedCheckout.signature)
      .send(signedCheckout.payload);
    expect(checkoutResponse.status).toBe(200);
    expect(checkoutResponse.body.data).toEqual({ received: true, duplicate: false });

    const afterCheckout = await prisma.subscription.findUniqueOrThrow({ where: { organizationId } });
    expect(afterCheckout.planId).toBe(planId);
    expect(afterCheckout.status).toBe("ACTIVE");
    expect(afterCheckout.stripeSubscriptionId).toBe(stripeSubscriptionId);
    expect(afterCheckout.stripeCustomerId).toBe(stripeCustomerId);

    const syncEvent = eventEnvelope(syncEventId, "customer.subscription.updated", subscriptionObject());
    const signedSync = signedPayload(syncEvent);
    const syncResponse = await request(app)
      .post("/api/v1/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", signedSync.signature)
      .send(signedSync.payload);
    expect(syncResponse.status).toBe(200);
    expect(syncResponse.body.data).toEqual({ received: true, duplicate: false });

    const synced = await prisma.subscription.findUniqueOrThrow({ where: { organizationId } });
    expect(synced.planId).toBe(planId);
    expect(synced.status).toBe("ACTIVE");
    expect(synced.billingCycle).toBe("MONTHLY");
    expect(synced.currency).toBe("USD");
    expect(synced.stripePriceId).toBe(stripePriceId);
    expect(synced.stripeProductId).toBe(`prod_test_${unique}`);
    expect(synced.currentPeriodStart).not.toBeNull();
    expect(synced.currentPeriodEnd).not.toBeNull();
    expect(synced.gracePeriodEndsAt).toBeNull();

    const entitlements = await getEntitlements(organizationId);
    expect(entitlements.plan.id).toBe(planId);
    expect(hasFeature(entitlements, "payroll")).toBe(true);

    const replay = await request(app)
      .post("/api/v1/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", signedSync.signature)
      .send(signedSync.payload);
    expect(replay.status).toBe(200);
    expect(replay.body.data).toEqual({ received: true, duplicate: true });

    const replayed = await prisma.subscription.findUniqueOrThrow({ where: { organizationId } });
    expect(replayed.updatedAt.getTime()).toBe(synced.updatedAt.getTime());
    const eventCount = await prisma.stripeWebhookEvent.count({ where: { stripeEventId: syncEventId } });
    expect(eventCount).toBe(1);

    const pastDueEvent = eventEnvelope(
      pastDueEventId,
      "customer.subscription.updated",
      subscriptionObject({ status: "past_due" }),
    );
    const signedPastDue = signedPayload(pastDueEvent);
    const pastDueResponse = await request(app)
      .post("/api/v1/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", signedPastDue.signature)
      .send(signedPastDue.payload);
    expect(pastDueResponse.status).toBe(200);
    const pastDue = await prisma.subscription.findUniqueOrThrow({ where: { organizationId } });
    expect(pastDue.status).toBe("PAST_DUE");
    expect(pastDue.gracePeriodEndsAt).not.toBeNull();
    expect((pastDue.gracePeriodEndsAt as Date).getTime()).toBeGreaterThan(Date.now());
    const graceEntitlements = await getEntitlements(organizationId);
    expect(graceEntitlements.reason).toBe("PAST_DUE_GRACE");
    expect(graceEntitlements.plan.id).toBe(planId);

    const deletedEvent = eventEnvelope(
      deletedEventId,
      "customer.subscription.deleted",
      subscriptionObject({ status: "canceled", canceled_at: Math.floor(Date.now() / 1000) }),
    );
    const signedDeleted = signedPayload(deletedEvent);
    const deletedResponse = await request(app)
      .post("/api/v1/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", signedDeleted.signature)
      .send(signedDeleted.payload);
    expect(deletedResponse.status).toBe(200);
    const deleted = await prisma.subscription.findUniqueOrThrow({ where: { organizationId } });
    expect(deleted.status).toBe("CANCELED");
    expect(deleted.gracePeriodEndsAt).toBeNull();
    const canceledEntitlements = await getEntitlements(organizationId);
    expect(canceledEntitlements.plan.code).toBe("FREE");
    expect(canceledEntitlements.fallbackToFree).toBe(true);
  });
});
