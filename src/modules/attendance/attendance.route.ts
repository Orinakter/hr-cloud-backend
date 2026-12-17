import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as attendanceController from "./attendance.controller.js";
import {
  attendanceIdParamsSchema,
  manualMarkAttendanceSchema,
  updateAttendanceSchema,
} from "./attendance.validation.js";

export const attendanceRouter = Router();

attendanceRouter.use(requireAuth, requireOrganization, requireFeature("attendance"));

attendanceRouter.post(
  "/check-in",
  authorize(PERMISSIONS.ATTENDANCE_SELF),
  attendanceController.attendanceCheckIn,
);
attendanceRouter.post(
  "/check-out",
  authorize(PERMISSIONS.ATTENDANCE_SELF),
  attendanceController.attendanceCheckOut,
);
attendanceRouter.get(
  "/me",
  authorize(PERMISSIONS.ATTENDANCE_SELF),
  attendanceController.listMyAttendance,
);
attendanceRouter.get(
  "/summary",
  authorize(PERMISSIONS.ATTENDANCE_READ),
  attendanceController.attendanceSummary,
);
attendanceRouter.post(
  "/mark",
  authorize(PERMISSIONS.ATTENDANCE_MANAGE),
  validate({ body: manualMarkAttendanceSchema }),
  attendanceController.manualMarkAttendance,
);
attendanceRouter.get(
  "/",
  authorize(PERMISSIONS.ATTENDANCE_READ),
  attendanceController.listAttendance,
);
attendanceRouter.get(
  "/:id",
  authorize(PERMISSIONS.ATTENDANCE_READ),
  validate({ params: attendanceIdParamsSchema }),
  attendanceController.getAttendance,
);
attendanceRouter.patch(
  "/:id",
  authorize(PERMISSIONS.ATTENDANCE_MANAGE),
  validate({ params: attendanceIdParamsSchema, body: updateAttendanceSchema }),
  attendanceController.updateAttendance,
);
attendanceRouter.delete(
  "/:id",
  authorize(PERMISSIONS.ATTENDANCE_MANAGE),
  validate({ params: attendanceIdParamsSchema }),
  attendanceController.deleteAttendance,
);
