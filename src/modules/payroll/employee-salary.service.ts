import type { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { badRequest, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { EmployeeSalaryView } from "./payroll.interface.js";
import { employeeSalaryInclude, toEmployeeSalaryView } from "./payroll.interface.js";
import type {
  ListEmployeeSalariesQuery,
  UpsertEmployeeSalaryInput,
} from "./payroll.validation.js";

export interface EmployeeSalaryListResult {
  items: EmployeeSalaryView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export async function listEmployeeSalaries(
  auth: AuthContext | undefined,
  query: ListEmployeeSalariesQuery,
): Promise<EmployeeSalaryListResult> {
  const organizationId = requireOrganizationId(auth);
  const employeeWhere: Prisma.EmployeeWhereInput = { deletedAt: null };
  if (query.departmentId) employeeWhere.departmentId = query.departmentId;
  if (query.search) {
    employeeWhere.OR = [
      { firstName: { contains: query.search, mode: "insensitive" } },
      { lastName: { contains: query.search, mode: "insensitive" } },
      { employeeCode: { contains: query.search, mode: "insensitive" } },
      { email: { contains: query.search, mode: "insensitive" } },
    ];
  }
  const where: Prisma.EmployeeSalaryWhereInput = {
    organizationId,
    employee: employeeWhere,
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
  };
  const orderBy: Prisma.EmployeeSalaryOrderByWithRelationInput = { [query.sortBy]: query.sortOrder };
  const [salaries, total] = await Promise.all([
    prisma.employeeSalary.findMany({
      where,
      include: employeeSalaryInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.employeeSalary.count({ where }),
  ]);
  return { items: salaries.map(toEmployeeSalaryView), total };
}

export async function getMySalary(auth: AuthContext | undefined): Promise<EmployeeSalaryView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view salary details");
  }
  const salary = await prisma.employeeSalary.findFirst({
    where: {
      organizationId,
      employeeId: actor.employeeId,
      employee: { deletedAt: null },
    },
    include: employeeSalaryInclude,
  });
  if (!salary) throw notFound("SALARY_NOT_FOUND", "Salary information not found");
  return toEmployeeSalaryView(salary);
}

export async function getEmployeeSalary(
  auth: AuthContext | undefined,
  employeeId: string,
): Promise<EmployeeSalaryView> {
  const organizationId = requireOrganizationId(auth);
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
  const salary = await prisma.employeeSalary.findFirst({
    where: { organizationId, employeeId },
    include: employeeSalaryInclude,
  });
  if (!salary) throw notFound("SALARY_NOT_FOUND", "Salary information not found");
  return toEmployeeSalaryView(salary);
}

export async function upsertEmployeeSalary(
  auth: AuthContext | undefined,
  employeeId: string,
  input: UpsertEmployeeSalaryInput,
  meta: RequestMeta,
): Promise<EmployeeSalaryView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const salary = await runTransaction(async (tx) => {
    const employee = await tx.employee.findFirst({
      where: { id: employeeId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");

    const existing = await tx.employeeSalary.findFirst({
      where: { organizationId, employeeId },
      select: { id: true },
    });
    const saved = existing
      ? await tx.employeeSalary.update({
          where: { id: existing.id },
          data: {
            baseSalaryCents: input.baseSalaryCents,
            currency: input.currency,
            effectiveFrom: input.effectiveFrom,
            isActive: input.isActive,
          },
          include: employeeSalaryInclude,
        })
      : await tx.employeeSalary.create({
          data: {
            organizationId,
            employeeId,
            baseSalaryCents: input.baseSalaryCents,
            currency: input.currency,
            effectiveFrom: input.effectiveFrom,
            isActive: input.isActive,
          },
          include: employeeSalaryInclude,
        });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: existing ? "EMPLOYEE_SALARY_UPDATED" : "EMPLOYEE_SALARY_CREATED",
      entityType: "EmployeeSalary",
      entityId: saved.id,
      metadata: {
        employeeId,
        baseSalaryCents: input.baseSalaryCents,
        currency: input.currency,
        isActive: input.isActive,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return saved;
  });
  return toEmployeeSalaryView(salary);
}
