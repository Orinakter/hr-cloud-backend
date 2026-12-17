import { z } from "zod";
import { limitSchema, pageSchema, sortOrderSchema } from "../../lib/validation.js";

export const documentCategorySchema = z.enum([
  "EMPLOYEE_DOCUMENT",
  "PROFILE_IMAGE",
  "APPLICANT_RESUME",
  "ORGANIZATION_DOCUMENT",
  "OTHER",
]);

export const documentVisibilitySchema = z.enum(["PRIVATE", "PUBLIC"]);

export const documentIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const createDocumentSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    category: documentCategorySchema.optional(),
    visibility: documentVisibilitySchema.optional().default("PRIVATE"),
    employeeId: z.string().min(1).max(100).optional(),
    applicantId: z.string().min(1).max(100).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.employeeId && value.applicantId) {
      ctx.addIssue({
        code: "custom",
        path: ["applicantId"],
        message: "Attach a document to either an employee or an applicant, not both",
      });
    }
  });
export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;

export const updateDocumentSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    category: documentCategorySchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;

export const listDocumentsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  category: documentCategorySchema.optional(),
  visibility: documentVisibilitySchema.optional(),
  employeeId: z.string().min(1).max(100).optional(),
  applicantId: z.string().min(1).max(100).optional(),
  uploadedByUserId: z.string().min(1).max(100).optional(),
  search: z.string().trim().max(150).optional(),
  sortBy: z.enum(["createdAt", "name", "sizeBytes"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;
