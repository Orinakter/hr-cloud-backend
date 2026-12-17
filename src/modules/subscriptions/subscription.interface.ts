import type { BillingCycle, Organization, Plan, Subscription, SubscriptionStatus } from "../../generated/prisma/client.js";
import type { EffectiveEntitlements, EntitlementReason, PlanLimits } from "./entitlements.service.js";

export interface UsageCounter {
  current: number;
  limit: number | null;
  remaining: number | null;
}

export interface StorageUsage {
  usedBytes: number;
  limitMb: number | null;
  limitBytes: number | null;
  remainingBytes: number | null;
}

export interface SubscriptionOverviewView {
  organizationId: string;
  plan: {
    id: string;
    code: string;
    name: string;
    description: string;
    contactSales: boolean;
    features: string[];
  };
  subscription: {
    id: string;
    status: SubscriptionStatus;
    billingCycle: BillingCycle | null;
    currency: string;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    trialEndsAt: string | null;
    gracePeriodEndsAt: string | null;
    cancelAtPeriodEnd: boolean;
    canceledAt: string | null;
  } | null;
  fallbackToFree: boolean;
  reason: EntitlementReason;
  features: string[];
  limits: PlanLimits;
  usage: {
    employees: UsageCounter;
    adminSeats: UsageCounter;
    storage: StorageUsage;
  };
}

export interface PlatformSubscriptionView {
  id: string;
  organization: { id: string; name: string; slug: string };
  plan: { id: string; code: string; name: string };
  status: SubscriptionStatus;
  billingCycle: BillingCycle | null;
  currency: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
  gracePeriodEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

type SubscriptionWithRelations = Subscription & {
  organization: Pick<Organization, "id" | "name" | "slug">;
  plan: Pick<Plan, "id" | "code" | "name">;
};

export function toPlatformSubscriptionView(subscription: SubscriptionWithRelations): PlatformSubscriptionView {
  return {
    id: subscription.id,
    organization: {
      id: subscription.organization.id,
      name: subscription.organization.name,
      slug: subscription.organization.slug,
    },
    plan: {
      id: subscription.plan.id,
      code: subscription.plan.code,
      name: subscription.plan.name,
    },
    status: subscription.status,
    billingCycle: subscription.billingCycle,
    currency: subscription.currency,
    stripeCustomerId: subscription.stripeCustomerId,
    stripeSubscriptionId: subscription.stripeSubscriptionId,
    currentPeriodStart: subscription.currentPeriodStart?.toISOString() ?? null,
    currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
    trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
    gracePeriodEndsAt: subscription.gracePeriodEndsAt?.toISOString() ?? null,
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    canceledAt: subscription.canceledAt?.toISOString() ?? null,
    createdAt: subscription.createdAt.toISOString(),
    updatedAt: subscription.updatedAt.toISOString(),
  };
}

export function toSubscriptionOverview(
  entitlements: EffectiveEntitlements,
  usage: {
    employees: number;
    adminSeats: number;
    usedStorageBytes: number;
  },
): SubscriptionOverviewView {
  const subscription = entitlements.subscription;
  const limits = entitlements.limits;
  const storageLimitBytes = limits.maxStorageMb === null ? null : limits.maxStorageMb * 1024 * 1024;
  return {
    organizationId: entitlements.organizationId,
    plan: {
      id: entitlements.plan.id,
      code: entitlements.plan.code,
      name: entitlements.plan.name,
      description: entitlements.plan.description,
      contactSales: entitlements.plan.contactSales,
      features: entitlements.plan.features,
    },
    subscription: subscription
      ? {
          id: subscription.id,
          status: subscription.status,
          billingCycle: subscription.billingCycle,
          currency: subscription.currency,
          currentPeriodStart: subscription.currentPeriodStart?.toISOString() ?? null,
          currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
          trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
          gracePeriodEndsAt: subscription.gracePeriodEndsAt?.toISOString() ?? null,
          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
          canceledAt: subscription.canceledAt?.toISOString() ?? null,
        }
      : null,
    fallbackToFree: entitlements.fallbackToFree,
    reason: entitlements.reason,
    features: [...entitlements.features],
    limits,
    usage: {
      employees: {
        current: usage.employees,
        limit: limits.maxEmployees,
        remaining: limits.maxEmployees === null ? null : Math.max(limits.maxEmployees - usage.employees, 0),
      },
      adminSeats: {
        current: usage.adminSeats,
        limit: limits.maxAdminSeats,
        remaining: limits.maxAdminSeats === null ? null : Math.max(limits.maxAdminSeats - usage.adminSeats, 0),
      },
      storage: {
        usedBytes: usage.usedStorageBytes,
        limitMb: limits.maxStorageMb,
        limitBytes: storageLimitBytes,
        remainingBytes: storageLimitBytes === null ? null : Math.max(storageLimitBytes - usage.usedStorageBytes, 0),
      },
    },
  };
}
