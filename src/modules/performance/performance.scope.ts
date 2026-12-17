import type { Prisma } from "../../generated/prisma/client.js";
import { forbidden, notFound, unauthorized } from "../../lib/errors.js";
import { buildEmployeeScopeWhere, getEmployeeScope } from "../../lib/scope.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import type { AuthContext } from "../auth/auth.interface.js";

export type EmployeeReader = Pick<Prisma.TransactionClient, "employee">;

export function requirePerformanceActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export function buildScopedEmployeeWhere(auth: AuthContext | undefined): Prisma.EmployeeWhereInput {
  const actor = requirePerformanceActor(auth);
  getEmployeeScope(actor);
  const base: Prisma.EmployeeWhereInput = { deletedAt: null };
  const scopeWhere = buildEmployeeScopeWhere(actor);
  if (!scopeWhere) return base;
  return { AND: [base, scopeWhere] };
}

export interface ScopedEmployee {
  id: string;
  departmentId: string | null;
  managerId: string | null;
  userId: string | null;
}

export async function resolveEmployeeInScope(
  client: EmployeeReader,
  auth: AuthContext | undefined,
  employeeId: string,
): Promise<ScopedEmployee> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const employee = await client.employee.findFirst({
    where: { id: employeeId, organizationId, deletedAt: null },
    select: { id: true, departmentId: true, managerId: true, userId: true },
  });
  if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");

  const scope = getEmployeeScope(actor);
  if (scope.kind === "ORG") return employee;
  if (scope.kind === "SELF") {
    if (!scope.employeeId || scope.employeeId !== employee.id) {
      throw forbidden("PERFORMANCE_SCOPE_FORBIDDEN", "You cannot manage records for this employee");
    }
    return employee;
  }
  const isSelf = employee.id === scope.employeeId;
  const isDirectReport = employee.managerId === scope.employeeId;
  const isSameDepartment =
    scope.departmentId !== null && employee.departmentId === scope.departmentId;
  if (!isSelf && !isDirectReport && !isSameDepartment) {
    throw forbidden("PERFORMANCE_SCOPE_FORBIDDEN", "You cannot manage records for this employee");
  }
  return employee;
}
