import { z } from "zod";
import { FEATURE_KEYS } from "../../config/features.js";

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code");

const nullablePositiveInt = z.number().int().min(1).max(100_000_000).nullable().optional();

const stripePriceIdSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.string().trim().min(1).max(255).nullable().optional(),
);

const featureListSchema = z
  .array(z.enum(FEATURE_KEYS))
  .max(FEATURE_KEYS.length)
  .refine((features) => new Set(features).size === features.length, "Features must not contain duplicates");

export const priceInputSchema = z.object({
  billingCycle: z.enum(["MONTHLY", "YEARLY"]),
  currency: currencySchema,
  amountCents: z.number().int().min(0).max(100_000_000),
  stripePriceId: stripePriceIdSchema,
  isActive: z.boolean().optional().default(true),
});
export type PriceInput = z.infer<typeof priceInputSchema>;

export const createPlanSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{1,29}$/, "Code must start with a letter and contain only uppercase letters, digits or underscores"),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).optional().default(""),
  maxEmployees: nullablePositiveInt,
  maxStorageMb: nullablePositiveInt,
  maxAdminSeats: nullablePositiveInt,
  features: featureListSchema.optional().default([]),
  isPublic: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
  contactSales: z.boolean().optional().default(false),
  sortOrder: z.number().int().min(0).max(10_000).optional().default(0),
  prices: z
    .array(priceInputSchema)
    .max(20)
    .refine(
      (prices) => new Set(prices.map((price) => `${price.billingCycle}:${price.currency}`)).size === prices.length,
      "Duplicate plan price for billing cycle and currency",
    )
    .optional()
    .default([]),
});
export type CreatePlanInput = z.infer<typeof createPlanSchema>;

export const updatePlanSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(1000).optional(),
    maxEmployees: nullablePositiveInt,
    maxStorageMb: nullablePositiveInt,
    maxAdminSeats: nullablePositiveInt,
    features: featureListSchema.optional(),
    isPublic: z.boolean().optional(),
    isActive: z.boolean().optional(),
    contactSales: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;

export const createPriceSchema = priceInputSchema.omit({ isActive: true }).extend({
  isActive: z.boolean().optional().default(true),
});
export type CreatePriceInput = z.infer<typeof createPriceSchema>;

export const updatePriceSchema = z
  .object({
    amountCents: z.number().int().min(0).max(100_000_000).optional(),
    stripePriceId: stripePriceIdSchema,
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdatePriceInput = z.infer<typeof updatePriceSchema>;

export const planIdParamsSchema = z.object({ id: z.string().min(1).max(100) });
export const planIdNestedParamsSchema = z.object({ planId: z.string().min(1).max(100) });
export const priceIdParamsSchema = z.object({ id: z.string().min(1).max(100) });
export const planCodeParamsSchema = z.object({
  code: z.string().trim().toUpperCase().min(1).max(40),
});
