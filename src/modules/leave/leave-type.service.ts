import type { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { LeaveTypeView } from "./leave.interface.js";
import { toLeaveTypeView } from "./leave.interface.js";
import type {
  CreateLeaveTypeInput,
  ListLeaveTypesQuery,
  UpdateLeaveTypeInput,
} from "./leave.validation.js";

export interface LeaveTypeListResult {
  items: LeaveTypeView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export async function listLeaveTypes(
  auth: AuthContext | undefined,
  query: ListLeaveTypesQuery,
): Promise<LeaveTypeListResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.LeaveTypeWhereInput = {
    organizationId,
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { code: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
  };
  const orderBy: Prisma.LeaveTypeOrderByWithRelationInput = { [query.sortBy]: query.sortOrder };
  const [leaveTypes, total] = await Promise.all([
    prisma.leaveType.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.leaveType.count({ where }),
  ]);
  return { items: leaveTypes.map(toLeaveTypeView), total };
}

export async function getLeaveType(auth: AuthContext | undefined, leaveTypeId: string): Promise<LeaveTypeView> {
  const organizationId = requireOrganizationId(auth);
  const leaveType = await prisma.leaveType.findFirst({
    where: { id: leaveTypeId, organizationId },
  });
  if (!leaveType) throw notFound("LEAVE_TYPE_NOT_FOUND", "Leave type not found");
  return toLeaveTypeView(leaveType);
}

export async function createLeaveType(
  auth: AuthContext | undefined,
  input: CreateLeaveTypeInput,
  meta: RequestMeta,
): Promise<LeaveTypeView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const created = await runTransaction(async (tx) => {
    const duplicateCode = await tx.leaveType.findUnique({
      where: { organizationId_code: { organizationId, code: input.code } },
      select: { id: true },
    });
    if (duplicateCode) throw conflict("LEAVE_TYPE_CODE_TAKEN", "A leave type with this code already exists");
    const duplicateName = await tx.leaveType.findUnique({
      where: { organizationId_name: { organizationId, name: input.name } },
      select: { id: true },
    });
    if (duplicateName) throw conflict("LEAVE_TYPE_NAME_TAKEN", "A leave type with this name already exists");

    const leaveType = await tx.leaveType.create({
      data: {
        organizationId,
        name: input.name,
        code: input.code,
        description: input.description ?? null,
        defaultAnnualDays: input.defaultAnnualDays,
        isPaid: input.isPaid,
        requiresApproval: input.requiresApproval,
        isActive: input.isActive,
      },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "LEAVE_TYPE_CREATED",
      entityType: "LeaveType",
      entityId: leaveType.id,
      metadata: { name: leaveType.name, code: leaveType.code },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return leaveType;
  });
  return toLeaveTypeView(created);
}

export async function updateLeaveType(
  auth: AuthContext | undefined,
  leaveTypeId: string,
  input: UpdateLeaveTypeInput,
  meta: RequestMeta,
): Promise<LeaveTypeView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.leaveType.findFirst({
      where: { id: leaveTypeId, organizationId },
      select: { id: true, name: true, code: true },
    });
    if (!existing) throw notFound("LEAVE_TYPE_NOT_FOUND", "Leave type not found");

    if (input.code !== undefined && input.code !== existing.code) {
      const duplicate = await tx.leaveType.findFirst({
        where: { organizationId, code: input.code, id: { not: leaveTypeId } },
        select: { id: true },
      });
      if (duplicate) throw conflict("LEAVE_TYPE_CODE_TAKEN", "A leave type with this code already exists");
    }
    if (input.name !== undefined && input.name !== existing.name) {
      const duplicate = await tx.leaveType.findFirst({
        where: { organizationId, name: input.name, id: { not: leaveTypeId } },
        select: { id: true },
      });
      if (duplicate) throw conflict("LEAVE_TYPE_NAME_TAKEN", "A leave type with this name already exists");
    }

    const leaveType = await tx.leaveType.update({
      where: { id: leaveTypeId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.defaultAnnualDays !== undefined ? { defaultAnnualDays: input.defaultAnnualDays } : {}),
        ...(input.isPaid !== undefined ? { isPaid: input.isPaid } : {}),
        ...(input.requiresApproval !== undefined ? { requiresApproval: input.requiresApproval } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "LEAVE_TYPE_UPDATED",
      entityType: "LeaveType",
      entityId: leaveTypeId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return leaveType;
  });
  return toLeaveTypeView(updated);
}

export async function deleteLeaveType(
  auth: AuthContext | undefined,
  leaveTypeId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.leaveType.findFirst({
      where: { id: leaveTypeId, organizationId },
      select: { id: true, name: true, code: true },
    });
    if (!existing) throw notFound("LEAVE_TYPE_NOT_FOUND", "Leave type not found");

    const requests = await tx.leaveRequest.count({ where: { organizationId, leaveTypeId } });
    if (requests > 0) {
      throw conflict("LEAVE_TYPE_IN_USE", "Leave type cannot be deleted while leave requests reference it", {
        requestCount: requests,
      });
    }

    await tx.leaveType.delete({ where: { id: leaveTypeId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "LEAVE_TYPE_DELETED",
      entityType: "LeaveType",
      entityId: leaveTypeId,
      metadata: { name: existing.name, code: existing.code },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
