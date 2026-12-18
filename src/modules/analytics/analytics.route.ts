import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as analyticsController from "./analytics.controller.js";
import {
  attendanceAnalyticsQuerySchema,
  headcountGrowthQuerySchema,
  leaveAnalyticsQuerySchema,
  payrollAnalyticsQuerySchema,
  performanceAnalyticsQuerySchema,
  recruitmentAnalyticsQuerySchema,
} from "./analytics.validation.js";

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth, requireOrganization);

analyticsRouter.get(
  "/dashboard",
  requireFeature("basic_reports"),
  authorize(PERMISSIONS.ANALYTICS_VIEW),
  analyticsController.getDashboard,
);

analyticsRouter.get(
  "/advanced/headcount-growth",
  requireFeature("advanced_analytics"),
  authorize(PERMISSIONS.ANALYTICS_ADVANCED),
  validate({ query: headcountGrowthQuerySchema }),
  analyticsController.getHeadcountGrowth,
);

analyticsRouter.get(
  "/advanced/attendance",
  requireFeature("advanced_analytics", "attendance"),
  authorize(PERMISSIONS.ANALYTICS_ADVANCED),
  validate({ query: attendanceAnalyticsQuerySchema }),
  analyticsController.getAttendanceAnalytics,
);

analyticsRouter.get(
  "/advanced/leave",
  requireFeature("advanced_analytics", "leave"),
  authorize(PERMISSIONS.ANALYTICS_ADVANCED),
  validate({ query: leaveAnalyticsQuerySchema }),
  analyticsController.getLeaveAnalytics,
);

analyticsRouter.get(
  "/advanced/payroll",
  requireFeature("advanced_analytics", "payroll"),
  authorize(PERMISSIONS.ANALYTICS_ADVANCED),
  validate({ query: payrollAnalyticsQuerySchema }),
  analyticsController.getPayrollAnalytics,
);

analyticsRouter.get(
  "/advanced/recruitment",
  requireFeature("advanced_analytics", "recruitment"),
  authorize(PERMISSIONS.ANALYTICS_ADVANCED),
  validate({ query: recruitmentAnalyticsQuerySchema }),
  analyticsController.getRecruitmentAnalytics,
);

analyticsRouter.get(
  "/advanced/performance",
  requireFeature("advanced_analytics", "performance"),
  authorize(PERMISSIONS.ANALYTICS_ADVANCED),
  validate({ query: performanceAnalyticsQuerySchema }),
  analyticsController.getPerformanceAnalytics,
);
