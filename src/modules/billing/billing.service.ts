import type { BillingCycle, Plan, PlanPrice, Subscription } from "../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { writeAuditLog } from "../../lib/audit.js";
import { AppError, badRequest, conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { callStripe, getStripeClient } from "../../lib/stripe.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import { getOrganizationSubscriptionOverview } from "../subscriptions/subscription.service.js";
import type { SubscriptionOverviewView } from "../subscriptions/subscription.interface.js";
import type { CheckoutSessionView, PortalSessionView } from "./billing.interface.js";
import type { CancelSubscriptionInput, ChangePlanInput, CheckoutSessionInput } from "./billing.validation.js";

const ACTIVE_STATUSES = ["ACTIVE", "TRIALING", "PAST_DUE"] as const;

interface ResolvedPlanPrice {
  plan: Plan;
  price: PlanPrice;
  stripePriceId: string;
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function requireBillingActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

function extractProductId(product: string | { id: string } | null | undefined): string | null {
  if (!product) return null;
  return typeof product === "string" ? product : product.id;
}

async function resolvePurchasablePrice(
  planCode: string,
  billingCycle: BillingCycle,
  currency: string,
): Promise<ResolvedPlanPrice> {
  const plan = await prisma.plan.findUnique({ where: { code: planCode } });
  if (!plan || !plan.isActive) throw notFound("PLAN_NOT_FOUND", "Plan not found");
  if (plan.code === "FREE" || plan.contactSales) {
    throw badRequest("BILLING_PLAN_NOT_PURCHASABLE", "This plan cannot be purchased through Stripe checkout", {
      planCode: plan.code,
    });
  }
  const price = await prisma.planPrice.findUnique({
    where: {
      planId_billingCycle_currency: { planId: plan.id, billingCycle, currency },
    },
  });
  if (!price || !price.isActive) {
    throw badRequest("BILLING_PRICE_UNAVAILABLE", "No active price is configured for this plan and billing cycle", {
      planCode: plan.code,
      billingCycle,
      currency,
    });
  }
  if (!price.stripePriceId) {
    throw new AppError(503, "BILLING_PRICE_NOT_SYNCED", "Stripe price for this plan is not synced yet", {
      planCode: plan.code,
      billingCycle,
      currency,
    });
  }
  return { plan, price, stripePriceId: price.stripePriceId };
}

function requireActiveStripeSubscription(subscription: Subscription): string {
  if (
    !subscription.stripeSubscriptionId ||
    !(ACTIVE_STATUSES as readonly string[]).includes(subscription.status)
  ) {
    throw conflict(
      "SUBSCRIPTION_NOT_ACTIVE",
      "An active Stripe subscription is required for this operation",
      { status: subscription.status },
    );
  }
  return subscription.stripeSubscriptionId;
}

export async function createCheckoutSession(
  auth: AuthContext | undefined,
  input: CheckoutSessionInput,
  meta: RequestMeta,
): Promise<CheckoutSessionView> {
  const actor = requireBillingActor(auth);
  const organizationId = requireOrganizationId(auth);
  const resolved = await resolvePurchasablePrice(input.planCode, input.billingCycle, input.currency);

  const [organization, subscription] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } }),
    prisma.subscription.findUnique({ where: { organizationId } }),
  ]);
  if (!organization) throw notFound("ORGANIZATION_NOT_FOUND", "Organization not found");
  if (!subscription) throw notFound("SUBSCRIPTION_NOT_FOUND", "Subscription not found");

  if (
    subscription.stripeSubscriptionId &&
    (ACTIVE_STATUSES as readonly string[]).includes(subscription.status) &&
    !subscription.cancelAtPeriodEnd
  ) {
    throw conflict(
      "SUBSCRIPTION_ALREADY_ACTIVE",
      "Organization already has an active Stripe subscription; change the plan or cancel first",
      { stripeSubscriptionId: subscription.stripeSubscriptionId },
    );
  }

  const stripe = getStripeClient();
  let customerId = subscription.stripeCustomerId;
  if (!customerId) {
    const customer = await callStripe(() =>
      stripe.customers.create({
        email: actor.email,
        name: organization.name,
        metadata: { organizationId },
      }),
    );
    customerId = customer.id;
    await runTransaction(async (tx) => {
      await tx.subscription.update({ where: { organizationId }, data: { stripeCustomerId: customerId } });
      await writeAuditLog(tx, {
        organizationId,
        actorUserId: actor.userId,
        action: "BILLING_CUSTOMER_CREATED",
        entityType: "Subscription",
        entityId: subscription.id,
        metadata: { stripeCustomerId: customerId },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });
  }

  const frontendUrl = trimTrailingSlash(env.FRONTEND_URL);
  const stripeMetadata = {
    organizationId,
    planCode: resolved.plan.code,
    billingCycle: input.billingCycle,
    currency: input.currency,
  };
  const session = await callStripe(() =>
    stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: organizationId,
      line_items: [{ price: resolved.stripePriceId, quantity: 1 }],
      allow_promotion_codes: true,
      success_url: `${frontendUrl}/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${frontendUrl}/billing?checkout=cancelled`,
      subscription_data: { metadata: stripeMetadata },
      metadata: stripeMetadata,
    }),
  );
  if (!session.url) {
    throw new AppError(502, "STRIPE_ERROR", "Stripe did not return a checkout URL");
  }

  await writeAuditLog(prisma, {
    organizationId,
    actorUserId: actor.userId,
    action: "BILLING_CHECKOUT_CREATED",
    entityType: "Subscription",
    entityId: subscription.id,
    metadata: {
      planCode: resolved.plan.code,
      billingCycle: input.billingCycle,
      currency: input.currency,
      sessionId: session.id,
    },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { sessionId: session.id, url: session.url };
}

export async function createPortalSession(
  auth: AuthContext | undefined,
  meta: RequestMeta,
): Promise<PortalSessionView> {
  const actor = requireBillingActor(auth);
  const organizationId = requireOrganizationId(auth);
  const subscription = await prisma.subscription.findUnique({ where: { organizationId } });
  if (!subscription) throw notFound("SUBSCRIPTION_NOT_FOUND", "Subscription not found");
  const customerId = subscription.stripeCustomerId;
  if (!customerId) {
    throw conflict("BILLING_CUSTOMER_NOT_FOUND", "No Stripe customer exists for this organization yet");
  }

  const stripe = getStripeClient();
  const frontendUrl = trimTrailingSlash(env.FRONTEND_URL);
  const session = await callStripe(() =>
    stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${frontendUrl}/billing`,
      ...(env.STRIPE_PORTAL_CONFIGURATION_ID
        ? { configuration: env.STRIPE_PORTAL_CONFIGURATION_ID }
        : {}),
    }),
  );

  await writeAuditLog(prisma, {
    organizationId,
    actorUserId: actor.userId,
    action: "BILLING_PORTAL_CREATED",
    entityType: "Subscription",
    entityId: subscription.id,
    metadata: { sessionId: session.id },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { url: session.url };
}

export async function changePlan(
  auth: AuthContext | undefined,
  input: ChangePlanInput,
  meta: RequestMeta,
): Promise<SubscriptionOverviewView> {
  const actor = requireBillingActor(auth);
  const organizationId = requireOrganizationId(auth);
  const subscription = await prisma.subscription.findUnique({ where: { organizationId } });
  if (!subscription) throw notFound("SUBSCRIPTION_NOT_FOUND", "Subscription not found");
  const stripeSubscriptionId = requireActiveStripeSubscription(subscription);
  const resolved = await resolvePurchasablePrice(input.planCode, input.billingCycle, input.currency);

  const stripe = getStripeClient();
  const stripeSubscription = await callStripe(() => stripe.subscriptions.retrieve(stripeSubscriptionId));
  const item = stripeSubscription.items.data[0];
  if (!item) {
    throw new AppError(502, "STRIPE_ERROR", "Stripe subscription has no items to update");
  }
  const productId = extractProductId(item.price.product);

  await callStripe(() =>
    stripe.subscriptions.update(stripeSubscriptionId, {
      items: [{ id: item.id, price: resolved.stripePriceId }],
      proration_behavior: "create_prorations",
      metadata: {
        organizationId,
        planCode: resolved.plan.code,
        billingCycle: input.billingCycle,
        currency: input.currency,
      },
    }),
  );

  await runTransaction(async (tx) => {
    const existing = await tx.subscription.findUnique({ where: { organizationId } });
    if (!existing) throw notFound("SUBSCRIPTION_NOT_FOUND", "Subscription not found");
    await tx.subscription.update({
      where: { organizationId },
      data: {
        planId: resolved.plan.id,
        billingCycle: input.billingCycle,
        currency: input.currency,
        stripePriceId: resolved.stripePriceId,
        ...(productId ? { stripeProductId: productId } : {}),
        canceledAt: null,
      },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "BILLING_PLAN_CHANGED",
      entityType: "Subscription",
      entityId: existing.id,
      metadata: {
        previousPlanId: existing.planId,
        newPlanCode: resolved.plan.code,
        billingCycle: input.billingCycle,
        currency: input.currency,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });

  return getOrganizationSubscriptionOverview(organizationId);
}

export async function cancelSubscription(
  auth: AuthContext | undefined,
  input: CancelSubscriptionInput,
  meta: RequestMeta,
): Promise<SubscriptionOverviewView> {
  const actor = requireBillingActor(auth);
  const organizationId = requireOrganizationId(auth);
  const subscription = await prisma.subscription.findUnique({ where: { organizationId } });
  if (!subscription) throw notFound("SUBSCRIPTION_NOT_FOUND", "Subscription not found");
  const stripeSubscriptionId = requireActiveStripeSubscription(subscription);

  const stripe = getStripeClient();
  if (input.immediate) {
    await callStripe(() => stripe.subscriptions.cancel(stripeSubscriptionId));
  } else {
    await callStripe(() =>
      stripe.subscriptions.update(stripeSubscriptionId, { cancel_at_period_end: true }),
    );
  }

  await runTransaction(async (tx) => {
    const existing = await tx.subscription.findUnique({ where: { organizationId } });
    if (!existing) throw notFound("SUBSCRIPTION_NOT_FOUND", "Subscription not found");
    await tx.subscription.update({
      where: { organizationId },
      data: input.immediate
        ? { status: "CANCELED", cancelAtPeriodEnd: false, canceledAt: new Date(), gracePeriodEndsAt: null }
        : { cancelAtPeriodEnd: true },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: input.immediate ? "SUBSCRIPTION_CANCELED" : "SUBSCRIPTION_CANCEL_SCHEDULED",
      entityType: "Subscription",
      entityId: existing.id,
      metadata: { immediate: input.immediate, stripeSubscriptionId },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });

  return getOrganizationSubscriptionOverview(organizationId);
}

export async function resumeSubscription(
  auth: AuthContext | undefined,
  meta: RequestMeta,
): Promise<SubscriptionOverviewView> {
  const actor = requireBillingActor(auth);
  const organizationId = requireOrganizationId(auth);
  const subscription = await prisma.subscription.findUnique({ where: { organizationId } });
  if (!subscription) throw notFound("SUBSCRIPTION_NOT_FOUND", "Subscription not found");
  const stripeSubscriptionId = requireActiveStripeSubscription(subscription);
  if (!subscription.cancelAtPeriodEnd) {
    throw conflict("SUBSCRIPTION_NOT_CANCELING", "Subscription is not scheduled for cancellation");
  }

  const stripe = getStripeClient();
  await callStripe(() =>
    stripe.subscriptions.update(stripeSubscriptionId, { cancel_at_period_end: false }),
  );

  await runTransaction(async (tx) => {
    const existing = await tx.subscription.findUnique({ where: { organizationId } });
    if (!existing) throw notFound("SUBSCRIPTION_NOT_FOUND", "Subscription not found");
    await tx.subscription.update({ where: { organizationId }, data: { cancelAtPeriodEnd: false } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "SUBSCRIPTION_RESUMED",
      entityType: "Subscription",
      entityId: existing.id,
      metadata: { stripeSubscriptionId },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });

  return getOrganizationSubscriptionOverview(organizationId);
}
