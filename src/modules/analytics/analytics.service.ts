import type {
  AttendanceStatus,
  EmploymentStatus,
  FeedbackType,
  GoalStatus,
  HiringStage,
  PayrollRunStatus,
  Prisma,
  ReviewStatus,
} from "../../generated/prisma/client.js";
import { PERMISSIONS, hasPermission } from "../../config/permissions.js";
import { addUtcDays, formatDateOnly } from "../../lib/date.js";
import { unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import {
  buildMonthBuckets,
  getOrganizationTimezone,
  inclusiveEndExclusive,
  percentage,
  resolveReportingRange,
  roundToTwo,
  todayInTimezone,
} from "../../lib/reporting.js";
import { buildEmployeeScopeWhere } from "../../lib/scope.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { getEntitlements, hasFeature } from "../subscriptions/entitlements.service.js";
import type { AuthContext } from "../auth/auth.interface.js";
import type {
  AttendanceAnalytics,
  AttendanceDepartmentBreakdown,
  AttendanceDayPoint,
  AttendanceTotals,
  DashboardMetrics,
  HeadcountGrowthAnalytics,
  LeaveAnalytics,
  LeaveDepartmentBreakdown,
  LeaveTypeUtilization,
  PayrollAnalytics,
  PayrollCostPoint,
  PerformanceAnalytics,
  RecruitmentAnalytics,
  RecruitmentOpeningFunnel,
} from "./analytics.interface.js";
import type {
  AttendanceAnalyticsQuery,
  HeadcountGrowthQuery,
  LeaveAnalyticsQuery,
  PayrollAnalyticsQuery,
  PerformanceAnalyticsQuery,
  RecruitmentAnalyticsQuery,
} from "./analytics.validation.js";

interface AttendanceAccumulator {
  records: number;
  present: number;
  late: number;
  absent: number;
  halfDay: number;
  onLeave: number;
  holiday: number;
  workedMinutes: number;
  lateMinutes: number;
}

interface ActiveDatedEmployee {
  dateOfJoining: Date;
  dateOfLeaving: Date | null;
}

const UNASSIGNED_DEPARTMENT = "Unassigned";

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

function buildEmployeeWhere(
  actor: AuthContext,
  organizationId: string,
  extra?: Prisma.EmployeeWhereInput,
): Prisma.EmployeeWhereInput {
  const scopeWhere = buildEmployeeScopeWhere(actor);
  const conditions: Prisma.EmployeeWhereInput[] = [{ organizationId, deletedAt: null }];
  if (scopeWhere) conditions.push(scopeWhere);
  if (extra) conditions.push(extra);
  return { AND: conditions };
}

function isActiveOn(employee: ActiveDatedEmployee, date: Date): boolean {
  if (employee.dateOfJoining.getTime() > date.getTime()) return false;
  if (!employee.dateOfLeaving) return true;
  return employee.dateOfLeaving.getTime() > date.getTime();
}

function emptyEmploymentStatuses(): Record<EmploymentStatus, number> {
  return { ACTIVE: 0, INACTIVE: 0, TERMINATED: 0, ON_LEAVE: 0 };
}

function emptyHiringStages(): Record<HiringStage, number> {
  return { APPLIED: 0, SCREENING: 0, INTERVIEW: 0, OFFER: 0, HIRED: 0, REJECTED: 0 };
}

function emptyPayrollStatuses(): Record<PayrollRunStatus, number> {
  return { DRAFT: 0, PROCESSED: 0, PAID: 0, CANCELLED: 0 };
}

function emptyReviewStatuses(): Record<ReviewStatus, number> {
  return { DRAFT: 0, SUBMITTED: 0, COMPLETED: 0 };
}

function emptyGoalStatuses(): Record<GoalStatus, number> {
  return { NOT_STARTED: 0, IN_PROGRESS: 0, COMPLETED: 0, CANCELLED: 0 };
}

function emptyFeedbackTypes(): Record<FeedbackType, number> {
  return { PRAISE: 0, CONSTRUCTIVE: 0, GENERAL: 0 };
}

function emptyAttendanceAccumulator(): AttendanceAccumulator {
  return {
    records: 0,
    present: 0,
    late: 0,
    absent: 0,
    halfDay: 0,
    onLeave: 0,
    holiday: 0,
    workedMinutes: 0,
    lateMinutes: 0,
  };
}

function addAttendanceGroup(
  accumulator: AttendanceAccumulator,
  status: AttendanceStatus,
  count: number,
  workedMinutes: number | null,
  lateMinutes: number | null,
): void {
  accumulator.records += count;
  switch (status) {
    case "PRESENT":
      accumulator.present += count;
      break;
    case "LATE":
      accumulator.late += count;
      break;
    case "ABSENT":
      accumulator.absent += count;
      break;
    case "HALF_DAY":
      accumulator.halfDay += count;
      break;
    case "ON_LEAVE":
      accumulator.onLeave += count;
      break;
    case "HOLIDAY":
      accumulator.holiday += count;
      break;
    default:
      break;
  }
  accumulator.workedMinutes += workedMinutes ?? 0;
  accumulator.lateMinutes += lateMinutes ?? 0;
}

function finalizeAttendance(accumulator: AttendanceAccumulator): AttendanceTotals {
  const scheduledRecords = Math.max(
    0,
    accumulator.records - accumulator.onLeave - accumulator.holiday,
  );
  const attended = accumulator.present + accumulator.late + accumulator.halfDay;
  const punctual = accumulator.present + accumulator.halfDay;
  return {
    ...accumulator,
    scheduledRecords,
    attendanceRate: percentage(attended, scheduledRecords),
    absenceRate: percentage(accumulator.absent, scheduledRecords),
    punctualityRate: percentage(punctual, attended),
  };
}

function mapId<Item extends { id: string }, Value>(
  items: readonly Item[],
  pick: (item: Item) => Value,
): Map<string, Value> {
  return new Map(items.map((item) => [item.id, pick(item)]));
}

export async function getDashboard(auth: AuthContext | undefined): Promise<DashboardMetrics> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const [timezone, entitlements] = await Promise.all([
    getOrganizationTimezone(organizationId),
    getEntitlements(organizationId),
  ]);
  const today = todayInTimezone(timezone);
  const employeeWhere = buildEmployeeWhere(actor, organizationId);
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const canViewRecruitment =
    hasFeature(entitlements, "recruitment") &&
    hasPermission(actor.role, PERMISSIONS.RECRUITMENT_READ);
  const canViewPayroll =
    hasFeature(entitlements, "payroll") && hasPermission(actor.role, PERMISSIONS.PAYROLL_READ);
  const canViewPerformance =
    hasFeature(entitlements, "performance") &&
    hasPermission(actor.role, PERMISSIONS.PERFORMANCE_READ);

  const [
    employees,
    attendanceGroups,
    pendingLeaveRequests,
    openJobOpenings,
    totalApplicants,
    payrollRun,
    pendingReviews,
    activeGoals,
  ] = await Promise.all([
    prisma.employee.findMany({
      where: employeeWhere,
      select: {
        employmentStatus: true,
        dateOfJoining: true,
        dateOfLeaving: true,
      },
    }),
    prisma.attendanceRecord.groupBy({
      by: ["status"],
      where: { organizationId, date: today, employee: employeeWhere },
      _count: { _all: true },
      _sum: { workedMinutes: true, lateMinutes: true },
    }),
    prisma.leaveRequest.count({
      where: { organizationId, status: "PENDING", employee: employeeWhere },
    }),
    canViewRecruitment
      ? prisma.jobOpening.count({ where: { organizationId, status: "OPEN" } })
      : Promise.resolve(null),
    canViewRecruitment
      ? prisma.applicant.count({ where: { organizationId } })
      : Promise.resolve(null),
    canViewPayroll
      ? prisma.payrollRun.findUnique({
          where: {
            organizationId_year_month: {
              organizationId,
              year: today.getUTCFullYear(),
              month: today.getUTCMonth() + 1,
            },
          },
          select: {
            id: true,
            year: true,
            month: true,
            status: true,
            currency: true,
            totalGrossCents: true,
            totalDeductionsCents: true,
            totalNetCents: true,
            employeeCount: true,
          },
        })
      : Promise.resolve(null),
    canViewPerformance
      ? prisma.performanceReview.count({
          where: {
            organizationId,
            employee: employeeWhere,
            status: { in: ["DRAFT", "SUBMITTED"] },
          },
        })
      : Promise.resolve(null),
    canViewPerformance
      ? prisma.goal.count({
          where: {
            organizationId,
            employee: employeeWhere,
            status: { in: ["NOT_STARTED", "IN_PROGRESS"] },
          },
        })
      : Promise.resolve(null),
  ]);

  const byStatus = emptyEmploymentStatuses();
  let activeOnDate = 0;
  let newHiresThisMonth = 0;
  let exitsThisMonth = 0;
  for (const employee of employees) {
    byStatus[employee.employmentStatus] += 1;
    if (isActiveOn(employee, today)) activeOnDate += 1;
    if (
      employee.dateOfJoining.getTime() >= monthStart.getTime() &&
      employee.dateOfJoining.getTime() <= today.getTime()
    ) {
      newHiresThisMonth += 1;
    }
    if (
      employee.dateOfLeaving &&
      employee.dateOfLeaving.getTime() >= monthStart.getTime() &&
      employee.dateOfLeaving.getTime() <= today.getTime()
    ) {
      exitsThisMonth += 1;
    }
  }

  const attendanceAccumulator = emptyAttendanceAccumulator();
  for (const group of attendanceGroups) {
    addAttendanceGroup(
      attendanceAccumulator,
      group.status,
      group._count._all,
      group._sum.workedMinutes,
      group._sum.lateMinutes,
    );
  }

  return {
    asOf: formatDateOnly(today) ?? "",
    timezone,
    headcount: {
      totalEmployees: employees.length,
      activeOnDate,
      byStatus,
      newHiresThisMonth,
      exitsThisMonth,
    },
    attendanceToday: finalizeAttendance(attendanceAccumulator),
    pendingLeaveRequests,
    openJobOpenings,
    totalApplicants,
    payrollCurrentMonth: payrollRun
      ? {
          id: payrollRun.id,
          year: payrollRun.year,
          month: payrollRun.month,
          status: payrollRun.status,
          currency: payrollRun.currency,
          grossCents: payrollRun.totalGrossCents,
          deductionsCents: payrollRun.totalDeductionsCents,
          netCents: payrollRun.totalNetCents,
          employeeCount: payrollRun.employeeCount,
        }
      : null,
    performance:
      pendingReviews !== null || activeGoals !== null
        ? {
            pendingReviews: pendingReviews ?? 0,
            activeGoals: activeGoals ?? 0,
          }
        : null,
  };
}

