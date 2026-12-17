import type { Designation, Prisma } from "../../generated/prisma/client.js";

export const designationInclude = {
  _count: { select: { employees: { where: { deletedAt: null } } } },
} satisfies Prisma.DesignationInclude;

type DesignationWithRelations = Designation & {
  _count: { employees: number };
};

export interface DesignationView {
  id: string;
  title: string;
  description: string | null;
  level: string | null;
  employeeCount: number;
  createdAt: string;
  updatedAt: string;
}

export function toDesignationView(designation: DesignationWithRelations): DesignationView {
  return {
    id: designation.id,
    title: designation.title,
    description: designation.description,
    level: designation.level,
    employeeCount: designation._count.employees,
    createdAt: designation.createdAt.toISOString(),
    updatedAt: designation.updatedAt.toISOString(),
  };
}
