import { z } from "zod";
import { dateOnlySchema, limitSchema, pageSchema, sortOrderSchema } from "../../lib/validation.js";

const MAX_CENTS = 2_000_000_000;

const salaryComponentTypeSchema = z.enum(["EARNING", "DEDUCTION"]);
const salaryCalculationTypeSchema = z.enum(["FIXED", "PERCENTAGE"]);

const booleanQuerySchema = z
  .enum(["true", "false"])
  .optional()
  .transform((value) => (value === undefined ? undefined : value === "true"));

export const listSalaryComponentsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
  type: salaryComponentTypeSchema.optional(),
  isActive: booleanQuerySchema,
  sortBy: z.enum(["name", "createdAt", "updatedAt"]).optional().default("name"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("asc"),
});
export type ListSalaryComponentsQuery = z.infer<typeof listSalaryComponentsQuerySchema>;

export const createSalaryComponentSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    type: salaryComponentTypeSchema,
    calculationType: salaryCalculationTypeSchema.optional().default("FIXED"),
    fixedAmountCents: z.number().int().min(0).max(MAX_CENTS).optional().default(0),
    percentage: z.number().min(0.01).max(100).nullable().optional(),
    isActive: z.boolean().optional().default(true),
  })
  .superRefine((value, ctx) => {
    if (value.calculationType === "FIXED") {
      if (value.fixedAmountCents <= 0) {
        ctx.addIssue({
          code: "custom",
          path: ["fixedAmountCents"],
          message: "Fixed amount must be greater than zero",
        });
      }
      if (value.percentage !== undefined && value.percentage !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["percentage"],
          message: "Percentage is only allowed for percentage-based components",
        });
      }
    }
    if (value.calculationType === "PERCENTAGE") {
      if (value.percentage === undefined || value.percentage === null) {
        ctx.addIssue({
          code: "custom",
          path: ["percentage"],
          message: "Percentage is required for percentage-based components",
        });
      }
    }
  });
export type CreateSalaryComponentInput = z.infer<typeof createSalaryComponentSchema>;

export const updateSalaryComponentSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    type: salaryComponentTypeSchema.optional(),
    calculationType: salaryCalculationTypeSchema.optional(),
    fixedAmountCents: z.number().int().min(0).max(MAX_CENTS).optional(),
    percentage: z.number().min(0.01).max(100).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });
export type UpdateSalaryComponentInput = z.infer<typeof updateSalaryComponentSchema>;

export const salaryComponentIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const listEmployeeSalariesQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
  departmentId: z.string().min(1).max(100).optional(),
  isActive: booleanQuerySchema,
  sortBy: z.enum(["createdAt", "baseSalaryCents", "effectiveFrom"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListEmployeeSalariesQuery = z.infer<typeof listEmployeeSalariesQuerySchema>;

export const upsertEmployeeSalarySchema = z.object({
  baseSalaryCents: z.number().int().min(1).max(MAX_CENTS),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code")
    .optional()
    .default("USD"),
  effectiveFrom: dateOnlySchema,
  isActive: z.boolean().optional().default(true),
});
export type UpsertEmployeeSalaryInput = z.infer<typeof upsertEmployeeSalarySchema>;

export const employeeSalaryParamsSchema = z.object({
  employeeId: z.string().min(1).max(100),
});

const monthSchema = z.coerce.number().int().min(1).max(12);
const yearSchema = z.coerce.number().int().min(2000).max(2100);

export const listPayrollRunsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  year: yearSchema.optional(),
  month: monthSchema.optional(),
  status: z.enum(["DRAFT", "PROCESSED", "PAID", "CANCELLED"]).optional(),
  sortBy: z.enum(["year", "month", "createdAt", "totalNetCents"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListPayrollRunsQuery = z.infer<typeof listPayrollRunsQuerySchema>;

export const createPayrollRunSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
});
export type CreatePayrollRunInput = z.infer<typeof createPayrollRunSchema>;

export const payrollRunIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});

export const payrollSummaryQuerySchema = z.object({
  year: yearSchema.optional(),
});
export type PayrollSummaryQuery = z.infer<typeof payrollSummaryQuerySchema>;

export const listPayslipsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  employeeId: z.string().min(1).max(100).optional(),
  payrollRunId: z.string().min(1).max(100).optional(),
  year: yearSchema.optional(),
  month: monthSchema.optional(),
  status: z.enum(["DRAFT", "ISSUED", "PAID"]).optional(),
  sortBy: z.enum(["createdAt", "netSalaryCents", "grossSalaryCents"]).optional().default("createdAt"),
  sortOrder: sortOrderSchema,
});
export type ListPayslipsQuery = z.infer<typeof listPayslipsQuerySchema>;

export const myPayslipsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  year: yearSchema.optional(),
  month: monthSchema.optional(),
});
export type MyPayslipsQuery = z.infer<typeof myPayslipsQuerySchema>;

export const payslipIdParamsSchema = z.object({
  id: z.string().min(1).max(100),
});
