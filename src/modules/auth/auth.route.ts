import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { authRateLimiter } from "../../middleware/security.js";
import * as authController from "./auth.controller.js";
import { loginSchema, logoutSchema, registerSchema } from "./auth.validation.js";

export const authRouter = Router();

authRouter.post("/register", authRateLimiter, validate({ body: registerSchema }), authController.register);
authRouter.post("/login", authRateLimiter, validate({ body: loginSchema }), authController.login);
authRouter.post("/refresh", authRateLimiter, authController.refresh);
authRouter.post("/logout", validate({ body: logoutSchema }), authController.logout);
authRouter.get("/me", requireAuth, authController.me);
