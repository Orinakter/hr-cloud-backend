import Stripe from "stripe";
import type { Prisma, SubscriptionStatus } from "../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { writeAuditLog } from "../../lib/audit.js";
import { AppError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { runTransaction } from "../../lib/transaction.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const PAST_DUE_GRACE_DAYS = 7;

export interface WebhookProcessResult {
  received: true;
  duplicate: boolean;
}

export function verifyStripeWebhook(
  rawBody: Buffer,
  signature: string,
  signingSecret: string = env.STRIPE_WEBHOOK_SECRET,
): Stripe.Event {
  const secret = signingSecret.trim();
  if (!secret) {
    throw new AppError(503, "WEBHOOK_NOT_CONFIGURED", "Stripe webhook signing secret is not configured");
  }
  try {
    return Stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    throw new AppError(400, "WEBHOOK_SIGNATURE_INVALID", "Invalid Stripe webhook signature");
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function unixToDate(value: number | null | undefined): Date | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return new Date(value * 1000);
}

function extractId(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

function mapStripeStatus(status: Stripe.Subscription.Status, isDeleted: boolean): SubscriptionStatus {
  if (isDeleted) return "CANCELED";
  switch (status) {
    case "active":
      return "ACTIVE";
    case "trialing":
      return "TRIALING";
    case "past_due":
      return "PAST_DUE";
    case "canceled":
      return "CANCELED";
    case "unpaid":
    case "incomplete":
    case "incomplete_expired":
    case "paused":
      return "EXPIRED";
    default:
      return "EXPIRED";
  }
}

function nextGracePeriod(existingGraceEnd: Date | null, now: Date): Date {
  if (existingGraceEnd && existingGraceEnd > now) return existingGraceEnd;
  return new Date(now.getTime() + PAST_DUE_GRACE_DAYS * DAY_MS);
}

function resolveBillingCycle(
  value: string | null | undefined,
  fallback: "MONTHLY" | "YEARLY" | null,
): "MONTHLY" | "YEARLY" | null {
  const normalized = value?.trim().toUpperCase();
  if (normalized === "MONTHLY" || normalized === "YEARLY") return normalized;
  return fallback;
}

function resolveCurrency(value: string | null | undefined, fallback: string): string {
  const normalized = value?.trim().toUpperCase();
  if (normalized && /^[A-Z]{3}$/.test(normalized)) return normalized;
  return fallback;
}

async function handleCheckoutCompleted(
  tx: Prisma.TransactionClient,
  session: Stripe.Checkout.Session,
  eventId: string,
): Promise<string | null> {
  if (session.mode !== "subscription") return null;
  const metadata = session.metadata ?? {};
  const metadataOrgId = metadata.organizationId ?? null;
  const customerId = extractId(session.customer);
  const stripeSubscriptionId = extractId(session.subscription);

  const conditions: Prisma.SubscriptionWhereInput[] = [];
  if (metadataOrgId) conditions.push({ organizationId: metadataOrgId });
  if (customerId) conditions.push({ stripeCustomerId: customerId });
  if (conditions.length === 0) {
    logger.warn({ eventId }, "Checkout completed without organization reference");
    return null;
  }
  const existing = await tx.subscription.findFirst({ where: { OR: conditions } });
  if (!existing) {
    logger.warn({ eventId, organizationId: metadataOrgId }, "Checkout completed for an unknown subscription");
    return null;
  }

  const metaPlanCode = metadata.planCode?.trim().toUpperCase();
  let planId = existing.planId;
  let planCode: string | null = null;
  if (metaPlanCode) {
    const plan = await tx.plan.findUnique({ where: { code: metaPlanCode }, select: { id: true, code: true } });
    if (plan) {
      planId = plan.id;
      planCode = plan.code;
    }
  }
  const billingCycle = resolveBillingCycle(metadata.billingCycle, existing.billingCycle);
  const currency = resolveCurrency(metadata.currency, existing.currency);

  await tx.subscription.update({
    where: { id: existing.id },
    data: {
      planId,
      status: "ACTIVE",
      ...(billingCycle ? { billingCycle } : {}),
      currency,
      ...(customerId ? { stripeCustomerId: customerId } : {}),
      ...(stripeSubscriptionId ? { stripeSubscriptionId } : {}),
      gracePeriodEndsAt: null,
      cancelAtPeriodEnd: false,
      canceledAt: null,
    },
  });
  await writeAuditLog(tx, {
    organizationId: existing.organizationId,
    actorUserId: null,
    action: "SUBSCRIPTION_CHECKOUT_COMPLETED",
    entityType: "Subscription",
    entityId: existing.id,
    metadata: {
      eventId,
      planCode,
      stripeSubscriptionId: stripeSubscriptionId ?? null,
    },
  });
  return existing.organizationId;
}

async function handleSubscriptionEvent(
  tx: Prisma.TransactionClient,
  eventType: string,
  stripeSubscription: Stripe.Subscription,
  eventId: string,
): Promise<string | null> {
  const customerId = extractId(stripeSubscription.customer);
  const metadataOrgId = stripeSubscription.metadata?.organizationId ?? null;
  const conditions: Prisma.SubscriptionWhereInput[] = [{ stripeSubscriptionId: stripeSubscription.id }];
  if (customerId) conditions.push({ stripeCustomerId: customerId });
  if (metadataOrgId) conditions.push({ organizationId: metadataOrgId });

  const existing = await tx.subscription.findFirst({
    where: { OR: conditions },
    include: { plan: { select: { code: true } } },
  });
  if (!existing) {
    logger.warn(
      { eventId, stripeSubscriptionId: stripeSubscription.id },
      "Stripe subscription event does not match an organization subscription",
    );
    return null;
  }

  const item = stripeSubscription.items.data[0];
  const stripePriceId = item?.price?.id ?? null;
  const productId = item?.price ? extractId(item.price.product) : null;
  const planPrice = stripePriceId
    ? await tx.planPrice.findUnique({
        where: { stripePriceId },
        include: { plan: { select: { id: true, code: true } } },
      })
    : null;

  let planId = existing.planId;
  let planCode = existing.plan.code;
  let billingCycle = existing.billingCycle;
  let currency = existing.currency;

  if (planPrice) {
    planId = planPrice.plan.id;
    planCode = planPrice.plan.code;
    billingCycle = planPrice.billingCycle;
    currency = planPrice.currency;
  } else {
    const metaPlanCode = stripeSubscription.metadata?.planCode?.trim().toUpperCase();
    if (metaPlanCode) {
      const metaPlan = await tx.plan.findUnique({
        where: { code: metaPlanCode },
        select: { id: true, code: true },
      });
      if (metaPlan) {
        planId = metaPlan.id;
        planCode = metaPlan.code;
      }
    }
    billingCycle = resolveBillingCycle(stripeSubscription.metadata?.billingCycle, billingCycle);
    currency = resolveCurrency(stripeSubscription.metadata?.currency, currency);
  }

  const isDeleted = eventType === "customer.subscription.deleted";
  const status = mapStripeStatus(stripeSubscription.status, isDeleted);
  const now = new Date();
  const gracePeriodEndsAt =
    status === "PAST_DUE" ? nextGracePeriod(existing.gracePeriodEndsAt, now) : null;
  const canceledAt =
    status === "CANCELED"
      ? (unixToDate(stripeSubscription.canceled_at) ?? existing.canceledAt ?? now)
      : null;
  const periodStart = unixToDate(item?.current_period_start);
  const periodEnd = unixToDate(item?.current_period_end);
  const trialEndsAt = unixToDate(stripeSubscription.trial_end) ?? existing.trialEndsAt;

  await tx.subscription.update({
    where: { id: existing.id },
    data: {
      planId,
      status,
      ...(billingCycle ? { billingCycle } : {}),
      currency,
      stripeCustomerId: customerId ?? existing.stripeCustomerId,
      stripeSubscriptionId: stripeSubscription.id,
      stripePriceId,
      stripeProductId: productId ?? existing.stripeProductId,
      currentPeriodStart: periodStart ?? existing.currentPeriodStart,
      currentPeriodEnd: periodEnd ?? existing.currentPeriodEnd,
      trialEndsAt,
      gracePeriodEndsAt,
      cancelAtPeriodEnd: isDeleted ? false : stripeSubscription.cancel_at_period_end,
      canceledAt,
    },
  });
  await writeAuditLog(tx, {
    organizationId: existing.organizationId,
    actorUserId: null,
    action: "SUBSCRIPTION_SYNCED",
    entityType: "Subscription",
    entityId: existing.id,
    metadata: {
      eventId,
      eventType,
      status,
      planCode,
      stripeSubscriptionId: stripeSubscription.id,
    },
  });
  return existing.organizationId;
}

async function findSubscriptionForInvoice(
  tx: Prisma.TransactionClient,
  invoice: Stripe.Invoice,
): Promise<{ id: string; organizationId: string; status: SubscriptionStatus } | null> {
  const customerId = extractId(invoice.customer);
  const subscriptionId = extractId(invoice.parent?.subscription_details?.subscription ?? null);
  const conditions: Prisma.SubscriptionWhereInput[] = [];
  if (customerId) conditions.push({ stripeCustomerId: customerId });
  if (subscriptionId) conditions.push({ stripeSubscriptionId: subscriptionId });
  if (conditions.length === 0) return null;
  return tx.subscription.findFirst({
    where: { OR: conditions },
    select: { id: true, organizationId: true, status: true },
  });
}

async function handleInvoicePaymentFailed(
  tx: Prisma.TransactionClient,
  invoice: Stripe.Invoice,
  eventId: string,
): Promise<string | null> {
  const existing = await findSubscriptionForInvoice(tx, invoice);
  if (!existing) return null;
  if (existing.status === "CANCELED" || existing.status === "EXPIRED") return existing.organizationId;

  const now = new Date();
  const current = await tx.subscription.findUnique({
    where: { id: existing.id },
    select: { gracePeriodEndsAt: true },
  });
  const gracePeriodEndsAt = nextGracePeriod(current?.gracePeriodEndsAt ?? null, now);
  await tx.subscription.update({
    where: { id: existing.id },
    data: { status: "PAST_DUE", gracePeriodEndsAt },
  });
  await writeAuditLog(tx, {
    organizationId: existing.organizationId,
    actorUserId: null,
    action: "SUBSCRIPTION_PAYMENT_FAILED",
    entityType: "Subscription",
    entityId: existing.id,
    metadata: { eventId, invoiceId: invoice.id },
  });
  return existing.organizationId;
}

async function handleInvoicePaymentSucceeded(
  tx: Prisma.TransactionClient,
  invoice: Stripe.Invoice,
  eventId: string,
): Promise<string | null> {
  const existing = await findSubscriptionForInvoice(tx, invoice);
  if (!existing) return null;
  if (existing.status !== "PAST_DUE") return existing.organizationId;

  await tx.subscription.update({
    where: { id: existing.id },
    data: { status: "ACTIVE", gracePeriodEndsAt: null },
  });
  await writeAuditLog(tx, {
    organizationId: existing.organizationId,
    actorUserId: null,
    action: "SUBSCRIPTION_PAYMENT_RECEIVED",
    entityType: "Subscription",
    entityId: existing.id,
    metadata: { eventId, invoiceId: invoice.id },
  });
  return existing.organizationId;
}

export async function processStripeEvent(event: Stripe.Event): Promise<WebhookProcessResult> {
  try {
    return await runTransaction(async (tx) => {
      const seen = await tx.stripeWebhookEvent.findUnique({
        where: { stripeEventId: event.id },
        select: { id: true },
      });
      if (seen) return { received: true, duplicate: true };

      const webhookEvent = await tx.stripeWebhookEvent.create({
        data: {
          stripeEventId: event.id,
          type: event.type,
          payload: {
            id: event.id,
            type: event.type,
            livemode: event.livemode,
            created: event.created,
          },
        },
        select: { id: true },
      });

      let organizationId: string | null = null;
      switch (event.type) {
        case "checkout.session.completed":
          organizationId = await handleCheckoutCompleted(tx, event.data.object, event.id);
          break;
        case "customer.subscription.created":
        case "customer.subscription.updated":
        case "customer.subscription.deleted":
          organizationId = await handleSubscriptionEvent(tx, event.type, event.data.object, event.id);
          break;
        case "invoice.payment_failed":
          organizationId = await handleInvoicePaymentFailed(tx, event.data.object, event.id);
          break;
        case "invoice.payment_succeeded":
          organizationId = await handleInvoicePaymentSucceeded(tx, event.data.object, event.id);
          break;
        default:
          logger.debug({ eventId: event.id, type: event.type }, "Ignoring unhandled Stripe event type");
      }

      if (organizationId) {
        await tx.stripeWebhookEvent.update({
          where: { id: webhookEvent.id },
          data: { organizationId },
        });
      }
      return { received: true, duplicate: false };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return { received: true, duplicate: true };
    }
    throw error;
  }
}
