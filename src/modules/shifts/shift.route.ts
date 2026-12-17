import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as shiftController from "./shift.controller.js";
import { createShiftSchema, shiftIdParamsSchema, updateShiftSchema } from "./shift.validation.js";

export const shiftRouter = Router();

shiftRouter.use(requireAuth, requireOrganization, requireFeature("attendance"));

shiftRouter.get("/", authorize(PERMISSIONS.SHIFT_READ), shiftController.listShifts);
shiftRouter.get(
  "/:id",
  authorize(PERMISSIONS.SHIFT_READ),
  validate({ params: shiftIdParamsSchema }),
  shiftController.getShift,
);
shiftRouter.post(
  "/",
  authorize(PERMISSIONS.SHIFT_MANAGE),
  validate({ body: createShiftSchema }),
  shiftController.createShift,
);
shiftRouter.patch(
  "/:id",
  authorize(PERMISSIONS.SHIFT_MANAGE),
  validate({ params: shiftIdParamsSchema, body: updateShiftSchema }),
  shiftController.updateShift,
);
shiftRouter.delete(
  "/:id",
  authorize(PERMISSIONS.SHIFT_MANAGE),
  validate({ params: shiftIdParamsSchema }),
  shiftController.deleteShift,
);
