import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as departmentService from "./department.service.js";
import {
  listDepartmentsQuerySchema,
  type CreateDepartmentInput,
  type UpdateDepartmentInput,
} from "./department.validation.js";

export const listDepartments: RequestHandler = async (req, res) => {
  const query = listDepartmentsQuerySchema.parse(req.query);
  const result = await departmentService.listDepartments(req.auth, query);
  sendResponse(res, {
    message: "Departments retrieved",
    code: "DEPARTMENTS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getDepartment: RequestHandler<{ id: string }> = async (req, res) => {
  const department = await departmentService.getDepartment(req.auth, req.params.id);
  sendResponse(res, { message: "Department retrieved", code: "DEPARTMENT_RETRIEVED", data: department });
};

export const createDepartment: RequestHandler<Record<string, never>, unknown, CreateDepartmentInput> = async (
  req,
  res,
) => {
  const department = await departmentService.createDepartment(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Department created",
    code: "DEPARTMENT_CREATED",
    data: department,
  });
};

export const updateDepartment: RequestHandler<{ id: string }, unknown, UpdateDepartmentInput> = async (
  req,
  res,
) => {
  const department = await departmentService.updateDepartment(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Department updated", code: "DEPARTMENT_UPDATED", data: department });
};

export const deleteDepartment: RequestHandler<{ id: string }> = async (req, res) => {
  await departmentService.deleteDepartment(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Department deleted", code: "DEPARTMENT_DELETED", data: { deleted: true } });
};
