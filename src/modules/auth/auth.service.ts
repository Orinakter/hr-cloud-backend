import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import { getPermissionsForRole } from "../../config/permissions.js";
import { AppError, conflict, unauthorized } from "../../lib/errors.js";
import { writeAuditLog } from "../../lib/audit.js";
import { generateOpaqueToken, hashToken } from "../../lib/crypto.js";
import { signAccessToken } from "../../lib/jwt.js";
import { logger } from "../../lib/logger.js";
import { sendVerificationEmail } from "../../lib/mail.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import { prisma } from "../../lib/prisma.js";
import { runTransaction } from "../../lib/transaction.js";
import { createOrganizationWithAdmin } from "../organizations/organization-bootstrap.service.js";
import { createAuthToken, EMAIL_VERIFICATION_TTL_MS } from "./auth-account.service.js";
import type { AuthContext, AuthTokens, PublicUser, RequestMeta, UserWithEmployee } from "./auth.interface.js";
import { toPublicUser } from "./auth.interface.js";
import type { LoginInput, RegisterInput } from "./auth.validation.js";

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

export function generateRefreshTokenPair(): { rawToken: string; tokenHash: string; expiresAt: Date } {
  const { rawToken, tokenHash } = generateOpaqueToken(48);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  return { rawToken, tokenHash, expiresAt };
}

async function revokeFamily(userId: string, familyId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function issueAccessToken(user: Pick<UserWithEmployee, "id" | "organizationId" | "role">): Promise<AuthTokens> {
  const { token, expiresInSeconds } = await signAccessToken({
    userId: user.id,
    organizationId: user.organizationId,
    role: user.role,
  });
  return { accessToken: token, expiresInSeconds };
}

export interface AuthResult {
  user: PublicUser;
  tokens: AuthTokens;
  refreshToken: string;
  organization?: { id: string; name: string; slug: string };
  devEmailVerificationToken?: string;
}

export async function register(input: RegisterInput, meta: RequestMeta): Promise<AuthResult> {
  const passwordHash = await hashPassword(input.password);
  const { rawToken, tokenHash, expiresAt } = generateRefreshTokenPair();
  const familyId = randomUUID();

  const result = await runTransaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (existing) {
      throw conflict("EMAIL_ALREADY_REGISTERED", "An account with this email already exists");
    }
    const { organization, user } = await createOrganizationWithAdmin(tx, {
      organizationName: input.organizationName,
      adminEmail: input.email,
      adminName: input.name,
      passwordHash,
      locale: input.locale,
    });
    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        familyId,
        expiresAt,
        createdByIp: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    const verificationToken = await createAuthToken(tx, user.id, "EMAIL_VERIFICATION", EMAIL_VERIFICATION_TTL_MS);
    await writeAuditLog(tx, {
      organizationId: organization.id,
      actorUserId: user.id,
      action: "AUTH_REGISTERED",
      entityType: "User",
      entityId: user.id,
      metadata: { email: user.email, organizationName: organization.name },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { organization, user, verificationToken };
  });

  try {
    await sendVerificationEmail(result.user.email, result.user.name, result.verificationToken);
  } catch (error) {
    logger.warn({ err: error, userId: result.user.id }, "Could not send verification email during registration");
  }

  const tokens = await issueAccessToken(result.user);
  return {
    user: toPublicUser(result.user),
    tokens,
    refreshToken: rawToken,
    organization: { id: result.organization.id, name: result.organization.name, slug: result.organization.slug },
    ...(env.AUTH_DEV_EXPOSE_TOKENS ? { devEmailVerificationToken: result.verificationToken } : {}),
  };
}

export async function login(input: LoginInput, meta: RequestMeta): Promise<AuthResult> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: { employee: { select: { id: true, departmentId: true } } },
  });
  if (!user || !user.passwordHash) {
    throw unauthorized("AUTH_INVALID_CREDENTIALS", "Invalid email or password");
  }
  const now = new Date();
  if (user.lockedUntil && user.lockedUntil > now) {
    throw new AppError(423, "AUTH_ACCOUNT_LOCKED", "Account is temporarily locked due to too many failed login attempts");
  }
  if (!user.isActive) {
    throw new AppError(403, "AUTH_ACCOUNT_DISABLED", "This account has been deactivated");
  }

  const passwordValid = await verifyPassword(user.passwordHash, input.password);
  if (!passwordValid) {
    const attempts = user.failedLoginAttempts + 1;
    const shouldLock = attempts >= MAX_FAILED_LOGINS;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: shouldLock ? 0 : attempts,
        lockedUntil: shouldLock ? new Date(now.getTime() + LOCK_MINUTES * 60 * 1000) : null,
      },
    });
    if (shouldLock) {
      throw new AppError(423, "AUTH_ACCOUNT_LOCKED", "Account is temporarily locked due to too many failed login attempts");
    }
    throw unauthorized("AUTH_INVALID_CREDENTIALS", "Invalid email or password");
  }

  const { rawToken, tokenHash, expiresAt } = generateRefreshTokenPair();
  const familyId = randomUUID();

  await runTransaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: now },
    });
    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        familyId,
        expiresAt,
        createdByIp: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    await writeAuditLog(tx, {
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "AUTH_LOGIN",
      entityType: "User",
      entityId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });

  const tokens = await issueAccessToken(user);
  return { user: toPublicUser(user), tokens, refreshToken: rawToken };
}

