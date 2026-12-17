import { z } from "zod";
import { limitSchema, pageSchema } from "../../lib/validation.js";

export const listPlatformSubscriptionsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  status: z.enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"]).optional(),
  planCode: z.string().trim().toUpperCase().min(1).max(40).optional(),
});
export type ListPlatformSubscriptionsQuery = z.infer<typeof listPlatformSubscriptionsQuerySchema>;

const isoDateString = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), "Expected an ISO-8601 date")
  .transform((value) => new Date(value));

export const assignSubscriptionParamsSchema = z.object({
  organizationId: z.string().min(1).max(100),
});

export const assignSubscriptionSchema = z.object({
  planCode: z.string().trim().toUpperCase().min(1).max(40),
  status: z.enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"]).optional().default("ACTIVE"),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]).nullable().optional(),
  currentPeriodStart: isoDateString.nullable().optional(),
  currentPeriodEnd: isoDateString.nullable().optional(),
  trialEndsAt: isoDateString.nullable().optional(),
  gracePeriodEndsAt: isoDateString.nullable().optional(),
  cancelAtPeriodEnd: z.boolean().optional(),
});
export type AssignSubscriptionInput = z.infer<typeof assignSubscriptionSchema>;
