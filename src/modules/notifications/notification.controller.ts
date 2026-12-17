import type { RequestHandler } from "express";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as notificationService from "./notification.service.js";
import type { ListNotificationsQuery } from "./notification.validation.js";

export const listNotifications: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListNotificationsQuery;
  const result = await notificationService.listNotifications(req.auth, query);
  sendResponse(res, {
    message: "Notifications retrieved",
    code: "NOTIFICATIONS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getUnreadNotificationCount: RequestHandler = async (req, res) => {
  const result = await notificationService.getUnreadNotificationCount(req.auth);
  sendResponse(res, {
    message: "Unread notification count retrieved",
    code: "NOTIFICATIONS_UNREAD_COUNT_RETRIEVED",
    data: result,
  });
};

export const markNotificationRead: RequestHandler<{ id: string }> = async (req, res) => {
  const notification = await notificationService.markNotificationRead(req.auth, req.params.id);
  sendResponse(res, {
    message: "Notification marked as read",
    code: "NOTIFICATION_MARKED_READ",
    data: notification,
  });
};

export const markAllNotificationsRead: RequestHandler = async (req, res) => {
  const result = await notificationService.markAllNotificationsRead(req.auth);
  sendResponse(res, {
    message: "All notifications marked as read",
    code: "NOTIFICATIONS_MARKED_READ",
    data: result,
  });
};

export const deleteNotification: RequestHandler<{ id: string }> = async (req, res) => {
  const result = await notificationService.deleteNotification(req.auth, req.params.id);
  sendResponse(res, {
    message: "Notification deleted",
    code: "NOTIFICATION_DELETED",
    data: result,
  });
};
