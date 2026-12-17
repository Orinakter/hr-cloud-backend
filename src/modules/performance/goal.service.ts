import type { GoalStatus, Prisma } from "../../generated/prisma/client.js";
import { PERMISSIONS } from "../../config/permissions.js";
import { writeAuditLog } from "../../lib/audit.js";
import { badRequest, conflict, notFound } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { GoalView } from "./performance.interface.js";
import { goalInclude, toGoalView } from "./performance.interface.js";
import {
  buildScopedEmployeeWhere,
  requirePerformanceActor,
  resolveEmployeeInScope,
} from "./performance.scope.js";
import type {
  CreateGoalInput,
  ListGoalsQuery,
  MyGoalsQuery,
  UpdateGoalInput,
  UpdateGoalProgressInput,
} from "./performance.validation.js";

export interface GoalListResult {
  items: GoalView[];
  total: number;
}

function deriveStatusFromProgress(progress: number): GoalStatus {
  if (progress >= 100) return "COMPLETED";
  if (progress > 0) return "IN_PROGRESS";
  return "NOT_STARTED";
}

function normalizeGoalState(
  progressInput: number | undefined,
  statusInput: GoalStatus | undefined,
  existing?: { progress: number; status: GoalStatus },
): { progress: number; status: GoalStatus } {
  let progress = progressInput ?? existing?.progress ?? 0;
  let status: GoalStatus = statusInput ?? (existing ? existing.status : deriveStatusFromProgress(progress));

  if (progressInput !== undefined && statusInput === undefined) {
    status = deriveStatusFromProgress(progress);
  } else if (statusInput === "COMPLETED") {
    progress = 100;
  } else if (statusInput === "NOT_STARTED" && progressInput === undefined) {
    progress = 0;
  } else if (statusInput === "NOT_STARTED" && progress > 0) {
    status = "IN_PROGRESS";
  }
  if (status !== "CANCELLED" && progress >= 100) status = "COMPLETED";
  return { progress, status };
}

export async function listGoals(
  auth: AuthContext | undefined,
  query: ListGoalsQuery,
): Promise<GoalListResult> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const employeeWhere: Prisma.EmployeeWhereInput = buildScopedEmployeeWhere(actor);
  if (query.departmentId) employeeWhere.departmentId = query.departmentId;

  const where: Prisma.GoalWhereInput = {
    organizationId,
    employee: employeeWhere,
    ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { description: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const orderBy: Prisma.GoalOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { createdAt: "desc" },
  ];
  const [goals, total] = await Promise.all([
    prisma.goal.findMany({
      where,
      include: goalInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.goal.count({ where }),
  ]);
  return { items: goals.map(toGoalView), total };
}

export async function listMyGoals(
  auth: AuthContext | undefined,
  query: MyGoalsQuery,
): Promise<GoalListResult> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view goals");
  }
  const where: Prisma.GoalWhereInput = {
    organizationId,
    employeeId: actor.employeeId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { description: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [goals, total] = await Promise.all([
    prisma.goal.findMany({
      where,
      include: goalInclude,
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.goal.count({ where }),
  ]);
  return { items: goals.map(toGoalView), total };
}

export async function getGoal(
  auth: AuthContext | undefined,
  goalId: string,
): Promise<GoalView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const canReadAll = actor.permissions.includes(PERMISSIONS.PERFORMANCE_READ);
  if (canReadAll) {
    const goal = await prisma.goal.findFirst({
      where: {
        id: goalId,
        organizationId,
        employee: buildScopedEmployeeWhere(actor),
      },
      include: goalInclude,
    });
    if (!goal) throw notFound("PERFORMANCE_GOAL_NOT_FOUND", "Goal not found");
    return toGoalView(goal);
  }
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view goals");
  }
  const goal = await prisma.goal.findFirst({
    where: { id: goalId, organizationId, employeeId: actor.employeeId },
    include: goalInclude,
  });
  if (!goal) throw notFound("PERFORMANCE_GOAL_NOT_FOUND", "Goal not found");
  return toGoalView(goal);
}

export async function createGoal(
  auth: AuthContext | undefined,
  input: CreateGoalInput,
  meta: RequestMeta,
): Promise<GoalView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const state = normalizeGoalState(input.progress, input.status);
  const created = await runTransaction(async (tx) => {
    const employee = await resolveEmployeeInScope(tx, actor, input.employeeId);
    const goal = await tx.goal.create({
      data: {
        organizationId,
        employeeId: employee.id,
        title: input.title,
        description: input.description ?? null,
        dueDate: input.dueDate ?? null,
        status: state.status,
        progress: state.progress,
        createdByUserId: actor.userId,
      },
      include: goalInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_GOAL_CREATED",
      entityType: "Goal",
      entityId: goal.id,
      metadata: { employeeId: employee.id, title: goal.title, status: goal.status },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return goal;
  });
  return toGoalView(created);
}

export async function updateGoal(
  auth: AuthContext | undefined,
  goalId: string,
  input: UpdateGoalInput,
  meta: RequestMeta,
): Promise<GoalView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.goal.findFirst({
      where: { id: goalId, organizationId },
      select: { id: true, employeeId: true, progress: true, status: true, title: true },
    });
    if (!existing) throw notFound("PERFORMANCE_GOAL_NOT_FOUND", "Goal not found");
    await resolveEmployeeInScope(tx, actor, existing.employeeId);
    const state = normalizeGoalState(input.progress, input.status, {
      progress: existing.progress,
      status: existing.status,
    });

    const goal = await tx.goal.update({
      where: { id: goalId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        status: state.status,
        progress: state.progress,
      },
      include: goalInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_GOAL_UPDATED",
      entityType: "Goal",
      entityId: goalId,
      metadata: { employeeId: existing.employeeId, fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return goal;
  });
  return toGoalView(updated);
}

export async function updateGoalProgress(
  auth: AuthContext | undefined,
  goalId: string,
  input: UpdateGoalProgressInput,
  meta: RequestMeta,
): Promise<GoalView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to update goals");
  }
  const employeeId = actor.employeeId;
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.goal.findFirst({
      where: { id: goalId, organizationId, employeeId },
      select: { id: true, employeeId: true, status: true, progress: true },
    });
    if (!existing) throw notFound("PERFORMANCE_GOAL_NOT_FOUND", "Goal not found");
    if (existing.status === "CANCELLED") {
      throw conflict("PERFORMANCE_GOAL_INVALID_STATE", "Cancelled goals cannot be updated", {
        status: existing.status,
      });
    }
    const status = deriveStatusFromProgress(input.progress);
    const goal = await tx.goal.update({
      where: { id: goalId },
      data: { progress: input.progress, status },
      include: goalInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_GOAL_PROGRESS_UPDATED",
      entityType: "Goal",
      entityId: goalId,
      metadata: {
        employeeId: existing.employeeId,
        previousProgress: existing.progress,
        progress: input.progress,
        status,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return goal;
  });
  return toGoalView(updated);
}

export async function deleteGoal(
  auth: AuthContext | undefined,
  goalId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.goal.findFirst({
      where: { id: goalId, organizationId },
      select: { id: true, employeeId: true, title: true },
    });
    if (!existing) throw notFound("PERFORMANCE_GOAL_NOT_FOUND", "Goal not found");
    await resolveEmployeeInScope(tx, actor, existing.employeeId);
    await tx.goal.delete({ where: { id: goalId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_GOAL_DELETED",
      entityType: "Goal",
      entityId: goalId,
      metadata: { employeeId: existing.employeeId, title: existing.title },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
