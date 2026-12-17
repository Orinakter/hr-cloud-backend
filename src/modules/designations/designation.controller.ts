import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as designationService from "./designation.service.js";
import {
  listDesignationsQuerySchema,
  type CreateDesignationInput,
  type UpdateDesignationInput,
} from "./designation.validation.js";

export const listDesignations: RequestHandler = async (req, res) => {
  const query = listDesignationsQuerySchema.parse(req.query);
  const result = await designationService.listDesignations(req.auth, query);
  sendResponse(res, {
    message: "Designations retrieved",
    code: "DESIGNATIONS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getDesignation: RequestHandler<{ id: string }> = async (req, res) => {
  const designation = await designationService.getDesignation(req.auth, req.params.id);
  sendResponse(res, { message: "Designation retrieved", code: "DESIGNATION_RETRIEVED", data: designation });
};

export const createDesignation: RequestHandler<Record<string, never>, unknown, CreateDesignationInput> = async (
  req,
  res,
) => {
  const designation = await designationService.createDesignation(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Designation created",
    code: "DESIGNATION_CREATED",
    data: designation,
  });
};

export const updateDesignation: RequestHandler<{ id: string }, unknown, UpdateDesignationInput> = async (
  req,
  res,
) => {
  const designation = await designationService.updateDesignation(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Designation updated", code: "DESIGNATION_UPDATED", data: designation });
};

export const deleteDesignation: RequestHandler<{ id: string }> = async (req, res) => {
  await designationService.deleteDesignation(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Designation deleted", code: "DESIGNATION_DELETED", data: { deleted: true } });
};
