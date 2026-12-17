import type { Request, RequestHandler } from "express";
import { clearAuthCookies, getCookie, REFRESH_COOKIE_NAME, setAuthCookies } from "../../lib/cookies.js";
import { sendResponse } from "../../lib/response.js";
import type { RequestMeta } from "./auth.interface.js";
import * as authService from "./auth.service.js";
import type { LoginInput, LogoutInput, RegisterInput } from "./auth.validation.js";

function requestMeta(req: Request): RequestMeta {
  const userAgentHeader = req.headers["user-agent"];
  return {
    ip: req.ip ?? null,
    userAgent: typeof userAgentHeader === "string" ? userAgentHeader.slice(0, 500) : null,
  };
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

export const logout: RequestHandler<Record<string, never>, unknown, LogoutInput> = async (req, res) => {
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