export async function getHeadcountGrowth(
  auth: AuthContext | undefined,
  query: HeadcountGrowthQuery,
): Promise<HeadcountGrowthAnalytics> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const timezone = await getOrganizationTimezone(organizationId);
  const range = resolveReportingRange(query, timezone);
  const employees = await prisma.employee.findMany({
    where: buildEmployeeWhere(actor, organizationId),
    select: { dateOfJoining: true, dateOfLeaving: true },
  });

  const openingHeadcount = employees.filter((employee) =>
    isActiveOn(employee, addUtcDays(range.from, -1)),
  ).length;
  const closingHeadcount = employees.filter((employee) => isActiveOn(employee, range.to)).length;

  const series = buildMonthBuckets(range.from, range.to).map((bucket) => {
    const hires = employees.filter(
      (employee) =>
        employee.dateOfJoining.getTime() >= bucket.start.getTime() &&
        employee.dateOfJoining.getTime() <= bucket.end.getTime(),
    ).length;
    const exits = employees.filter(
      (employee) =>
        employee.dateOfLeaving !== null &&
        employee.dateOfLeaving.getTime() >= bucket.start.getTime() &&
        employee.dateOfLeaving.getTime() <= bucket.end.getTime(),
    ).length;
    const headcount = employees.filter((employee) => isActiveOn(employee, bucket.end)).length;
    return {
      period: bucket.period,
      startDate: formatDateOnly(bucket.start) ?? "",
      endDate: formatDateOnly(bucket.end) ?? "",
      hires,
      exits,
      headcount,
    };
  });

  const totalHires = employees.filter(
    (employee) =>
      employee.dateOfJoining.getTime() >= range.from.getTime() &&
      employee.dateOfJoining.getTime() <= range.to.getTime(),
  ).length;
  const totalExits = employees.filter(
    (employee) =>
      employee.dateOfLeaving !== null &&
      employee.dateOfLeaving.getTime() >= range.from.getTime() &&
      employee.dateOfLeaving.getTime() <= range.to.getTime(),
  ).length;

  return {
    from: range.fromDate,
    to: range.toDate,
    openingHeadcount,
    closingHeadcount,
    totalHires,
    totalExits,
    series,
  };
}

