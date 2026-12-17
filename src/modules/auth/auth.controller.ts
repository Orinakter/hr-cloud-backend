import type { Request, RequestHandler } from "express";
import { env } from "../../config/env.js";
import {
  clearAuthCookies,
  clearOAuthStateCookie,
  getCookie,
  OAUTH_STATE_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  setOAuthStateCookie,
} from "../../lib/cookies.js";
import { AppError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { sendResponse } from "../../lib/response.js";
import * as authAccountService from "./auth-account.service.js";
import type { RequestMeta } from "./auth.interface.js";
import * as authService from "./auth.service.js";
import * as googleOAuthService from "./google-oauth.service.js";
import type {
  EmailOnlyInput,
  GoogleCallbackInput,
  GoogleCallbackQuery,
  GoogleStartQuery,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  TokenInput,
} from "./auth.validation.js";

function requestMeta(req: Request): RequestMeta {
  const userAgentHeader = req.headers["user-agent"];
  return {
    ip: req.ip ?? null,
    userAgent: typeof userAgentHeader === "string" ? userAgentHeader.slice(0, 500) : null,
  };
}

function buildFrontendRedirect(path: string, params: Record<string, string>): string {
  const base = env.FRONTEND_URL.replace(/\/$/, "");
  const safePath = path.startsWith("/") && !path.startsWith("//") ? path : "/";
  const url = new URL(`${base}${safePath}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

export const register: RequestHandler<Record<string, never>, unknown, RegisterInput> = async (req, res) => {
  const result = await authService.register(req.body, requestMeta(req));
  setAuthCookies(res, {
    accessToken: result.tokens.accessToken,
    expiresInSeconds: result.tokens.expiresInSeconds,
    refreshToken: result.refreshToken,
  });
  sendResponse(res, {
    statusCode: 201,
    message: "Account and organization created",
    code: "AUTH_REGISTERED",
    data: {
      user: result.user,
      organization: result.organization,
      accessToken: result.tokens.accessToken,
      expiresInSeconds: result.tokens.expiresInSeconds,
      ...(result.devEmailVerificationToken ? { devEmailVerificationToken: result.devEmailVerificationToken } : {}),
    },
  });
};

export const login: RequestHandler<Record<string, never>, unknown, LoginInput> = async (req, res) => {
  const result = await authService.login(req.body, requestMeta(req));
  setAuthCookies(res, {
    accessToken: result.tokens.accessToken,
    expiresInSeconds: result.tokens.expiresInSeconds,
    refreshToken: result.refreshToken,
  });
  sendResponse(res, {
    message: "Login successful",
    code: "AUTH_LOGGED_IN",
    data: {
      user: result.user,
      accessToken: result.tokens.accessToken,
      expiresInSeconds: result.tokens.expiresInSeconds,
    },
  });
};

export const refresh: RequestHandler = async (req, res) => {
  const rawRefreshToken = getCookie(req, REFRESH_COOKIE_NAME);
  const result = await authService.refreshSession(rawRefreshToken, requestMeta(req));
  setAuthCookies(res, {
    accessToken: result.tokens.accessToken,
    expiresInSeconds: result.tokens.expiresInSeconds,
    refreshToken: result.refreshToken,
  });
  sendResponse(res, {
    message: "Session refreshed",
    code: "AUTH_REFRESHED",
    data: {
      user: result.user,
      accessToken: result.tokens.accessToken,
      expiresInSeconds: result.tokens.expiresInSeconds,
    },
  });
};

export const logout: RequestHandler<Record<string, never>, unknown, { allDevices: boolean }> = async (req, res) => {
  const rawRefreshToken = getCookie(req, REFRESH_COOKIE_NAME);
  await authService.logout(rawRefreshToken, req.body.allDevices, req.auth?.userId ?? null, requestMeta(req));
  clearAuthCookies(res);
  sendResponse(res, { message: "Logged out", code: "AUTH_LOGGED_OUT", data: { loggedOut: true } });
};

export const me: RequestHandler = async (req, res) => {
  if (!req.auth) {
    res.status(401).json({ success: false, statusCode: 401, code: "AUTH_REQUIRED", message: "Authentication is required" });
    return;
  }
  const result = await authService.getCurrentUser(req.auth);
  sendResponse(res, {
    message: "Current user retrieved",
    code: "AUTH_ME",
    data: result,
  });
};

export const googleStart: RequestHandler<Record<string, never>, unknown, unknown, GoogleStartQuery> = async (req, res) => {
  const result = await googleOAuthService.startGoogleOAuth({
    redirect: req.query.redirect,
    organizationName: req.query.organizationName,
  });
  setOAuthStateCookie(res, result.state);
  if (req.query.mode === "json") {
    sendResponse(res, {
      message: "Google authorization URL generated",
      code: "GOOGLE_OAUTH_STARTED",
      data: { authorizationUrl: result.authorizationUrl, expiresAt: result.expiresAt },
    });
    return;
  }
  res.redirect(302, result.authorizationUrl);
};

export const googleCallbackPost: RequestHandler<Record<string, never>, unknown, GoogleCallbackInput> = async (req, res) => {
  const stateCookie = getCookie(req, OAUTH_STATE_COOKIE_NAME);
  const result = await googleOAuthService.completeGoogleOAuth(
    { code: req.body.code, state: req.body.state, stateCookie },
    requestMeta(req),
  );
  clearOAuthStateCookie(res);
  setAuthCookies(res, {
    accessToken: result.tokens.accessToken,
    expiresInSeconds: result.tokens.expiresInSeconds,
    refreshToken: result.refreshToken,
  });
  sendResponse(res, {
    message: result.isNewUser ? "Google account registered" : "Google login successful",
    code: "GOOGLE_AUTHENTICATED",
    data: {
      user: result.user,
      organization: result.organization,
      accessToken: result.tokens.accessToken,
      expiresInSeconds: result.tokens.expiresInSeconds,
      isNewUser: result.isNewUser,
    },
  });
};

export const googleCallbackGet: RequestHandler<Record<string, never>, unknown, unknown, GoogleCallbackQuery> = async (
  req,
  res,
) => {
  if (req.query.error || !req.query.code || !req.query.state) {
    res.redirect(302, buildFrontendRedirect("/", { oauth: "error", code: "GOOGLE_OAUTH_DENIED" }));
    return;
  }
  try {
    const stateCookie = getCookie(req, OAUTH_STATE_COOKIE_NAME);
    const result = await googleOAuthService.completeGoogleOAuth(
      { code: req.query.code, state: req.query.state, stateCookie },
      requestMeta(req),
    );
    clearOAuthStateCookie(res);
    setAuthCookies(res, {
      accessToken: result.tokens.accessToken,
      expiresInSeconds: result.tokens.expiresInSeconds,
      refreshToken: result.refreshToken,
    });
    res.redirect(302, buildFrontendRedirect(result.redirectPath, { oauth: "success" }));
  } catch (error) {
    const code = error instanceof AppError ? error.code : "GOOGLE_AUTH_FAILED";
    if (!(error instanceof AppError)) {
      logger.warn({ err: error }, "Google OAuth callback failed");
    }
    res.redirect(302, buildFrontendRedirect("/", { oauth: "error", code }));
  }
};

export const verifyEmail: RequestHandler<Record<string, never>, unknown, TokenInput> = async (req, res) => {
  await authAccountService.verifyEmail(req.body.token);
  sendResponse(res, { message: "Email verified", code: "EMAIL_VERIFIED", data: { verified: true } });
};

export const resendVerification: RequestHandler<Record<string, never>, unknown, EmailOnlyInput> = async (req, res) => {
  const result = await authAccountService.resendVerification(req.body.email);
  sendResponse(res, {
    message: "If the account exists and is unverified, a verification email has been sent",
    code: "EMAIL_VERIFICATION_SENT",
    data: { sent: true, ...(result.devToken ? { devToken: result.devToken } : {}) },
  });
};

export const forgotPassword: RequestHandler<Record<string, never>, unknown, EmailOnlyInput> = async (req, res) => {
  const result = await authAccountService.forgotPassword(req.body.email);
  sendResponse(res, {
    message: "If the account exists, a password reset email has been sent",
    code: "PASSWORD_RESET_EMAIL_SENT",
    data: { sent: true, ...(result.devToken ? { devToken: result.devToken } : {}) },
  });
};

export const resetPassword: RequestHandler<Record<string, never>, unknown, ResetPasswordInput> = async (req, res) => {
  await authAccountService.resetPassword(req.body.token, req.body.password, requestMeta(req));
  clearAuthCookies(res);
  sendResponse(res, {
    message: "Password has been reset. Please sign in with your new password.",
    code: "PASSWORD_RESET",
    data: { reset: true },
  });
};

export const listSessions: RequestHandler = async (req, res) => {
  if (!req.auth) {
    res.status(401).json({ success: false, statusCode: 401, code: "AUTH_REQUIRED", message: "Authentication is required" });
    return;
  }
  const currentRefresh = getCookie(req, REFRESH_COOKIE_NAME);
  const sessions = await authAccountService.listSessions(req.auth, currentRefresh);
  sendResponse(res, { message: "Sessions retrieved", code: "SESSIONS_LISTED", data: sessions });
};

export const revokeSession: RequestHandler<{ familyId: string }> = async (req, res) => {
  if (!req.auth) {
    res.status(401).json({ success: false, statusCode: 401, code: "AUTH_REQUIRED", message: "Authentication is required" });
    return;
  }
  await authAccountService.revokeSession(req.auth, req.params.familyId);
  sendResponse(res, { message: "Session revoked", code: "SESSION_REVOKED", data: { revoked: true } });
};
