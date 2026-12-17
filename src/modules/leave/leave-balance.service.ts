import { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { badRequest, conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { LeaveBalanceView } from "./leave.interface.js";
import { leaveBalanceInclude, toLeaveBalanceView } from "./leave.interface.js";
import type {
  InitializeBalancesInput,
  ListBalancesQuery,
  MyBalancesQuery,
  UpsertBalanceInput,
} from "./leave.validation.js";

export interface LeaveBalanceListResult {
  items: LeaveBalanceView[];
  total: number;
}

export interface InitializeBalancesResult {
  year: number;
  created: number;
  employeeCount: number;
  leaveTypeCount: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export async function listBalances(
  auth: AuthContext | undefined,
  query: ListBalancesQuery,
): Promise<LeaveBalanceListResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.LeaveBalanceWhereInput = {
    organizationId,
    employee: { deletedAt: null },
    ...(query.year ? { year: query.year } : {}),
    ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    ...(query.leaveTypeId ? { leaveTypeId: query.leaveTypeId } : {}),
  };
  const [balances, total] = await Promise.all([
    prisma.leaveBalance.findMany({
      where,
      include: leaveBalanceInclude,
      orderBy: [{ year: "desc" }, { employee: { employeeCode: "asc" } }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.leaveBalance.count({ where }),
  ]);
  return { items: balances.map(toLeaveBalanceView), total };
}

export async function listMyBalances(
  auth: AuthContext | undefined,
  query: MyBalancesQuery,
): Promise<LeaveBalanceListResult> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view leave balances");
  }
  const year = query.year ?? new Date().getUTCFullYear();
  const where: Prisma.LeaveBalanceWhereInput = {
    organizationId,
    employeeId: actor.employeeId,
    year,
    employee: { deletedAt: null },
  };
  const balances = await prisma.leaveBalance.findMany({
    where,
    include: leaveBalanceInclude,
    orderBy: { leaveType: { name: "asc" } },
  });
  return { items: balances.map(toLeaveBalanceView), total: balances.length };
}

export async function upsertBalance(
  auth: AuthContext | undefined,
  input: UpsertBalanceInput,
  meta: RequestMeta,
): Promise<LeaveBalanceView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const balance = await runTransaction(async (tx) => {
    const employee = await tx.employee.findFirst({
      where: { id: input.employeeId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
    const leaveType = await tx.leaveType.findFirst({
      where: { id: input.leaveTypeId, organizationId },
      select: { id: true, name: true },
    });
    if (!leaveType) throw notFound("LEAVE_TYPE_NOT_FOUND", "Leave type not found");

    const allocated = new Prisma.Decimal(input.allocatedDays);
    const existing = await tx.leaveBalance.findUnique({
      where: {
        organizationId_employeeId_leaveTypeId_year: {
          organizationId,
          employeeId: input.employeeId,
          leaveTypeId: input.leaveTypeId,
          year: input.year,
        },
      },
      select: { id: true, usedDays: true },
    });
    if (existing && allocated.lt(existing.usedDays)) {
      throw conflict(
        "LEAVE_BALANCE_BELOW_USED",
        "Allocated days cannot be lower than the already used days",
        { usedDays: Number(existing.usedDays), allocatedDays: input.allocatedDays },
      );
    }

    const saved = existing
      ? await tx.leaveBalance.update({
          where: { id: existing.id },
          data: { allocatedDays: allocated },
          include: leaveBalanceInclude,
        })
      : await tx.leaveBalance.create({
          data: {
            organizationId,
            employeeId: input.employeeId,
            leaveTypeId: input.leaveTypeId,
            year: input.year,
            allocatedDays: allocated,
          },
          include: leaveBalanceInclude,
        });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: existing ? "LEAVE_BALANCE_UPDATED" : "LEAVE_BALANCE_ALLOCATED",
      entityType: "LeaveBalance",
      entityId: saved.id,
      metadata: {
        employeeId: input.employeeId,
        leaveTypeId: input.leaveTypeId,
        year: input.year,
        allocatedDays: input.allocatedDays,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return saved;
  });
  return toLeaveBalanceView(balance);
}

export async function initializeBalances(
  auth: AuthContext | undefined,
  input: InitializeBalancesInput,
  meta: RequestMeta,
): Promise<InitializeBalancesResult> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const result = await runTransaction(async (tx) => {
    const [employees, leaveTypes] = await Promise.all([
      tx.employee.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true },
      }),
      tx.leaveType.findMany({
        where: { organizationId, isActive: true },
        select: { id: true, defaultAnnualDays: true },
      }),
    ]);
    if (employees.length === 0 || leaveTypes.length === 0) {
      return { year: input.year, created: 0, employeeCount: employees.length, leaveTypeCount: leaveTypes.length };
    }
    const data = employees.flatMap((employee) =>
      leaveTypes.map((leaveType) => ({
        organizationId,
        employeeId: employee.id,
        leaveTypeId: leaveType.id,
        year: input.year,
        allocatedDays: leaveType.defaultAnnualDays,
      })),
    );
    const created = await tx.leaveBalance.createMany({ data, skipDuplicates: true });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "LEAVE_BALANCES_INITIALIZED",
      entityType: "LeaveBalance",
      entityId: null,
      metadata: {
        year: input.year,
        created: created.count,
        employeeCount: employees.length,
        leaveTypeCount: leaveTypes.length,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return {
      year: input.year,
      created: created.count,
      employeeCount: employees.length,
      leaveTypeCount: leaveTypes.length,
    };
  });
  return result;
}
