import type { Plan, PlanPrice } from "../../generated/prisma/client.js";

export interface PublicPlanPriceView {
  id: string;
  billingCycle: string;
  currency: string;
  amountCents: number;
}

export interface PublicPlanView {
  id: string;
  code: string;
  name: string;
  description: string;
  maxEmployees: number | null;
  maxStorageMb: number | null;
  maxAdminSeats: number | null;
  features: string[];
  contactSales: boolean;
  sortOrder: number;
  prices: PublicPlanPriceView[];
}

export interface PlatformPlanPriceView extends PublicPlanPriceView {
  stripePriceId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformPlanView extends Omit<PublicPlanView, "prices"> {
  isPublic: boolean;
  isActive: boolean;
  subscriptionCount: number;
  prices: PlatformPlanPriceView[];
  createdAt: string;
  updatedAt: string;
}

type PlanWithPrices = Plan & { prices: PlanPrice[] };
type PlanWithPlatformRelations = Plan & {
  prices: PlanPrice[];
  _count: { subscriptions: number };
};

export function toPublicPlanView(plan: PlanWithPrices): PublicPlanView {
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    description: plan.description,
    maxEmployees: plan.maxEmployees,
    maxStorageMb: plan.maxStorageMb,
    maxAdminSeats: plan.maxAdminSeats,
    features: plan.features,
    contactSales: plan.contactSales,
    sortOrder: plan.sortOrder,
    prices: plan.prices
      .filter((price) => price.isActive)
      .map((price) => ({
        id: price.id,
        billingCycle: price.billingCycle,
        currency: price.currency,
        amountCents: price.amountCents,
      })),
  };
}

export function toPlatformPlanView(plan: PlanWithPlatformRelations): PlatformPlanView {
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    description: plan.description,
    maxEmployees: plan.maxEmployees,
    maxStorageMb: plan.maxStorageMb,
    maxAdminSeats: plan.maxAdminSeats,
    features: plan.features,
    contactSales: plan.contactSales,
    sortOrder: plan.sortOrder,
    isPublic: plan.isPublic,
    isActive: plan.isActive,
    subscriptionCount: plan._count.subscriptions,
    prices: plan.prices.map((price) => ({
      id: price.id,
      billingCycle: price.billingCycle,
      currency: price.currency,
      amountCents: price.amountCents,
      stripePriceId: price.stripePriceId,
      isActive: price.isActive,
      createdAt: price.createdAt.toISOString(),
      updatedAt: price.updatedAt.toISOString(),
    })),
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
  };
}

export function toPublicPriceView(price: PlanPrice): PublicPlanPriceView {
  return {
    id: price.id,
    billingCycle: price.billingCycle,
    currency: price.currency,
    amountCents: price.amountCents,
  };
}

export function toPlatformPriceView(price: PlanPrice): PlatformPlanPriceView {
  return {
    ...toPublicPriceView(price),
    stripePriceId: price.stripePriceId,
    isActive: price.isActive,
    createdAt: price.createdAt.toISOString(),
    updatedAt: price.updatedAt.toISOString(),
  };
}
