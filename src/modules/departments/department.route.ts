import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as departmentController from "./department.controller.js";
import {
  createDepartmentSchema,
  departmentIdParamsSchema,
  updateDepartmentSchema,
} from "./department.validation.js";

export const departmentRouter = Router();

departmentRouter.use(requireAuth, requireOrganization, requireFeature("core_hr"));

departmentRouter.get("/", authorize(PERMISSIONS.DEPARTMENT_READ), departmentController.listDepartments);
departmentRouter.get(
  "/:id",
  authorize(PERMISSIONS.DEPARTMENT_READ),
  validate({ params: departmentIdParamsSchema }),
  departmentController.getDepartment,
);
departmentRouter.post(
  "/",
  authorize(PERMISSIONS.DEPARTMENT_MANAGE),
  validate({ body: createDepartmentSchema }),
  departmentController.createDepartment,
);
departmentRouter.patch(
  "/:id",
  authorize(PERMISSIONS.DEPARTMENT_MANAGE),
  validate({ params: departmentIdParamsSchema, body: updateDepartmentSchema }),
  departmentController.updateDepartment,
);
departmentRouter.delete(
  "/:id",
  authorize(PERMISSIONS.DEPARTMENT_MANAGE),
  validate({ params: departmentIdParamsSchema }),
  departmentController.deleteDepartment,
);
