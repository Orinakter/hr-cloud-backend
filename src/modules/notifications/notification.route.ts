import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as notificationController from "./notification.controller.js";
import {
  listNotificationsQuerySchema,
  notificationIdParamsSchema,
} from "./notification.validation.js";

export const notificationRouter = Router();

notificationRouter.use(requireAuth, requireOrganization, authorize(PERMISSIONS.NOTIFICATION_READ));

notificationRouter.get(
  "/unread-count",
  notificationController.getUnreadNotificationCount,
);
notificationRouter.patch("/read-all", notificationController.markAllNotificationsRead);
notificationRouter.get(
  "/",
  validate({ query: listNotificationsQuerySchema }),
  notificationController.listNotifications,
);
notificationRouter.patch(
  "/:id/read",
  validate({ params: notificationIdParamsSchema }),
  notificationController.markNotificationRead,
);
notificationRouter.delete(
  "/:id",
  validate({ params: notificationIdParamsSchema }),
  notificationController.deleteNotification,
);
