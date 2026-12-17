import type { AttendanceStatus, Prisma, Shift } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import {
  formatDateOnly,
  getZonedDateParts,
  parseDateOnly,
  parseTimeToMinutes,
} from "../../lib/date.js";
import { badRequest, conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { buildEmployeeScopeWhere } from "../../lib/scope.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { AttendanceView } from "./attendance.interface.js";
import { attendanceInclude, toAttendanceView } from "./attendance.interface.js";
import type {
  AttendanceSummaryQuery,
  ListAttendanceQuery,
  ManualMarkAttendanceInput,
  MyAttendanceQuery,
  UpdateAttendanceInput,
} from "./attendance.validation.js";

export interface AttendanceListResult {
  items: AttendanceView[];
  total: number;
}

export interface AttendanceSummaryBucket {
  records: number;
  present: number;
  absent: number;
  late: number;
  halfDay: number;
  onLeave: number;
  holiday: number;
  workedMinutes: number;
  lateMinutes: number;
}

export interface AttendanceSummaryResult {
  from: string;
  to: string;
  totals: AttendanceSummaryBucket & { employees: number };
  byEmployee: Array<
    AttendanceSummaryBucket & {
      employeeId: string;
      employeeCode: string;
      fullName: string;
      departmentId: string | null;
    }
  >;
}

const NON_WORKING_STATUSES: readonly AttendanceStatus[] = ["ABSENT", "ON_LEAVE", "HOLIDAY"];
const MAX_RANGE_DAYS = 366;

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

function emptyBucket(): AttendanceSummaryBucket {
  return {
    records: 0,
    present: 0,
    absent: 0,
    late: 0,
    halfDay: 0,
    onLeave: 0,
    holiday: 0,
    workedMinutes: 0,
    lateMinutes: 0,
  };
}

function addRecordToBucket(bucket: AttendanceSummaryBucket, record: { status: string; workedMinutes: number | null; lateMinutes: number }): void {
  bucket.records += 1;
  switch (record.status) {
    case "PRESENT":
      bucket.present += 1;
      break;
    case "ABSENT":
      bucket.absent += 1;
      break;
    case "LATE":
      bucket.late += 1;
      break;
    case "HALF_DAY":
      bucket.halfDay += 1;
      break;
    case "ON_LEAVE":
      bucket.onLeave += 1;
      break;
    case "HOLIDAY":
      bucket.holiday += 1;
      break;
    default:
      break;
  }
  bucket.workedMinutes += record.workedMinutes ?? 0;
  bucket.lateMinutes += record.lateMinutes;
}

function computeLateMinutes(
  shift: Shift | null,
  date: Date,
  checkInAt: Date,
  timeZone: string,
): number {
  if (!shift) return 0;
  if (!shift.workingDays.includes(date.getUTCDay())) return 0;
  const { minutesOfDay } = getZonedDateParts(checkInAt, timeZone);
  const startMinutes = parseTimeToMinutes(shift.startTime);
  return Math.max(0, minutesOfDay - (startMinutes + shift.graceMinutes));
}

function computeWorkedMinutes(
  checkInAt: Date | null,
  checkOutAt: Date | null,
  breakMinutes: number,
): number | null {
  if (!checkInAt || !checkOutAt) return null;
  if (checkOutAt.getTime() < checkInAt.getTime()) {
    throw badRequest("ATTENDANCE_INVALID_TIME_RANGE", "Check-out time cannot be before check-in time");
  }
  const elapsed = Math.floor((checkOutAt.getTime() - checkInAt.getTime()) / 60000);
  return Math.max(0, elapsed - breakMinutes);
}

async function loadTimezone(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<string> {
  const settings = await tx.organizationSetting.findUnique({
    where: { organizationId },
    select: { timezone: true },
  });
  return settings?.timezone ?? "UTC";
}

async function requireSelfEmployee(
  tx: Prisma.TransactionClient,
  organizationId: string,
  employeeId: string | null,
): Promise<{ id: string; shiftId: string | null; shift: Shift | null }> {
  if (!employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to record attendance");
  }
  const employee = await tx.employee.findFirst({
    where: { id: employeeId, organizationId, deletedAt: null },
    select: { id: true, shiftId: true, shift: true },
  });
  if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee profile not found");
  return employee;
}

export async function listAttendance(
  auth: AuthContext | undefined,
  query: ListAttendanceQuery,
): Promise<AttendanceListResult> {
  const organizationId = requireOrganizationId(auth);
  const scopeWhere = buildEmployeeScopeWhere(auth);
  const conditions: Prisma.AttendanceRecordWhereInput[] = [
    { organizationId, employee: { deletedAt: null } },
  ];
  if (scopeWhere) conditions.push({ employee: scopeWhere });
  if (query.date) conditions.push({ date: query.date });
  if (query.from || query.to) {
    conditions.push({
      date: {
        ...(query.from ? { gte: query.from } : {}),
        ...(query.to ? { lte: query.to } : {}),
      },
    });
  }
  if (query.employeeId) conditions.push({ employeeId: query.employeeId });
  if (query.departmentId) conditions.push({ employee: { departmentId: query.departmentId } });
  if (query.status) conditions.push({ status: query.status });

  const where: Prisma.AttendanceRecordWhereInput = { AND: conditions };
  const [records, total] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where,
      include: attendanceInclude,
      orderBy: [{ date: query.sortOrder }, { createdAt: query.sortOrder }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.attendanceRecord.count({ where }),
  ]);
  return { items: records.map(toAttendanceView), total };
}

export async function listMyAttendance(
  auth: AuthContext | undefined,
  query: MyAttendanceQuery,
): Promise<AttendanceListResult> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view attendance");
  }
  const conditions: Prisma.AttendanceRecordWhereInput[] = [
    { organizationId, employeeId: actor.employeeId, employee: { deletedAt: null } },
  ];
  if (query.from || query.to) {
    conditions.push({
      date: {
        ...(query.from ? { gte: query.from } : {}),
        ...(query.to ? { lte: query.to } : {}),
      },
    });
  }
  const where: Prisma.AttendanceRecordWhereInput = { AND: conditions };
  const [records, total] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where,
      include: attendanceInclude,
      orderBy: [{ date: query.sortOrder }, { createdAt: query.sortOrder }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.attendanceRecord.count({ where }),
  ]);
  return { items: records.map(toAttendanceView), total };
}

