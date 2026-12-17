import { z } from "zod";
import { limitSchema, optionalNullableTextSchema, pageSchema } from "../../lib/validation.js";

export const listDepartmentsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
  sortBy: z.enum(["name", "createdAt", "updatedAt"]).optional().default("name"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("asc"),
});
export type ListDepartmentsQuery = z.infer<typeof listDepartmentsQuerySchema>;

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: optionalNullableTextSchema(1000),
  managerId: z.string().min(1).max(100).nullable().optional(),
});
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;

export const updateDepartmentSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    description: optionalNullableTextSchema(1000),
    managerId: z.string().min(1).max(100).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;

export const departmentIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});