export async function getAttendanceAnalytics(
  auth: AuthContext | undefined,
  query: AttendanceAnalyticsQuery,
): Promise<AttendanceAnalytics> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const timezone = await getOrganizationTimezone(organizationId);
  const range = resolveReportingRange(query, timezone);
  const employeeWhere = buildEmployeeWhere(
    actor,
    organizationId,
    query.departmentId ? { departmentId: query.departmentId } : undefined,
  );
  const recordWhere: Prisma.AttendanceRecordWhereInput = {
    organizationId,
    date: { gte: range.from, lte: range.to },
    employee: employeeWhere,
  };

  const [statusGroups, dayGroups, employeeGroups, departments] = await Promise.all([
    prisma.attendanceRecord.groupBy({
      by: ["status"],
      where: recordWhere,
      _count: { _all: true },
      _sum: { workedMinutes: true, lateMinutes: true },
    }),
    prisma.attendanceRecord.groupBy({
      by: ["date", "status"],
      where: recordWhere,
      _count: { _all: true },
      _sum: { workedMinutes: true, lateMinutes: true },
    }),
    prisma.attendanceRecord.groupBy({
      by: ["employeeId", "status"],
      where: recordWhere,
      _count: { _all: true },
      _sum: { workedMinutes: true, lateMinutes: true },
    }),
    prisma.department.findMany({
      where: { organizationId },
      select: { id: true, name: true },
    }),
  ]);

  const employeeIds = [...new Set(employeeGroups.map((group) => group.employeeId))];
  const employees =
    employeeIds.length > 0
      ? await prisma.employee.findMany({
          where: { AND: [employeeWhere, { id: { in: employeeIds } }] },
          select: { id: true, departmentId: true },
        })
      : [];
  const employeeDepartments = mapId(employees, (employee) => employee.departmentId);
  const departmentNames = mapId(departments, (department) => department.name);

  const totalsAccumulator = emptyAttendanceAccumulator();
  for (const group of statusGroups) {
    addAttendanceGroup(
      totalsAccumulator,
      group.status,
      group._count._all,
      group._sum.workedMinutes,
      group._sum.lateMinutes,
    );
  }

  const dayAccumulators = new Map<string, AttendanceAccumulator>();
  for (const group of dayGroups) {
    const dateKey = formatDateOnly(group.date) ?? "";
    let accumulator = dayAccumulators.get(dateKey);
    if (!accumulator) {
      accumulator = emptyAttendanceAccumulator();
      dayAccumulators.set(dateKey, accumulator);
    }
    addAttendanceGroup(
      accumulator,
      group.status,
      group._count._all,
      group._sum.workedMinutes,
      group._sum.lateMinutes,
    );
  }
  const byDay: AttendanceDayPoint[] = [...dayAccumulators.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, accumulator]) => ({ date, ...finalizeAttendance(accumulator) }));

  const departmentAccumulators = new Map<string, AttendanceAccumulator>();
  for (const group of employeeGroups) {
    const departmentId = employeeDepartments.get(group.employeeId) ?? null;
    const key = departmentId ?? "__unassigned__";
    let accumulator = departmentAccumulators.get(key);
    if (!accumulator) {
      accumulator = emptyAttendanceAccumulator();
      departmentAccumulators.set(key, accumulator);
    }
    addAttendanceGroup(
      accumulator,
      group.status,
      group._count._all,
      group._sum.workedMinutes,
      group._sum.lateMinutes,
    );
  }
  const byDepartment: AttendanceDepartmentBreakdown[] = [...departmentAccumulators.entries()]
    .map(([key, accumulator]) => {
      const departmentId = key === "__unassigned__" ? null : key;
      return {
        departmentId,
        departmentName:
          departmentId === null
            ? UNASSIGNED_DEPARTMENT
            : departmentNames.get(departmentId) ?? UNASSIGNED_DEPARTMENT,
        ...finalizeAttendance(accumulator),
      };
    })
    .sort((left, right) => left.departmentName.localeCompare(right.departmentName));

  return {
    from: range.fromDate,
    to: range.toDate,
    totals: finalizeAttendance(totalsAccumulator),
    byDepartment,
    byDay,
  };
}

