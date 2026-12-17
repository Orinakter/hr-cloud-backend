import type { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { ShiftView } from "./shift.interface.js";
import { shiftInclude, toShiftView } from "./shift.interface.js";
import type { CreateShiftInput, ListShiftsQuery, UpdateShiftInput } from "./shift.validation.js";

export interface ShiftListResult {
  items: ShiftView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export async function listShifts(
  auth: AuthContext | undefined,
  query: ListShiftsQuery,
): Promise<ShiftListResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.ShiftWhereInput = {
    organizationId,
    ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
  };
  const orderBy: Prisma.ShiftOrderByWithRelationInput = { [query.sortBy]: query.sortOrder };
  const [shifts, total] = await Promise.all([
    prisma.shift.findMany({
      where,
      include: shiftInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.shift.count({ where }),
  ]);
  return { items: shifts.map(toShiftView), total };
}

export async function getShift(auth: AuthContext | undefined, shiftId: string): Promise<ShiftView> {
  const organizationId = requireOrganizationId(auth);
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, organizationId },
    include: shiftInclude,
  });
  if (!shift) throw notFound("SHIFT_NOT_FOUND", "Shift not found");
  return toShiftView(shift);
}

export async function createShift(
  auth: AuthContext | undefined,
  input: CreateShiftInput,
  meta: RequestMeta,
): Promise<ShiftView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const created = await runTransaction(async (tx) => {
    const duplicate = await tx.shift.findUnique({
      where: { organizationId_name: { organizationId, name: input.name } },
      select: { id: true },
    });
    if (duplicate) throw conflict("SHIFT_NAME_TAKEN", "A shift with this name already exists");

    const shift = await tx.shift.create({
      data: {
        organizationId,
        name: input.name,
        startTime: input.startTime,
        endTime: input.endTime,
        breakMinutes: input.breakMinutes,
        graceMinutes: input.graceMinutes,
        workingDays: Array.from(new Set(input.workingDays)).sort((a, b) => a - b),
        isActive: input.isActive,
      },
      include: shiftInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "SHIFT_CREATED",
      entityType: "Shift",
      entityId: shift.id,
      metadata: { name: shift.name },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return shift;
  });
  return toShiftView(created);
}

export async function updateShift(
  auth: AuthContext | undefined,
  shiftId: string,
  input: UpdateShiftInput,
  meta: RequestMeta,
): Promise<ShiftView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.shift.findFirst({
      where: { id: shiftId, organizationId },
      select: { id: true, name: true },
    });
    if (!existing) throw notFound("SHIFT_NOT_FOUND", "Shift not found");
    if (input.name !== undefined && input.name !== existing.name) {
      const duplicate = await tx.shift.findFirst({
        where: { organizationId, name: input.name, id: { not: shiftId } },
        select: { id: true },
      });
      if (duplicate) throw conflict("SHIFT_NAME_TAKEN", "A shift with this name already exists");
    }

    const shift = await tx.shift.update({
      where: { id: shiftId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.startTime !== undefined ? { startTime: input.startTime } : {}),
        ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
        ...(input.breakMinutes !== undefined ? { breakMinutes: input.breakMinutes } : {}),
        ...(input.graceMinutes !== undefined ? { graceMinutes: input.graceMinutes } : {}),
        ...(input.workingDays !== undefined
          ? { workingDays: Array.from(new Set(input.workingDays)).sort((a, b) => a - b) }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: shiftInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "SHIFT_UPDATED",
      entityType: "Shift",
      entityId: shiftId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return shift;
  });
  return toShiftView(updated);
}

export async function deleteShift(
  auth: AuthContext | undefined,
  shiftId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.shift.findFirst({
      where: { id: shiftId, organizationId },
      select: { id: true, name: true },
    });
    if (!existing) throw notFound("SHIFT_NOT_FOUND", "Shift not found");

    const assigned = await tx.employee.count({
      where: { organizationId, shiftId, deletedAt: null },
    });
    if (assigned > 0) {
      throw conflict("SHIFT_IN_USE", "Shift cannot be deleted while employees are assigned to it", {
        employeeCount: assigned,
      });
    }

    await tx.shift.delete({ where: { id: shiftId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "SHIFT_DELETED",
      entityType: "Shift",
      entityId: shiftId,
      metadata: { name: existing.name },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