export async function refreshSession(rawRefreshToken: string | undefined, meta: RequestMeta): Promise<AuthResult> {
  if (!rawRefreshToken) {
    throw unauthorized("AUTH_REFRESH_MISSING", "Refresh token is required");
  }
  const tokenHash = hashToken(rawRefreshToken);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: { include: { employee: { select: { id: true, departmentId: true } } } } },
  });
  if (!existing) {
    throw unauthorized("AUTH_REFRESH_INVALID", "Refresh token is invalid");
  }
  if (existing.revokedAt) {
    await revokeFamily(existing.userId, existing.familyId);
    throw unauthorized("AUTH_REFRESH_REUSED", "Refresh token reuse detected; session family revoked");
  }
  if (existing.expiresAt <= new Date()) {
    throw unauthorized("AUTH_REFRESH_EXPIRED", "Refresh token has expired");
  }
  const user = existing.user;
  if (!user.isActive) {
    await prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    throw unauthorized("AUTH_ACCOUNT_DISABLED", "This account has been deactivated");
  }

  const next = generateRefreshTokenPair();
  const newTokenId = randomUUID();
  const rotated = await runTransaction(async (tx) => {
    const updated = await tx.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: new Date(), replacedById: newTokenId },
    });
    if (updated.count !== 1) return false;
    await tx.refreshToken.create({
      data: {
        id: newTokenId,
        userId: user.id,
        tokenHash: next.tokenHash,
        familyId: existing.familyId,
        expiresAt: next.expiresAt,
        createdByIp: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    return true;
  });

  if (!rotated) {
    await revokeFamily(user.id, existing.familyId);
    throw unauthorized("AUTH_REFRESH_REUSED", "Refresh token reuse detected; session family revoked");
  }

  const tokens = await issueAccessToken(user);
  return { user: toPublicUser(user), tokens, refreshToken: next.rawToken };
}

export async function logout(
  rawRefreshToken: string | undefined,
  allDevices: boolean,
  actorUserId: string | null,
  meta: RequestMeta,
): Promise<void> {
  if (rawRefreshToken) {
    const tokenHash = hashToken(rawRefreshToken);
    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { userId: true, familyId: true },
    });
    if (existing) {
      if (allDevices) {
        await prisma.refreshToken.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      } else {
        await revokeFamily(existing.userId, existing.familyId);
      }
      await writeAuditLog(prisma, {
        actorUserId: existing.userId,
        action: "AUTH_LOGOUT",
        entityType: "User",
        entityId: existing.userId,
        metadata: { allDevices },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    }
  } else if (allDevices && actorUserId) {
    await prisma.refreshToken.updateMany({ where: { userId: actorUserId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}

export async function getCurrentUser(auth: AuthContext): Promise<{
  user: PublicUser;
  permissions: readonly string[];
  organization: { id: string; name: string; slug: string } | null;
}> {
  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    include: {
      employee: { select: { id: true, departmentId: true } },
      organization: { select: { id: true, name: true, slug: true } },
    },
  });
  if (!user) {
    throw unauthorized("AUTH_USER_NOT_FOUND", "User no longer exists");
  }
  return {
    user: toPublicUser(user),
    permissions: getPermissionsForRole(user.role),
    organization: user.organization ? { id: user.organization.id, name: user.organization.name, slug: user.organization.slug } : null,
  };
}
