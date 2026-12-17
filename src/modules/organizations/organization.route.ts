import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as organizationController from "./organization.controller.js";
import { updateOrganizationSchema, updateOrganizationSettingsSchema } from "./organization.validation.js";

export const organizationRouter = Router();

organizationRouter.use(requireAuth, requireOrganization);

organizationRouter.get("/", authorize(PERMISSIONS.ORG_READ), organizationController.getOrganization);
organizationRouter.patch(
  "/",
  authorize(PERMISSIONS.ORG_UPDATE),
  validate({ body: updateOrganizationSchema }),
  organizationController.updateOrganization,
);
organizationRouter.get(
  "/settings",
  authorize(PERMISSIONS.SETTINGS_READ),
  organizationController.getOrganizationSettings,
);
organizationRouter.patch(
  "/settings",
  authorize(PERMISSIONS.SETTINGS_UPDATE),
  validate({ body: updateOrganizationSettingsSchema }),
  organizationController.updateOrganizationSettings,
);
