import { z } from "zod";
import {
  dateOnlySchema,
  emailSchema,
  isoTimestampSchema,
  limitSchema,
  optionalNullableTextSchema,
  pageSchema,
  sortOrderSchema,
} from "../../lib/validation.js";

const MAX_CENTS = 2_000_000_000;

export const employmentTypeSchema = z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"]);
export const jobOpeningStatusSchema = z.enum(["OPEN", "CLOSED", "ON_HOLD"]);
export const hiringStageSchema = z.enum([
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "HIRED",
  "REJECTED",
]);

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code");
const nullableDateOnlySchema = z.union([dateOnlySchema, z.null()]);

export const listJobOpeningsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(150).optional(),
  departmentId: z.string().min(1).max(100).optional(),
  designationId: z.string().min(1).max(100).optional(),
  status: jobOpeningStatusSchema.optional(),
  employmentType: employmentTypeSchema.optional(),
  sortBy: z.enum(["createdAt", "title", "closingDate", "status"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListJobOpeningsQuery = z.infer<typeof listJobOpeningsQuerySchema>;

export const createJobOpeningSchema = z
  .object({
    title: z.string().trim().min(2).max(150),
    departmentId: z.string().min(1).max(100).nullable().optional(),
    designationId: z.string().min(1).max(100).nullable().optional(),
    location: optionalNullableTextSchema(200),
    employmentType: employmentTypeSchema.optional().default("FULL_TIME"),
    description: z.string().trim().min(1).max(5000),
    requirements: optionalNullableTextSchema(5000),
    salaryMinCents: z.number().int().min(0).max(MAX_CENTS).nullable().optional(),
    salaryMaxCents: z.number().int().min(0).max(MAX_CENTS).nullable().optional(),
    currency: currencySchema.optional().default("USD"),
    vacancies: z.number().int().min(1).max(1000).optional().default(1),
    status: jobOpeningStatusSchema.optional().default("OPEN"),
    closingDate: nullableDateOnlySchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (
      value.salaryMinCents !== undefined &&
      value.salaryMinCents !== null &&
      value.salaryMaxCents !== undefined &&
      value.salaryMaxCents !== null &&
      value.salaryMaxCents < value.salaryMinCents
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["salaryMaxCents"],
        message: "Maximum salary cannot be lower than minimum salary",
      });
    }
  });
export type CreateJobOpeningInput = z.infer<typeof createJobOpeningSchema>;

export const updateJobOpeningSchema = z
  .object({
    title: z.string().trim().min(2).max(150).optional(),
    departmentId: z.string().min(1).max(100).nullable().optional(),
    designationId: z.string().min(1).max(100).nullable().optional(),
    location: optionalNullableTextSchema(200),
    employmentType: employmentTypeSchema.optional(),
    description: z.string().trim().min(1).max(5000).optional(),
    requirements: optionalNullableTextSchema(5000),
    salaryMinCents: z.number().int().min(0).max(MAX_CENTS).nullable().optional(),
    salaryMaxCents: z.number().int().min(0).max(MAX_CENTS).nullable().optional(),
    currency: currencySchema.optional(),
    vacancies: z.number().int().min(1).max(1000).optional(),
    status: jobOpeningStatusSchema.optional(),
    closingDate: nullableDateOnlySchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateJobOpeningInput = z.infer<typeof updateJobOpeningSchema>;

export const jobOpeningIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const listApplicantsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  jobOpeningId: z.string().min(1).max(100).optional(),
  stage: hiringStageSchema.optional(),
  source: z.string().trim().max(100).optional(),
  search: z.string().trim().max(150).optional(),
  sortBy: z.enum(["createdAt", "appliedAt", "rating", "stage"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListApplicantsQuery = z.infer<typeof listApplicantsQuerySchema>;

export const createApplicantSchema = z.object({
  jobOpeningId: z.string().min(1).max(100),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: emailSchema,
  phone: optionalNullableTextSchema(40),
  source: optionalNullableTextSchema(100),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  notes: optionalNullableTextSchema(2000),
  appliedAt: isoTimestampSchema.optional(),
});
export type CreateApplicantInput = z.infer<typeof createApplicantSchema>;

export const updateApplicantSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().min(1).max(100).optional(),
    email: emailSchema.optional(),
    phone: optionalNullableTextSchema(40),
    source: optionalNullableTextSchema(100),
    rating: z.number().int().min(1).max(5).nullable().optional(),
    notes: optionalNullableTextSchema(2000),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateApplicantInput = z.infer<typeof updateApplicantSchema>;

export const applicantIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const changeApplicantStageSchema = z.object({
  stage: hiringStageSchema,
  note: z.string().trim().max(1000).nullable().optional(),
});
export type ChangeApplicantStageInput = z.infer<typeof changeApplicantStageSchema>;
