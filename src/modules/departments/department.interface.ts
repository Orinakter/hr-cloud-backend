import type { Department, Prisma } from "../../generated/prisma/client.js";

export const departmentInclude = {
  manager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
  _count: { select: { employees: { where: { deletedAt: null } } } },
} satisfies Prisma.DepartmentInclude;

type DepartmentWithRelations = Department & {
  manager: { id: string; firstName: string; lastName: string; employeeCode: string } | null;
  _count: { employees: number };
};

export interface DepartmentView {
  id: string;
  name: string;
  description: string | null;
  managerId: string | null;
  manager: { id: string; firstName: string; lastName: string; employeeCode: string } | null;
  employeeCount: number;
  createdAt: string;
  updatedAt: string;
}

export function toDepartmentView(department: DepartmentWithRelations): DepartmentView {
  return {
    id: department.id,
    name: department.name,
    description: department.description,
    managerId: department.managerId,
    manager: department.manager,
    employeeCount: department._count.employees,
    createdAt: department.createdAt.toISOString(),
    updatedAt: department.updatedAt.toISOString(),
  };
}
