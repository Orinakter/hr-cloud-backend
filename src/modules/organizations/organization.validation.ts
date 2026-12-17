import { z } from "zod";
import { SUPPORTED_LOCALES } from "../../lib/i18n.js";

const optionalNullableText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(max).nullable().optional(),
  );

const optionalNullableEmail = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email())
    .nullable()
    .optional(),
);

const optionalNullableUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.url().max(255).nullable().optional(),
);

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    email: optionalNullableEmail,
    phone: optionalNullableText(40),
    website: optionalNullableUrl,
    address: optionalNullableText(500),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;

const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
      return true;
    } catch {
      return false;
    }
  }, "Invalid IANA timezone");

const workingDaysSchema = z
  .array(z.number().int().min(0).max(6))
  .min(1)
  .max(7)
  .refine((days) => new Set(days).size === days.length, "Working days must not contain duplicates")
  .transform((days) => [...days].sort((a, b) => a - b));

export const updateOrganizationSettingsSchema = z
  .object({
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code")
      .optional(),
    timezone: timezoneSchema.optional(),
    locale: z.enum(SUPPORTED_LOCALES).optional(),
    dateFormat: z.enum(["YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY", "DD-MM-YYYY"]).optional(),
    weekStartDay: z.number().int().min(0).max(6).optional(),
    fiscalYearStartMonth: z.number().int().min(1).max(12).optional(),
    workingDays: workingDaysSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateOrganizationSettingsInput = z.infer<typeof updateOrganizationSettingsSchema>;
