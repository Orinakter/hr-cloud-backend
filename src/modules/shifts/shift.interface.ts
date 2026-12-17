import type { Prisma, Shift } from "../../generated/prisma/client.js";

export const shiftInclude = {
  _count: { select: { employees: { where: { deletedAt: null } } } },
} satisfies Prisma.ShiftInclude;

type ShiftWithRelations = Shift & { _count: { employees: number } };

export interface ShiftView {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  workingDays: number[];
  isActive: boolean;
  employeeCount: number;
  createdAt: string;
  updatedAt: string;
}

export function toShiftView(shift: ShiftWithRelations): ShiftView {
  return {
    id: shift.id,
    name: shift.name,
    startTime: shift.startTime,
    endTime: shift.endTime,
    breakMinutes: shift.breakMinutes,
    graceMinutes: shift.graceMinutes,
    workingDays: shift.workingDays,
    isActive: shift.isActive,
    employeeCount: shift._count.employees,
    createdAt: shift.createdAt.toISOString(),
    updatedAt: shift.updatedAt.toISOString(),
  };
}
