import "dotenv/config";
import type Stripe from "stripe";
import { AppError } from "../src/lib/errors.js";
import { prisma } from "../src/lib/prisma.js";
import { callStripe, getStripeClient } from "../src/lib/stripe.js";

export interface StripeSyncSummary {
  dryRun: boolean;
  unchanged: number;
  created: number;
  skipped: number;
  deactivated: number;
}

function intervalFor(billingCycle: "MONTHLY" | "YEARLY"): "month" | "year" {
  return billingCycle === "MONTHLY" ? "month" : "year";
}

function extractProductId(product: string | { id: string }): string {
  return typeof product === "string" ? product : product.id;
}

function isMissingStripeResource(error: unknown): boolean {
  if (!(error instanceof AppError) || error.code !== "STRIPE_ERROR") return false;
  const details = error.details;
  if (typeof details !== "object" || details === null || !("code" in details)) return false;
  return (details as { code?: unknown }).code === "resource_missing";
}

async function findOrCreateProduct(
  stripe: Stripe,
  plan: { id: string; code: string; name: string; description: string },
): Promise<string> {
  const linked = await prisma.planPrice.findFirst({
    where: { planId: plan.id, stripePriceId: { not: null } },
    select: { stripePriceId: true },
  });
  if (linked?.stripePriceId) {
    try {
      const existingPrice = await callStripe(() => stripe.prices.retrieve(linked.stripePriceId as string));
      return extractProductId(existingPrice.product);
    } catch (error) {
      if (!isMissingStripeResource(error)) throw error;
    }
  }

  const search = await callStripe(() =>
    stripe.products.search({
      query: `metadata['planCode']:'${plan.code}' AND active:'true'`,
      limit: 1,
    }),
  );
  const found = search.data[0];
  if (found) return found.id;

  const product = await callStripe(() =>
    stripe.products.create({
      name: `HR Cloud ${plan.name}`,
      ...(plan.description ? { description: plan.description } : {}),
      metadata: { planCode: plan.code, planId: plan.id },
    }),
  );
  return product.id;
}

export async function syncStripePrices(options: { dryRun?: boolean } = {}): Promise<StripeSyncSummary> {
  const dryRun = options.dryRun ?? false;
  const stripe = getStripeClient();
  const summary: StripeSyncSummary = {
    dryRun,
    unchanged: 0,
    created: 0,
    skipped: 0,
    deactivated: 0,
  };

  const plans = await prisma.plan.findMany({
    where: { isActive: true },
    include: {
      prices: {
        where: { isActive: true },
        orderBy: [{ billingCycle: "asc" }, { currency: "asc" }],
      },
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  for (const plan of plans) {
    for (const price of plan.prices) {
      if (plan.code === "FREE" || plan.contactSales || price.amountCents <= 0) {
        summary.skipped += 1;
        continue;
      }
      const label = `${plan.code} ${price.billingCycle} ${price.currency}`;
      if (dryRun) {
        console.log(`[dry-run] Would sync ${label} (${price.amountCents} cents)`);
        summary.unchanged += 1;
        continue;
      }

      let existingStripePrice: Stripe.Price | null = null;
      if (price.stripePriceId) {
        try {
          existingStripePrice = await callStripe(() => stripe.prices.retrieve(price.stripePriceId as string));
        } catch (error) {
          if (!isMissingStripeResource(error)) throw error;
        }
      }

      const expectedInterval = intervalFor(price.billingCycle);
      const matchesExisting =
        existingStripePrice !== null &&
        existingStripePrice.active &&
        existingStripePrice.unit_amount === price.amountCents &&
        existingStripePrice.currency.toUpperCase() === price.currency &&
        existingStripePrice.recurring?.interval === expectedInterval;

      if (matchesExisting) {
        summary.unchanged += 1;
        console.log(`Unchanged ${label}`);
        continue;
      }

      const productId = existingStripePrice
        ? extractProductId(existingStripePrice.product)
        : await findOrCreateProduct(stripe, plan);

      const created = await callStripe(() =>
        stripe.prices.create({
          product: productId,
          currency: price.currency.toLowerCase(),
          unit_amount: price.amountCents,
          recurring: { interval: expectedInterval },
          nickname: `${plan.name} ${price.billingCycle}`,
          metadata: {
            planId: plan.id,
            planCode: plan.code,
            billingCycle: price.billingCycle,
            currency: price.currency,
          },
        }),
      );

      await prisma.planPrice.update({
        where: { id: price.id },
        data: { stripePriceId: created.id },
      });
      summary.created += 1;

      if (existingStripePrice?.active) {
        await callStripe(() => stripe.prices.update(existingStripePrice.id, { active: false }));
        summary.deactivated += 1;
      }
      console.log(`Synced ${label}`);
    }
  }

  return summary;
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  const summary = await syncStripePrices({ dryRun });
  console.log(JSON.stringify({ message: "Stripe price sync completed", ...summary }, null, 2));
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}`) {
  main()
    .catch((error: unknown) => {
      console.error("Stripe price sync failed", error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
