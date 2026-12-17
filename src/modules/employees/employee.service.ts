import type { EmploymentEventType, Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { startOfUtcDay } from "../../lib/date.js";
import { badRequest, conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { buildEmployeeScopeWhere } from "../../lib/scope.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import { assertEmployeeLimit } from "../subscriptions/plan-limits.service.js";
import type { EmployeeView, EmploymentHistoryView } from "./employee.interface.js";
import { employeeInclude, historyInclude, toEmployeeView, toEmploymentHistoryView } from "./employee.interface.js";
import type {
  CreateEmployeeHistoryInput,
  CreateEmployeeInput,
  ListEmployeeHistoryQuery,
  ListEmployeesQuery,
  UpdateEmployeeInput,
} from "./employee.validation.js";

export interface EmployeeListResult {
  items: EmployeeView[];
  total: number;
}

export interface EmployeeHistoryListResult {
  items: EmploymentHistoryView[];
  total: number;
}

interface EmployeeRelationInput {
  departmentId?: string | null;
  designationId?: string | null;
  managerId?: string | null;
  shiftId?: string | null;
  userId?: string | null;
}

interface PendingHistory {
  eventType: EmploymentEventType;
  title: string;
  description: string | null;
  oldValue?: Prisma.InputJsonValue;
  newValue?: Prisma.InputJsonValue;
}

const TERMINATED_STATUSES = ["TERMINATED", "INACTIVE"];

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

function countsAsActiveEmployee(status: string): boolean {
  return !TERMINATED_STATUSES.includes(status);
}

function snapshotEmployee(employee: {
  employeeCode?: string;
  departmentId: string | null;
  designationId: string | null;
  managerId: string | null;
  employmentStatus: string;
  employmentType: string;
}): Prisma.InputJsonValue {
  return {
    ...(employee.employeeCode !== undefined ? { employeeCode: employee.employeeCode } : {}),
    departmentId: employee.departmentId,
    designationId: employee.designationId,
    managerId: employee.managerId,
    employmentStatus: employee.employmentStatus,
    employmentType: employee.employmentType,
  };
}

async function assertDepartmentExists(
  tx: Prisma.TransactionClient,
  organizationId: string,
  departmentId: string,
): Promise<void> {
  const department = await tx.department.findFirst({
    where: { id: departmentId, organizationId },
    select: { id: true },
  });
  if (!department) throw notFound("DEPARTMENT_NOT_FOUND", "Department not found");
}

async function assertDesignationExists(
  tx: Prisma.TransactionClient,
  organizationId: string,
  designationId: string,
): Promise<void> {
  const designation = await tx.designation.findFirst({
    where: { id: designationId, organizationId },
    select: { id: true },
  });
  if (!designation) throw notFound("DESIGNATION_NOT_FOUND", "Designation not found");
}

async function assertShiftExists(
  tx: Prisma.TransactionClient,
  organizationId: string,
  shiftId: string,
): Promise<void> {
  const shift = await tx.shift.findFirst({
    where: { id: shiftId, organizationId },
    select: { id: true },
  });
  if (!shift) throw notFound("SHIFT_NOT_FOUND", "Shift not found");
}

async function assertUserLinkable(
  tx: Prisma.TransactionClient,
  organizationId: string,
  userId: string,
  currentEmployeeId?: string,
): Promise<void> {
  const user = await tx.user.findFirst({
    where: { id: userId, organizationId },
    select: { id: true },
  });
  if (!user) throw notFound("USER_NOT_FOUND", "User not found");
  const linked = await tx.employee.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (linked && linked.id !== currentEmployeeId) {
    throw conflict("EMPLOYEE_USER_TAKEN", "This user is already linked to another employee");
  }
}

async function assertManagerValid(
  tx: Prisma.TransactionClient,
  organizationId: string,
  managerId: string,
  employeeId?: string,
): Promise<void> {
  if (employeeId && managerId === employeeId) {
    throw badRequest("EMPLOYEE_INVALID_MANAGER", "An employee cannot be their own manager");
  }
  let currentId: string | null = managerId;
  const visited = new Set<string>();
  while (currentId) {
    if (employeeId && currentId === employeeId) {
      throw badRequest("EMPLOYEE_INVALID_MANAGER", "Manager assignment would create a reporting cycle");
    }
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const manager: { id: string; managerId: string | null } | null = await tx.employee.findFirst({
      where: { id: currentId, organizationId, deletedAt: null },
      select: { id: true, managerId: true },
    });
    if (!manager) {
      if (currentId === managerId) throw notFound("EMPLOYEE_NOT_FOUND", "Manager employee not found");
      break;
    }
    currentId = manager.managerId;
  }
}

async function validateRelations(
  tx: Prisma.TransactionClient,
  organizationId: string,
  input: EmployeeRelationInput,
  employeeId?: string,
): Promise<void> {
  if (input.departmentId) await assertDepartmentExists(tx, organizationId, input.departmentId);
  if (input.designationId) await assertDesignationExists(tx, organizationId, input.designationId);
  if (input.shiftId) await assertShiftExists(tx, organizationId, input.shiftId);
  if (input.managerId) await assertManagerValid(tx, organizationId, input.managerId, employeeId);
  if (input.userId) await assertUserLinkable(tx, organizationId, input.userId, employeeId);
}

function validateDateRange(
  dateOfBirth: Date | null | undefined,
  dateOfJoining: Date,
  dateOfLeaving: Date | null | undefined,
): void {
  if (dateOfLeaving && dateOfLeaving.getTime() < dateOfJoining.getTime()) {
    throw badRequest("EMPLOYEE_INVALID_DATE_RANGE", "Date of leaving cannot be before date of joining");
  }
  if (dateOfBirth && dateOfBirth.getTime() > dateOfJoining.getTime()) {
    throw badRequest("EMPLOYEE_INVALID_DATE_RANGE", "Date of birth cannot be after date of joining");
  }
}

async function findScopedEmployee(
  auth: AuthContext | undefined,
  organizationId: string,
  employeeId: string,
  select: Prisma.EmployeeSelect = { id: true },
): Promise<{ id: string }> {
  const scopeWhere = buildEmployeeScopeWhere(auth);
  const employee = await prisma.employee.findFirst({
    where: {
      AND: [
        { id: employeeId, organizationId, deletedAt: null },
        ...(scopeWhere ? [scopeWhere] : []),
      ],
    },
    select,
  });
  if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
  return employee as { id: string };
}

export async function listEmployees(
  auth: AuthContext | undefined,
  query: ListEmployeesQuery,
): Promise<EmployeeListResult> {
  const organizationId = requireOrganizationId(auth);
  const conditions: Prisma.EmployeeWhereInput[] = [{ organizationId, deletedAt: null }];
  const scopeWhere = buildEmployeeScopeWhere(auth);
  if (scopeWhere) conditions.push(scopeWhere);
  if (query.search) {
    conditions.push({
      OR: [
        { firstName: { contains: query.search, mode: "insensitive" } },
        { lastName: { contains: query.search, mode: "insensitive" } },
        { employeeCode: { contains: query.search, mode: "insensitive" } },
        { email: { contains: query.search, mode: "insensitive" } },
      ],
    });
  }
  if (query.departmentId) conditions.push({ departmentId: query.departmentId });
  if (query.designationId) conditions.push({ designationId: query.designationId });
  if (query.managerId) conditions.push({ managerId: query.managerId });
  if (query.employmentStatus) conditions.push({ employmentStatus: query.employmentStatus });
  if (query.employmentType) conditions.push({ employmentType: query.employmentType });

  const where: Prisma.EmployeeWhereInput = { AND: conditions };
  const orderBy: Prisma.EmployeeOrderByWithRelationInput = { [query.sortBy]: query.sortOrder };
  const [employees, total] = await Promise.all([
    prisma.employee.findMany({
      where,
      include: employeeInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.employee.count({ where }),
  ]);
  return { items: employees.map(toEmployeeView), total };
}

export async function getEmployee(auth: AuthContext | undefined, employeeId: string): Promise<EmployeeView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const scopeWhere = buildEmployeeScopeWhere(actor);
  const employee = await prisma.employee.findFirst({
    where: {
      AND: [
        { id: employeeId, organizationId, deletedAt: null },
        ...(scopeWhere ? [scopeWhere] : []),
      ],
    },
    include: employeeInclude,
  });
  if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
  return toEmployeeView(employee);
}

export async function getMyEmployee(auth: AuthContext | undefined): Promise<EmployeeView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  if (!actor.employeeId) throw notFound("EMPLOYEE_NOT_FOUND", "No employee profile is linked to this account");
  const employee = await prisma.employee.findFirst({
    where: { id: actor.employeeId, organizationId, deletedAt: null },
    include: employeeInclude,
  });
  if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "No employee profile is linked to this account");
  return toEmployeeView(employee);
}

export async function createEmployee(
  auth: AuthContext | undefined,
  input: CreateEmployeeInput,
  meta: RequestMeta,
): Promise<EmployeeView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  validateDateRange(input.dateOfBirth, input.dateOfJoining, input.dateOfLeaving);

  const created = await runTransaction(async (tx) => {
    const duplicate = await tx.employee.findUnique({
      where: { organizationId_employeeCode: { organizationId, employeeCode: input.employeeCode } },
      select: { id: true },
    });
    if (duplicate) throw conflict("EMPLOYEE_CODE_TAKEN", "An employee with this code already exists");
    await validateRelations(tx, organizationId, input);
    if (countsAsActiveEmployee(input.employmentStatus)) {
      await assertEmployeeLimit(tx, organizationId);
    }

    const employee = await tx.employee.create({
      data: {
        organizationId,
        employeeCode: input.employeeCode,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email ?? null,
        phone: input.phone ?? null,
        dateOfBirth: input.dateOfBirth ?? null,
        gender: input.gender ?? null,
        dateOfJoining: input.dateOfJoining,
        dateOfLeaving: input.dateOfLeaving ?? null,
        employmentStatus: input.employmentStatus,
        employmentType: input.employmentType,
        departmentId: input.departmentId ?? null,
        designationId: input.designationId ?? null,
        managerId: input.managerId ?? null,
        shiftId: input.shiftId ?? null,
        userId: input.userId ?? null,
        address: input.address ?? null,
        city: input.city ?? null,
        state: input.state ?? null,
        country: input.country ?? null,
        postalCode: input.postalCode ?? null,
        emergencyContactName: input.emergencyContactName ?? null,
        emergencyContactPhone: input.emergencyContactPhone ?? null,
      },
      include: employeeInclude,
    });

    await tx.employmentHistory.create({
      data: {
        organizationId,
        employeeId: employee.id,
        eventType: "HIRED",
        title: "Hired",
        description: "Employee record created",
        effectiveDate: input.dateOfJoining,
        newValue: snapshotEmployee({
          employeeCode: employee.employeeCode,
          departmentId: employee.departmentId,
          designationId: employee.designationId,
          managerId: employee.managerId,
          employmentStatus: employee.employmentStatus,
          employmentType: employee.employmentType,
        }),
        createdByUserId: actor.userId,
      },
    });

    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "EMPLOYEE_CREATED",
      entityType: "Employee",
      entityId: employee.id,
      metadata: { employeeCode: employee.employeeCode },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return employee;
  });
  return toEmployeeView(created);
}

