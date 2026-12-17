import { z } from "zod";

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