export async function getLeaveAnalytics(
  auth: AuthContext | undefined,
  query: LeaveAnalyticsQuery,
): Promise<LeaveAnalytics> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const timezone = await getOrganizationTimezone(organizationId);
  const range = resolveReportingRange(query, timezone);
  const year = query.year ?? range.to.getUTCFullYear();
  const employeeWhere = buildEmployeeWhere(
    actor,
    organizationId,
    query.departmentId ? { departmentId: query.departmentId } : undefined,
  );
  const requestWhere: Prisma.LeaveRequestWhereInput = {
    organizationId,
    employee: employeeWhere,
    startDate: { lte: range.to },
    endDate: { gte: range.from },
  };

  const [
    statusGroups,
    approvedByType,
    approvedByEmployee,
    balanceGroups,
    leaveTypes,
    departments,
  ] = await Promise.all([
    prisma.leaveRequest.groupBy({
      by: ["status"],
      where: requestWhere,
      _count: { _all: true },
      _sum: { totalDays: true },
    }),
    prisma.leaveRequest.groupBy({
      by: ["leaveTypeId"],
      where: { ...requestWhere, status: "APPROVED" },
      _count: { _all: true },
      _sum: { totalDays: true },
    }),
    prisma.leaveRequest.groupBy({
      by: ["employeeId"],
      where: { ...requestWhere, status: "APPROVED" },
      _count: { _all: true },
      _sum: { totalDays: true },
    }),
    prisma.leaveBalance.groupBy({
      by: ["leaveTypeId"],
      where: { organizationId, year, employee: employeeWhere },
      _sum: { allocatedDays: true, usedDays: true },
    }),
    prisma.leaveType.findMany({
      where: { organizationId },
      select: { id: true, name: true, code: true },
      orderBy: { name: "asc" },
    }),
    prisma.department.findMany({
      where: { organizationId },
      select: { id: true, name: true },
    }),
  ]);

  const counts = { PENDING: 0, APPROVED: 0, REJECTED: 0, CANCELLED: 0 };
  let totalRequests = 0;
  let totalDays = 0;
  for (const group of statusGroups) {
    counts[group.status] = group._count._all;
    totalRequests += group._count._all;
    totalDays += Number(group._sum.totalDays ?? 0);
  }

  const balanceByType = new Map(
    balanceGroups.map((group) => [
      group.leaveTypeId,
      {
        allocatedDays: Number(group._sum.allocatedDays ?? 0),
        usedDays: Number(group._sum.usedDays ?? 0),
      },
    ]),
  );
  const approvedByTypeMap = new Map(
    approvedByType.map((group) => [
      group.leaveTypeId,
      {
        requests: group._count._all,
        days: Number(group._sum.totalDays ?? 0),
      },
    ]),
  );

  const utilization: LeaveTypeUtilization[] = leaveTypes
    .map((leaveType) => {
      const balance = balanceByType.get(leaveType.id) ?? { allocatedDays: 0, usedDays: 0 };
      const approved = approvedByTypeMap.get(leaveType.id) ?? { requests: 0, days: 0 };
      return {
        leaveTypeId: leaveType.id,
        leaveTypeName: leaveType.name,
        leaveTypeCode: leaveType.code,
        allocatedDays: roundToTwo(balance.allocatedDays),
        usedDays: roundToTwo(balance.usedDays),
        remainingDays: roundToTwo(balance.allocatedDays - balance.usedDays),
        utilizationRate: percentage(balance.usedDays, balance.allocatedDays),
        approvedDays: roundToTwo(approved.days),
        requests: approved.requests,
      };
    })
    .filter(
      (entry) =>
        entry.allocatedDays > 0 ||
        entry.usedDays > 0 ||
        entry.approvedDays > 0 ||
        entry.requests > 0,
    );

  const employeeIds = [...new Set(approvedByEmployee.map((group) => group.employeeId))];
  const employees =
    employeeIds.length > 0
      ? await prisma.employee.findMany({
          where: { AND: [employeeWhere, { id: { in: employeeIds } }] },
          select: { id: true, departmentId: true },
        })
      : [];
  const employeeDepartments = mapId(employees, (employee) => employee.departmentId);
  const departmentNames = mapId(departments, (department) => department.name);
  const departmentMap = new Map<
    string,
    { departmentId: string | null; departmentName: string; requests: number; approvedDays: number }
  >();
  for (const group of approvedByEmployee) {
    const departmentId = employeeDepartments.get(group.employeeId) ?? null;
    const key = departmentId ?? "__unassigned__";
    let entry = departmentMap.get(key);
    if (!entry) {
      entry = {
        departmentId,
        departmentName:
          departmentId === null
            ? UNASSIGNED_DEPARTMENT
            : departmentNames.get(departmentId) ?? UNASSIGNED_DEPARTMENT,
        requests: 0,
        approvedDays: 0,
      };
      departmentMap.set(key, entry);
    }
    entry.requests += group._count._all;
    entry.approvedDays += Number(group._sum.totalDays ?? 0);
  }
  const byDepartment: LeaveDepartmentBreakdown[] = [...departmentMap.values()]
    .map((entry) => ({ ...entry, approvedDays: roundToTwo(entry.approvedDays) }))
    .sort((left, right) => left.departmentName.localeCompare(right.departmentName));

  return {
    from: range.fromDate,
    to: range.toDate,
    year,
    requests: {
      total: totalRequests,
      pending: counts.PENDING,
      approved: counts.APPROVED,
      rejected: counts.REJECTED,
      cancelled: counts.CANCELLED,
      totalDays: roundToTwo(totalDays),
    },
    utilization,
    byDepartment,
  };
}

