import { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { PERMISSIONS } from "../../config/permissions.js";
import { eachDateInRange, formatDateOnly } from "../../lib/date.js";
import { badRequest, conflict, forbidden, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { buildEmployeeScopeWhere } from "../../lib/scope.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import { hasFeature } from "../subscriptions/entitlements.service.js";
import { getEntitlements } from "../subscriptions/entitlements.service.js";
import { parseWorkflowSteps } from "../workflows/workflow.interface.js";
import type { LeaveRequestView } from "./leave.interface.js";
import { leaveRequestInclude, toLeaveRequestView } from "./leave.interface.js";
import type {
  ApplyLeaveInput,
  ListLeaveRequestsQuery,
  MyLeaveRequestsQuery,
  ReviewLeaveRequestInput,
} from "./leave.validation.js";

const MAX_LEAVE_RANGE_DAYS = 366;

const leaveRequestActionInclude = {
  ...leaveRequestInclude,
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      departmentId: true,
      managerId: true,
      userId: true,
      department: { select: { id: true, name: true } },
    },
  },
  leaveType: { select: { id: true, name: true, code: true, defaultAnnualDays: true } },
} satisfies Prisma.LeaveRequestInclude;

type ActionRequest = Prisma.LeaveRequestGetPayload<{ include: typeof leaveRequestActionInclude }>;

