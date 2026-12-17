import { z } from "zod";
import { dateOnlySchema, limitSchema, pageSchema, sortOrderSchema } from "../../lib/validation.js";

export const auditLogIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const listAuditLogsQuerySchema = z
  .object({
    page: pageSchema,
    limit: limitSchema,
    action: z.string().trim().min(1).max(150).optional(),
    entityType: z.string().trim().min(1).max(100).optional(),
    entityId: z.string().trim().min(1).max(150).optional(),
    actorUserId: z.string().trim().min(1).max(100).optional(),
    search: z.string().trim().max(200).optional(),
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
    sortBy: z.enum(["createdAt", "action", "entityType"]).optional().default("createdAt"),
    sortOrder: sortOrderSchema,
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from.getTime() > value.to.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: "End date cannot be before start date",
      });
    }
  });
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
