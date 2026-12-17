import { z } from "zod";
import { limitSchema, pageSchema } from "../../lib/validation.js";

export const workflowApproverRoles = ["DEPARTMENT_MANAGER", "HR_MANAGER", "COMPANY_ADMIN"] as const;
export type WorkflowApproverRole = (typeof workflowApproverRoles)[number];

export const workflowStepSchema = z.object({
  role: z.enum(workflowApproverRoles),
  name: z.string().trim().min(1).max(80).optional(),
});
export type WorkflowStepInput = z.infer<typeof workflowStepSchema>;

export const listWorkflowsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
  isActive: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  sortBy: z.enum(["name", "createdAt", "updatedAt"]).optional().default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
});
export type ListWorkflowsQuery = z.infer<typeof listWorkflowsQuerySchema>;

export const createWorkflowSchema = z.object({
  name: z.string().trim().min(2).max(100),
  module: z.enum(["LEAVE"]).optional().default("LEAVE"),
  steps: z.array(workflowStepSchema).min(1).max(5),
  isActive: z.boolean().optional().default(true),
});
export type CreateWorkflowInput = z.infer<typeof createWorkflowSchema>;

export const updateWorkflowSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    steps: z.array(workflowStepSchema).min(1).max(5).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateWorkflowInput = z.infer<typeof updateWorkflowSchema>;

export const workflowIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});
