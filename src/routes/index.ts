import { Router } from "express";
import { authRouter } from "../modules/auth/auth.route.js";

export const apiRouter = Router();

apiRouter.use("/auth", authRouter);
