import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as leaveBalanceService from "./leave-balance.service.js";
import * as leaveRequestService from "./leave-request.service.js";
import * as leaveTypeService from "./leave-type.service.js";
import {
  listBalancesQuerySchema,
  listLeaveRequestsQuerySchema,
  listLeaveTypesQuerySchema,
  myBalancesQuerySchema,
  myLeaveRequestsQuerySchema,
  type ApplyLeaveInput,
  type CreateLeaveTypeInput,
  type InitializeBalancesInput,
  type ReviewLeaveRequestInput,
  type UpdateLeaveTypeInput,
  type UpsertBalanceInput,
} from "./leave.validation.js";

export const listLeaveTypes: RequestHandler = async (req, res) => {
  const query = listLeaveTypesQuerySchema.parse(req.query);
  const result = await leaveTypeService.listLeaveTypes(req.auth, query);
  sendResponse(res, {
    message: "Leave types retrieved",
    code: "LEAVE_TYPES_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getLeaveType: RequestHandler<{ id: string }> = async (req, res) => {
  const leaveType = await leaveTypeService.getLeaveType(req.auth, req.params.id);
  sendResponse(res, { message: "Leave type retrieved", code: "LEAVE_TYPE_RETRIEVED", data: leaveType });
};

export const createLeaveType: RequestHandler<Record<string, never>, unknown, CreateLeaveTypeInput> = async (
  req,
  res,
) => {
  const leaveType = await leaveTypeService.createLeaveType(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Leave type created",
    code: "LEAVE_TYPE_CREATED",
    data: leaveType,
  });
};

export const updateLeaveType: RequestHandler<{ id: string }, unknown, UpdateLeaveTypeInput> = async (
  req,
  res,
) => {
  const leaveType = await leaveTypeService.updateLeaveType(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Leave type updated", code: "LEAVE_TYPE_UPDATED", data: leaveType });
};

export const deleteLeaveType: RequestHandler<{ id: string }> = async (req, res) => {
  await leaveTypeService.deleteLeaveType(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Leave type deleted", code: "LEAVE_TYPE_DELETED", data: { deleted: true } });
};

export const listBalances: RequestHandler = async (req, res) => {
  const query = listBalancesQuerySchema.parse(req.query);
  const result = await leaveBalanceService.listBalances(req.auth, query);
  sendResponse(res, {
    message: "Leave balances retrieved",
    code: "LEAVE_BALANCES_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const listMyBalances: RequestHandler = async (req, res) => {
  const query = myBalancesQuerySchema.parse(req.query);
  const result = await leaveBalanceService.listMyBalances(req.auth, query);
  sendResponse(res, {
    message: "Leave balances retrieved",
    code: "LEAVE_BALANCES_RETRIEVED",
    data: result.items,
    meta: { total: result.total, count: result.items.length },
  });
};

export const upsertBalance: RequestHandler<Record<string, never>, unknown, UpsertBalanceInput> = async (
  req,
  res,
) => {
  const balance = await leaveBalanceService.upsertBalance(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, { message: "Leave balance saved", code: "LEAVE_BALANCE_SAVED", data: balance });
};

export const initializeBalances: RequestHandler<Record<string, never>, unknown, InitializeBalancesInput> = async (
  req,
  res,
) => {
  const result = await leaveBalanceService.initializeBalances(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Leave balances initialized",
    code: "LEAVE_BALANCES_INITIALIZED",
    data: result,
  });
};

export const listLeaveRequests: RequestHandler = async (req, res) => {
  const query = listLeaveRequestsQuerySchema.parse(req.query);
  const result = await leaveRequestService.listLeaveRequests(req.auth, query);
  sendResponse(res, {
    message: "Leave requests retrieved",
    code: "LEAVE_REQUESTS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const listMyLeaveRequests: RequestHandler = async (req, res) => {
  const query = myLeaveRequestsQuerySchema.parse(req.query);
  const result = await leaveRequestService.listMyLeaveRequests(req.auth, query);
  sendResponse(res, {
    message: "Leave requests retrieved",
    code: "LEAVE_REQUESTS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getLeaveRequest: RequestHandler<{ id: string }> = async (req, res) => {
  const request = await leaveRequestService.getLeaveRequest(req.auth, req.params.id);
  sendResponse(res, { message: "Leave request retrieved", code: "LEAVE_REQUEST_RETRIEVED", data: request });
};

export const applyLeave: RequestHandler<Record<string, never>, unknown, ApplyLeaveInput> = async (
  req,
  res,
) => {
  const request = await leaveRequestService.applyLeave(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Leave request submitted",
    code: "LEAVE_REQUEST_SUBMITTED",
    data: request,
  });
};

export const approveLeaveRequest: RequestHandler<{ id: string }, unknown, ReviewLeaveRequestInput> = async (
  req,
  res,
) => {
  const request = await leaveRequestService.approveLeaveRequest(
    req.auth,
    req.params.id,
    req.body ?? {},
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Leave request approved", code: "LEAVE_REQUEST_APPROVED", data: request });
};

export const rejectLeaveRequest: RequestHandler<{ id: string }, unknown, ReviewLeaveRequestInput> = async (
  req,
  res,
) => {
  const request = await leaveRequestService.rejectLeaveRequest(
    req.auth,
    req.params.id,
    req.body ?? {},
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Leave request rejected", code: "LEAVE_REQUEST_REJECTED", data: request });
};

export const cancelLeaveRequest: RequestHandler<{ id: string }> = async (req, res) => {
  const request = await leaveRequestService.cancelLeaveRequest(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Leave request cancelled", code: "LEAVE_REQUEST_CANCELLED", data: request });
};
