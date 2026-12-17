import { z } from "zod";
import { limitSchema, optionalNullableTextSchema, pageSchema } from "../../lib/validation.js";

export const listDesignationsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
  sortBy: z.enum(["title", "createdAt", "updatedAt"]).optional().default("title"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("asc"),
});
export type ListDesignationsQuery = z.infer<typeof listDesignationsQuerySchema>;

export const createDesignationSchema = z.object({
  title: z.string().trim().min(2).max(100),
  description: optionalNullableTextSchema(1000),
  level: optionalNullableTextSchema(60),
});
export type CreateDesignationInput = z.infer<typeof createDesignationSchema>;

export const updateDesignationSchema = z
  .object({
    title: z.string().trim().min(2).max(100).optional(),
    description: optionalNullableTextSchema(1000),
    level: optionalNullableTextSchema(60),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateDesignationInput = z.infer<typeof updateDesignationSchema>;

export const designationIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});
