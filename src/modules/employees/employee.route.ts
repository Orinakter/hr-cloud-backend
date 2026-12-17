import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as employeeController from "./employee.controller.js";
import {
  createEmployeeHistorySchema,
  createEmployeeSchema,
  employeeIdParamsSchema,
  updateEmployeeSchema,
} from "./employee.validation.js";

export const employeeRouter = Router();

employeeRouter.use(requireAuth, requireOrganization, requireFeature("core_hr"));

employeeRouter.get("/me", authorize(PERMISSIONS.EMPLOYEE_SELF), employeeController.getMyEmployee);
employeeRouter.get("/", authorize(PERMISSIONS.EMPLOYEE_READ), employeeController.listEmployees);
employeeRouter.get(
  "/:id",
  authorize(PERMISSIONS.EMPLOYEE_READ),
  validate({ params: employeeIdParamsSchema }),
  employeeController.getEmployee,
);
employeeRouter.post(
  "/",
  authorize(PERMISSIONS.EMPLOYEE_MANAGE),
  validate({ body: createEmployeeSchema }),
  employeeController.createEmployee,
);
employeeRouter.patch(
  "/:id",
  authorize(PERMISSIONS.EMPLOYEE_MANAGE),
  validate({ params: employeeIdParamsSchema, body: updateEmployeeSchema }),
  employeeController.updateEmployee,
);
employeeRouter.delete(
  "/:id",
  authorize(PERMISSIONS.EMPLOYEE_MANAGE),
  validate({ params: employeeIdParamsSchema }),
  employeeController.deleteEmployee,
);
employeeRouter.get(
  "/:id/history",
  authorize(PERMISSIONS.EMPLOYEE_READ),
  validate({ params: employeeIdParamsSchema }),
  employeeController.listEmployeeHistory,
);
employeeRouter.post(
  "/:id/history",
  authorize(PERMISSIONS.EMPLOYEE_MANAGE),
  validate({ params: employeeIdParamsSchema, body: createEmployeeHistorySchema }),
  employeeController.createEmployeeHistory,
);
