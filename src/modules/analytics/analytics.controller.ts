import type { RequestHandler } from "express";
import { sendResponse } from "../../lib/response.js";
import * as analyticsService from "./analytics.service.js";
import type {
  AttendanceAnalyticsQuery,
  HeadcountGrowthQuery,
  LeaveAnalyticsQuery,
  PayrollAnalyticsQuery,
  PerformanceAnalyticsQuery,
  RecruitmentAnalyticsQuery,
} from "./analytics.validation.js";

export const getDashboard: RequestHandler = async (req, res) => {
  const data = await analyticsService.getDashboard(req.auth);
  sendResponse(res, {
    message: "Dashboard metrics retrieved",
    code: "DASHBOARD_METRICS_RETRIEVED",
    data,
  });
};

export const getHeadcountGrowth: RequestHandler = async (req, res) => {
  const query = req.query as unknown as HeadcountGrowthQuery;
  const data = await analyticsService.getHeadcountGrowth(req.auth, query);
  sendResponse(res, {
    message: "Headcount growth analytics retrieved",
    code: "HEADCOUNT_GROWTH_RETRIEVED",
    data,
  });
};

export const getAttendanceAnalytics: RequestHandler = async (req, res) => {
  const query = req.query as unknown as AttendanceAnalyticsQuery;
  const data = await analyticsService.getAttendanceAnalytics(req.auth, query);
  sendResponse(res, {
    message: "Attendance analytics retrieved",
    code: "ATTENDANCE_ANALYTICS_RETRIEVED",
    data,
  });
};

export const getLeaveAnalytics: RequestHandler = async (req, res) => {
  const query = req.query as unknown as LeaveAnalyticsQuery;
  const data = await analyticsService.getLeaveAnalytics(req.auth, query);
  sendResponse(res, {
    message: "Leave analytics retrieved",
    code: "LEAVE_ANALYTICS_RETRIEVED",
    data,
  });
};

export const getPayrollAnalytics: RequestHandler = async (req, res) => {
  const query = req.query as unknown as PayrollAnalyticsQuery;
  const data = await analyticsService.getPayrollAnalytics(req.auth, query);
  sendResponse(res, {
    message: "Payroll analytics retrieved",
    code: "PAYROLL_ANALYTICS_RETRIEVED",
    data,
  });
};

export const getRecruitmentAnalytics: RequestHandler = async (req, res) => {
  const query = req.query as unknown as RecruitmentAnalyticsQuery;
  const data = await analyticsService.getRecruitmentAnalytics(req.auth, query);
  sendResponse(res, {
    message: "Recruitment analytics retrieved",
    code: "RECRUITMENT_ANALYTICS_RETRIEVED",
    data,
  });
};

export const getPerformanceAnalytics: RequestHandler = async (req, res) => {
  const query = req.query as unknown as PerformanceAnalyticsQuery;
  const data = await analyticsService.getPerformanceAnalytics(req.auth, query);
  sendResponse(res, {
    message: "Performance analytics retrieved",
    code: "PERFORMANCE_ANALYTICS_RETRIEVED",
    data,
  });
};
