import Stripe from "stripe";
import { env } from "../config/env.js";
import { AppError } from "./errors.js";
import { logger } from "./logger.js";

let stripeClient: Stripe | null = null;

export function getStripeClient(): Stripe {
  const secretKey = env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new AppError(503, "STRIPE_NOT_CONFIGURED", "Stripe billing is not configured");
  }
  if (!stripeClient) {
    stripeClient = new Stripe(secretKey, {
      maxNetworkRetries: 2,
      appInfo: { name: "hr-cloud-backend", version: "1.0.0" },
    });
  }
  return stripeClient;
}

export async function callStripe<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError) {
      logger.warn(
        { type: error.type, code: error.code, statusCode: error.statusCode },
        "Stripe API request failed",
      );
      throw new AppError(502, "STRIPE_ERROR", "Billing provider request failed", {
        type: error.type,
        code: error.code ?? null,
      });
    }
    throw error;
  }
}
