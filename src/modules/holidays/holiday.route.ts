import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as holidayController from "./holiday.controller.js";
import {
  createHolidaySchema,
  holidayIdParamsSchema,
  updateHolidaySchema,
} from "./holiday.validation.js";

export const holidayRouter = Router();

holidayRouter.use(requireAuth, requireOrganization, requireFeature("attendance"));

holidayRouter.get("/", authorize(PERMISSIONS.HOLIDAY_READ), holidayController.listHolidays);
holidayRouter.get(
  "/:id",
  authorize(PERMISSIONS.HOLIDAY_READ),
  validate({ params: holidayIdParamsSchema }),
  holidayController.getHoliday,
);
holidayRouter.post(
  "/",
  authorize(PERMISSIONS.HOLIDAY_MANAGE),
  validate({ body: createHolidaySchema }),
  holidayController.createHoliday,
);
holidayRouter.patch(
  "/:id",
  authorize(PERMISSIONS.HOLIDAY_MANAGE),
  validate({ params: holidayIdParamsSchema, body: updateHolidaySchema }),
  holidayController.updateHoliday,
);
holidayRouter.delete(
  "/:id",
  authorize(PERMISSIONS.HOLIDAY_MANAGE),
  validate({ params: holidayIdParamsSchema }),
  holidayController.deleteHoliday,
);
