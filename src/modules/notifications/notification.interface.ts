import type { Notification, Prisma } from "../../generated/prisma/client.js";

export interface NotificationView {
  id: string;
  type: string;
  title: string;
  message: string;
  data: Prisma.JsonValue | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListResult {
  items: NotificationView[];
  total: number;
}

export function toNotificationView(notification: Notification): NotificationView {
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    message: notification.message,
    data: notification.data,
    isRead: notification.readAt !== null,
    readAt: notification.readAt?.toISOString() ?? null,
    createdAt: notification.createdAt.toISOString(),
  };
}
