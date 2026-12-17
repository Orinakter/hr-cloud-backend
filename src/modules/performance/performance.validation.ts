import { z } from "zod";
import {
  dateOnlySchema,
  limitSchema,
  optionalNullableTextSchema,
  pageSchema,
  sortOrderSchema,
} from "../../lib/validation.js";

export const reviewStatusSchema = z.enum(["DRAFT", "SUBMITTED", "COMPLETED"]);
export const goalStatusSchema = z.enum(["NOT_STARTED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]);
export const feedbackTypeSchema = z.enum(["PRAISE", "CONSTRUCTIVE", "GENERAL"]);

const nullableDateOnlySchema = z.union([dateOnlySchema, z.null()]);
const ratingSchema = z.number().int().min(1).max(5);

export const listReviewsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  employeeId: z.string().min(1).max(100).optional(),
  departmentId: z.string().min(1).max(100).optional(),
  cycleName: z.string().trim().max(150).optional(),
  status: reviewStatusSchema.optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  sortBy: z
    .enum(["createdAt", "cycleName", "periodEnd", "overallRating", "status"])
    .optional()
    .default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>;

export const createReviewSchema = z
  .object({
    employeeId: z.string().min(1).max(100),
    cycleName: z.string().trim().min(2).max(150),
    periodStart: dateOnlySchema,
    periodEnd: dateOnlySchema,
    overallRating: ratingSchema.nullable().optional(),
    strengths: optionalNullableTextSchema(5000),
    areasForImprovement: optionalNullableTextSchema(5000),
    comments: optionalNullableTextSchema(5000),
  })
  .superRefine((value, ctx) => {
    if (value.periodEnd.getTime() < value.periodStart.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["periodEnd"],
        message: "Period end cannot be before period start",
      });
    }
  });
export type CreateReviewInput = z.infer<typeof createReviewSchema>;

export const updateReviewSchema = z
  .object({
    cycleName: z.string().trim().min(2).max(150).optional(),
    periodStart: dateOnlySchema.optional(),
    periodEnd: dateOnlySchema.optional(),
    overallRating: ratingSchema.nullable().optional(),
    strengths: optionalNullableTextSchema(5000),
    areasForImprovement: optionalNullableTextSchema(5000),
    comments: optionalNullableTextSchema(5000),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;

export const reviewIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const myReviewsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  status: reviewStatusSchema.optional(),
  cycleName: z.string().trim().max(150).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});
export type MyReviewsQuery = z.infer<typeof myReviewsQuerySchema>;

export const listGoalsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  employeeId: z.string().min(1).max(100).optional(),
  departmentId: z.string().min(1).max(100).optional(),
  status: goalStatusSchema.optional(),
  search: z.string().trim().max(150).optional(),
  sortBy: z.enum(["createdAt", "dueDate", "title", "progress", "status"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListGoalsQuery = z.infer<typeof listGoalsQuerySchema>;

export const createGoalSchema = z.object({
  employeeId: z.string().min(1).max(100),
  title: z.string().trim().min(2).max(200),
  description: optionalNullableTextSchema(3000),
  dueDate: nullableDateOnlySchema.optional(),
  status: goalStatusSchema.optional(),
  progress: z.number().int().min(0).max(100).optional(),
});
export type CreateGoalInput = z.infer<typeof createGoalSchema>;

export const updateGoalSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: optionalNullableTextSchema(3000),
    dueDate: nullableDateOnlySchema.optional(),
    status: goalStatusSchema.optional(),
    progress: z.number().int().min(0).max(100).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;

export const updateGoalProgressSchema = z.object({
  progress: z.number().int().min(0).max(100),
});
export type UpdateGoalProgressInput = z.infer<typeof updateGoalProgressSchema>;

export const goalIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const myGoalsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  status: goalStatusSchema.optional(),
  search: z.string().trim().max(150).optional(),
});
export type MyGoalsQuery = z.infer<typeof myGoalsQuerySchema>;

export const listFeedbackQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  employeeId: z.string().min(1).max(100).optional(),
  departmentId: z.string().min(1).max(100).optional(),
  reviewId: z.string().min(1).max(100).optional(),
  type: feedbackTypeSchema.optional(),
  sortBy: z.enum(["createdAt", "type"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListFeedbackQuery = z.infer<typeof listFeedbackQuerySchema>;

export const createFeedbackSchema = z.object({
  employeeId: z.string().min(1).max(100),
  reviewId: z.string().min(1).max(100).nullable().optional(),
  type: feedbackTypeSchema.optional().default("GENERAL"),
  content: z.string().trim().min(1).max(3000),
});
export type CreateFeedbackInput = z.infer<typeof createFeedbackSchema>;

export const updateFeedbackSchema = z
  .object({
    type: feedbackTypeSchema.optional(),
    content: z.string().trim().min(1).max(3000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateFeedbackInput = z.infer<typeof updateFeedbackSchema>;

export const feedbackIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const myFeedbackQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  type: feedbackTypeSchema.optional(),
});
export type MyFeedbackQuery = z.infer<typeof myFeedbackQuerySchema>;
