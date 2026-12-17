import { z } from "zod";
import { dateOnlySchema, limitSchema, optionalNullableTextSchema, pageSchema } from "../../lib/validation.js";

export const listHolidaysQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  search: z.string().trim().max(100).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional().default("asc"),
});
export type ListHolidaysQuery = z.infer<typeof listHolidaysQuerySchema>;

export const createHolidaySchema = z.object({
  name: z.string().trim().min(2).max(100),
  date: dateOnlySchema,
  description: optionalNullableTextSchema(500),
  isOptional: z.boolean().optional().default(false),
});
export type CreateHolidayInput = z.infer<typeof createHolidaySchema>;

export const updateHolidaySchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    date: dateOnlySchema.optional(),
    description: optionalNullableTextSchema(500),
    isOptional: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateHolidayInput = z.infer<typeof updateHolidaySchema>;

export const holidayIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});
