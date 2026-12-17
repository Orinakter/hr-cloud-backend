import type { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { formatDateOnly } from "../../lib/date.js";
import { conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { HolidayView } from "./holiday.interface.js";
import { toHolidayView } from "./holiday.interface.js";
import type { CreateHolidayInput, ListHolidaysQuery, UpdateHolidayInput } from "./holiday.validation.js";

export interface HolidayListResult {
  items: HolidayView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export async function listHolidays(
  auth: AuthContext | undefined,
  query: ListHolidaysQuery,
): Promise<HolidayListResult> {
  const organizationId = requireOrganizationId(auth);
  const conditions: Prisma.HolidayWhereInput[] = [{ organizationId }];
  if (query.year) {
    conditions.push({
      date: {
        gte: new Date(Date.UTC(query.year, 0, 1)),
        lte: new Date(Date.UTC(query.year, 11, 31)),
      },
    });
  }
  if (query.from || query.to) {
    conditions.push({
      date: {
        ...(query.from ? { gte: query.from } : {}),
        ...(query.to ? { lte: query.to } : {}),
      },
    });
  }
  if (query.search) {
    conditions.push({
      OR: [
        { name: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
      ],
    });
  }
  const where: Prisma.HolidayWhereInput = { AND: conditions };
  const [holidays, total] = await Promise.all([
    prisma.holiday.findMany({
      where,
      orderBy: [{ date: query.sortOrder }, { name: "asc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.holiday.count({ where }),
  ]);
  return { items: holidays.map(toHolidayView), total };
}

export async function getHoliday(auth: AuthContext | undefined, holidayId: string): Promise<HolidayView> {
  const organizationId = requireOrganizationId(auth);
  const holiday = await prisma.holiday.findFirst({ where: { id: holidayId, organizationId } });
  if (!holiday) throw notFound("HOLIDAY_NOT_FOUND", "Holiday not found");
  return toHolidayView(holiday);
}

export async function createHoliday(
  auth: AuthContext | undefined,
  input: CreateHolidayInput,
  meta: RequestMeta,
): Promise<HolidayView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const created = await runTransaction(async (tx) => {
    const duplicate = await tx.holiday.findUnique({
      where: {
        organizationId_name_date: { organizationId, name: input.name, date: input.date },
      },
      select: { id: true },
    });
    if (duplicate) throw conflict("HOLIDAY_EXISTS", "A holiday with this name and date already exists");

    const holiday = await tx.holiday.create({
      data: {
        organizationId,
        name: input.name,
        date: input.date,
        description: input.description ?? null,
        isOptional: input.isOptional,
      },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "HOLIDAY_CREATED",
      entityType: "Holiday",
      entityId: holiday.id,
      metadata: { name: holiday.name, date: formatDateOnly(holiday.date) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return holiday;
  });
  return toHolidayView(created);
}

export async function updateHoliday(
  auth: AuthContext | undefined,
  holidayId: string,
  input: UpdateHolidayInput,
  meta: RequestMeta,
): Promise<HolidayView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.holiday.findFirst({
      where: { id: holidayId, organizationId },
      select: { id: true, name: true, date: true },
    });
    if (!existing) throw notFound("HOLIDAY_NOT_FOUND", "Holiday not found");

    const nextName = input.name ?? existing.name;
    const nextDate = input.date ?? existing.date;
    if (input.name !== undefined || input.date !== undefined) {
      const duplicate = await tx.holiday.findFirst({
        where: {
          organizationId,
          name: nextName,
          date: nextDate,
          id: { not: holidayId },
        },
        select: { id: true },
      });
      if (duplicate) throw conflict("HOLIDAY_EXISTS", "A holiday with this name and date already exists");
    }

    const holiday = await tx.holiday.update({
      where: { id: holidayId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.date !== undefined ? { date: input.date } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.isOptional !== undefined ? { isOptional: input.isOptional } : {}),
      },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "HOLIDAY_UPDATED",
      entityType: "Holiday",
      entityId: holidayId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return holiday;
  });
  return toHolidayView(updated);
}

export async function deleteHoliday(
  auth: AuthContext | undefined,
  holidayId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.holiday.findFirst({
      where: { id: holidayId, organizationId },
      select: { id: true, name: true, date: true },
    });
    if (!existing) throw notFound("HOLIDAY_NOT_FOUND", "Holiday not found");

    await tx.holiday.delete({ where: { id: holidayId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "HOLIDAY_DELETED",
      entityType: "Holiday",
      entityId: holidayId,
      metadata: { name: existing.name, date: formatDateOnly(existing.date) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
