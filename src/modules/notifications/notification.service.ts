import type { Prisma } from "../../generated/prisma/client.js";
import { addUtcDays } from "../../lib/date.js";
import { notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import type { AuthContext } from "../auth/auth.interface.js";
import type { NotificationListResult, NotificationView } from "./notification.interface.js";
import { toNotificationView } from "./notification.interface.js";
import type { ListNotificationsQuery } from "./notification.validation.js";

interface NotificationActor {
  userId: string;
  organizationId: string;
}

function requireNotificationActor(auth: AuthContext | undefined): NotificationActor {
  if (!auth) {
    throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  }
  return {
    userId: auth.userId,
    organizationId: requireOrganizationId(auth),
  };
}

export async function listNotifications(
  auth: AuthContext | undefined,
  query: ListNotificationsQuery,
): Promise<NotificationListResult> {
  const actor = requireNotificationActor(auth);
  const conditions: Prisma.NotificationWhereInput[] = [
    { organizationId: actor.organizationId, userId: actor.userId },
  ];
  if (query.unreadOnly === true) conditions.push({ readAt: null });
  if (query.type) conditions.push({ type: query.type });
  if (query.search) {
    conditions.push({
      OR: [
        { title: { contains: query.search, mode: "insensitive" } },
        { message: { contains: query.search, mode: "insensitive" } },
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
  const where: Prisma.NotificationWhereInput = { AND: conditions };
  const orderBy: Prisma.NotificationOrderByWithRelationInput[] =
    query.sortBy === "type"
      ? [{ type: query.sortOrder }, { createdAt: "desc" }]
      : query.sortBy === "readAt"
        ? [{ readAt: query.sortOrder }, { createdAt: "desc" }]
        : [{ createdAt: query.sortOrder }];

  const [notifications, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.notification.count({ where }),
  ]);
  return { items: notifications.map(toNotificationView), total };
}

export async function getUnreadNotificationCount(
  auth: AuthContext | undefined,
): Promise<{ unreadCount: number }> {
  const actor = requireNotificationActor(auth);
  const unreadCount = await prisma.notification.count({
    where: { organizationId: actor.organizationId, userId: actor.userId, readAt: null },
  });
  return { unreadCount };
}

export async function markNotificationRead(
  auth: AuthContext | undefined,
  notificationId: string,
): Promise<NotificationView> {
  const actor = requireNotificationActor(auth);
  const existing = await prisma.notification.findFirst({
    where: {
      id: notificationId,
      organizationId: actor.organizationId,
      userId: actor.userId,
    },
  });
  if (!existing) throw notFound("NOTIFICATION_NOT_FOUND", "Notification not found");
  if (existing.readAt) return toNotificationView(existing);

  const updated = await prisma.notification.update({
    where: { id: existing.id },
    data: { readAt: new Date() },
  });
  return toNotificationView(updated);
}

export async function markAllNotificationsRead(
  auth: AuthContext | undefined,
): Promise<{ updatedCount: number }> {
  const actor = requireNotificationActor(auth);
  const result = await prisma.notification.updateMany({
    where: { organizationId: actor.organizationId, userId: actor.userId, readAt: null },
    data: { readAt: new Date() },
  });
  return { updatedCount: result.count };
}

export async function deleteNotification(
  auth: AuthContext | undefined,
  notificationId: string,
): Promise<{ deleted: true }> {
  const actor = requireNotificationActor(auth);
  const result = await prisma.notification.deleteMany({
    where: {
      id: notificationId,
      organizationId: actor.organizationId,
      userId: actor.userId,
    },
  });
  if (result.count === 0) throw notFound("NOTIFICATION_NOT_FOUND", "Notification not found");
  return { deleted: true };
}
