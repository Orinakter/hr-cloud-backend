import { z } from "zod";
import {
  dateOnlySchema,
  emailSchema,
  limitSchema,
  optionalNullableTextSchema,
  pageSchema,
  sortOrderSchema,
} from "../../lib/validation.js";

export const employmentStatusSchema = z.enum(["ACTIVE", "INACTIVE", "TERMINATED", "ON_LEAVE"]);
export const employmentTypeSchema = z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"]);
const genderSchema = z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]);
const historyEventTypeSchema = z.enum([
  "HIRED",
  "PROMOTED",
  "TRANSFERRED",
  "DESIGNATION_CHANGE",
  "DEPARTMENT_CHANGE",
  "MANAGER_CHANGE",
  "SALARY_CHANGE",
  "STATUS_CHANGE",
  "TERMINATED",
  "REHIRED",
  "OTHER",
]);

const optionalNullableDate = dateOnlySchema.nullable().optional();
const optionalNullableId = z.string().min(1).max(100).nullable().optional();
const jsonScalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

function validateDateOrder(
  value: { dateOfBirth?: Date | null; dateOfJoining?: Date; dateOfLeaving?: Date | null },
  ctx: z.RefinementCtx,
): void {
  if (
    value.dateOfLeaving &&
    value.dateOfJoining &&
    value.dateOfLeaving.getTime() < value.dateOfJoining.getTime()
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["dateOfLeaving"],
      message: "Date of leaving cannot be before date of joining",
    });
  }
  if (
    value.dateOfBirth &&
    value.dateOfJoining &&
    value.dateOfBirth.getTime() > value.dateOfJoining.getTime()
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["dateOfBirth"],
      message: "Date of birth cannot be after date of joining",
    });
  }
}

export const listEmployeesQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
  departmentId: z.string().min(1).max(100).optional(),
  designationId: z.string().min(1).max(100).optional(),
  managerId: z.string().min(1).max(100).optional(),
  employmentStatus: employmentStatusSchema.optional(),
  employmentType: employmentTypeSchema.optional(),
  sortBy: z
    .enum(["firstName", "lastName", "employeeCode", "dateOfJoining", "employmentStatus", "createdAt", "updatedAt"])
    .optional()
    .default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListEmployeesQuery = z.infer<typeof listEmployeesQuerySchema>;

export const createEmployeeSchema = z
  .object({
    employeeCode: z.string().trim().min(1).max(40),
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    email: emailSchema.nullable().optional(),
    phone: optionalNullableTextSchema(30),
    dateOfBirth: optionalNullableDate,
    gender: genderSchema.nullable().optional(),
    dateOfJoining: dateOnlySchema,
    dateOfLeaving: optionalNullableDate,
    employmentStatus: employmentStatusSchema.optional().default("ACTIVE"),
    employmentType: employmentTypeSchema.optional().default("FULL_TIME"),
    departmentId: optionalNullableId,
    designationId: optionalNullableId,
    managerId: optionalNullableId,
    shiftId: optionalNullableId,
    userId: optionalNullableId,
    address: optionalNullableTextSchema(255),
    city: optionalNullableTextSchema(100),
    state: optionalNullableTextSchema(100),
    country: optionalNullableTextSchema(100),
    postalCode: optionalNullableTextSchema(20),
    emergencyContactName: optionalNullableTextSchema(120),
    emergencyContactPhone: optionalNullableTextSchema(30),
  })
  .superRefine((value, ctx) => validateDateOrder(value, ctx));
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;

export const updateEmployeeSchema = z
  .object({
    employeeCode: z.string().trim().min(1).max(40).optional(),
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    email: emailSchema.nullable().optional(),
    phone: optionalNullableTextSchema(30),
    dateOfBirth: optionalNullableDate,
    gender: genderSchema.nullable().optional(),
    dateOfJoining: dateOnlySchema.optional(),
    dateOfLeaving: optionalNullableDate,
    employmentStatus: employmentStatusSchema.optional(),
    employmentType: employmentTypeSchema.optional(),
    departmentId: optionalNullableId,
    designationId: optionalNullableId,
    managerId: optionalNullableId,
    shiftId: optionalNullableId,
    userId: optionalNullableId,
    address: optionalNullableTextSchema(255),
    city: optionalNullableTextSchema(100),
    state: optionalNullableTextSchema(100),
    country: optionalNullableTextSchema(100),
    postalCode: optionalNullableTextSchema(20),
    emergencyContactName: optionalNullableTextSchema(120),
    emergencyContactPhone: optionalNullableTextSchema(30),
    effectiveDate: dateOnlySchema.optional(),
  })
  .refine(
    (value) => Object.keys(value).filter((key) => key !== "effectiveDate").length > 0,
    { message: "At least one field is required" },
  );
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;

export const employeeIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const listEmployeeHistoryQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  sortOrder: sortOrderSchema,
});
export type ListEmployeeHistoryQuery = z.infer<typeof listEmployeeHistoryQuerySchema>;

export const createEmployeeHistorySchema = z.object({
  eventType: historyEventTypeSchema,
  title: z.string().trim().min(2).max(120),
  description: optionalNullableTextSchema(1000),
  effectiveDate: dateOnlySchema,
  oldValue: z.record(z.string(), jsonScalar).optional(),
  newValue: z.record(z.string(), jsonScalar).optional(),
});
export type CreateEmployeeHistoryInput = z.infer<typeof createEmployeeHistorySchema>;
