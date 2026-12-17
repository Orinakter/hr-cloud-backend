import type { CookieOptions, Request, Response } from "express";
import { env } from "../config/env.js";

export const ACCESS_COOKIE_NAME = "accessToken";
export const REFRESH_COOKIE_NAME = "refreshToken";
export const ACCESS_COOKIE_PATH = "/api/v1";
export const REFRESH_COOKIE_PATH = "/api/v1/auth";
export const OAUTH_STATE_COOKIE_NAME = "oauthState";
export const OAUTH_STATE_COOKIE_PATH = "/api/v1/auth/google";

function baseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: env.COOKIE_SAMESITE,
  };
}

export function getCookie(req: Request, name: string): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function setAuthCookies(
  res: Response,
  tokens: { accessToken: string; expiresInSeconds: number; refreshToken: string },
): void {
  const base = baseCookieOptions();
  res.cookie(ACCESS_COOKIE_NAME, tokens.accessToken, {
    ...base,
    path: ACCESS_COOKIE_PATH,
    maxAge: tokens.expiresInSeconds * 1000,
  });
  res.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    ...base,
    path: REFRESH_COOKIE_PATH,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookies(res: Response): void {
  const base = baseCookieOptions();
  res.clearCookie(ACCESS_COOKIE_NAME, { ...base, path: ACCESS_COOKIE_PATH });
  res.clearCookie(REFRESH_COOKIE_NAME, { ...base, path: REFRESH_COOKIE_PATH });
}

export function setOAuthStateCookie(res: Response, state: string): void {
  res.cookie(OAUTH_STATE_COOKIE_NAME, state, {
    ...baseCookieOptions(),
    path: OAUTH_STATE_COOKIE_PATH,
    maxAge: 10 * 60 * 1000,
  });
}

export function clearOAuthStateCookie(res: Response): void {
  res.clearCookie(OAUTH_STATE_COOKIE_NAME, { ...baseCookieOptions(), path: OAUTH_STATE_COOKIE_PATH });
}