export interface LeaveRequestListResult {
  items: LeaveRequestView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

async function calculateWorkingDays(
  tx: Prisma.TransactionClient,
  organizationId: string,
  startDate: Date,
  endDate: Date,
): Promise<number> {
  if (endDate.getTime() < startDate.getTime()) {
    throw badRequest("LEAVE_INVALID_DATE_RANGE", "End date cannot be before start date");
  }
  if (startDate.getUTCFullYear() !== endDate.getUTCFullYear()) {
    throw badRequest("LEAVE_INVALID_DATE_RANGE", "Leave request cannot span multiple calendar years");
  }
  const settings = await tx.organizationSetting.findUnique({
    where: { organizationId },
    select: { workingDays: true },
  });
  const workingDays =
    settings && settings.workingDays.length > 0 ? settings.workingDays : [1, 2, 3, 4, 5];
  const dates = eachDateInRange(startDate, endDate);
  if (dates.length > MAX_LEAVE_RANGE_DAYS) {
    throw badRequest("LEAVE_INVALID_DATE_RANGE", "Leave request range is too long");
  }
  const holidays = await tx.holiday.findMany({
    where: { organizationId, date: { gte: startDate, lte: endDate } },
    select: { date: true },
  });
  const holidayDates = new Set(
    holidays.map((holiday) => formatDateOnly(holiday.date)).filter((value): value is string => value !== null),
  );
  return dates.filter((date) => {
    const key = formatDateOnly(date);
    return key !== null && workingDays.includes(date.getUTCDay()) && !holidayDates.has(key);
  }).length;
}

function balanceIsRequired(leaveTypeDefaultDays: Prisma.Decimal, balanceExists: boolean): boolean {
  return balanceExists || leaveTypeDefaultDays.gt(0);
}

async function lockBalance(
  tx: Prisma.TransactionClient,
  organizationId: string,
  employeeId: string,
  leaveTypeId: string,
  year: number,
  leaveTypeDefaultDays: Prisma.Decimal,
  days: Prisma.Decimal,
): Promise<void> {
  const existing = await tx.leaveBalance.findUnique({
    where: {
      organizationId_employeeId_leaveTypeId_year: {
        organizationId,
        employeeId,
        leaveTypeId,
        year,
      },
    },
    select: { id: true },
  });
  if (!existing) {
    if (balanceIsRequired(leaveTypeDefaultDays, false)) {
      throw badRequest("LEAVE_BALANCE_NOT_FOUND", "No leave balance is allocated for this leave type and year");
    }
    return;
  }
  await tx.$queryRaw`SELECT "id" FROM "LeaveBalance" WHERE "id" = ${existing.id} FOR UPDATE`;
  const balance = await tx.leaveBalance.findUniqueOrThrow({ where: { id: existing.id } });
  const available = balance.allocatedDays.minus(balance.usedDays);
  if (available.lt(days)) {
    throw badRequest("LEAVE_BALANCE_INSUFFICIENT", "Insufficient leave balance", {
      availableDays: Number(available),
      requestedDays: Number(days),
      allocatedDays: Number(balance.allocatedDays),
      usedDays: Number(balance.usedDays),
    });
  }
  await tx.leaveBalance.update({
    where: { id: balance.id },
    data: { usedDays: balance.usedDays.plus(days) },
  });
}

async function releaseBalance(
  tx: Prisma.TransactionClient,
  organizationId: string,
  employeeId: string,
  leaveTypeId: string,
  year: number,
  days: Prisma.Decimal,
): Promise<void> {
  const existing = await tx.leaveBalance.findUnique({
    where: {
      organizationId_employeeId_leaveTypeId_year: {
        organizationId,
        employeeId,
        leaveTypeId,
        year,
      },
    },
    select: { id: true },
  });
  if (!existing) return;
  await tx.$queryRaw`SELECT "id" FROM "LeaveBalance" WHERE "id" = ${existing.id} FOR UPDATE`;
  const balance = await tx.leaveBalance.findUniqueOrThrow({ where: { id: existing.id } });
  const next = balance.usedDays.minus(days);
  await tx.leaveBalance.update({
    where: { id: balance.id },
    data: { usedDays: next.isNegative() ? new Prisma.Decimal(0) : next },
  });
}

interface NotificationPayload {
  type: string;
  title: string;
  message: string;
  data?: Prisma.InputJsonValue;
}

async function notifyUsers(
  tx: Prisma.TransactionClient,
  organizationId: string,
  userIds: Array<string | null | undefined>,
  payload: NotificationPayload,
): Promise<void> {
  const unique = Array.from(new Set(userIds.filter((value): value is string => Boolean(value))));
  if (unique.length === 0) return;
  await tx.notification.createMany({
    data: unique.map((userId) => ({
      organizationId,
      userId,
      type: payload.type,
      title: payload.title,
      message: payload.message,
      ...(payload.data !== undefined ? { data: payload.data } : {}),
    })),
  });
}

async function notifyApprovers(
  tx: Prisma.TransactionClient,
  organizationId: string,
  employeeId: string,
  payload: NotificationPayload,
): Promise<void> {
  const [employees, approvers] = await Promise.all([
    tx.employee.findUnique({
      where: { id: employeeId },
      select: { manager: { select: { userId: true } } },
    }),
    tx.user.findMany({
      where: {
        organizationId,
        isActive: true,
        role: { in: ["COMPANY_ADMIN", "HR_MANAGER"] },
      },
      select: { id: true },
    }),
  ]);
  await notifyUsers(
    tx,
    organizationId,
    [...approvers.map((user) => user.id), employees?.manager?.userId],
    payload,
  );
}

function resolveReviewer(
  auth: AuthContext,
  request: ActionRequest,
): { isFinal: boolean; stepIndex: number } {
  const steps = request.workflow ? parseWorkflowSteps(request.workflow.steps) : [];
  if (steps.length > 0) {
    const stepIndex = Math.min(request.currentStep, steps.length - 1);
    const step = steps[stepIndex];
    if (!step || auth.role !== step.role) {
      throw forbidden("LEAVE_STEP_NOT_AUTHORIZED", "You are not authorized to review this approval step");
    }
    if (step.role === "DEPARTMENT_MANAGER") {
      const isManager =
        Boolean(auth.employeeId) &&
        (request.employee.managerId === auth.employeeId ||
          (auth.departmentId !== null && auth.departmentId === request.employee.departmentId));
      if (!isManager) {
        throw forbidden("LEAVE_STEP_NOT_AUTHORIZED", "You are not authorized to review this approval step");
      }
    }
    return { isFinal: stepIndex + 1 >= steps.length, stepIndex };
  }

  if (auth.role === "COMPANY_ADMIN" || auth.role === "HR_MANAGER") {
    return { isFinal: true, stepIndex: 0 };
  }
  if (auth.role === "DEPARTMENT_MANAGER") {
    const isManager =
      Boolean(auth.employeeId) &&
      (request.employee.managerId === auth.employeeId ||
        (auth.departmentId !== null && auth.departmentId === request.employee.departmentId));
    if (!isManager) {
      throw forbidden("LEAVE_STEP_NOT_AUTHORIZED", "You are not authorized to review this approval step");
    }
    return { isFinal: true, stepIndex: 0 };
  }
  throw forbidden("LEAVE_STEP_NOT_AUTHORIZED", "You are not authorized to review this approval step");
}

export async function listLeaveRequests(
  auth: AuthContext | undefined,
  query: ListLeaveRequestsQuery,
): Promise<LeaveRequestListResult> {
  const organizationId = requireOrganizationId(auth);
  const scopeWhere = buildEmployeeScopeWhere(auth);
  const conditions: Prisma.LeaveRequestWhereInput[] = [
    { organizationId, employee: { deletedAt: null } },
  ];
  if (scopeWhere) conditions.push({ employee: scopeWhere });
  if (query.status) conditions.push({ status: query.status });
  if (query.leaveTypeId) conditions.push({ leaveTypeId: query.leaveTypeId });
  if (query.employeeId) conditions.push({ employeeId: query.employeeId });
  if (query.from) conditions.push({ endDate: { gte: query.from } });
  if (query.to) conditions.push({ startDate: { lte: query.to } });

  const where: Prisma.LeaveRequestWhereInput = { AND: conditions };
  const orderBy: Prisma.LeaveRequestOrderByWithRelationInput = { [query.sortBy]: query.sortOrder };
  const [requests, total] = await Promise.all([
    prisma.leaveRequest.findMany({
      where,
      include: leaveRequestInclude,
      orderBy: [orderBy, { createdAt: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.leaveRequest.count({ where }),
  ]);
  return { items: requests.map(toLeaveRequestView), total };
}

export async function listMyLeaveRequests(
  auth: AuthContext | undefined,
  query: MyLeaveRequestsQuery,
): Promise<LeaveRequestListResult> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view leave requests");
  }
  const conditions: Prisma.LeaveRequestWhereInput[] = [
    { organizationId, employeeId: actor.employeeId, employee: { deletedAt: null } },
  ];
  if (query.status) conditions.push({ status: query.status });
  if (query.leaveTypeId) conditions.push({ leaveTypeId: query.leaveTypeId });

  const where: Prisma.LeaveRequestWhereInput = { AND: conditions };
  const orderBy: Prisma.LeaveRequestOrderByWithRelationInput = { [query.sortBy]: query.sortOrder };
  const [requests, total] = await Promise.all([
    prisma.leaveRequest.findMany({
      where,
      include: leaveRequestInclude,
      orderBy: [orderBy, { createdAt: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.leaveRequest.count({ where }),
  ]);
  return { items: requests.map(toLeaveRequestView), total };
}

export async function getLeaveRequest(
  auth: AuthContext | undefined,
  requestId: string,
): Promise<LeaveRequestView> {
  const organizationId = requireOrganizationId(auth);
  const scopeWhere = buildEmployeeScopeWhere(auth);
  const request = await prisma.leaveRequest.findFirst({
    where: {
      AND: [
        { id: requestId, organizationId, employee: { deletedAt: null } },
        ...(scopeWhere ? [{ employee: scopeWhere }] : []),
      ],
    },
    include: leaveRequestInclude,
  });
  if (!request) throw notFound("LEAVE_REQUEST_NOT_FOUND", "Leave request not found");
  return toLeaveRequestView(request);
}

export async function applyLeave(
  auth: AuthContext | undefined,
  input: ApplyLeaveInput,
  meta: RequestMeta,
): Promise<LeaveRequestView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const employeeId = actor.employeeId;
  if (!employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to apply for leave");
  }
  const created = await runTransaction(async (tx) => {
    const leaveType = await tx.leaveType.findFirst({
      where: { id: input.leaveTypeId, organizationId, isActive: true },
    });
    if (!leaveType) throw notFound("LEAVE_TYPE_NOT_FOUND", "Leave type not found");

    const totalDays = await calculateWorkingDays(tx, organizationId, input.startDate, input.endDate);
    if (totalDays <= 0) {
      throw badRequest("LEAVE_NO_WORKING_DAYS", "The selected date range contains no working days");
    }
    const requestedDays = new Prisma.Decimal(totalDays);
    const year = input.startDate.getUTCFullYear();

    const overlap = await tx.leaveRequest.findFirst({
      where: {
        organizationId,
        employeeId,
        status: { in: ["PENDING", "APPROVED"] },
        startDate: { lte: input.endDate },
        endDate: { gte: input.startDate },
      },
      select: { id: true },
    });
    if (overlap) {
      throw conflict("LEAVE_OVERLAP", "This leave request overlaps with an existing leave request");
    }

    const balance = await tx.leaveBalance.findUnique({
      where: {
        organizationId_employeeId_leaveTypeId_year: {
          organizationId,
          employeeId,
          leaveTypeId: leaveType.id,
          year,
        },
      },
    });
    if (balanceIsRequired(leaveType.defaultAnnualDays, balance !== null)) {
      if (!balance) {
        throw badRequest("LEAVE_BALANCE_NOT_FOUND", "No leave balance is allocated for this leave type and year");
      }
      const available = balance.allocatedDays.minus(balance.usedDays);
      if (available.lt(requestedDays)) {
        throw badRequest("LEAVE_BALANCE_INSUFFICIENT", "Insufficient leave balance", {
          availableDays: Number(available),
          requestedDays: totalDays,
          allocatedDays: Number(balance.allocatedDays),
          usedDays: Number(balance.usedDays),
        });
      }
    }

    const entitlements = await getEntitlements(organizationId, tx);
    const workflow = hasFeature(entitlements, "workflows")
      ? await tx.approvalWorkflow.findFirst({
          where: { organizationId, module: "LEAVE", isActive: true },
          orderBy: [{ createdAt: "asc" }],
        })
      : null;

    const requiresApproval = leaveType.requiresApproval;
    const now = new Date();
    const request = await tx.leaveRequest.create({
      data: {
        organizationId,
        employeeId,
        leaveTypeId: leaveType.id,
        startDate: input.startDate,
        endDate: input.endDate,
        totalDays: requestedDays,
        reason: input.reason ?? null,
        status: requiresApproval ? "PENDING" : "APPROVED",
        workflowId: requiresApproval && workflow ? workflow.id : null,
        currentStep: 0,
        reviewedAt: requiresApproval ? null : now,
      },
      include: leaveRequestActionInclude,
    });

    if (!requiresApproval) {
      await lockBalance(
        tx,
        organizationId,
        employeeId,
        leaveType.id,
        year,
        new Prisma.Decimal(leaveType.defaultAnnualDays),
        requestedDays,
      );
    }

    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "LEAVE_REQUESTED",
      entityType: "LeaveRequest",
      entityId: request.id,
      metadata: {
        leaveTypeId: leaveType.id,
        startDate: formatDateOnly(input.startDate),
        endDate: formatDateOnly(input.endDate),
        totalDays,
        status: request.status,
        workflowId: request.workflowId,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    const employeeName = `${request.employee.firstName} ${request.employee.lastName}`.trim();
    if (requiresApproval) {
      await notifyApprovers(tx, organizationId, employeeId, {
        type: "LEAVE_REQUESTED",
        title: "New leave request",
        message: `${employeeName} requested ${totalDays} day(s) of ${leaveType.name}`,
        data: { leaveRequestId: request.id, employeeId, leaveTypeId: leaveType.id },
      });
    } else {
      await notifyUsers(tx, organizationId, [request.employee.userId], {
        type: "LEAVE_APPROVED",
        title: "Leave request approved",
        message: `Your ${leaveType.name} request for ${totalDays} day(s) was approved`,
        data: { leaveRequestId: request.id, status: "APPROVED" },
      });
    }
    return request;
  });
  return toLeaveRequestView(created);
}

export async function approveLeaveRequest(
  auth: AuthContext | undefined,
  requestId: string,
  input: ReviewLeaveRequestInput,
  meta: RequestMeta,
): Promise<LeaveRequestView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const request = await tx.leaveRequest.findFirst({
      where: { id: requestId, organizationId, employee: { deletedAt: null } },
      include: leaveRequestActionInclude,
    });
    if (!request) throw notFound("LEAVE_REQUEST_NOT_FOUND", "Leave request not found");
    if (request.status !== "PENDING") {
      throw conflict("LEAVE_REQUEST_NOT_PENDING", "Only pending leave requests can be reviewed");
    }
    const { isFinal } = resolveReviewer(actor, request);
    const now = new Date();
    const note = input.note ?? null;
    const year = request.startDate.getUTCFullYear();

    if (isFinal) {
      await lockBalance(
        tx,
        organizationId,
        request.employeeId,
        request.leaveTypeId,
        year,
        new Prisma.Decimal(request.leaveType.defaultAnnualDays),
        new Prisma.Decimal(request.totalDays),
      );
    }

    const saved = await tx.leaveRequest.update({
      where: { id: request.id },
      data: {
        status: isFinal ? "APPROVED" : "PENDING",
        ...(isFinal ? {} : { currentStep: request.currentStep + 1 }),
        reviewedByUserId: actor.userId,
        reviewedAt: now,
        reviewNote: note,
      },
      include: leaveRequestActionInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: isFinal ? "LEAVE_REQUEST_APPROVED" : "LEAVE_REQUEST_STEP_APPROVED",
      entityType: "LeaveRequest",
      entityId: request.id,
      metadata: {
        final: isFinal,
        step: request.currentStep,
        workflowId: request.workflowId,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    if (isFinal) {
      await notifyUsers(tx, organizationId, [request.employee.userId], {
        type: "LEAVE_APPROVED",
        title: "Leave request approved",
        message: `Your ${request.leaveType.name} request for ${Number(request.totalDays)} day(s) was approved`,
        data: { leaveRequestId: request.id, status: "APPROVED" },
      });
    } else {
      await notifyUsers(tx, organizationId, [request.employee.userId], {
        type: "LEAVE_STEP_APPROVED",
        title: "Leave request awaiting next approval",
        message: `Your ${request.leaveType.name} request passed an approval step`,
        data: { leaveRequestId: request.id, currentStep: saved.currentStep },
      });
    }
    return saved;
  });
  return toLeaveRequestView(updated);
}

export async function rejectLeaveRequest(
  auth: AuthContext | undefined,
  requestId: string,
  input: ReviewLeaveRequestInput,
  meta: RequestMeta,
): Promise<LeaveRequestView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const request = await tx.leaveRequest.findFirst({
      where: { id: requestId, organizationId, employee: { deletedAt: null } },
      include: leaveRequestActionInclude,
    });
    if (!request) throw notFound("LEAVE_REQUEST_NOT_FOUND", "Leave request not found");
    if (request.status !== "PENDING") {
      throw conflict("LEAVE_REQUEST_NOT_PENDING", "Only pending leave requests can be reviewed");
    }
    resolveReviewer(actor, request);

    const saved = await tx.leaveRequest.update({
      where: { id: request.id },
      data: {
        status: "REJECTED",
        reviewedByUserId: actor.userId,
        reviewedAt: new Date(),
        reviewNote: input.note ?? null,
      },
      include: leaveRequestActionInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "LEAVE_REQUEST_REJECTED",
      entityType: "LeaveRequest",
      entityId: request.id,
      metadata: { step: request.currentStep, workflowId: request.workflowId },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    await notifyUsers(tx, organizationId, [request.employee.userId], {
      type: "LEAVE_REJECTED",
      title: "Leave request rejected",
      message: `Your ${request.leaveType.name} request for ${Number(request.totalDays)} day(s) was rejected`,
      data: { leaveRequestId: request.id, status: "REJECTED" },
    });
    return saved;
  });
  return toLeaveRequestView(updated);
}

export async function cancelLeaveRequest(
  auth: AuthContext | undefined,
  requestId: string,
  meta: RequestMeta,
): Promise<LeaveRequestView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const request = await tx.leaveRequest.findFirst({
      where: { id: requestId, organizationId, employee: { deletedAt: null } },
      include: leaveRequestActionInclude,
    });
    if (!request) throw notFound("LEAVE_REQUEST_NOT_FOUND", "Leave request not found");

    const isOwner = actor.employeeId !== null && request.employeeId === actor.employeeId;
    const canManage = actor.permissions.includes(PERMISSIONS.LEAVE_MANAGE);
    if (!isOwner && !canManage) {
      throw forbidden("FORBIDDEN", "You do not have permission to cancel this leave request");
    }
    if (request.status !== "PENDING" && request.status !== "APPROVED") {
      throw conflict("LEAVE_REQUEST_NOT_CANCELABLE", "Only pending or approved leave requests can be cancelled");
    }
    if (request.status === "APPROVED") {
      await releaseBalance(
        tx,
        organizationId,
        request.employeeId,
        request.leaveTypeId,
        request.startDate.getUTCFullYear(),
        new Prisma.Decimal(request.totalDays),
      );
    }

    const saved = await tx.leaveRequest.update({
      where: { id: request.id },
      data: { status: "CANCELLED" },
      include: leaveRequestActionInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "LEAVE_REQUEST_CANCELLED",
      entityType: "LeaveRequest",
      entityId: request.id,
      metadata: { previousStatus: request.status },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    await notifyUsers(tx, organizationId, [request.employee.userId], {
      type: "LEAVE_CANCELLED",
      title: "Leave request cancelled",
      message: `Your ${request.leaveType.name} request for ${Number(request.totalDays)} day(s) was cancelled`,
      data: { leaveRequestId: request.id, status: "CANCELLED" },
    });
    return saved;
  });
  return toLeaveRequestView(updated);
}
