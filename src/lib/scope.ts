import type { Prisma } from "../generated/prisma/client.js";
import type { AuthContext } from "../modules/auth/auth.interface.js";
import { unauthorized } from "./errors.js";

export type EmployeeScope =
  | { kind: "ORG" }
  | { kind: "DEPARTMENT"; employeeId: string; departmentId: string | null }
  | { kind: "SELF"; employeeId: string | null };

export function getEmployeeScope(auth: AuthContext | undefined): EmployeeScope {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  if (auth.role === "COMPANY_ADMIN" || auth.role === "HR_MANAGER") return { kind: "ORG" };
  if (auth.role === "DEPARTMENT_MANAGER") {
    if (!auth.employeeId) return { kind: "SELF", employeeId: null };
    return { kind: "DEPARTMENT", employeeId: auth.employeeId, departmentId: auth.departmentId };
  }
  return { kind: "SELF", employeeId: auth.employeeId };
}

export function buildEmployeeScopeWhere(auth: AuthContext | undefined): Prisma.EmployeeWhereInput | null {
  const scope = getEmployeeScope(auth);
  if (scope.kind === "ORG") return null;
  if (scope.kind === "DEPARTMENT") {
    const or: Prisma.EmployeeWhereInput[] = [{ id: scope.employeeId }, { managerId: scope.employeeId }];
    if (scope.departmentId) or.push({ departmentId: scope.departmentId });
    return { OR: or };
  }
  if (!scope.employeeId) return { id: { in: [] } };
  return { id: scope.employeeId };
}
