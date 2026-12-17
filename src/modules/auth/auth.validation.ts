import { z } from "zod";
import { SUPPORTED_LOCALES } from "../../lib/i18n.js";
import { emailSchema, passwordSchema } from "../../lib/validation.js";

export { SUPPORTED_LOCALES, emailSchema, passwordSchema };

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

export const emailOnlySchema = z.object({
  email: emailSchema,
});
export type EmailOnlyInput = z.infer<typeof emailOnlySchema>;

export const tokenSchema = z.object({
  token: z.string().min(10).max(500),
});
export type TokenInput = z.infer<typeof tokenSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(10).max(500),
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const sessionParamsSchema = z.object({
  familyId: z.string().min(1).max(100),
});

export const googleStartQuerySchema = z.object({
  mode: z.enum(["redirect", "json"]).optional().default("redirect"),
  redirect: z.string().max(300).optional(),
  organizationName: z.string().trim().min(2).max(120).optional(),
});
export type GoogleStartQuery = z.infer<typeof googleStartQuerySchema>;

export const googleCallbackSchema = z.object({
  code: z.string().min(1).max(2000),
  state: z.string().min(10).max(300),
});
export type GoogleCallbackInput = z.infer<typeof googleCallbackSchema>;

export const googleCallbackQuerySchema = z.object({
  code: z.string().min(1).max(2000).optional(),
  state: z.string().min(10).max(300).optional(),
  error: z.string().max(200).optional(),
});
export type GoogleCallbackQuery = z.infer<typeof googleCallbackQuerySchema>;
