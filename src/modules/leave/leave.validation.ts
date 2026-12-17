import { z } from "zod";
import {
  dateOnlySchema,
  limitSchema,
  optionalNullableTextSchema,
  pageSchema,
  sortOrderSchema,
} from "../../lib/validation.js";

export const leaveRequestStatusSchema = z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]);

export const listLeaveTypesQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
  isActive: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  sortBy: z.enum(["name", "code", "createdAt"]).optional().default("name"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("asc"),
});
export type ListLeaveTypesQuery = z.infer<typeof listLeaveTypesQuerySchema>;

const leaveTypeCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(30)
  .regex(/^[A-Za-z0-9_-]+$/, "Leave type code may contain letters, numbers, underscores and hyphens")
  .transform((value) => value.toUpperCase());

export const createLeaveTypeSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: leaveTypeCodeSchema,
  description: optionalNullableTextSchema(500),
  defaultAnnualDays: z.number().min(0).max(365).optional().default(0),
  isPaid: z.boolean().optional().default(true),
  requiresApproval: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});
export type CreateLeaveTypeInput = z.infer<typeof createLeaveTypeSchema>;

export const updateLeaveTypeSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    code: leaveTypeCodeSchema.optional(),
    description: optionalNullableTextSchema(500),
    defaultAnnualDays: z.number().min(0).max(365).optional(),
    isPaid: z.boolean().optional(),
    requiresApproval: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateLeaveTypeInput = z.infer<typeof updateLeaveTypeSchema>;

export const leaveTypeIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

const yearSchema = z.coerce.number().int().min(2000).max(2100);

export const listBalancesQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  year: yearSchema.optional(),
  employeeId: z.string().min(1).max(100).optional(),
  leaveTypeId: z.string().min(1).max(100).optional(),
});
export type ListBalancesQuery = z.infer<typeof listBalancesQuerySchema>;

export const myBalancesQuerySchema = z.object({
  year: yearSchema.optional(),
});
export type MyBalancesQuery = z.infer<typeof myBalancesQuerySchema>;

export const upsertBalanceSchema = z.object({
  employeeId: z.string().min(1).max(100),
  leaveTypeId: z.string().min(1).max(100),
  year: yearSchema,
  allocatedDays: z.number().min(0).max(365),
});
export type UpsertBalanceInput = z.infer<typeof upsertBalanceSchema>;

export const initializeBalancesSchema = z.object({
  year: yearSchema,
});
export type InitializeBalancesInput = z.infer<typeof initializeBalancesSchema>;

export const listLeaveRequestsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  status: leaveRequestStatusSchema.optional(),
  leaveTypeId: z.string().min(1).max(100).optional(),
  employeeId: z.string().min(1).max(100).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  sortBy: z.enum(["createdAt", "startDate", "updatedAt"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListLeaveRequestsQuery = z.infer<typeof listLeaveRequestsQuerySchema>;

export const myLeaveRequestsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  status: leaveRequestStatusSchema.optional(),
  leaveTypeId: z.string().min(1).max(100).optional(),
  sortBy: z.enum(["createdAt", "startDate", "updatedAt"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type MyLeaveRequestsQuery = z.infer<typeof myLeaveRequestsQuerySchema>;

export const applyLeaveSchema = z
  .object({
    leaveTypeId: z.string().min(1).max(100),
    startDate: dateOnlySchema,
    endDate: dateOnlySchema,
    reason: optionalNullableTextSchema(1000),
  })
  .superRefine((value, ctx) => {
    if (value.endDate.getTime() < value.startDate.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date cannot be before start date",
      });
    }
    if (value.startDate.getUTCFullYear() !== value.endDate.getUTCFullYear()) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "Leave request cannot span multiple calendar years",
      });
    }
  });
export type ApplyLeaveInput = z.infer<typeof applyLeaveSchema>;

export const leaveRequestIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const reviewLeaveRequestSchema = z
  .object({
    note: z.string().trim().max(1000).nullable().optional(),
  })
  .optional()
  .default({});
export type ReviewLeaveRequestInput = z.infer<typeof reviewLeaveRequestSchema>;
