import "dotenv/config";
import { z } from "zod";

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value));

const booleanString = (defaultValue: "true" | "false") =>
  z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === undefined || value === "" ? defaultValue === "true" : value === "true"));

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    DIRECT_URL: optionalString,
    ACCESS_TOKEN_SECRET: z.string().min(32, "ACCESS_TOKEN_SECRET must be at least 32 characters"),
    ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
    FRONTEND_URL: z.url(),
    BACKEND_URL: z.url(),
    CORS_ORIGINS: optionalString,
    AUTH_DEV_EXPOSE_TOKENS: booleanString("false"),
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,
    GOOGLE_REDIRECT_URI: z.url(),
    CLOUDINARY_CLOUD_NAME: optionalString,
    CLOUDINARY_API_KEY: optionalString,
    CLOUDINARY_API_SECRET: optionalString,
    STRIPE_SECRET_KEY: optionalString,
    STRIPE_WEBHOOK_SECRET: z.string().trim().optional().default(""),
    STRIPE_PORTAL_CONFIGURATION_ID: optionalString,
    EMAIL_FROM: optionalString,
    SMTP_HOST: optionalString,
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    SMTP_SECURE: booleanString("false"),
    SMTP_USER: optionalString,
    SMTP_PASS: optionalString,
    PLATFORM_OWNER_EMAIL: optionalString,
    PLATFORM_OWNER_PASSWORD: optionalString,
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === "production" && value.AUTH_DEV_EXPOSE_TOKENS) {
      ctx.addIssue({
        code: "custom",
        path: ["AUTH_DEV_EXPOSE_TOKENS"],
        message: "AUTH_DEV_EXPOSE_TOKENS cannot be enabled in production",
      });
    }
    if (value.NODE_ENV === "production" && value.COOKIE_SAMESITE === "none" && !value.FRONTEND_URL.startsWith("https://")) {
      ctx.addIssue({
        code: "custom",
        path: ["COOKIE_SAMESITE"],
        message: "COOKIE_SAMESITE=none requires HTTPS frontend URL",
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema> & {
  readonly corsOrigins: readonly string[];
};

function buildEnv(raw: NodeJS.ProcessEnv): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const value = parsed.data;
  const corsOrigins = [value.FRONTEND_URL, ...(value.CORS_ORIGINS?.split(",") ?? [])]
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  return {
    ...value,
    corsOrigins: [...new Set(corsOrigins)],
  };
}

export const env: AppEnv = Object.freeze(buildEnv(process.env));