export async function getPayrollAnalytics(
  auth: AuthContext | undefined,
  query: PayrollAnalyticsQuery,
): Promise<PayrollAnalytics> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const timezone = await getOrganizationTimezone(organizationId);
  const range = resolveReportingRange(query, timezone);
  const buckets = buildMonthBuckets(range.from, range.to);
  const runs = await prisma.payrollRun.findMany({
    where: {
      organizationId,
      OR: buckets.map((bucket) => ({ year: bucket.year, month: bucket.month })),
    },
    select: {
      year: true,
      month: true,
      status: true,
      currency: true,
      totalGrossCents: true,
      totalDeductionsCents: true,
      totalNetCents: true,
      employeeCount: true,
    },
  });

  const runsByPeriod = new Map(runs.map((run) => [`${run.year}-${run.month}`, run]));
  const byStatus = emptyPayrollStatuses();
  let grossCents = 0;
  let deductionsCents = 0;
  let netCents = 0;
  let employeeCount = 0;
  let runCount = 0;

  for (const run of runs) {
    byStatus[run.status] += 1;
    if (run.status === "CANCELLED") continue;
    grossCents += run.totalGrossCents;
    deductionsCents += run.totalDeductionsCents;
    netCents += run.totalNetCents;
    employeeCount += run.employeeCount;
    runCount += 1;
  }

  const series: PayrollCostPoint[] = buckets.map((bucket) => {
    const run = runsByPeriod.get(`${bucket.year}-${bucket.month}`);
    if (!run) {
      return {
        year: bucket.year,
        month: bucket.month,
        period: bucket.period,
        status: null,
        currency: null,
        grossCents: 0,
        deductionsCents: 0,
        netCents: 0,
        employeeCount: 0,
      };
    }
    return {
      year: run.year,
      month: run.month,
      period: bucket.period,
      status: run.status,
      currency: run.currency,
      grossCents: run.totalGrossCents,
      deductionsCents: run.totalDeductionsCents,
      netCents: run.totalNetCents,
      employeeCount: run.employeeCount,
    };
  });

  return {
    from: range.fromDate,
    to: range.toDate,
    totals: { grossCents, deductionsCents, netCents, employeeCount, runs: runCount },
    byStatus,
    series,
  };
}

