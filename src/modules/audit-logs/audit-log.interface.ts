import type { Prisma } from "../../generated/prisma/client.js";

export const auditLogInclude = {
  actor: { select: { id: true, name: true, email: true, role: true } },
} satisfies Prisma.AuditLogInclude;

export type AuditLogWithActor = Prisma.AuditLogGetPayload<{
  include: typeof auditLogInclude;
}>;

export interface AuditLogActorSummary {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface AuditLogView {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Prisma.JsonValue | null;
  ip: string | null;
  userAgent: string | null;
  actorUserId: string | null;
  actor: AuditLogActorSummary | null;
  createdAt: string;
}

export interface AuditLogListResult {
  items: AuditLogView[];
  total: number;
}

export function toAuditLogView(log: AuditLogWithActor): AuditLogView {
  return {
    id: log.id,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId,
    metadata: log.metadata,
    ip: log.ip,
    userAgent: log.userAgent,
    actorUserId: log.actorUserId,
    actor: log.actor,
    createdAt: log.createdAt.toISOString(),
  };
}
