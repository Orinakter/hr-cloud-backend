import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as billingController from "./billing.controller.js";
import { cancelSubscriptionSchema, changePlanSchema, checkoutSessionSchema } from "./billing.validation.js";

export const billingRouter = Router();

billingRouter.use(requireAuth, requireOrganization, authorize(PERMISSIONS.BILLING_MANAGE));

billingRouter.post(
  "/checkout",
  validate({ body: checkoutSessionSchema }),
  billingController.createCheckoutSession,
);
billingRouter.post("/portal", billingController.createPortalSession);
billingRouter.post(
  "/change-plan",
  validate({ body: changePlanSchema }),
  billingController.changePlan,
);
billingRouter.post(
  "/cancel",
  validate({ body: cancelSubscriptionSchema }),
  billingController.cancelSubscription,
);
billingRouter.post("/resume", billingController.resumeSubscription);
