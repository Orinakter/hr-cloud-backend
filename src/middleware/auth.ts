import type { Request, RequestHandler } from "express";
import { getPermissionsForRole, type Permission } from "../config/permissions.js";
import { AppError, forbidden, unauthorized } from "../lib/errors.js";
import { verifyAccessToken } from "../lib/jwt.js";
import { prisma } from "../lib/prisma.js";
import { ACCESS_COOKIE_NAME, getCookie } from "../lib/cookies.js";

export function extractAccessToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    const token = header.slice(7).trim();
    if (token.length > 0) return token;
  }
  return getCookie(req, ACCESS_COOKIE_NAME);
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = extractAccessToken(req);
  if (!token) {
    throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  }
  const payload = await verifyAccessToken(token);
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    include: { employee: { select: { id: true, departmentId: true } } },
  });
  if (!user) {
    throw unauthorized("AUTH_SESSION_INVALID", "Session is no longer valid");
  }
  if (!user.isActive) {
    throw unauthorized("AUTH_ACCOUNT_DISABLED", "This account has been deactivated");
  }
  if ((user.organizationId ?? null) !== payload.organizationId) {
    throw unauthorized("AUTH_SESSION_INVALID", "Session organization is no longer valid");
  }
  req.auth = {
    userId: user.id,
    organizationId: user.organizationId,
    role: user.role,
    email: user.email,
    name: user.name,
    locale: user.locale,
    permissions: getPermissionsForRole(user.role),
    employeeId: user.employee?.id ?? null,
    departmentId: user.employee?.departmentId ?? null,
  };
  next();
};

export function authorize(...required: Permission[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      throw unauthorized("AUTH_REQUIRED", "Authentication is required");
    }
    const missing = required.filter((permission) => !req.auth?.permissions.includes(permission));
    if (missing.length > 0) {
      throw forbidden("FORBIDDEN", "You do not have permission to perform this action");
    }
    next();
  };
}

export const requireOrganization: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  }
  if (!req.auth.organizationId) {
    throw new AppError(403, "ORGANIZATION_REQUIRED", "This operation requires an organization account");
  }
  next();
};

export const requirePlatformOwner: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  }
  if (req.auth.role !== "PLATFORM_OWNER") {
    throw forbidden("FORBIDDEN", "Platform owner access is required");
  }
  next();
};
