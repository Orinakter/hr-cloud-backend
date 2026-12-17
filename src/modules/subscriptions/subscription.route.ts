import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization, requirePlatformOwner } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as subscriptionController from "./subscription.controller.js";
import { assignSubscriptionParamsSchema, assignSubscriptionSchema } from "./subscription.validation.js";

export const subscriptionRouter = Router();

subscriptionRouter.use(requireAuth, requireOrganization);
subscriptionRouter.get("/", authorize(PERMISSIONS.SUBSCRIPTION_READ), subscriptionController.getSubscriptionOverview);

export const platformSubscriptionRouter = Router();

platformSubscriptionRouter.use(requireAuth, requirePlatformOwner);
platformSubscriptionRouter.get("/subscriptions", subscriptionController.listPlatformSubscriptions);
platformSubscriptionRouter.patch(
  "/organizations/:organizationId/subscription",
  validate({ params: assignSubscriptionParamsSchema, body: assignSubscriptionSchema }),
  subscriptionController.assignSubscription,
);
