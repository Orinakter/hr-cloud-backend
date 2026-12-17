import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as designationController from "./designation.controller.js";
import {
  createDesignationSchema,
  designationIdParamsSchema,
  updateDesignationSchema,
} from "./designation.validation.js";

export const designationRouter = Router();

designationRouter.use(requireAuth, requireOrganization, requireFeature("core_hr"));

designationRouter.get("/", authorize(PERMISSIONS.DESIGNATION_READ), designationController.listDesignations);
designationRouter.get(
  "/:id",
  authorize(PERMISSIONS.DESIGNATION_READ),
  validate({ params: designationIdParamsSchema }),
  designationController.getDesignation,
);
designationRouter.post(
  "/",
  authorize(PERMISSIONS.DESIGNATION_MANAGE),
  validate({ body: createDesignationSchema }),
  designationController.createDesignation,
);
designationRouter.patch(
  "/:id",
  authorize(PERMISSIONS.DESIGNATION_MANAGE),
  validate({ params: designationIdParamsSchema, body: updateDesignationSchema }),
  designationController.updateDesignation,
);
designationRouter.delete(
  "/:id",
  authorize(PERMISSIONS.DESIGNATION_MANAGE),
  validate({ params: designationIdParamsSchema }),
  designationController.deleteDesignation,
);
