import { Router } from "express";
import { requireAuth, requirePlatformOwner } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as planController from "./plan.controller.js";
import {
  createPlanSchema,
  createPriceSchema,
  planCodeParamsSchema,
  planIdNestedParamsSchema,
  planIdParamsSchema,
  priceIdParamsSchema,
  updatePlanSchema,
  updatePriceSchema,
} from "./plan.validation.js";

export const publicPlanRouter = Router();

publicPlanRouter.get("/", planController.listPublicPlans);
publicPlanRouter.get("/:code", validate({ params: planCodeParamsSchema }), planController.getPublicPlan);

export const platformPlanRouter = Router();

platformPlanRouter.use(requireAuth, requirePlatformOwner);

platformPlanRouter.get("/plans", planController.listPlatformPlans);
platformPlanRouter.post("/plans", validate({ body: createPlanSchema }), planController.createPlan);
platformPlanRouter.patch(
  "/plans/:id",
  validate({ params: planIdParamsSchema, body: updatePlanSchema }),
  planController.updatePlan,
);
platformPlanRouter.delete("/plans/:id", validate({ params: planIdParamsSchema }), planController.deletePlan);
platformPlanRouter.post(
  "/plans/:planId/prices",
  validate({ params: planIdNestedParamsSchema, body: createPriceSchema }),
  planController.createPlanPrice,
);
platformPlanRouter.patch(
  "/prices/:id",
  validate({ params: priceIdParamsSchema, body: updatePriceSchema }),
  planController.updatePlanPrice,
);
platformPlanRouter.delete("/prices/:id", validate({ params: priceIdParamsSchema }), planController.deletePlanPrice);
