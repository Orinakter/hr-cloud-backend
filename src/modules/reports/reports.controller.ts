import type { RequestHandler } from "express";
import { sendResponse } from "../../lib/response.js";
import * as analyticsService from "../analytics/analytics.service.js";
import * as reportsService from "./reports.service.js";
import type {
  AttendanceReportQuery,
  HeadcountReportQuery,
  LeaveReportQuery,
} from "./reports.validation.js";

export const getHeadcountReport: RequestHandler = async (req, res) => {
  const query = req.query as unknown as HeadcountReportQuery;
  const report = await reportsService.getHeadcountReport(req.auth, query);
  sendResponse(res, {
    message: "Headcount report retrieved",
    code: "HEADCOUNT_REPORT_RETRIEVED",
    data: report,
  });
};

export const getAttendanceReport: RequestHandler = async (req, res) => {
  const query = req.query as unknown as AttendanceReportQuery;
  const report = await analyticsService.getAttendanceAnalytics(req.auth, query);
  sendResponse(res, {
    message: "Attendance report retrieved",
    code: "ATTENDANCE_REPORT_RETRIEVED",
    data: report,
  });
};

export const getLeaveReport: RequestHandler = async (req, res) => {
  const query = req.query as unknown as LeaveReportQuery;
  const report = await analyticsService.getLeaveAnalytics(req.auth, query);
  sendResponse(res, {
    message: "Leave report retrieved",
    code: "LEAVE_REPORT_RETRIEVED",
    data: report,
  });
};
