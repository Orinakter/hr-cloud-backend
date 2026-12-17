import type { Prisma } from "../../generated/prisma/client.js";
import { PERMISSIONS } from "../../config/permissions.js";
import { badRequest, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import type { AuthContext } from "../auth/auth.interface.js";
import type { PayslipView } from "./payroll.interface.js";
import { payslipInclude, toPayslipView } from "./payroll.interface.js";
import type { ListPayslipsQuery, MyPayslipsQuery } from "./payroll.validation.js";

export interface PayslipListResult {
  items: PayslipView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export async function listPayslips(
  auth: AuthContext | undefined,
  query: ListPayslipsQuery,
): Promise<PayslipListResult> {
  const organizationId = requireOrganizationId(auth);
  const runFilter: Prisma.PayrollRunWhereInput = {};
  if (query.year) runFilter.year = query.year;
  if (query.month) runFilter.month = query.month;
  const where: Prisma.PayslipWhereInput = {
    organizationId,
    ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    ...(query.payrollRunId ? { payrollRunId: query.payrollRunId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(Object.keys(runFilter).length > 0 ? { payrollRun: runFilter } : {}),
  };
  const orderBy: Prisma.PayslipOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { createdAt: "desc" },
  ];
  const [payslips, total] = await Promise.all([
    prisma.payslip.findMany({
      where,
      include: payslipInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.payslip.count({ where }),
  ]);
  return { items: payslips.map(toPayslipView), total };
}

export async function listMyPayslips(
  auth: AuthContext | undefined,
  query: MyPayslipsQuery,
): Promise<PayslipListResult> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view payslips");
  }
  const runFilter: Prisma.PayrollRunWhereInput = { status: { not: "CANCELLED" } };
  if (query.year) runFilter.year = query.year;
  if (query.month) runFilter.month = query.month;
  const where: Prisma.PayslipWhereInput = {
    organizationId,
    employeeId: actor.employeeId,
    status: { in: ["ISSUED", "PAID"] },
    payrollRun: runFilter,
  };
  const [payslips, total] = await Promise.all([
    prisma.payslip.findMany({
      where,
      include: payslipInclude,
      orderBy: [
        { payrollRun: { year: "desc" } },
        { payrollRun: { month: "desc" } },
        { createdAt: "desc" },
      ],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.payslip.count({ where }),
  ]);
  return { items: payslips.map(toPayslipView), total };
}

export async function getPayslip(
  auth: AuthContext | undefined,
  payslipId: string,
): Promise<PayslipView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const payslip = await prisma.payslip.findFirst({
    where: { id: payslipId, organizationId },
    include: payslipInclude,
  });
  if (!payslip) throw notFound("PAYSLIP_NOT_FOUND", "Payslip not found");

  const canReadAll = actor.permissions.includes(PERMISSIONS.PAYROLL_READ);
  if (!canReadAll) {
    if (!actor.employeeId || actor.employeeId !== payslip.employeeId) {
      throw notFound("PAYSLIP_NOT_FOUND", "Payslip not found");
    }
    if (payslip.status !== "ISSUED" && payslip.status !== "PAID") {
      throw notFound("PAYSLIP_NOT_FOUND", "Payslip not found");
    }
  }
  return toPayslipView(payslip);
}
