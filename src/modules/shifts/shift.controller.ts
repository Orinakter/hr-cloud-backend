import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as shiftService from "./shift.service.js";
import {
  listShiftsQuerySchema,
  type CreateShiftInput,
  type UpdateShiftInput,
} from "./shift.validation.js";

export const listShifts: RequestHandler = async (req, res) => {
  const query = listShiftsQuerySchema.parse(req.query);
  const result = await shiftService.listShifts(req.auth, query);
  sendResponse(res, {
    message: "Shifts retrieved",
    code: "SHIFTS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getShift: RequestHandler<{ id: string }> = async (req, res) => {
  const shift = await shiftService.getShift(req.auth, req.params.id);
  sendResponse(res, { message: "Shift retrieved", code: "SHIFT_RETRIEVED", data: shift });
};

export const createShift: RequestHandler<Record<string, never>, unknown, CreateShiftInput> = async (
  req,
  res,
) => {
  const shift = await shiftService.createShift(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Shift created",
    code: "SHIFT_CREATED",
    data: shift,
  });
};

export const updateShift: RequestHandler<{ id: string }, unknown, UpdateShiftInput> = async (req, res) => {
  const shift = await shiftService.updateShift(req.auth, req.params.id, req.body, getRequestMeta(req));
  sendResponse(res, { message: "Shift updated", code: "SHIFT_UPDATED", data: shift });
};

export const deleteShift: RequestHandler<{ id: string }> = async (req, res) => {
  await shiftService.deleteShift(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Shift deleted", code: "SHIFT_DELETED", data: { deleted: true } });
};
