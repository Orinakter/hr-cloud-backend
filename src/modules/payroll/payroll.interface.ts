import type {
  PayrollRun,
  Prisma,
  SalaryComponent,
} from "../../generated/prisma/client.js";
import { formatDateOnly } from "../../lib/date.js";

export interface SalaryComponentView {
  id: string;
  name: string;
  type: string;
  calculationType: string;
  fixedAmountCents: number;
  percentage: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toSalaryComponentView(component: SalaryComponent): SalaryComponentView {
  return {
    id: component.id,
    name: component.name,
    type: component.type,
    calculationType: component.calculationType,
    fixedAmountCents: component.fixedAmountCents,
    percentage: component.percentage !== null ? Number(component.percentage) : null,
    isActive: component.isActive,
    createdAt: component.createdAt.toISOString(),
    updatedAt: component.updatedAt.toISOString(),
  };
}

export const employeeSalaryInclude = {
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      departmentId: true,
      employmentStatus: true,
      department: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.EmployeeSalaryInclude;

export type EmployeeSalaryWithRelations = Prisma.EmployeeSalaryGetPayload<{
  include: typeof employeeSalaryInclude;
}>;

export interface EmployeeSalaryView {
  id: string;
  employeeId: string;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    fullName: string;
    departmentId: string | null;
    employmentStatus: string;
    department: { id: string; name: string } | null;
  };
  baseSalaryCents: number;
  currency: string;
  effectiveFrom: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toEmployeeSalaryView(salary: EmployeeSalaryWithRelations): EmployeeSalaryView {
  return {
    id: salary.id,
    employeeId: salary.employeeId,
    employee: {
      ...salary.employee,
      fullName: `${salary.employee.firstName} ${salary.employee.lastName}`.trim(),
    },
    baseSalaryCents: salary.baseSalaryCents,
    currency: salary.currency,
    effectiveFrom: formatDateOnly(salary.effectiveFrom) ?? "",
    isActive: salary.isActive,
    createdAt: salary.createdAt.toISOString(),
    updatedAt: salary.updatedAt.toISOString(),
  };
}

export const payslipInclude = {
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      departmentId: true,
      department: { select: { id: true, name: true } },
    },
  },
  payrollRun: {
    select: {
      id: true,
      year: true,
      month: true,
      status: true,
    },
  },
} satisfies Prisma.PayslipInclude;

export type PayslipWithRelations = Prisma.PayslipGetPayload<{
  include: typeof payslipInclude;
}>;

export interface PayslipView {
  id: string;
  payrollRunId: string;
  payrollRun: { id: string; year: number; month: number; status: string };
  employeeId: string;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    fullName: string;
    departmentId: string | null;
    department: { id: string; name: string } | null;
  };
  basicSalaryCents: number;
  grossSalaryCents: number;
  deductionsCents: number;
  netSalaryCents: number;
  currency: string;
  breakdown: Prisma.JsonValue;
  status: string;
  issuedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toPayslipView(payslip: PayslipWithRelations): PayslipView {
  return {
    id: payslip.id,
    payrollRunId: payslip.payrollRunId,
    payrollRun: payslip.payrollRun,
    employeeId: payslip.employeeId,
    employee: {
      ...payslip.employee,
      fullName: `${payslip.employee.firstName} ${payslip.employee.lastName}`.trim(),
    },
    basicSalaryCents: payslip.basicSalaryCents,
    grossSalaryCents: payslip.grossSalaryCents,
    deductionsCents: payslip.deductionsCents,
    netSalaryCents: payslip.netSalaryCents,
    currency: payslip.currency,
    breakdown: payslip.breakdown,
    status: payslip.status,
    issuedAt: payslip.issuedAt?.toISOString() ?? null,
    paidAt: payslip.paidAt?.toISOString() ?? null,
    createdAt: payslip.createdAt.toISOString(),
    updatedAt: payslip.updatedAt.toISOString(),
  };
}

export const payrollRunListInclude = {
  processedBy: { select: { id: true, name: true, email: true } },
  _count: { select: { payslips: true } },
} satisfies Prisma.PayrollRunInclude;

export type PayrollRunWithRelations = Prisma.PayrollRunGetPayload<{
  include: typeof payrollRunListInclude;
}>;

export const payrollRunDetailInclude = {
  processedBy: { select: { id: true, name: true, email: true } },
  _count: { select: { payslips: true } },
  payslips: {
    include: payslipInclude,
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.PayrollRunInclude;

export type PayrollRunDetailWithRelations = Prisma.PayrollRunGetPayload<{
  include: typeof payrollRunDetailInclude;
}>;

export interface PayrollRunView {
  id: string;
  month: number;
  year: number;
  status: string;
  currency: string;
  totalGrossCents: number;
  totalDeductionsCents: number;
  totalNetCents: number;
  employeeCount: number;
  payslipCount: number;
  processedByUserId: string | null;
  processedBy: { id: string; name: string; email: string } | null;
  processedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function serializeRunDates(run: PayrollRun, processedBy: PayrollRunView["processedBy"], payslipCount: number): PayrollRunView {
  return {
    id: run.id,
    month: run.month,
    year: run.year,
    status: run.status,
    currency: run.currency,
    totalGrossCents: run.totalGrossCents,
    totalDeductionsCents: run.totalDeductionsCents,
    totalNetCents: run.totalNetCents,
    employeeCount: run.employeeCount,
    payslipCount,
    processedByUserId: run.processedByUserId,
    processedBy,
    processedAt: run.processedAt?.toISOString() ?? null,
    paidAt: run.paidAt?.toISOString() ?? null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
  };
}

export function toPayrollRunView(run: PayrollRunWithRelations): PayrollRunView {
  return serializeRunDates(run, run.processedBy, run._count.payslips);
}

export interface PayrollRunDetailView extends PayrollRunView {
  payslips: PayslipView[];
}

export function toPayrollRunDetailView(run: PayrollRunDetailWithRelations): PayrollRunDetailView {
  return {
    ...serializeRunDates(run, run.processedBy, run._count.payslips),
    payslips: run.payslips.map(toPayslipView),
  };
}
