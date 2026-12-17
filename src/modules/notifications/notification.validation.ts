import { z } from "zod";
import { dateOnlySchema, limitSchema, pageSchema, sortOrderSchema } from "../../lib/validation.js";

const booleanQuerySchema = z
  .enum(["true", "false"])
  .optional()
  .transform((value) => (value === undefined ? undefined : value === "true"));

export const notificationIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const listNotificationsQuerySchema = z
  .object({
    page: pageSchema,
    limit: limitSchema,
    unreadOnly: booleanQuerySchema,
    type: z.string().trim().min(1).max(100).optional(),
    search: z.string().trim().max(150).optional(),
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
    sortBy: z.enum(["createdAt", "readAt", "type"]).optional().default("createdAt"),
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
export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
