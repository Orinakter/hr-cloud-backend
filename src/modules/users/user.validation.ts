import { z } from "zod";
import { SUPPORTED_LOCALES } from "../../lib/i18n.js";
import { emailSchema, limitSchema, pageSchema, sortOrderSchema } from "../../lib/validation.js";

const assignableRoles = ["COMPANY_ADMIN", "HR_MANAGER", "DEPARTMENT_MANAGER", "EMPLOYEE"] as const;

export const inviteUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  role: z.enum(assignableRoles).optional().default("EMPLOYEE"),
});
export type InviteUserInput = z.infer<typeof inviteUserSchema>;

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    role: z.enum(assignableRoles).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const userIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const listUsersQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
  role: z.enum(["PLATFORM_OWNER", ...assignableRoles]).optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  sortBy: z.enum(["name", "email", "role", "createdAt", "lastLoginAt"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const updateLocaleSchema = z.object({
  locale: z.enum(SUPPORTED_LOCALES),
});
export type UpdateLocaleInput = z.infer<typeof updateLocaleSchema>;