function buildUpdateHistory(
  target: {
    departmentId: string | null;
    designationId: string | null;
    managerId: string | null;
    employmentStatus: string;
    employmentType: string;
  },
  input: UpdateEmployeeInput,
): PendingHistory[] {
  const entries: PendingHistory[] = [];
  if (input.departmentId !== undefined && input.departmentId !== target.departmentId) {
    entries.push({
      eventType: "DEPARTMENT_CHANGE",
      title: "Department changed",
      description: null,
      oldValue: { departmentId: target.departmentId },
      newValue: { departmentId: input.departmentId },
    });
  }
  if (input.designationId !== undefined && input.designationId !== target.designationId) {
    entries.push({
      eventType: "DESIGNATION_CHANGE",
      title: "Designation changed",
      description: null,
      oldValue: { designationId: target.designationId },
      newValue: { designationId: input.designationId },
    });
  }
  if (input.managerId !== undefined && input.managerId !== target.managerId) {
    entries.push({
      eventType: "MANAGER_CHANGE",
      title: "Manager changed",
      description: null,
      oldValue: { managerId: target.managerId },
      newValue: { managerId: input.managerId },
    });
  }
  if (input.employmentStatus !== undefined && input.employmentStatus !== target.employmentStatus) {
    const eventType: EmploymentEventType =
      input.employmentStatus === "TERMINATED"
        ? "TERMINATED"
        : target.employmentStatus === "TERMINATED"
          ? "REHIRED"
          : "STATUS_CHANGE";
    entries.push({
      eventType,
      title:
        eventType === "TERMINATED"
          ? "Employment terminated"
          : eventType === "REHIRED"
            ? "Employee rehired"
            : "Employment status changed",
      description: null,
      oldValue: { employmentStatus: target.employmentStatus },
      newValue: { employmentStatus: input.employmentStatus },
    });
  }
  if (input.employmentType !== undefined && input.employmentType !== target.employmentType) {
    entries.push({
      eventType: "OTHER",
      title: "Employment type changed",
      description: null,
      oldValue: { employmentType: target.employmentType },
      newValue: { employmentType: input.employmentType },
    });
  }
  return entries;
}

