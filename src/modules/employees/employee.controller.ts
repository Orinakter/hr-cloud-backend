import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as employeeService from "./employee.service.js";
import {
  listEmployeeHistoryQuerySchema,
  listEmployeesQuerySchema,
  type CreateEmployeeHistoryInput,
  type CreateEmployeeInput,
  type UpdateEmployeeInput,
} from "./employee.validation.js";

export const listEmployees: RequestHandler = async (req, res) => {
  const query = listEmployeesQuerySchema.parse(req.query);
  const result = await employeeService.listEmployees(req.auth, query);
  sendResponse(res, {
    message: "Employees retrieved",
    code: "EMPLOYEES_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getMyEmployee: RequestHandler = async (req, res) => {
  const employee = await employeeService.getMyEmployee(req.auth);
  sendResponse(res, { message: "Employee retrieved", code: "EMPLOYEE_RETRIEVED", data: employee });
};

export const getEmployee: RequestHandler<{ id: string }> = async (req, res) => {
  const employee = await employeeService.getEmployee(req.auth, req.params.id);
  sendResponse(res, { message: "Employee retrieved", code: "EMPLOYEE_RETRIEVED", data: employee });
};

export const createEmployee: RequestHandler<Record<string, never>, unknown, CreateEmployeeInput> = async (
  req,
  res,
) => {
  const employee = await employeeService.createEmployee(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Employee created",
    code: "EMPLOYEE_CREATED",
    data: employee,
  });
};

export const updateEmployee: RequestHandler<{ id: string }, unknown, UpdateEmployeeInput> = async (
  req,
  res,
) => {
  const employee = await employeeService.updateEmployee(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Employee updated", code: "EMPLOYEE_UPDATED", data: employee });
};

export const deleteEmployee: RequestHandler<{ id: string }> = async (req, res) => {
  await employeeService.deleteEmployee(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, {
    message: "Employee deleted",
    code: "EMPLOYEE_DELETED",
    data: { deleted: true },
  });
};

export const listEmployeeHistory: RequestHandler<{ id: string }> = async (req, res) => {
  const query = listEmployeeHistoryQuerySchema.parse(req.query);
  const result = await employeeService.listEmployeeHistory(req.auth, req.params.id, query);
  sendResponse(res, {
    message: "Employment history retrieved",
    code: "EMPLOYMENT_HISTORY_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const createEmployeeHistory: RequestHandler<
  { id: string },
  unknown,
  CreateEmployeeHistoryInput
> = async (req, res) => {
  const history = await employeeService.createEmployeeHistory(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, {
    statusCode: 201,
    message: "Employment history recorded",
    code: "EMPLOYMENT_HISTORY_CREATED",
    data: history,
  });
};
