import type {
  EmploymentStatus,
  EmploymentType,
  Prisma,
} from "../../generated/prisma/client.js";
import { formatDateOnly } from "../../lib/date.js";
import { unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { getOrganizationTimezone, todayInTimezone } from "../../lib/reporting.js";
import { buildEmployeeScopeWhere } from "../../lib/scope.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import type { AuthContext } from "../auth/auth.interface.js";
import type {
  HeadcountDepartmentRow,
  HeadcountDesignationRow,
  HeadcountReport,
} from "./reports.interface.js";
import type { HeadcountReportQuery } from "./reports.validation.js";

const UNASSIGNED_LABEL = "Unassigned";

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export async function getHeadcountReport(
  auth: AuthContext | undefined,
  query: HeadcountReportQuery,
): Promise<HeadcountReport> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const timezone = await getOrganizationTimezone(organizationId);
  const asOf = query.asOf ?? todayInTimezone(timezone);
  const conditions: Prisma.EmployeeWhereInput[] = [{ organizationId, deletedAt: null }];
  const scopeWhere = buildEmployeeScopeWhere(actor);
  if (scopeWhere) conditions.push(scopeWhere);
  if (query.departmentId) conditions.push({ departmentId: query.departmentId });
  if (query.designationId) conditions.push({ designationId: query.designationId });
  if (query.employmentStatus) conditions.push({ employmentStatus: query.employmentStatus });

  const [employees, departments, designations] = await Promise.all([
    prisma.employee.findMany({
      where: { AND: conditions },
      select: {
        departmentId: true,
        designationId: true,
        employmentType: true,
        employmentStatus: true,
        dateOfJoining: true,
        dateOfLeaving: true,
      },
    }),
    prisma.department.findMany({
      where: { organizationId },
      select: { id: true, name: true },
    }),
    prisma.designation.findMany({
      where: { organizationId },
      select: { id: true, title: true },
    }),
  ]);

  const activeEmployees = employees.filter((employee) => {
    if (employee.dateOfJoining.getTime() > asOf.getTime()) return false;
    if (!employee.dateOfLeaving) return true;
    return employee.dateOfLeaving.getTime() > asOf.getTime();
  });

  const byStatus: Record<EmploymentStatus, number> = {
    ACTIVE: 0,
    INACTIVE: 0,
    TERMINATED: 0,
    ON_LEAVE: 0,
  };
  const byEmploymentType: Record<EmploymentType, number> = {
    FULL_TIME: 0,
    PART_TIME: 0,
    CONTRACT: 0,
    INTERN: 0,
  };
  const departmentCounts = new Map<string, number>();
  const designationCounts = new Map<string, number>();
  for (const employee of activeEmployees) {
    byStatus[employee.employmentStatus] += 1;
    byEmploymentType[employee.employmentType] += 1;
    const departmentKey = employee.departmentId ?? "__unassigned__";
    departmentCounts.set(departmentKey, (departmentCounts.get(departmentKey) ?? 0) + 1);
    const designationKey = employee.designationId ?? "__unassigned__";
    designationCounts.set(designationKey, (designationCounts.get(designationKey) ?? 0) + 1);
  }

  const departmentNames = new Map(departments.map((department) => [department.id, department.name]));
  const designationTitles = new Map(
    designations.map((designation) => [designation.id, designation.title]),
  );
  const byDepartment: HeadcountDepartmentRow[] = [...departmentCounts.entries()]
    .map(([key, count]) => {
      const departmentId = key === "__unassigned__" ? null : key;
      return {
        departmentId,
        departmentName:
          departmentId === null
            ? UNASSIGNED_LABEL
            : departmentNames.get(departmentId) ?? UNASSIGNED_LABEL,
        count,
      };
    })
    .sort((left, right) => left.departmentName.localeCompare(right.departmentName));
  const byDesignation: HeadcountDesignationRow[] = [...designationCounts.entries()]
    .map(([key, count]) => {
      const designationId = key === "__unassigned__" ? null : key;
      return {
        designationId,
        designationTitle:
          designationId === null
            ? UNASSIGNED_LABEL
            : designationTitles.get(designationId) ?? UNASSIGNED_LABEL,
        count,
      };
    })
    .sort((left, right) => left.designationTitle.localeCompare(right.designationTitle));

  return {
    asOf: formatDateOnly(asOf) ?? "",
    totalEmployees: activeEmployees.length,
    byStatus,
    byEmploymentType,
    byDepartment,
    byDesignation,
  };
}
