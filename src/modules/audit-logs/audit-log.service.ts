import type { Prisma } from "../../generated/prisma/client.js";
import { addUtcDays } from "../../lib/date.js";
import { notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import type { AuthContext } from "../auth/auth.interface.js";
import type { AuditLogListResult, AuditLogView } from "./audit-log.interface.js";
import { auditLogInclude, toAuditLogView } from "./audit-log.interface.js";
import type { ListAuditLogsQuery } from "./audit-log.validation.js";

function requireAuditLogOrganization(auth: AuthContext | undefined): string {
  if (!auth) {
    throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  }
  return requireOrganizationId(auth);
}

export async function listAuditLogs(
  auth: AuthContext | undefined,
  query: ListAuditLogsQuery,
): Promise<AuditLogListResult> {
  const organizationId = requireAuditLogOrganization(auth);
  const conditions: Prisma.AuditLogWhereInput[] = [{ organizationId }];
  if (query.action) conditions.push({ action: query.action });
  if (query.entityType) conditions.push({ entityType: query.entityType });
  if (query.entityId) conditions.push({ entityId: query.entityId });
  if (query.actorUserId) conditions.push({ actorUserId: query.actorUserId });
  if (query.search) {
    conditions.push({
      OR: [
        { action: { contains: query.search, mode: "insensitive" } },
        { entityType: { contains: query.search, mode: "insensitive" } },
        { entityId: { contains: query.search, mode: "insensitive" } },
        { userAgent: { contains: query.search, mode: "insensitive" } },
        {
          actor: {
            is: {
              OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { email: { contains: query.search, mode: "insensitive" } },
              ],
            },
          },
        },
      ],
    });
  }
  if (query.from || query.to) {
    conditions.push({
      createdAt: {
        ...(query.from ? { gte: query.from } : {}),
        ...(query.to ? { lt: addUtcDays(query.to, 1) } : {}),
      },
    });
  }
  const where: Prisma.AuditLogWhereInput = { AND: conditions };
  const orderBy: Prisma.AuditLogOrderByWithRelationInput[] =
    query.sortBy === "action"
      ? [{ action: query.sortOrder }, { createdAt: "desc" }]
      : query.sortBy === "entityType"
        ? [{ entityType: query.sortOrder }, { createdAt: "desc" }]
        : [{ createdAt: query.sortOrder }];

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: auditLogInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.auditLog.count({ where }),
  ]);
  return { items: logs.map(toAuditLogView), total };
}

export async function getAuditLog(
  auth: AuthContext | undefined,
  auditLogId: string,
): Promise<AuditLogView> {
  const organizationId = requireAuditLogOrganization(auth);
  const log = await prisma.auditLog.findFirst({
    where: { id: auditLogId, organizationId },
    include: auditLogInclude,
  });
  if (!log) throw notFound("AUDIT_LOG_NOT_FOUND", "Audit log not found");
  return toAuditLogView(log);
}