export async function getAttendance(
  auth: AuthContext | undefined,
  recordId: string,
): Promise<AttendanceView> {
  const organizationId = requireOrganizationId(auth);
  const scopeWhere = buildEmployeeScopeWhere(auth);
  const record = await prisma.attendanceRecord.findFirst({
    where: {
      AND: [
        { id: recordId, organizationId, employee: { deletedAt: null } },
        ...(scopeWhere ? [{ employee: scopeWhere }] : []),
      ],
    },
    include: attendanceInclude,
  });
  if (!record) throw notFound("ATTENDANCE_NOT_FOUND", "Attendance record not found");
  return toAttendanceView(record);
}

export async function checkIn(
  auth: AuthContext | undefined,
  meta: RequestMeta,
): Promise<AttendanceView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const record = await runTransaction(async (tx) => {
    const timezone = await loadTimezone(tx, organizationId);
    const now = new Date();
    const local = getZonedDateParts(now, timezone);
    const date = parseDateOnly(local.date);
    const employee = await requireSelfEmployee(tx, organizationId, actor.employeeId);

    const existing = await tx.attendanceRecord.findUnique({
      where: { organizationId_employeeId_date: { organizationId, employeeId: employee.id, date } },
    });
    if (existing?.checkInAt) {
      throw conflict("ATTENDANCE_ALREADY_CHECKED_IN", "Attendance has already been checked in for this date");
    }

    const lateMinutes = computeLateMinutes(employee.shift, date, now, timezone);
    const status: AttendanceStatus = lateMinutes > 0 ? "LATE" : "PRESENT";
    const data = {
      shiftId: employee.shiftId,
      checkInAt: now,
      checkOutAt: null,
      status,
      workedMinutes: null,
      lateMinutes,
      markedByUserId: actor.userId,
    };

    const saved = existing
      ? await tx.attendanceRecord.update({
          where: { id: existing.id },
          data,
          include: attendanceInclude,
        })
      : await tx.attendanceRecord.create({
          data: {
            organizationId,
            employeeId: employee.id,
            date,
            ...data,
          },
          include: attendanceInclude,
        });

    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "ATTENDANCE_CHECKED_IN",
      entityType: "AttendanceRecord",
      entityId: saved.id,
      metadata: { employeeId: employee.id, date: local.date, status },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return saved;
  });
  return toAttendanceView(record);
}

