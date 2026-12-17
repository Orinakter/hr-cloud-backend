import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as holidayService from "./holiday.service.js";
import {
  listHolidaysQuerySchema,
  type CreateHolidayInput,
  type UpdateHolidayInput,
} from "./holiday.validation.js";

export const listHolidays: RequestHandler = async (req, res) => {
  const query = listHolidaysQuerySchema.parse(req.query);
  const result = await holidayService.listHolidays(req.auth, query);
  sendResponse(res, {
    message: "Holidays retrieved",
    code: "HOLIDAYS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getHoliday: RequestHandler<{ id: string }> = async (req, res) => {
  const holiday = await holidayService.getHoliday(req.auth, req.params.id);
  sendResponse(res, { message: "Holiday retrieved", code: "HOLIDAY_RETRIEVED", data: holiday });
};

export const createHoliday: RequestHandler<Record<string, never>, unknown, CreateHolidayInput> = async (
  req,
  res,
) => {
  const holiday = await holidayService.createHoliday(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Holiday created",
    code: "HOLIDAY_CREATED",
    data: holiday,
  });
};

export const updateHoliday: RequestHandler<{ id: string }, unknown, UpdateHolidayInput> = async (
  req,
  res,
) => {
  const holiday = await holidayService.updateHoliday(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Holiday updated", code: "HOLIDAY_UPDATED", data: holiday });
};

export const deleteHoliday: RequestHandler<{ id: string }> = async (req, res) => {
  await holidayService.deleteHoliday(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Holiday deleted", code: "HOLIDAY_DELETED", data: { deleted: true } });
};
