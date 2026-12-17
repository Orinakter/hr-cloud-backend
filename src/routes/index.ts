import { Router } from "express";
import { authRouter } from "../modules/auth/auth.route.js";
import { organizationRouter } from "../modules/organizations/organization.route.js";
import { userRouter } from "../modules/users/user.route.js";

export const apiRouter = Router();

apiRouter.use("/auth", authRouter);
apiRouter.use("/organization", organizationRouter);
apiRouter.use("/users", userRouter);
