import { writeAuditLog } from "../../lib/audit.js";
import { notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import { getEntitlements } from "./entitlements.service.js";
import type {
  PlatformSubscriptionView,
  SubscriptionOverviewView,
} from "./subscription.interface.js";
import { toPlatformSubscriptionView, toSubscriptionOverview } from "./subscription.interface.js";
import type { AssignSubscriptionInput, ListPlatformSubscriptionsQuery } from "./subscription.validation.js";

const ADMIN_ROLES = ["COMPANY_ADMIN", "HR_MANAGER"] as const;

export async function getOrganizationSubscriptionOverview(organizationId: string): Promise<SubscriptionOverviewView> {
  const entitlements = await getEntitlements(organizationId);
  const [employees, adminSeats, storage] = await Promise.all([
    prisma.employee.count({
      where: {
        organizationId,
        deletedAt: null,
        employmentStatus: { notIn: ["TERMINATED", "INACTIVE"] },
      },
    }),
    prisma.user.count({
      where: { organizationId, isActive: true, role: { in: [...ADMIN_ROLES] } },
    }),
    prisma.document.aggregate({ where: { organizationId }, _sum: { sizeBytes: true } }),
  ]);
  return toSubscriptionOverview(entitlements, {
    employees,
    adminSeats,
    usedStorageBytes: storage._sum.sizeBytes ?? 0,
  });
}

export async function getSubscriptionOverview(auth: AuthContext | undefined): Promise<SubscriptionOverviewView> {
  const organizationId = requireOrganizationId(auth);
  return getOrganizationSubscriptionOverview(organizationId);
}

export interface PlatformSubscriptionListResult {
  items: PlatformSubscriptionView[];
  total: number;
}

export async function listPlatformSubscriptions(
  _auth: AuthContext | undefined,
  query: ListPlatformSubscriptionsQuery,
): Promise<PlatformSubscriptionListResult> {
  const where = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.planCode ? { plan: { code: query.planCode } } : {}),
  };
  const [subscriptions, total] = await Promise.all([
    prisma.subscription.findMany({
      where,
      include: {
        organization: { select: { id: true, name: true, slug: true } },
        plan: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.subscription.count({ where }),
  ]);
  return { items: subscriptions.map((subscription) => toPlatformSubscriptionView(subscription)), total };
}

export async function assignSubscription(
  auth: AuthContext | undefined,
  organizationId: string,
  input: AssignSubscriptionInput,
  meta: RequestMeta,
): Promise<SubscriptionOverviewView> {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  await runTransaction(async (tx) => {
    const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } });
    if (!organization) throw notFound("ORGANIZATION_NOT_FOUND", "Organization not found");
    const plan = await tx.plan.findUnique({ where: { code: input.planCode } });
    if (!plan) throw notFound("PLAN_NOT_FOUND", "Plan not found");

    const existing = await tx.subscription.findUnique({ where: { organizationId } });
    const data = {
      planId: plan.id,
      status: input.status,
      ...(input.billingCycle !== undefined ? { billingCycle: input.billingCycle } : {}),
      ...(input.currentPeriodStart !== undefined ? { currentPeriodStart: input.currentPeriodStart } : {}),
      ...(input.currentPeriodEnd !== undefined ? { currentPeriodEnd: input.currentPeriodEnd } : {}),
      ...(input.trialEndsAt !== undefined ? { trialEndsAt: input.trialEndsAt } : {}),
      ...(input.gracePeriodEndsAt !== undefined ? { gracePeriodEndsAt: input.gracePeriodEndsAt } : {}),
      ...(input.cancelAtPeriodEnd !== undefined ? { cancelAtPeriodEnd: input.cancelAtPeriodEnd } : {}),
      ...(input.status === "CANCELED" ? { canceledAt: existing?.canceledAt ?? new Date() } : { canceledAt: null }),
    };
    const subscription = await tx.subscription.upsert({
      where: { organizationId },
      create: { organizationId, ...data },
      update: data,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: auth.userId,
      action: "SUBSCRIPTION_ASSIGNED",
      entityType: "Subscription",
      entityId: subscription.id,
      metadata: {
        organizationName: organization.name,
        previousPlanId: existing?.planId ?? null,
        newPlanCode: plan.code,
        status: subscription.status,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
  return getOrganizationSubscriptionOverview(organizationId);
}