export async function checkOut(
  auth: AuthContext | undefined,
  meta: RequestMeta,
): Promise<AttendanceView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const record = await runTransaction(async (tx) => {
    const timezone = await loadTimezone(tx, organizationId);
    const now = new Date();
    const local = getZonedDateParts(now, timezone);
    const date = parseDateOnly(local.date);
    const employee = await requireSelfEmployee(tx, organizationId, actor.employeeId);

    const existing = await tx.attendanceRecord.findUnique({
      where: { organizationId_employeeId_date: { organizationId, employeeId: employee.id, date } },
    });
    if (!existing?.checkInAt) {
      throw notFound("ATTENDANCE_NOT_CHECKED_IN", "No check-in was found for this date");
    }
    if (existing.checkOutAt) {
      throw conflict("ATTENDANCE_ALREADY_CHECKED_OUT", "Attendance has already been checked out for this date");
    }

    const workedMinutes = computeWorkedMinutes(
      existing.checkInAt,
      now,
      employee.shift?.breakMinutes ?? 0,
    );
    const saved = await tx.attendanceRecord.update({
      where: { id: existing.id },
      data: { checkOutAt: now, workedMinutes, markedByUserId: actor.userId },
      include: attendanceInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "ATTENDANCE_CHECKED_OUT",
      entityType: "AttendanceRecord",
      entityId: saved.id,
      metadata: { employeeId: employee.id, date: local.date, workedMinutes },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return saved;
  });
  return toAttendanceView(record);
}

export async function manualMarkAttendance(
  auth: AuthContext | undefined,
  input: ManualMarkAttendanceInput,
  meta: RequestMeta,
): Promise<AttendanceView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const record = await runTransaction(async (tx) => {
    const timezone = await loadTimezone(tx, organizationId);
    const employee = await tx.employee.findFirst({
      where: { id: input.employeeId, organizationId, deletedAt: null },
      select: { id: true, shiftId: true },
    });
    if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");

    let shift: Shift | null = null;
    const effectiveShiftId = input.shiftId !== undefined ? input.shiftId : employee.shiftId;
    if (effectiveShiftId) {
      shift = await tx.shift.findFirst({
        where: { id: effectiveShiftId, organizationId },
      });
      if (!shift) throw notFound("SHIFT_NOT_FOUND", "Shift not found");
    }

    let checkInAt = input.checkInAt ?? null;
    let checkOutAt = input.checkOutAt ?? null;
    if (checkOutAt && !checkInAt) {
      throw badRequest("ATTENDANCE_INVALID_TIME_RANGE", "Check-out time requires a check-in time");
    }
    if (NON_WORKING_STATUSES.includes(input.status)) {
      checkInAt = null;
      checkOutAt = null;
    }
    const workedMinutes = computeWorkedMinutes(checkInAt, checkOutAt, shift?.breakMinutes ?? 0);
    const lateMinutes = checkInAt ? computeLateMinutes(shift, input.date, checkInAt, timezone) : 0;

    const data = {
      shiftId: effectiveShiftId ?? null,
      checkInAt,
      checkOutAt,
      status: input.status,
      workedMinutes,
      lateMinutes,
      notes: input.notes ?? null,
      markedByUserId: actor.userId,
    };
    const saved = await tx.attendanceRecord.upsert({
      where: {
        organizationId_employeeId_date: {
          organizationId,
          employeeId: employee.id,
          date: input.date,
        },
      },
      create: {
        organizationId,
        employeeId: employee.id,
        date: input.date,
        ...data,
      },
      update: data,
      include: attendanceInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "ATTENDANCE_MARKED",
      entityType: "AttendanceRecord",
      entityId: saved.id,
      metadata: {
        employeeId: employee.id,
        date: formatDateOnly(input.date),
        status: input.status,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return saved;
  });
  return toAttendanceView(record);
}

export async function updateAttendance(
  auth: AuthContext | undefined,
  recordId: string,
  input: UpdateAttendanceInput,
  meta: RequestMeta,
): Promise<AttendanceView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.attendanceRecord.findFirst({
      where: { id: recordId, organizationId },
    });
    if (!existing) throw notFound("ATTENDANCE_NOT_FOUND", "Attendance record not found");

    const timezone = await loadTimezone(tx, organizationId);
    const effectiveShiftId = input.shiftId !== undefined ? input.shiftId : existing.shiftId;
    let shift: Shift | null = null;
    if (effectiveShiftId) {
      shift = await tx.shift.findFirst({ where: { id: effectiveShiftId, organizationId } });
      if (!shift) throw notFound("SHIFT_NOT_FOUND", "Shift not found");
    }

    const nextStatus = input.status ?? existing.status;
    let checkInAt = input.checkInAt !== undefined ? input.checkInAt : existing.checkInAt;
    let checkOutAt = input.checkOutAt !== undefined ? input.checkOutAt : existing.checkOutAt;
    if (NON_WORKING_STATUSES.includes(nextStatus)) {
      checkInAt = null;
      checkOutAt = null;
    }
    if (checkOutAt && !checkInAt) {
      throw badRequest("ATTENDANCE_INVALID_TIME_RANGE", "Check-out time requires a check-in time");
    }
    const workedMinutes = computeWorkedMinutes(checkInAt, checkOutAt, shift?.breakMinutes ?? 0);
    const lateMinutes = checkInAt ? computeLateMinutes(shift, existing.date, checkInAt, timezone) : 0;

    const saved = await tx.attendanceRecord.update({
      where: { id: existing.id },
      data: {
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.shiftId !== undefined ? { shiftId: input.shiftId } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        checkInAt,
        checkOutAt,
        workedMinutes,
        lateMinutes,
        markedByUserId: actor.userId,
      },
      include: attendanceInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "ATTENDANCE_UPDATED",
      entityType: "AttendanceRecord",
      entityId: saved.id,
      metadata: { fields: Object.keys(input), status: saved.status },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return saved;
  });
  return toAttendanceView(updated);
}

export async function deleteAttendance(
  auth: AuthContext | undefined,
  recordId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.attendanceRecord.findFirst({
      where: { id: recordId, organizationId },
      select: { id: true, employeeId: true, date: true },
    });
    if (!existing) throw notFound("ATTENDANCE_NOT_FOUND", "Attendance record not found");

    await tx.attendanceRecord.delete({ where: { id: existing.id } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "ATTENDANCE_DELETED",
      entityType: "AttendanceRecord",
      entityId: existing.id,
      metadata: {
        employeeId: existing.employeeId,
        date: formatDateOnly(existing.date),
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}

export async function getAttendanceSummary(
  auth: AuthContext | undefined,
  query: AttendanceSummaryQuery,
): Promise<AttendanceSummaryResult> {
  const organizationId = requireOrganizationId(auth);
  const settings = await prisma.organizationSetting.findUnique({
    where: { organizationId },
    select: { timezone: true },
  });
  const today = parseDateOnly(getZonedDateParts(new Date(), settings?.timezone ?? "UTC").date);
  const startOfMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const fromDate =
    query.from ??
    (query.to ? new Date(Date.UTC(query.to.getUTCFullYear(), query.to.getUTCMonth(), 1)) : startOfMonth);
  const toDate =
    query.to ?? (query.from && query.from.getTime() > today.getTime() ? query.from : today);
  if (fromDate.getTime() > toDate.getTime()) {
    throw badRequest("ATTENDANCE_INVALID_DATE_RANGE", "Start date cannot be after end date");
  }
  if (toDate.getTime() - fromDate.getTime() > MAX_RANGE_DAYS * 24 * 60 * 60 * 1000) {
    throw badRequest("ATTENDANCE_INVALID_DATE_RANGE", "Attendance summary range cannot exceed 366 days");
  }

  const scopeWhere = buildEmployeeScopeWhere(auth);
  const employeeConditions: Prisma.EmployeeWhereInput[] = [
    { organizationId, deletedAt: null },
    ...(scopeWhere ? [scopeWhere] : []),
    ...(query.departmentId ? [{ departmentId: query.departmentId }] : []),
    ...(query.employeeId ? [{ id: query.employeeId }] : []),
  ];
  const employeeWhere: Prisma.EmployeeWhereInput = { AND: employeeConditions };
  const [employees, records] = await Promise.all([
    prisma.employee.findMany({
      where: employeeWhere,
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        departmentId: true,
      },
      orderBy: [{ employeeCode: "asc" }],
    }),
    prisma.attendanceRecord.findMany({
      where: {
        organizationId,
        date: { gte: fromDate, lte: toDate },
        employee: employeeWhere,
      },
      select: { employeeId: true, status: true, workedMinutes: true, lateMinutes: true },
    }),
  ]);

  const totals = emptyBucket();
  const buckets = new Map<string, AttendanceSummaryBucket>();
  for (const employee of employees) buckets.set(employee.id, emptyBucket());
  for (const record of records) {
    addRecordToBucket(totals, record);
    let bucket = buckets.get(record.employeeId);
    if (!bucket) {
      bucket = emptyBucket();
      buckets.set(record.employeeId, bucket);
    }
    addRecordToBucket(bucket, record);
  }

  const byEmployee = employees
    .map((employee) => ({
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      fullName: `${employee.firstName} ${employee.lastName}`.trim(),
      departmentId: employee.departmentId,
      ...(buckets.get(employee.id) ?? emptyBucket()),
    }))
    .filter((entry) => entry.records > 0);

  return {
    from: formatDateOnly(fromDate) ?? "",
    to: formatDateOnly(toDate) ?? "",
    totals: { ...totals, employees: byEmployee.length },
    byEmployee,
  };
}