export async function getRecruitmentAnalytics(
  auth: AuthContext | undefined,
  query: RecruitmentAnalyticsQuery,
): Promise<RecruitmentAnalytics> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const timezone = await getOrganizationTimezone(organizationId);
  const range = resolveReportingRange(query, timezone);
  const appliedWhere: Prisma.ApplicantWhereInput = {
    organizationId,
    appliedAt: { gte: range.from, lt: inclusiveEndExclusive(range.to) },
  };

  const [openings, stageGroups, hiredApplicants] = await Promise.all([
    prisma.jobOpening.findMany({
      where: { organizationId },
      select: { id: true, title: true, status: true, vacancies: true },
      orderBy: { title: "asc" },
    }),
    prisma.applicant.groupBy({
      by: ["jobOpeningId", "stage"],
      where: appliedWhere,
      _count: { _all: true },
    }),
    prisma.applicant.findMany({
      where: { ...appliedWhere, stage: "HIRED" },
      select: { appliedAt: true, hiredAt: true },
    }),
  ]);

  const stages = emptyHiringStages();
  const openingFunnels = new Map<string, RecruitmentOpeningFunnel>();
  for (const opening of openings) {
    openingFunnels.set(opening.id, {
      jobOpeningId: opening.id,
      title: opening.title,
      status: opening.status,
      vacancies: opening.vacancies,
      totalApplicants: 0,
      hiredCount: 0,
      openVacancies: opening.vacancies,
      stages: emptyHiringStages(),
    });
  }

  for (const group of stageGroups) {
    const count = group._count._all;
    stages[group.stage] += count;
    const funnel = openingFunnels.get(group.jobOpeningId);
    if (!funnel) continue;
    funnel.stages[group.stage] += count;
    funnel.totalApplicants += count;
    if (group.stage === "HIRED") funnel.hiredCount += count;
  }

  const byOpening = [...openingFunnels.values()].map((funnel) => ({
    ...funnel,
    openVacancies: Math.max(0, funnel.vacancies - funnel.hiredCount),
  }));

  let timeToHireTotalDays = 0;
  let timeToHireCount = 0;
  for (const applicant of hiredApplicants) {
    if (!applicant.hiredAt) continue;
    timeToHireTotalDays +=
      (applicant.hiredAt.getTime() - applicant.appliedAt.getTime()) / 86_400_000;
    timeToHireCount += 1;
  }

  const totalApplicants = Object.values(stages).reduce((sum, count) => sum + count, 0);
  const hires = stages.HIRED;
  const openingsCounts = { total: openings.length, open: 0, closed: 0, onHold: 0 };
  for (const opening of openings) {
    if (opening.status === "OPEN") openingsCounts.open += 1;
    else if (opening.status === "CLOSED") openingsCounts.closed += 1;
    else if (opening.status === "ON_HOLD") openingsCounts.onHold += 1;
  }

  return {
    from: range.fromDate,
    to: range.toDate,
    openings: openingsCounts,
    applicants: { total: totalApplicants, stages },
    hires,
    hireRate: percentage(hires, totalApplicants),
    averageTimeToHireDays:
      timeToHireCount > 0 ? roundToTwo(timeToHireTotalDays / timeToHireCount) : null,
    byOpening,
  };
}

