import type { Prisma } from "../../generated/prisma/client.js";
import { formatDateOnly } from "../../lib/date.js";

export const attendanceInclude = {
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      departmentId: true,
      department: { select: { id: true, name: true } },
    },
  },
  shift: { select: { id: true, name: true, startTime: true, endTime: true } },
  markedBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.AttendanceRecordInclude;

type AttendanceWithRelations = Prisma.AttendanceRecordGetPayload<{ include: typeof attendanceInclude }>;

export interface AttendanceView {
  id: string;
  employeeId: string;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    fullName: string;
    departmentId: string | null;
    department: { id: string; name: string } | null;
  };
  date: string;
  shiftId: string | null;
  shift: { id: string; name: string; startTime: string; endTime: string } | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: string;
  workedMinutes: number | null;
  lateMinutes: number;
  notes: string | null;
  markedByUserId: string | null;
  markedBy: { id: string; name: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
}

export function toAttendanceView(record: AttendanceWithRelations): AttendanceView {
  return {
    id: record.id,
    employeeId: record.employeeId,
    employee: {
      ...record.employee,
      fullName: `${record.employee.firstName} ${record.employee.lastName}`.trim(),
    },
    date: formatDateOnly(record.date) ?? "",
    shiftId: record.shiftId,
    shift: record.shift,
    checkInAt: record.checkInAt?.toISOString() ?? null,
    checkOutAt: record.checkOutAt?.toISOString() ?? null,
    status: record.status,
    workedMinutes: record.workedMinutes,
    lateMinutes: record.lateMinutes,
    notes: record.notes,
    markedByUserId: record.markedByUserId,
    markedBy: record.markedBy,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}
