import { z } from "zod";
import { isDateOnlyString, parseDateOnly } from "./date.js";

export const dateOnlySchema = z
  .string()
  .trim()
  .refine(isDateOnlyString, "Expected a valid date in YYYY-MM-DD format")
  .transform((value) => parseDateOnly(value));

export const timeOfDaySchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected time in HH:mm 24-hour format");

export const isoTimestampSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), "Expected an ISO 8601 timestamp")
  .transform((value) => new Date(value));

export const optionalNullableTextSchema = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((value) => (value === "" ? null : value));

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("A valid email address is required"));

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const pageSchema = z.coerce.number().int().min(1).optional().default(1);
export const limitSchema = z.coerce.number().int().min(1).max(100).optional().default(20);
export const sortOrderSchema = z.enum(["asc", "desc"]).optional().default("desc");

export const dateRangeFields = {
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
};

export function refineDateRange(
  value: { from?: Date; to?: Date },
  ctx: z.RefinementCtx,
): void {
  if (value.from && value.to && value.from.getTime() > value.to.getTime()) {
    ctx.addIssue({
      code: "custom",
      path: ["to"],
      message: "End date cannot be before start date",
    });
  }
}
