import type { Prisma } from "../../generated/prisma/client.js";
import { formatDateOnly } from "../../lib/date.js";

export const employeeInclude = {
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, title: true } },
  manager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
  shift: { select: { id: true, name: true } },
  user: { select: { id: true, email: true, role: true, isActive: true } },
} satisfies Prisma.EmployeeInclude;

export const historyInclude = {
  createdBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.EmploymentHistoryInclude;

type EmployeeWithRelations = Prisma.EmployeeGetPayload<{ include: typeof employeeInclude }>;
type HistoryWithCreator = Prisma.EmploymentHistoryGetPayload<{ include: typeof historyInclude }>;

export interface EmployeeView {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  dateOfJoining: string;
  dateOfLeaving: string | null;
  employmentStatus: string;
  employmentType: string;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  designationId: string | null;
  designation: { id: string; title: string } | null;
  managerId: string | null;
  manager: { id: string; firstName: string; lastName: string; employeeCode: string } | null;
  shiftId: string | null;
  shift: { id: string; name: string } | null;
  userId: string | null;
  user: { id: string; email: string; role: string; isActive: boolean } | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface EmploymentHistoryView {
  id: string;
  employeeId: string;
  eventType: string;
  title: string;
  description: string | null;
  effectiveDate: string;
  oldValue: Prisma.JsonValue | null;
  newValue: Prisma.JsonValue | null;
  createdBy: { id: string; name: string; email: string } | null;
  createdAt: string;
}

export function toEmployeeView(employee: EmployeeWithRelations): EmployeeView {
  return {
    id: employee.id,
    employeeCode: employee.employeeCode,
    firstName: employee.firstName,
    lastName: employee.lastName,
    fullName: `${employee.firstName} ${employee.lastName}`.trim(),
    email: employee.email,
    phone: employee.phone,
    dateOfBirth: formatDateOnly(employee.dateOfBirth),
    gender: employee.gender,
    dateOfJoining: formatDateOnly(employee.dateOfJoining) ?? "",
    dateOfLeaving: formatDateOnly(employee.dateOfLeaving),
    employmentStatus: employee.employmentStatus,
    employmentType: employee.employmentType,
    departmentId: employee.departmentId,
    department: employee.department,
    designationId: employee.designationId,
    designation: employee.designation,
    managerId: employee.managerId,
    manager: employee.manager,
    shiftId: employee.shiftId,
    shift: employee.shift,
    userId: employee.userId,
    user: employee.user,
    address: employee.address,
    city: employee.city,
    state: employee.state,
    country: employee.country,
    postalCode: employee.postalCode,
    emergencyContactName: employee.emergencyContactName,
    emergencyContactPhone: employee.emergencyContactPhone,
    createdAt: employee.createdAt.toISOString(),
    updatedAt: employee.updatedAt.toISOString(),
    deletedAt: employee.deletedAt?.toISOString() ?? null,
  };
}

export function toEmploymentHistoryView(history: HistoryWithCreator): EmploymentHistoryView {
  return {
    id: history.id,
    employeeId: history.employeeId,
    eventType: history.eventType,
    title: history.title,
    description: history.description,
    effectiveDate: formatDateOnly(history.effectiveDate) ?? "",
    oldValue: history.oldValue,
    newValue: history.newValue,
    createdBy: history.createdBy,
    createdAt: history.createdAt.toISOString(),
  };
}