export async function getPerformanceAnalytics(
  auth: AuthContext | undefined,
  query: PerformanceAnalyticsQuery,
): Promise<PerformanceAnalytics> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const timezone = await getOrganizationTimezone(organizationId);
  const range = resolveReportingRange(query, timezone);
  const employeeWhere = buildEmployeeWhere(actor, organizationId);
  const createdAtRange = { gte: range.from, lt: inclusiveEndExclusive(range.to) };
  const reviewWhere: Prisma.PerformanceReviewWhereInput = {
    organizationId,
    employee: employeeWhere,
    periodStart: { gte: range.from, lte: range.to },
  };
  const goalWhere: Prisma.GoalWhereInput = {
    organizationId,
    employee: employeeWhere,
    createdAt: createdAtRange,
  };
  const feedbackWhere: Prisma.FeedbackWhereInput = {
    organizationId,
    employee: employeeWhere,
    createdAt: createdAtRange,
  };

  const [
    reviewStatusGroups,
    reviewAggregate,
    goalStatusGroups,
    goalAggregate,
    feedbackTypeGroups,
  ] = await Promise.all([
    prisma.performanceReview.groupBy({
      by: ["status"],
      where: reviewWhere,
      _count: { _all: true },
    }),
    prisma.performanceReview.aggregate({
      where: reviewWhere,
      _avg: { overallRating: true },
    }),
    prisma.goal.groupBy({
      by: ["status"],
      where: goalWhere,
      _count: { _all: true },
    }),
    prisma.goal.aggregate({
      where: goalWhere,
      _avg: { progress: true },
    }),
    prisma.feedback.groupBy({
      by: ["type"],
      where: feedbackWhere,
      _count: { _all: true },
    }),
  ]);

  const reviewStatuses = emptyReviewStatuses();
  let reviewTotal = 0;
  for (const group of reviewStatusGroups) {
    reviewStatuses[group.status] = group._count._all;
    reviewTotal += group._count._all;
  }
  const goalStatuses = emptyGoalStatuses();
  let goalTotal = 0;
  for (const group of goalStatusGroups) {
    goalStatuses[group.status] = group._count._all;
    goalTotal += group._count._all;
  }
  const feedbackTypes = emptyFeedbackTypes();
  let feedbackTotal = 0;
  for (const group of feedbackTypeGroups) {
    feedbackTypes[group.type] = group._count._all;
    feedbackTotal += group._count._all;
  }

  return {
    from: range.fromDate,
    to: range.toDate,
    reviews: {
      total: reviewTotal,
      byStatus: reviewStatuses,
      completionRate: percentage(reviewStatuses.COMPLETED, reviewTotal),
      averageRating:
        reviewAggregate._avg.overallRating === null
          ? null
          : roundToTwo(reviewAggregate._avg.overallRating),
    },
    goals: {
      total: goalTotal,
      byStatus: goalStatuses,
      averageProgress:
        goalAggregate._avg.progress === null ? null : roundToTwo(goalAggregate._avg.progress),
    },
    feedback: {
      total: feedbackTotal,
      byType: feedbackTypes,
    },
  };
}
