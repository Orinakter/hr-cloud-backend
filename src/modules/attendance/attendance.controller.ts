import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as attendanceService from "./attendance.service.js";
import {
  attendanceSummaryQuerySchema,
  listAttendanceQuerySchema,
  myAttendanceQuerySchema,
  type ManualMarkAttendanceInput,
  type UpdateAttendanceInput,
} from "./attendance.validation.js";

export const listAttendance: RequestHandler = async (req, res) => {
  const query = listAttendanceQuerySchema.parse(req.query);
  const result = await attendanceService.listAttendance(req.auth, query);
  sendResponse(res, {
    message: "Attendance records retrieved",
    code: "ATTENDANCE_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const listMyAttendance: RequestHandler = async (req, res) => {
  const query = myAttendanceQuerySchema.parse(req.query);
  const result = await attendanceService.listMyAttendance(req.auth, query);
  sendResponse(res, {
    message: "Attendance records retrieved",
    code: "ATTENDANCE_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getAttendance: RequestHandler<{ id: string }> = async (req, res) => {
  const record = await attendanceService.getAttendance(req.auth, req.params.id);
  sendResponse(res, { message: "Attendance record retrieved", code: "ATTENDANCE_RECORD_RETRIEVED", data: record });
};

export const attendanceCheckIn: RequestHandler = async (req, res) => {
  const record = await attendanceService.checkIn(req.auth, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Checked in successfully",
    code: "ATTENDANCE_CHECKED_IN",
    data: record,
  });
};

export const attendanceCheckOut: RequestHandler = async (req, res) => {
  const record = await attendanceService.checkOut(req.auth, getRequestMeta(req));
  sendResponse(res, {
    message: "Checked out successfully",
    code: "ATTENDANCE_CHECKED_OUT",
    data: record,
  });
};

export const manualMarkAttendance: RequestHandler<
  Record<string, never>,
  unknown,
  ManualMarkAttendanceInput
> = async (req, res) => {
  const record = await attendanceService.manualMarkAttendance(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    message: "Attendance marked",
    code: "ATTENDANCE_MARKED",
    data: record,
  });
};

export const updateAttendance: RequestHandler<{ id: string }, unknown, UpdateAttendanceInput> = async (
  req,
  res,
) => {
  const record = await attendanceService.updateAttendance(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Attendance record updated", code: "ATTENDANCE_UPDATED", data: record });
};

export const deleteAttendance: RequestHandler<{ id: string }> = async (req, res) => {
  await attendanceService.deleteAttendance(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Attendance record deleted", code: "ATTENDANCE_DELETED", data: { deleted: true } });
};

export const attendanceSummary: RequestHandler = async (req, res) => {
  const query = attendanceSummaryQuerySchema.parse(req.query);
  const summary = await attendanceService.getAttendanceSummary(req.auth, query);
  sendResponse(res, { message: "Attendance summary retrieved", code: "ATTENDANCE_SUMMARY_RETRIEVED", data: summary });
};
