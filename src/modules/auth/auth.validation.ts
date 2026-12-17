import { z } from "zod";

export const SUPPORTED_LOCALES = ["en", "bn", "hi"] as const;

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

export const localeSchema = z.enum(SUPPORTED_LOCALES);

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  password: passwordSchema,
  organizationName: z.string().trim().min(2).max(120),
  locale: localeSchema.optional().default("en"),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const logoutSchema = z.preprocess(
  (value) => (value === undefined || value === null ? { allDevices: false } : value),
  z.object({
    allDevices: z.boolean().optional().default(false),
  }),
);
export type LogoutInput = z.infer<typeof logoutSchema>;
