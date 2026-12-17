import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as payrollController from "./payroll.controller.js";
import {
  createPayrollRunSchema,
  createSalaryComponentSchema,
  employeeSalaryParamsSchema,
  listEmployeeSalariesQuerySchema,
  listPayrollRunsQuerySchema,
  listPayslipsQuerySchema,
  listSalaryComponentsQuerySchema,
  myPayslipsQuerySchema,
  payrollRunIdParamsSchema,
  payrollSummaryQuerySchema,
  payslipIdParamsSchema,
  salaryComponentIdParamsSchema,
  updateSalaryComponentSchema,
  upsertEmployeeSalarySchema,
} from "./payroll.validation.js";

export const payrollRouter = Router();

payrollRouter.use(requireAuth, requireOrganization, requireFeature("payroll"));

// Payroll summary
payrollRouter.get(
  "/summary",
  authorize(PERMISSIONS.PAYROLL_READ),
  validate({ query: payrollSummaryQuerySchema }),
  payrollController.getPayrollSummary,
);

// Salary components
payrollRouter.get(
  "/components",
  authorize(PERMISSIONS.PAYROLL_READ),
  validate({ query: listSalaryComponentsQuerySchema }),
  payrollController.listSalaryComponents,
);
payrollRouter.get(
  "/components/:id",
  authorize(PERMISSIONS.PAYROLL_READ),
  validate({ params: salaryComponentIdParamsSchema }),
  payrollController.getSalaryComponent,
);
payrollRouter.post(
  "/components",
  authorize(PERMISSIONS.PAYROLL_MANAGE),
  validate({ body: createSalaryComponentSchema }),
  payrollController.createSalaryComponent,
);
payrollRouter.patch(
  "/components/:id",
  authorize(PERMISSIONS.PAYROLL_MANAGE),
  validate({ params: salaryComponentIdParamsSchema, body: updateSalaryComponentSchema }),
  payrollController.updateSalaryComponent,
);
payrollRouter.delete(
  "/components/:id",
  authorize(PERMISSIONS.PAYROLL_MANAGE),
  validate({ params: salaryComponentIdParamsSchema }),
  payrollController.deleteSalaryComponent,
);

// Employee salaries
payrollRouter.get(
  "/salaries/me",
  authorize(PERMISSIONS.PAYROLL_SELF),
  payrollController.getMySalary,
);
payrollRouter.get(
  "/salaries",
  authorize(PERMISSIONS.PAYROLL_READ),
  validate({ query: listEmployeeSalariesQuerySchema }),
  payrollController.listEmployeeSalaries,
);
payrollRouter.get(
  "/salaries/:employeeId",
  authorize(PERMISSIONS.PAYROLL_READ),
  validate({ params: employeeSalaryParamsSchema }),
  payrollController.getEmployeeSalary,
);
payrollRouter.put(
  "/salaries/:employeeId",
  authorize(PERMISSIONS.PAYROLL_MANAGE),
  validate({ params: employeeSalaryParamsSchema, body: upsertEmployeeSalarySchema }),
  payrollController.upsertEmployeeSalary,
);

// Payroll runs
payrollRouter.get(
  "/runs",
  authorize(PERMISSIONS.PAYROLL_READ),
  validate({ query: listPayrollRunsQuerySchema }),
  payrollController.listPayrollRuns,
);
payrollRouter.post(
  "/runs",
  authorize(PERMISSIONS.PAYROLL_MANAGE),
  validate({ body: createPayrollRunSchema }),
  payrollController.createPayrollRun,
);
payrollRouter.get(
  "/runs/:id",
  authorize(PERMISSIONS.PAYROLL_READ),
  validate({ params: payrollRunIdParamsSchema }),
  payrollController.getPayrollRun,
);
payrollRouter.post(
  "/runs/:id/process",
  authorize(PERMISSIONS.PAYROLL_MANAGE),
  validate({ params: payrollRunIdParamsSchema }),
  payrollController.processPayrollRun,
);
payrollRouter.post(
  "/runs/:id/pay",
  authorize(PERMISSIONS.PAYROLL_MANAGE),
  validate({ params: payrollRunIdParamsSchema }),
  payrollController.payPayrollRun,
);
payrollRouter.post(
  "/runs/:id/cancel",
  authorize(PERMISSIONS.PAYROLL_MANAGE),
  validate({ params: payrollRunIdParamsSchema }),
  payrollController.cancelPayrollRun,
);

// Payslips
payrollRouter.get(
  "/payslips/me",
  authorize(PERMISSIONS.PAYROLL_SELF),
  validate({ query: myPayslipsQuerySchema }),
  payrollController.listMyPayslips,
);
payrollRouter.get(
  "/payslips",
  authorize(PERMISSIONS.PAYROLL_READ),
  validate({ query: listPayslipsQuerySchema }),
  payrollController.listPayslips,
);
payrollRouter.get(
  "/payslips/:id",
  authorize(PERMISSIONS.PAYROLL_SELF),
  validate({ params: payslipIdParamsSchema }),
  payrollController.getPayslip,
);
