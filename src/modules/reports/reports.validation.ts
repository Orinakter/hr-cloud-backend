import { z } from "zod";
import {
  dateOnlySchema,
  dateRangeFields,
  refineDateRange,
} from "../../lib/validation.js";

export const headcountReportQuerySchema = z.object({
  asOf: dateOnlySchema.optional(),
  departmentId: z.string().trim().min(1).max(100).optional(),
  designationId: z.string().trim().min(1).max(100).optional(),
  employmentStatus: z.enum(["ACTIVE", "INACTIVE", "TERMINATED", "ON_LEAVE"]).optional(),
});
export type HeadcountReportQuery = z.infer<typeof headcountReportQuerySchema>;

export const attendanceReportQuerySchema = z
  .object({
    ...dateRangeFields,
    departmentId: z.string().trim().min(1).max(100).optional(),
  })
  .superRefine(refineDateRange);
export type AttendanceReportQuery = z.infer<typeof attendanceReportQuerySchema>;

export const leaveReportQuerySchema = z
  .object({
    ...dateRangeFields,
    departmentId: z.string().trim().min(1).max(100).optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
  })
  .superRefine(refineDateRange);
export type LeaveReportQuery = z.infer<typeof leaveReportQuerySchema>;
