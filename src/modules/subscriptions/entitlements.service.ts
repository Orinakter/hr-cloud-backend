import type { Plan, Prisma, Subscription } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";

export const PAST_DUE_GRACE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface PlanLimits {
  maxEmployees: number | null;
  maxStorageMb: number | null;
  maxAdminSeats: number | null;
}

export type EntitlementReason =
  | "ACTIVE_SUBSCRIPTION"
  | "TRIALING"
  | "PAST_DUE_GRACE"
  | "FALLBACK_FREE"
  | "DEFAULT_FREE";

export interface EffectiveEntitlements {
  organizationId: string;
  plan: Plan;
  subscription: Subscription | null;
  fallbackToFree: boolean;
  reason: EntitlementReason;
  features: readonly string[];
  limits: PlanLimits;
}

type EntitlementClient = Pick<Prisma.TransactionClient, "plan" | "subscription">;

function addGracePeriod(subscription: Subscription): Date | null {
  if (subscription.gracePeriodEndsAt) return subscription.gracePeriodEndsAt;
  if (!subscription.currentPeriodEnd) return null;
  return new Date(subscription.currentPeriodEnd.getTime() + PAST_DUE_GRACE_DAYS * DAY_MS);
}

async function getFreePlan(client: EntitlementClient): Promise<Plan> {
  const freePlan = await client.plan.findUnique({ where: { code: "FREE" } });
  if (!freePlan || !freePlan.isActive) {
    throw new AppError(500, "PLAN_NOT_CONFIGURED", "Free plan is not configured. Run the database seed.");
  }
  return freePlan;
}

function toEntitlements(
  organizationId: string,
  plan: Plan,
  subscription: Subscription | null,
  fallbackToFree: boolean,
  reason: EntitlementReason,
): EffectiveEntitlements {
  return {
    organizationId,
    plan,
    subscription,
    fallbackToFree,
    reason,
    features: plan.features,
    limits: {
      maxEmployees: plan.maxEmployees,
      maxStorageMb: plan.maxStorageMb,
      maxAdminSeats: plan.maxAdminSeats,
    },
  };
}

export async function getEntitlements(
  organizationId: string,
  client: EntitlementClient = prisma,
): Promise<EffectiveEntitlements> {
  const subscription = await client.subscription.findUnique({
    where: { organizationId },
    include: { plan: true },
  });

  if (subscription && subscription.plan.isActive) {
    const now = new Date();
    switch (subscription.status) {
      case "ACTIVE":
        return toEntitlements(organizationId, subscription.plan, subscription, false, "ACTIVE_SUBSCRIPTION");
      case "TRIALING":
        if (subscription.trialEndsAt && subscription.trialEndsAt <= now) break;
        return toEntitlements(organizationId, subscription.plan, subscription, false, "TRIALING");
      case "PAST_DUE": {
        const graceEnd = addGracePeriod(subscription);
        if (graceEnd && graceEnd > now) {
          return toEntitlements(organizationId, subscription.plan, subscription, false, "PAST_DUE_GRACE");
        }
        break;
      }
      case "CANCELED":
      case "EXPIRED":
        break;
    }
  }

  const freePlan = await getFreePlan(client);
  if (subscription && subscription.planId === freePlan.id && subscription.status === "ACTIVE") {
    return toEntitlements(organizationId, freePlan, subscription, false, "DEFAULT_FREE");
  }
  const hadPaidSubscription = subscription !== null && subscription.planId !== freePlan.id;
  return toEntitlements(
    organizationId,
    freePlan,
    subscription,
    hadPaidSubscription,
    hadPaidSubscription ? "FALLBACK_FREE" : "DEFAULT_FREE",
  );
}

export function hasFeature(entitlements: EffectiveEntitlements, feature: string): boolean {
  return entitlements.features.includes(feature);
}
