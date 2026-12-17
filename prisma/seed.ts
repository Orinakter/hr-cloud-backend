import "dotenv/config";
import argon2 from "argon2";
import { prisma } from "../src/lib/prisma.js";

interface PlanSeed {
  code: string;
  name: string;
  description: string;
  maxEmployees: number | null;
  maxStorageMb: number | null;
  maxAdminSeats: number | null;
  features: string[];
  contactSales: boolean;
  sortOrder: number;
  prices: Array<{ billingCycle: "MONTHLY" | "YEARLY"; currency: string; amountCents: number }>;
}

const ALL_FEATURES = [
  "core_hr",
  "attendance",
  "leave",
  "documents",
  "basic_reports",
  "payroll",
  "recruitment",
  "performance",
  "workflows",
  "advanced_analytics",
  "automation",
  "audit_logs",
  "integrations",
  "api_access",
  "sso",
  "priority_support",
];

const PLAN_SEEDS: PlanSeed[] = [
  {
    code: "FREE",
    name: "Free",
    description: "Basic employee directory, leave and attendance for small teams.",
    maxEmployees: 5,
    maxStorageMb: 100,
    maxAdminSeats: 1,
    features: ["core_hr", "attendance", "leave", "documents"],
    contactSales: false,
    sortOrder: 1,
    prices: [
      { billingCycle: "MONTHLY", currency: "USD", amountCents: 0 },
      { billingCycle: "YEARLY", currency: "USD", amountCents: 0 },
    ],
  },
  {
    code: "STARTER",
    name: "Starter",
    description: "Core HR, attendance, leave, documents and basic reports.",
    maxEmployees: 20,
    maxStorageMb: 1024,
    maxAdminSeats: 2,
    features: ["core_hr", "attendance", "leave", "documents", "basic_reports"],
    contactSales: false,
    sortOrder: 2,
    prices: [
      { billingCycle: "MONTHLY", currency: "USD", amountCents: 1900 },
      { billingCycle: "YEARLY", currency: "USD", amountCents: 19000 },
    ],
  },
  {
    code: "GROWTH",
    name: "Growth",
    description: "Starter plus payroll, recruitment, performance and approval workflows.",
    maxEmployees: 50,
    maxStorageMb: 5120,
    maxAdminSeats: 5,
    features: [
      "core_hr",
      "attendance",
      "leave",
      "documents",
      "basic_reports",
      "payroll",
      "recruitment",
      "performance",
      "workflows",
    ],
    contactSales: false,
    sortOrder: 3,
    prices: [
      { billingCycle: "MONTHLY", currency: "USD", amountCents: 4900 },
      { billingCycle: "YEARLY", currency: "USD", amountCents: 49000 },
    ],
  },
  {
    code: "BUSINESS",
    name: "Business",
    description: "Growth plus advanced analytics, automation, audit logs, integrations and API access.",
    maxEmployees: 150,
    maxStorageMb: 25600,
    maxAdminSeats: 10,
    features: [
      "core_hr",
      "attendance",
      "leave",
      "documents",
      "basic_reports",
      "payroll",
      "recruitment",
      "performance",
      "workflows",
      "advanced_analytics",
      "automation",
      "audit_logs",
      "integrations",
      "api_access",
    ],
    contactSales: false,
    sortOrder: 4,
    prices: [
      { billingCycle: "MONTHLY", currency: "USD", amountCents: 9900 },
      { billingCycle: "YEARLY", currency: "USD", amountCents: 99000 },
    ],
  },
  {
    code: "ENTERPRISE",
    name: "Enterprise",
    description: "Custom limits, SSO, custom workflows and priority support.",
    maxEmployees: null,
    maxStorageMb: null,
    maxAdminSeats: null,
    features: ALL_FEATURES,
    contactSales: true,
    sortOrder: 5,
    prices: [],
  },
];

export async function seedPlans(): Promise<void> {
  for (const seed of PLAN_SEEDS) {
    const plan = await prisma.plan.upsert({
      where: { code: seed.code },
      create: {
        code: seed.code,
        name: seed.name,
        description: seed.description,
        maxEmployees: seed.maxEmployees,
        maxStorageMb: seed.maxStorageMb,
        maxAdminSeats: seed.maxAdminSeats,
        features: seed.features,
        contactSales: seed.contactSales,
        sortOrder: seed.sortOrder,
      },
      update: {
        name: seed.name,
        description: seed.description,
        maxEmployees: seed.maxEmployees,
        maxStorageMb: seed.maxStorageMb,
        maxAdminSeats: seed.maxAdminSeats,
        features: seed.features,
        contactSales: seed.contactSales,
        sortOrder: seed.sortOrder,
        isActive: true,
        isPublic: true,
      },
    });

    for (const price of seed.prices) {
      const envKey = `STRIPE_PRICE_${seed.code}_${price.billingCycle}`;
      const stripePriceId = process.env[envKey]?.trim() || undefined;
      await prisma.planPrice.upsert({
        where: {
          planId_billingCycle_currency: {
            planId: plan.id,
            billingCycle: price.billingCycle,
            currency: price.currency,
          },
        },
        create: {
          planId: plan.id,
          billingCycle: price.billingCycle,
          currency: price.currency,
          amountCents: price.amountCents,
          stripePriceId,
        },
        update: {
          amountCents: price.amountCents,
          isActive: true,
          ...(stripePriceId ? { stripePriceId } : {}),
        },
      });
    }
  }
}

export async function seedPlatformOwner(): Promise<void> {
  const email = process.env.PLATFORM_OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.PLATFORM_OWNER_PASSWORD;
  if (!email || !password) return;
  if (password.length < 12) {
    throw new Error("PLATFORM_OWNER_PASSWORD must be at least 12 characters");
  }
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.role !== "PLATFORM_OWNER") {
      await prisma.user.update({ where: { id: existing.id }, data: { role: "PLATFORM_OWNER", organizationId: null } });
    }
    return;
  }
  await prisma.user.create({
    data: {
      email,
      name: "Platform Owner",
      passwordHash,
      role: "PLATFORM_OWNER",
      emailVerifiedAt: new Date(),
      locale: "en",
    },
  });
}

async function main(): Promise<void> {
  await seedPlans();
  await seedPlatformOwner();
  console.log("Seed completed: plans and optional platform owner are ready.");
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}`) {
  main()
    .catch((error: unknown) => {
      console.error("Seed failed", error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
