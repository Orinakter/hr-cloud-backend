import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as reportsController from "./reports.controller.js";
import {
  attendanceReportQuerySchema,
  headcountReportQuerySchema,
  leaveReportQuerySchema,
} from "./reports.validation.js";

export const reportsRouter = Router();

reportsRouter.use(requireAuth, requireOrganization);

reportsRouter.get(
  "/headcount",
  requireFeature("basic_reports"),
  authorize(PERMISSIONS.REPORTS_VIEW),
  validate({ query: headcountReportQuerySchema }),
  reportsController.getHeadcountReport,
);

reportsRouter.get(
  "/attendance",
  requireFeature("basic_reports", "attendance"),
  authorize(PERMISSIONS.REPORTS_VIEW),
  validate({ query: attendanceReportQuerySchema }),
  reportsController.getAttendanceReport,
);

reportsRouter.get(
  "/leave",
  requireFeature("basic_reports", "leave"),
  authorize(PERMISSIONS.REPORTS_VIEW),
  validate({ query: leaveReportQuerySchema }),
  reportsController.getLeaveReport,
);