export async function updateEmployee(
  auth: AuthContext | undefined,
  employeeId: string,
  input: UpdateEmployeeInput,
  meta: RequestMeta,
): Promise<EmployeeView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const effectiveDate = input.effectiveDate ?? startOfUtcDay();

  const updated = await runTransaction(async (tx) => {
    const target = await tx.employee.findFirst({
      where: { id: employeeId, organizationId, deletedAt: null },
    });
    if (!target) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");

    if (input.employeeCode !== undefined && input.employeeCode !== target.employeeCode) {
      const duplicate = await tx.employee.findFirst({
        where: { organizationId, employeeCode: input.employeeCode, id: { not: employeeId } },
        select: { id: true },
      });
      if (duplicate) throw conflict("EMPLOYEE_CODE_TAKEN", "An employee with this code already exists");
    }
    await validateRelations(tx, organizationId, input, employeeId);

    const resultingJoining = input.dateOfJoining ?? target.dateOfJoining;
    const rehired = input.employmentStatus !== undefined && input.employmentStatus !== "TERMINATED" && target.employmentStatus === "TERMINATED";
    const autoLeavingDate =
      input.employmentStatus === "TERMINATED" &&
      input.dateOfLeaving === undefined &&
      target.dateOfLeaving === null
        ? effectiveDate
        : undefined;
    const clearLeavingDate = rehired && input.dateOfLeaving === undefined;
    const resultingLeaving =
      input.dateOfLeaving !== undefined
        ? input.dateOfLeaving
        : autoLeavingDate !== undefined
          ? autoLeavingDate
          : clearLeavingDate
            ? null
            : target.dateOfLeaving;
    const resultingBirth = input.dateOfBirth !== undefined ? input.dateOfBirth : target.dateOfBirth;
    validateDateRange(resultingBirth, resultingJoining, resultingLeaving);

    const wasActive = countsAsActiveEmployee(target.employmentStatus);
    const willBeActive = countsAsActiveEmployee(input.employmentStatus ?? target.employmentStatus);
    if (!wasActive && willBeActive) {
      await assertEmployeeLimit(tx, organizationId);
    }

    const historyEntries = buildUpdateHistory(target, input);

    const employee = await tx.employee.update({
      where: { id: target.id },
      data: {
        ...(input.employeeCode !== undefined ? { employeeCode: input.employeeCode } : {}),
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth } : {}),
        ...(input.gender !== undefined ? { gender: input.gender } : {}),
        ...(input.dateOfJoining !== undefined ? { dateOfJoining: input.dateOfJoining } : {}),
        ...(input.dateOfLeaving !== undefined
          ? { dateOfLeaving: input.dateOfLeaving }
          : autoLeavingDate !== undefined
            ? { dateOfLeaving: autoLeavingDate }
            : clearLeavingDate
              ? { dateOfLeaving: null }
              : {}),
        ...(input.employmentStatus !== undefined ? { employmentStatus: input.employmentStatus } : {}),
        ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
        ...(input.designationId !== undefined ? { designationId: input.designationId } : {}),
        ...(input.managerId !== undefined ? { managerId: input.managerId } : {}),
        ...(input.shiftId !== undefined ? { shiftId: input.shiftId } : {}),
        ...(input.userId !== undefined ? { userId: input.userId } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.state !== undefined ? { state: input.state } : {}),
        ...(input.country !== undefined ? { country: input.country } : {}),
        ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
        ...(input.emergencyContactName !== undefined ? { emergencyContactName: input.emergencyContactName } : {}),
        ...(input.emergencyContactPhone !== undefined ? { emergencyContactPhone: input.emergencyContactPhone } : {}),
      },
      include: employeeInclude,
    });

    if (historyEntries.length > 0) {
      await tx.employmentHistory.createMany({
        data: historyEntries.map((entry) => ({
          organizationId,
          employeeId: employee.id,
          eventType: entry.eventType,
          title: entry.title,
          description: entry.description,
          effectiveDate,
          oldValue: entry.oldValue,
          newValue: entry.newValue,
          createdByUserId: actor.userId,
        })),
      });
    }

    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "EMPLOYEE_UPDATED",
      entityType: "Employee",
      entityId: employee.id,
      metadata: { fields: Object.keys(input).filter((key) => key !== "effectiveDate") },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return employee;
  });
  return toEmployeeView(updated);
}

