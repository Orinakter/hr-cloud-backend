import type {
  PayrollRunStatus,
  Prisma,
  SalaryComponent,
} from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { badRequest, conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { PayrollRunDetailView, PayrollRunView } from "./payroll.interface.js";
import {
  payrollRunDetailInclude,
  payrollRunListInclude,
  toPayrollRunDetailView,
  toPayrollRunView,
} from "./payroll.interface.js";
import type {
  CreatePayrollRunInput,
  ListPayrollRunsQuery,
  PayrollSummaryQuery,
} from "./payroll.validation.js";

export interface PayrollRunListResult {
  items: PayrollRunView[];
  total: number;
}

export interface PayrollSummaryResult {
  year: number | null;
  totals: {
    grossCents: number;
    deductionsCents: number;
    netCents: number;
    employeeCount: number;
    runs: number;
  };
  byStatus: Record<PayrollRunStatus, number>;
}

interface PayslipComponentItem {
  componentId: string;
  name: string;
  type: string;
  calculationType: string;
  amountCents: number;
}

interface PayslipBreakdown {
  basicSalaryCents: number;
  earnings: PayslipComponentItem[];
  deductions: PayslipComponentItem[];
  grossSalaryCents: number;
  deductionsCents: number;
  netSalaryCents: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

function getPeriodRange(year: number, month: number): { start: Date; end: Date } {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return { start, end };
}

function componentAmount(baseSalaryCents: number, component: SalaryComponent): number {
  if (component.calculationType === "PERCENTAGE") {
    return Math.round((baseSalaryCents * Number(component.percentage ?? 0)) / 100);
  }
  return component.fixedAmountCents;
}

export function buildPayslipBreakdown(
  baseSalaryCents: number,
  components: SalaryComponent[],
): PayslipBreakdown {
  const earnings: PayslipComponentItem[] = [];
  const deductions: PayslipComponentItem[] = [];
  for (const component of components) {
    if (!component.isActive) continue;
    const item: PayslipComponentItem = {
      componentId: component.id,
      name: component.name,
      type: component.type,
      calculationType: component.calculationType,
      amountCents: componentAmount(baseSalaryCents, component),
    };
    if (component.type === "EARNING") earnings.push(item);
    else deductions.push(item);
  }
  const grossSalaryCents =
    baseSalaryCents + earnings.reduce((sum, item) => sum + item.amountCents, 0);
  const deductionsCents = deductions.reduce((sum, item) => sum + item.amountCents, 0);
  return {
    basicSalaryCents: baseSalaryCents,
    earnings,
    deductions,
    grossSalaryCents,
    deductionsCents,
    netSalaryCents: grossSalaryCents - deductionsCents,
  };
}

export async function listPayrollRuns(
  auth: AuthContext | undefined,
  query: ListPayrollRunsQuery,
): Promise<PayrollRunListResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.PayrollRunWhereInput = {
    organizationId,
    ...(query.year ? { year: query.year } : {}),
    ...(query.month ? { month: query.month } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const orderBy: Prisma.PayrollRunOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { createdAt: "desc" },
  ];
  const [runs, total] = await Promise.all([
    prisma.payrollRun.findMany({
      where,
      include: payrollRunListInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.payrollRun.count({ where }),
  ]);
  return { items: runs.map(toPayrollRunView), total };
}

export async function getPayrollRun(
  auth: AuthContext | undefined,
  runId: string,
): Promise<PayrollRunDetailView> {
  const organizationId = requireOrganizationId(auth);
  const run = await prisma.payrollRun.findFirst({
    where: { id: runId, organizationId },
    include: payrollRunDetailInclude,
  });
  if (!run) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
  return toPayrollRunDetailView(run);
}

export async function createPayrollRun(
  auth: AuthContext | undefined,
  input: CreatePayrollRunInput,
  meta: RequestMeta,
): Promise<PayrollRunDetailView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const period = getPeriodRange(input.year, input.month);

  const created = await runTransaction(async (tx) => {
    const duplicate = await tx.payrollRun.findUnique({
      where: {
        organizationId_year_month: {
          organizationId,
          year: input.year,
          month: input.month,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw conflict("PAYROLL_PERIOD_EXISTS", "A payroll run already exists for this month and year", {
        year: input.year,
        month: input.month,
      });
    }

    const [settings, components, employees] = await Promise.all([
      tx.organizationSetting.findUnique({
        where: { organizationId },
        select: { currency: true },
      }),
      tx.salaryComponent.findMany({
        where: { organizationId, isActive: true },
        orderBy: [{ type: "asc" }, { name: "asc" }],
      }),
      tx.employee.findMany({
        where: {
          organizationId,
          deletedAt: null,
          employmentStatus: { notIn: ["TERMINATED", "INACTIVE"] },
          employeeSalary: {
            is: {
              isActive: true,
              effectiveFrom: { lte: period.end },
            },
          },
        },
        include: { employeeSalary: true },
        orderBy: { employeeCode: "asc" },
      }),
    ]);

    const eligible = employees.filter(
      (employee): employee is typeof employee & { employeeSalary: NonNullable<typeof employee.employeeSalary> } =>
        employee.employeeSalary !== null,
    );
    if (eligible.length === 0) {
      throw badRequest(
        "PAYROLL_NO_ELIGIBLE_EMPLOYEES",
        "No active employees with an effective salary were found for this period",
        { year: input.year, month: input.month },
      );
    }

    const payslips = eligible.map((employee) => {
      const salary = employee.employeeSalary;
      const breakdown = buildPayslipBreakdown(salary.baseSalaryCents, components);
      return {
        organizationId,
        employeeId: employee.id,
        basicSalaryCents: salary.baseSalaryCents,
        grossSalaryCents: breakdown.grossSalaryCents,
        deductionsCents: breakdown.deductionsCents,
        netSalaryCents: breakdown.netSalaryCents,
        currency: salary.currency,
        breakdown: breakdown as unknown as Prisma.InputJsonValue,
        status: "DRAFT" as const,
      };
    });

    const totalGrossCents = payslips.reduce((sum, slip) => sum + slip.grossSalaryCents, 0);
    const totalDeductionsCents = payslips.reduce((sum, slip) => sum + slip.deductionsCents, 0);
    const totalNetCents = payslips.reduce((sum, slip) => sum + slip.netSalaryCents, 0);
    const currency = settings?.currency ?? "USD";

    const run = await tx.payrollRun.create({
      data: {
        organizationId,
        year: input.year,
        month: input.month,
        status: "DRAFT",
        currency,
        totalGrossCents,
        totalDeductionsCents,
        totalNetCents,
        employeeCount: payslips.length,
        payslips: { create: payslips },
      },
      include: payrollRunDetailInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PAYROLL_RUN_CREATED",
      entityType: "PayrollRun",
      entityId: run.id,
      metadata: {
        year: input.year,
        month: input.month,
        employeeCount: payslips.length,
        totalNetCents,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return run;
  });
  return toPayrollRunDetailView(created);
}

export async function processPayrollRun(
  auth: AuthContext | undefined,
  runId: string,
  meta: RequestMeta,
): Promise<PayrollRunDetailView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const run = await tx.payrollRun.findFirst({
      where: { id: runId, organizationId },
      select: { id: true, status: true, year: true, month: true },
    });
    if (!run) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
    if (run.status !== "DRAFT") {
      throw conflict("PAYROLL_RUN_INVALID_STATE", "Only draft payroll runs can be processed", {
        status: run.status,
      });
    }
    const now = new Date();
    await tx.payslip.updateMany({
      where: { organizationId, payrollRunId: runId, status: "DRAFT" },
      data: { status: "ISSUED", issuedAt: now },
    });
    const saved = await tx.payrollRun.update({
      where: { id: runId },
      data: { status: "PROCESSED", processedByUserId: actor.userId, processedAt: now },
      include: payrollRunDetailInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PAYROLL_RUN_PROCESSED",
      entityType: "PayrollRun",
      entityId: runId,
      metadata: { year: run.year, month: run.month },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return saved;
  });
  return toPayrollRunDetailView(updated);
}

export async function payPayrollRun(
  auth: AuthContext | undefined,
  runId: string,
  meta: RequestMeta,
): Promise<PayrollRunDetailView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const run = await tx.payrollRun.findFirst({
      where: { id: runId, organizationId },
      select: { id: true, status: true, year: true, month: true },
    });
    if (!run) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
    if (run.status !== "PROCESSED") {
      throw conflict("PAYROLL_RUN_INVALID_STATE", "Only processed payroll runs can be marked as paid", {
        status: run.status,
      });
    }
    const now = new Date();
    await tx.payslip.updateMany({
      where: { organizationId, payrollRunId: runId, status: "ISSUED" },
      data: { status: "PAID", paidAt: now },
    });
    const saved = await tx.payrollRun.update({
      where: { id: runId },
      data: { status: "PAID", paidAt: now },
      include: payrollRunDetailInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PAYROLL_RUN_PAID",
      entityType: "PayrollRun",
      entityId: runId,
      metadata: { year: run.year, month: run.month },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return saved;
  });
  return toPayrollRunDetailView(updated);
}

export async function cancelPayrollRun(
  auth: AuthContext | undefined,
  runId: string,
  meta: RequestMeta,
): Promise<PayrollRunDetailView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const run = await tx.payrollRun.findFirst({
      where: { id: runId, organizationId },
      select: { id: true, status: true, year: true, month: true },
    });
    if (!run) throw notFound("PAYROLL_RUN_NOT_FOUND", "Payroll run not found");
    if (run.status === "PAID" || run.status === "CANCELLED") {
      throw conflict("PAYROLL_RUN_INVALID_STATE", "This payroll run cannot be cancelled", {
        status: run.status,
      });
    }
    await tx.payslip.updateMany({
      where: { organizationId, payrollRunId: runId },
      data: { status: "DRAFT", issuedAt: null, paidAt: null },
    });
    const saved = await tx.payrollRun.update({
      where: { id: runId },
      data: { status: "CANCELLED", paidAt: null },
      include: payrollRunDetailInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PAYROLL_RUN_CANCELLED",
      entityType: "PayrollRun",
      entityId: runId,
      metadata: { year: run.year, month: run.month, previousStatus: run.status },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return saved;
  });
  return toPayrollRunDetailView(updated);
}

export async function getPayrollSummary(
  auth: AuthContext | undefined,
  query: PayrollSummaryQuery,
): Promise<PayrollSummaryResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.PayrollRunWhereInput = {
    organizationId,
    ...(query.year ? { year: query.year } : {}),
  };
  const [totals, statusGroups] = await Promise.all([
    prisma.payrollRun.aggregate({
      where: { ...where, status: { not: "CANCELLED" } },
      _sum: {
        totalGrossCents: true,
        totalDeductionsCents: true,
        totalNetCents: true,
        employeeCount: true,
      },
      _count: true,
    }),
    prisma.payrollRun.groupBy({
      by: ["status"],
      where,
      _count: { _all: true },
    }),
  ]);
  const byStatus: Record<PayrollRunStatus, number> = {
    DRAFT: 0,
    PROCESSED: 0,
    PAID: 0,
    CANCELLED: 0,
  };
  for (const group of statusGroups) {
    byStatus[group.status] = group._count._all;
  }
  return {
    year: query.year ?? null,
    totals: {
      grossCents: totals._sum.totalGrossCents ?? 0,
      deductionsCents: totals._sum.totalDeductionsCents ?? 0,
      netCents: totals._sum.totalNetCents ?? 0,
      employeeCount: totals._sum.employeeCount ?? 0,
      runs: totals._count,
    },
    byStatus,
  };
}
