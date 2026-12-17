import type { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type {
  PlatformPlanPriceView,
  PlatformPlanView,
  PublicPlanView,
} from "./plan.interface.js";
import { toPlatformPlanView, toPlatformPriceView, toPublicPlanView } from "./plan.interface.js";
import type {
  CreatePlanInput,
  CreatePriceInput,
  PriceInput,
  UpdatePlanInput,
  UpdatePriceInput,
} from "./plan.validation.js";

const publicPlanInclude: Prisma.PlanInclude = {
  prices: { where: { isActive: true }, orderBy: [{ billingCycle: "asc" }, { currency: "asc" }] },
};

const platformPlanInclude: Prisma.PlanInclude = {
  prices: { orderBy: [{ billingCycle: "asc" }, { currency: "asc" }] },
  _count: { select: { subscriptions: true } },
};

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export async function listPublicPlans(): Promise<PublicPlanView[]> {
  const plans = await prisma.plan.findMany({
    where: { isActive: true, isPublic: true },
    include: publicPlanInclude,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return plans.map((plan) => toPublicPlanView(plan));
}

export async function getPublicPlanByCode(code: string): Promise<PublicPlanView> {
  const plan = await prisma.plan.findFirst({
    where: { code, isActive: true, isPublic: true },
    include: publicPlanInclude,
  });
  if (!plan) throw notFound("PLAN_NOT_FOUND", "Plan not found");
  return toPublicPlanView(plan);
}

export async function listPlatformPlans(): Promise<PlatformPlanView[]> {
  const plans = await prisma.plan.findMany({
    include: platformPlanInclude,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return plans.map((plan) => toPlatformPlanView(plan));
}

export async function createPlan(
  auth: AuthContext | undefined,
  input: CreatePlanInput,
  meta: RequestMeta,
): Promise<PlatformPlanView> {
  const actor = requireActor(auth);
  const plan = await runTransaction(async (tx) => {
    const existing = await tx.plan.findUnique({ where: { code: input.code }, select: { id: true } });
    if (existing) throw conflict("PLAN_CODE_TAKEN", "A plan with this code already exists");
    const stripeIds = input.prices
      .map((price) => price.stripePriceId)
      .filter((value): value is string => typeof value === "string");
    if (stripeIds.length > 0) {
      const used = await tx.planPrice.findFirst({ where: { stripePriceId: { in: stripeIds } }, select: { id: true } });
      if (used) throw conflict("STRIPE_PRICE_ID_TAKEN", "A Stripe price ID is already linked to another price");
    }
    const created = await tx.plan.create({
      data: {
        code: input.code,
        name: input.name,
        description: input.description,
        maxEmployees: input.maxEmployees ?? null,
        maxStorageMb: input.maxStorageMb ?? null,
        maxAdminSeats: input.maxAdminSeats ?? null,
        features: input.features,
        isPublic: input.isPublic,
        isActive: input.isActive,
        contactSales: input.contactSales,
        sortOrder: input.sortOrder,
        prices: {
          create: input.prices.map((price: PriceInput) => ({
            billingCycle: price.billingCycle,
            currency: price.currency,
            amountCents: price.amountCents,
            stripePriceId: price.stripePriceId ?? null,
            isActive: price.isActive,
          })),
        },
      },
      include: platformPlanInclude,
    });
    await writeAuditLog(tx, {
      organizationId: null,
      actorUserId: actor.userId,
      action: "PLAN_CREATED",
      entityType: "Plan",
      entityId: created.id,
      metadata: { code: created.code, name: created.name },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return created;
  });
  return toPlatformPlanView(plan);
}

export async function updatePlan(
  auth: AuthContext | undefined,
  planId: string,
  input: UpdatePlanInput,
  meta: RequestMeta,
): Promise<PlatformPlanView> {
  const actor = requireActor(auth);
  const plan = await runTransaction(async (tx) => {
    const existing = await tx.plan.findUnique({ where: { id: planId }, select: { id: true } });
    if (!existing) throw notFound("PLAN_NOT_FOUND", "Plan not found");
    const updated = await tx.plan.update({
      where: { id: planId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.maxEmployees !== undefined ? { maxEmployees: input.maxEmployees } : {}),
        ...(input.maxStorageMb !== undefined ? { maxStorageMb: input.maxStorageMb } : {}),
        ...(input.maxAdminSeats !== undefined ? { maxAdminSeats: input.maxAdminSeats } : {}),
        ...(input.features !== undefined ? { features: input.features } : {}),
        ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.contactSales !== undefined ? { contactSales: input.contactSales } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
      include: platformPlanInclude,
    });
    await writeAuditLog(tx, {
      organizationId: null,
      actorUserId: actor.userId,
      action: "PLAN_UPDATED",
      entityType: "Plan",
      entityId: planId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return updated;
  });
  return toPlatformPlanView(plan);
}

export async function deletePlan(auth: AuthContext | undefined, planId: string, meta: RequestMeta): Promise<void> {
  const actor = requireActor(auth);
  await runTransaction(async (tx) => {
    const existing = await tx.plan.findUnique({
      where: { id: planId },
      include: { _count: { select: { subscriptions: true } } },
    });
    if (!existing) throw notFound("PLAN_NOT_FOUND", "Plan not found");
    if (existing._count.subscriptions > 0) {
      throw conflict("PLAN_IN_USE", "Plan cannot be deleted while subscriptions reference it");
    }
    await tx.plan.delete({ where: { id: planId } });
    await writeAuditLog(tx, {
      organizationId: null,
      actorUserId: actor.userId,
      action: "PLAN_DELETED",
      entityType: "Plan",
      entityId: planId,
      metadata: { code: existing.code, name: existing.name },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}

export async function createPlanPrice(
  auth: AuthContext | undefined,
  planId: string,
  input: CreatePriceInput,
  meta: RequestMeta,
): Promise<PlatformPlanPriceView> {
  const actor = requireActor(auth);
  const price = await runTransaction(async (tx) => {
    const plan = await tx.plan.findUnique({ where: { id: planId }, select: { id: true, code: true } });
    if (!plan) throw notFound("PLAN_NOT_FOUND", "Plan not found");
    const existing = await tx.planPrice.findUnique({
      where: {
        planId_billingCycle_currency: {
          planId,
          billingCycle: input.billingCycle,
          currency: input.currency,
        },
      },
      select: { id: true },
    });
    if (existing) {
      throw conflict("PRICE_ALREADY_EXISTS", "A price for this plan, billing cycle and currency already exists");
    }
    if (input.stripePriceId) {
      const used = await tx.planPrice.findUnique({
        where: { stripePriceId: input.stripePriceId },
        select: { id: true },
      });
      if (used) throw conflict("STRIPE_PRICE_ID_TAKEN", "This Stripe price ID is already linked to another price");
    }
    const created = await tx.planPrice.create({
      data: {
        planId,
        billingCycle: input.billingCycle,
        currency: input.currency,
        amountCents: input.amountCents,
        stripePriceId: input.stripePriceId ?? null,
        isActive: input.isActive,
      },
    });
    await writeAuditLog(tx, {
      organizationId: null,
      actorUserId: actor.userId,
      action: "PLAN_PRICE_CREATED",
      entityType: "PlanPrice",
      entityId: created.id,
      metadata: { planId, planCode: plan.code, billingCycle: created.billingCycle, currency: created.currency },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return created;
  });
  return toPlatformPriceView(price);
}

export async function updatePlanPrice(
  auth: AuthContext | undefined,
  priceId: string,
  input: UpdatePriceInput,
  meta: RequestMeta,
): Promise<PlatformPlanPriceView> {
  const actor = requireActor(auth);
  const price = await runTransaction(async (tx) => {
    const existing = await tx.planPrice.findUnique({ where: { id: priceId } });
    if (!existing) throw notFound("PRICE_NOT_FOUND", "Plan price not found");
    if (input.stripePriceId) {
      const used = await tx.planPrice.findFirst({
        where: { stripePriceId: input.stripePriceId, id: { not: priceId } },
        select: { id: true },
      });
      if (used) throw conflict("STRIPE_PRICE_ID_TAKEN", "This Stripe price ID is already linked to another price");
    }
    const updated = await tx.planPrice.update({
      where: { id: priceId },
      data: {
        ...(input.amountCents !== undefined ? { amountCents: input.amountCents } : {}),
        ...(input.stripePriceId !== undefined ? { stripePriceId: input.stripePriceId } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    await writeAuditLog(tx, {
      organizationId: null,
      actorUserId: actor.userId,
      action: "PLAN_PRICE_UPDATED",
      entityType: "PlanPrice",
      entityId: priceId,
      metadata: { planId: existing.planId, fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return updated;
  });
  return toPlatformPriceView(price);
}

export async function deletePlanPrice(auth: AuthContext | undefined, priceId: string, meta: RequestMeta): Promise<void> {
  const actor = requireActor(auth);
  await runTransaction(async (tx) => {
    const existing = await tx.planPrice.findUnique({ where: { id: priceId } });
    if (!existing) throw notFound("PRICE_NOT_FOUND", "Plan price not found");
    await tx.planPrice.delete({ where: { id: priceId } });
    await writeAuditLog(tx, {
      organizationId: null,
      actorUserId: actor.userId,
      action: "PLAN_PRICE_DELETED",
      entityType: "PlanPrice",
      entityId: priceId,
      metadata: { planId: existing.planId, billingCycle: existing.billingCycle, currency: existing.currency },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