export async function deleteEmployee(
  auth: AuthContext | undefined,
  employeeId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const target = await tx.employee.findFirst({
      where: { id: employeeId, organizationId, deletedAt: null },
      select: { id: true, employeeCode: true },
    });
    if (!target) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");

    await tx.employee.update({
      where: { id: target.id },
      data: { deletedAt: new Date() },
    });
    await tx.department.updateMany({
      where: { organizationId, managerId: target.id },
      data: { managerId: null },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "EMPLOYEE_DELETED",
      entityType: "Employee",
      entityId: target.id,
      metadata: { employeeCode: target.employeeCode },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}

export async function listEmployeeHistory(
  auth: AuthContext | undefined,
  employeeId: string,
  query: ListEmployeeHistoryQuery,
): Promise<EmployeeHistoryListResult> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await findScopedEmployee(actor, organizationId, employeeId);

  const where: Prisma.EmploymentHistoryWhereInput = { organizationId, employeeId };
  const [history, total] = await Promise.all([
    prisma.employmentHistory.findMany({
      where,
      include: historyInclude,
      orderBy: [{ effectiveDate: query.sortOrder }, { createdAt: query.sortOrder }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.employmentHistory.count({ where }),
  ]);
  return { items: history.map(toEmploymentHistoryView), total };
}

export async function createEmployeeHistory(
  auth: AuthContext | undefined,
  employeeId: string,
  input: CreateEmployeeHistoryInput,
  meta: RequestMeta,
): Promise<EmploymentHistoryView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const created = await runTransaction(async (tx) => {
    const employee = await tx.employee.findFirst({
      where: { id: employeeId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");

    const history = await tx.employmentHistory.create({
      data: {
        organizationId,
        employeeId: employee.id,
        eventType: input.eventType,
        title: input.title,
        description: input.description ?? null,
        effectiveDate: input.effectiveDate,
        ...(input.oldValue !== undefined ? { oldValue: input.oldValue } : {}),
        ...(input.newValue !== undefined ? { newValue: input.newValue } : {}),
        createdByUserId: actor.userId,
      },
      include: historyInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "EMPLOYMENT_HISTORY_CREATED",
      entityType: "EmploymentHistory",
      entityId: history.id,
      metadata: { employeeId: employee.id, eventType: history.eventType },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return history;
  });
  return toEmploymentHistoryView(created);
}
