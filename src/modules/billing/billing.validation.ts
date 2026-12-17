import { z } from "zod";

const planCodeSchema = z.string().trim().toUpperCase().min(1).max(40);
const billingCycleSchema = z.enum(["MONTHLY", "YEARLY"]);
const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code")
  .default("USD");

export const checkoutSessionSchema = z.object({
  planCode: planCodeSchema,
  billingCycle: billingCycleSchema,
  currency: currencySchema,
});
export type CheckoutSessionInput = z.infer<typeof checkoutSessionSchema>;

export const changePlanSchema = z.object({
  planCode: planCodeSchema,
  billingCycle: billingCycleSchema,
  currency: currencySchema,
});
export type ChangePlanInput = z.infer<typeof changePlanSchema>;

export const cancelSubscriptionSchema = z.object({
  immediate: z.boolean().optional().default(false),
});
export type CancelSubscriptionInput = z.infer<typeof cancelSubscriptionSchema>;
