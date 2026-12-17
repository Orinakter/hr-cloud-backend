import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { authRateLimiter } from "../../middleware/security.js";
import { validate } from "../../middleware/validate.js";
import * as authController from "./auth.controller.js";
import {
  emailOnlySchema,
  googleCallbackQuerySchema,
  googleCallbackSchema,
  googleStartQuerySchema,
  loginSchema,
  logoutSchema,
  registerSchema,
  resetPasswordSchema,
  sessionParamsSchema,
  tokenSchema,
} from "./auth.validation.js";

export const authRouter = Router();

authRouter.post("/register", authRateLimiter, validate({ body: registerSchema }), authController.register);
authRouter.post("/login", authRateLimiter, validate({ body: loginSchema }), authController.login);
authRouter.post("/refresh", authRateLimiter, authController.refresh);
authRouter.post("/logout", validate({ body: logoutSchema }), authController.logout);
authRouter.get("/me", requireAuth, authController.me);

authRouter.get("/google", authRateLimiter, validate({ query: googleStartQuerySchema }), authController.googleStart);
authRouter.post(
  "/google/callback",
  authRateLimiter,
  validate({ body: googleCallbackSchema }),
  authController.googleCallbackPost,
);
authRouter.get(
  "/google/callback",
  authRateLimiter,
  validate({ query: googleCallbackQuerySchema }),
  authController.googleCallbackGet,
);

authRouter.post("/verify-email", authRateLimiter, validate({ body: tokenSchema }), authController.verifyEmail);
authRouter.post("/resend-verification", authRateLimiter, validate({ body: emailOnlySchema }), authController.resendVerification);
authRouter.post("/forgot-password", authRateLimiter, validate({ body: emailOnlySchema }), authController.forgotPassword);
authRouter.post("/reset-password", authRateLimiter, validate({ body: resetPasswordSchema }), authController.resetPassword);

authRouter.get("/sessions", requireAuth, authController.listSessions);
authRouter.delete("/sessions/:familyId", requireAuth, validate({ params: sessionParamsSchema }), authController.revokeSession);
