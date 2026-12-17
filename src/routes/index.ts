import { Router } from "express";
import { authRouter } from "../modules/auth/auth.route.js";
import { billingRouter } from "../modules/billing/billing.route.js";
import { organizationRouter } from "../modules/organizations/organization.route.js";
import { platformPlanRouter, publicPlanRouter } from "../modules/plans/plan.route.js";
import { platformSubscriptionRouter, subscriptionRouter } from "../modules/subscriptions/subscription.route.js";
import { userRouter } from "../modules/users/user.route.js";

export const apiRouter = Router();

apiRouter.use("/auth", authRouter);
apiRouter.use("/plans", publicPlanRouter);
apiRouter.use("/organization", organizationRouter);
apiRouter.use("/users", userRouter);
apiRouter.use("/subscription", subscriptionRouter);
apiRouter.use("/billing", billingRouter);
apiRouter.use("/platform", platformPlanRouter);
apiRouter.use("/platform", platformSubscriptionRouter);
