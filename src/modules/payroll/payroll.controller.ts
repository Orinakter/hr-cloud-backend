import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as employeeSalaryService from "./employee-salary.service.js";
import * as payrollRunService from "./payroll-run.service.js";
import * as payslipService from "./payslip.service.js";
import * as salaryComponentService from "./salary-component.service.js";
import type {
  CreatePayrollRunInput,
  CreateSalaryComponentInput,
  ListEmployeeSalariesQuery,
  ListPayrollRunsQuery,
  ListPayslipsQuery,
  ListSalaryComponentsQuery,
  MyPayslipsQuery,
  PayrollSummaryQuery,
  UpdateSalaryComponentInput,
  UpsertEmployeeSalaryInput,
} from "./payroll.validation.js";

export const listSalaryComponents: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListSalaryComponentsQuery;
  const result = await salaryComponentService.listSalaryComponents(req.auth, query);
  sendResponse(res, {
    message: "Salary components retrieved",
    code: "SALARY_COMPONENTS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getSalaryComponent: RequestHandler<{ id: string }> = async (req, res) => {
  const component = await salaryComponentService.getSalaryComponent(req.auth, req.params.id);
  sendResponse(res, { message: "Salary component retrieved", code: "SALARY_COMPONENT_RETRIEVED", data: component });
};

export const createSalaryComponent: RequestHandler<
  Record<string, never>,
  unknown,
  CreateSalaryComponentInput
> = async (req, res) => {
  const component = await salaryComponentService.createSalaryComponent(
    req.auth,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, {
    statusCode: 201,
    message: "Salary component created",
    code: "SALARY_COMPONENT_CREATED",
    data: component,
  });
};

export const updateSalaryComponent: RequestHandler<
  { id: string },
  unknown,
  UpdateSalaryComponentInput
> = async (req, res) => {
  const component = await salaryComponentService.updateSalaryComponent(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Salary component updated", code: "SALARY_COMPONENT_UPDATED", data: component });
};

export const deleteSalaryComponent: RequestHandler<{ id: string }> = async (req, res) => {
  await salaryComponentService.deleteSalaryComponent(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, {
    message: "Salary component deleted",
    code: "SALARY_COMPONENT_DELETED",
    data: { deleted: true },
  });
};

export const listEmployeeSalaries: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListEmployeeSalariesQuery;
  const result = await employeeSalaryService.listEmployeeSalaries(req.auth, query);
  sendResponse(res, {
    message: "Employee salaries retrieved",
    code: "EMPLOYEE_SALARIES_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getMySalary: RequestHandler = async (req, res) => {
  const salary = await employeeSalaryService.getMySalary(req.auth);
  sendResponse(res, { message: "Salary retrieved", code: "SALARY_RETRIEVED", data: salary });
};

export const getEmployeeSalary: RequestHandler<{ employeeId: string }> = async (req, res) => {
  const salary = await employeeSalaryService.getEmployeeSalary(req.auth, req.params.employeeId);
  sendResponse(res, { message: "Salary retrieved", code: "SALARY_RETRIEVED", data: salary });
};

export const upsertEmployeeSalary: RequestHandler<
  { employeeId: string },
  unknown,
  UpsertEmployeeSalaryInput
> = async (req, res) => {
  const salary = await employeeSalaryService.upsertEmployeeSalary(
    req.auth,
    req.params.employeeId,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Salary saved", code: "SALARY_SAVED", data: salary });
};

export const listPayrollRuns: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListPayrollRunsQuery;
  const result = await payrollRunService.listPayrollRuns(req.auth, query);
  sendResponse(res, {
    message: "Payroll runs retrieved",
    code: "PAYROLL_RUNS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getPayrollRun: RequestHandler<{ id: string }> = async (req, res) => {
  const run = await payrollRunService.getPayrollRun(req.auth, req.params.id);
  sendResponse(res, { message: "Payroll run retrieved", code: "PAYROLL_RUN_RETRIEVED", data: run });
};

export const createPayrollRun: RequestHandler<Record<string, never>, unknown, CreatePayrollRunInput> =
  async (req, res) => {
    const run = await payrollRunService.createPayrollRun(req.auth, req.body, getRequestMeta(req));
    sendResponse(res, {
      statusCode: 201,
      message: "Payroll run created",
      code: "PAYROLL_RUN_CREATED",
      data: run,
    });
  };

export const processPayrollRun: RequestHandler<{ id: string }> = async (req, res) => {
  const run = await payrollRunService.processPayrollRun(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Payroll run processed", code: "PAYROLL_RUN_PROCESSED", data: run });
};

export const payPayrollRun: RequestHandler<{ id: string }> = async (req, res) => {
  const run = await payrollRunService.payPayrollRun(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Payroll run marked as paid", code: "PAYROLL_RUN_PAID", data: run });
};

export const cancelPayrollRun: RequestHandler<{ id: string }> = async (req, res) => {
  const run = await payrollRunService.cancelPayrollRun(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Payroll run cancelled", code: "PAYROLL_RUN_CANCELLED", data: run });
};

export const getPayrollSummary: RequestHandler = async (req, res) => {
  const query = req.query as unknown as PayrollSummaryQuery;
  const summary = await payrollRunService.getPayrollSummary(req.auth, query);
  sendResponse(res, { message: "Payroll summary retrieved", code: "PAYROLL_SUMMARY_RETRIEVED", data: summary });
};

export const listPayslips: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListPayslipsQuery;
  const result = await payslipService.listPayslips(req.auth, query);
  sendResponse(res, {
    message: "Payslips retrieved",
    code: "PAYSLIPS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const listMyPayslips: RequestHandler = async (req, res) => {
  const query = req.query as unknown as MyPayslipsQuery;
  const result = await payslipService.listMyPayslips(req.auth, query);
  sendResponse(res, {
    message: "Payslips retrieved",
    code: "PAYSLIPS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getPayslip: RequestHandler<{ id: string }> = async (req, res) => {
  const payslip = await payslipService.getPayslip(req.auth, req.params.id);
  sendResponse(res, { message: "Payslip retrieved", code: "PAYSLIP_RETRIEVED", data: payslip });
};
