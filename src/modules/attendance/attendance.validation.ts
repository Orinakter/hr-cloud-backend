import { z } from "zod";
import {
  dateOnlySchema,
  isoTimestampSchema,
  limitSchema,
  optionalNullableTextSchema,
  pageSchema,
} from "../../lib/validation.js";

export const attendanceStatusSchema = z.enum([
  "PRESENT",
  "ABSENT",
  "LATE",
  "HALF_DAY",
  "ON_LEAVE",
  "HOLIDAY",
]);

const optionalNullableId = z.string().min(1).max(100).nullable().optional();
const optionalNullableTimestamp = isoTimestampSchema.nullable().optional();

export const listAttendanceQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  date: dateOnlySchema.optional(),
  employeeId: z.string().min(1).max(100).optional(),
  departmentId: z.string().min(1).max(100).optional(),
  status: attendanceStatusSchema.optional(),
  sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
});
export type ListAttendanceQuery = z.infer<typeof listAttendanceQuerySchema>;

export const myAttendanceQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
});
export type MyAttendanceQuery = z.infer<typeof myAttendanceQuerySchema>;

export const attendanceSummaryQuerySchema = z.object({
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  employeeId: z.string().min(1).max(100).optional(),
  departmentId: z.string().min(1).max(100).optional(),
});
export type AttendanceSummaryQuery = z.infer<typeof attendanceSummaryQuerySchema>;

export const manualMarkAttendanceSchema = z.object({
  employeeId: z.string().min(1).max(100),
  date: dateOnlySchema,
  status: attendanceStatusSchema.optional().default("PRESENT"),
  checkInAt: isoTimestampSchema.nullable().optional(),
  checkOutAt: isoTimestampSchema.nullable().optional(),
  shiftId: optionalNullableId,
  notes: optionalNullableTextSchema(500),
});
export type ManualMarkAttendanceInput = z.infer<typeof manualMarkAttendanceSchema>;

export const updateAttendanceSchema = z
  .object({
    status: attendanceStatusSchema.optional(),
    checkInAt: optionalNullableTimestamp,
    checkOutAt: optionalNullableTimestamp,
    shiftId: optionalNullableId,
    notes: optionalNullableTextSchema(500),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateAttendanceInput = z.infer<typeof updateAttendanceSchema>;

export const attendanceIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});
