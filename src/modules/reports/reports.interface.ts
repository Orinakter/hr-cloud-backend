import type { EmploymentStatus, EmploymentType } from "../../generated/prisma/client.js";

export interface HeadcountDepartmentRow {
  departmentId: string | null;
  departmentName: string;
  count: number;
}

export interface HeadcountDesignationRow {
  designationId: string | null;
  designationTitle: string;
  count: number;
}

export interface HeadcountReport {
  asOf: string;
  totalEmployees: number;
  byStatus: Record<EmploymentStatus, number>;
  byEmploymentType: Record<EmploymentType, number>;
  byDepartment: HeadcountDepartmentRow[];
  byDesignation: HeadcountDesignationRow[];
}
