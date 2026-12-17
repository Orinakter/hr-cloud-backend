import { z } from "zod";
import { limitSchema, pageSchema, timeOfDaySchema } from "../../lib/validation.js";

const workingDaySchema = z.number().int().min(0).max(6);

export const listShiftsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
  isActive: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  sortBy: z.enum(["name", "createdAt", "updatedAt"]).optional().default("name"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("asc"),
});
export type ListShiftsQuery = z.infer<typeof listShiftsQuerySchema>;

export const createShiftSchema = z.object({
  name: z.string().trim().min(2).max(100),
  startTime: timeOfDaySchema,
  endTime: timeOfDaySchema,
  breakMinutes: z.number().int().min(0).max(240).optional().default(0),
  graceMinutes: z.number().int().min(0).max(120).optional().default(0),
  workingDays: z.array(workingDaySchema).min(1).max(7).optional().default([1, 2, 3, 4, 5]),
  isActive: z.boolean().optional().default(true),
});
export type CreateShiftInput = z.infer<typeof createShiftSchema>;

export const updateShiftSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    startTime: timeOfDaySchema.optional(),
    endTime: timeOfDaySchema.optional(),
    breakMinutes: z.number().int().min(0).max(240).optional(),
    graceMinutes: z.number().int().min(0).max(120).optional(),
    workingDays: z.array(workingDaySchema).min(1).max(7).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateShiftInput = z.infer<typeof updateShiftSchema>;

export const shiftIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});
