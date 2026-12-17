import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "./prisma.js";

type AuditDelegate = Prisma.TransactionClient["auditLog"];

export interface AuditClient {
  auditLog: AuditDelegate;
}

export interface AuditLogInput {
  organizationId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ip?: string | null;
  userAgent?: string | null;
}

export async function writeAuditLog(client: AuditClient | typeof prisma, input: AuditLogInput): Promise<void> {
  const db: AuditClient = client;
  await db.auditLog.create({
    data: {
      organizationId: input.organizationId ?? null,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
}
