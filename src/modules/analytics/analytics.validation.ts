import { z } from "zod";
import { dateRangeFields, refineDateRange } from "../../lib/validation.js";

export const attendanceAnalyticsQuerySchema = z
  .object({
    ...dateRangeFields,
    departmentId: z.string().trim().min(1).max(100).optional(),
  })
  .superRefine(refineDateRange);
export type AttendanceAnalyticsQuery = z.infer<typeof attendanceAnalyticsQuerySchema>;

export const leaveAnalyticsQuerySchema = z
  .object({
    ...dateRangeFields,
    departmentId: z.string().trim().min(1).max(100).optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
  })
  .superRefine(refineDateRange);
export type LeaveAnalyticsQuery = z.infer<typeof leaveAnalyticsQuerySchema>;

export const headcountGrowthQuerySchema = z.object(dateRangeFields).superRefine(refineDateRange);
export type HeadcountGrowthQuery = z.infer<typeof headcountGrowthQuerySchema>;

export const payrollAnalyticsQuerySchema = z.object(dateRangeFields).superRefine(refineDateRange);
export type PayrollAnalyticsQuery = z.infer<typeof payrollAnalyticsQuerySchema>;

export const recruitmentAnalyticsQuerySchema = z
  .object(dateRangeFields)
  .superRefine(refineDateRange);
export type RecruitmentAnalyticsQuery = z.infer<typeof recruitmentAnalyticsQuerySchema>;

export const performanceAnalyticsQuerySchema = z
  .object(dateRangeFields)
  .superRefine(refineDateRange);
export type PerformanceAnalyticsQuery = z.infer<typeof performanceAnalyticsQuerySchema>;
