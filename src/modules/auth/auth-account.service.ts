import type { AuthTokenType, Prisma } from "../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { badRequest, notFound } from "../../lib/errors.js";
import { writeAuditLog } from "../../lib/audit.js";
import { generateOpaqueToken, hashToken } from "../../lib/crypto.js";
import { sendPasswordResetEmail, sendVerificationEmail } from "../../lib/mail.js";
import { hashPassword } from "../../lib/password.js";
import { prisma } from "../../lib/prisma.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "./auth.interface.js";

export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

export async function createAuthToken(
  tx: Prisma.TransactionClient,
  userId: string,
  type: AuthTokenType,
  ttlMs: number,
): Promise<string> {
  await tx.authToken.updateMany({
    where: { userId, type, usedAt: null },
    data: { usedAt: new Date() },
  });
  const { rawToken, tokenHash } = generateOpaqueToken(32);
  await tx.authToken.create({
    data: {
      userId,
      type,
      tokenHash,
      expiresAt: new Date(Date.now() + ttlMs),
    },
  });
  return rawToken;
}

export async function verifyEmail(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await runTransaction(async (tx) => {
    const token = await tx.authToken.findUnique({ where: { tokenHash } });
    const now = new Date();
    if (
      !token ||
      token.type !== "EMAIL_VERIFICATION" ||
      token.usedAt !== null ||
      token.expiresAt <= now
    ) {
      throw badRequest("EMAIL_VERIFICATION_TOKEN_INVALID", "Verification token is invalid or expired");
    }
    const updated = await tx.authToken.updateMany({
      where: { id: token.id, usedAt: null },
      data: { usedAt: now },
    });
    if (updated.count !== 1) {
      throw badRequest("EMAIL_VERIFICATION_TOKEN_INVALID", "Verification token has already been used");
    }
    const user = await tx.user.update({
      where: { id: token.userId },
      data: { emailVerifiedAt: new Date() },
      select: { id: true, organizationId: true, email: true },
    });
    await writeAuditLog(tx, {
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "EMAIL_VERIFIED",
      entityType: "User",
      entityId: user.id,
    });
  });
}

export async function resendVerification(email: string): Promise<{ devToken?: string }> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive || user.emailVerifiedAt) return {};
  const rawToken = await runTransaction((tx) =>
    createAuthToken(tx, user.id, "EMAIL_VERIFICATION", EMAIL_VERIFICATION_TTL_MS),
  );
  await sendVerificationEmail(user.email, user.name, rawToken);
  return env.AUTH_DEV_EXPOSE_TOKENS ? { devToken: rawToken } : {};
}

export async function forgotPassword(email: string): Promise<{ devToken?: string }> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) return {};
  const rawToken = await runTransaction((tx) =>
    createAuthToken(tx, user.id, "PASSWORD_RESET", PASSWORD_RESET_TTL_MS),
  );
  await sendPasswordResetEmail(user.email, user.name, rawToken);
  return env.AUTH_DEV_EXPOSE_TOKENS ? { devToken: rawToken } : {};
}

export async function resetPassword(rawToken: string, newPassword: string, meta: RequestMeta): Promise<void> {
  const tokenHash = hashToken(rawToken);
  const passwordHash = await hashPassword(newPassword);
  await runTransaction(async (tx) => {
    const token = await tx.authToken.findUnique({ where: { tokenHash } });
    const now = new Date();
    if (!token || token.type !== "PASSWORD_RESET" || token.usedAt !== null || token.expiresAt <= now) {
      throw badRequest("PASSWORD_RESET_TOKEN_INVALID", "Password reset token is invalid or expired");
    }
    const updated = await tx.authToken.updateMany({
      where: { id: token.id, usedAt: null },
      data: { usedAt: now },
    });
    if (updated.count !== 1) {
      throw badRequest("PASSWORD_RESET_TOKEN_INVALID", "Password reset token has already been used");
    }
    const user = await tx.user.update({
      where: { id: token.userId },
      data: {
        passwordHash,
        emailVerifiedAt: now,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      select: { id: true, organizationId: true, email: true, emailVerifiedAt: true },
    });
    await tx.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });
    await writeAuditLog(tx, {
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "PASSWORD_RESET",
      entityType: "User",
      entityId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}

export interface SessionInfo {
  id: string;
  current: boolean;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
}

export async function listSessions(auth: AuthContext, currentRefreshRaw: string | undefined): Promise<SessionInfo[]> {
  const now = new Date();
  const tokens = await prisma.refreshToken.findMany({
    where: { userId: auth.userId, revokedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      familyId: true,
      tokenHash: true,
      createdByIp: true,
      userAgent: true,
      createdAt: true,
      expiresAt: true,
    },
  });
  const currentHash = currentRefreshRaw ? hashToken(currentRefreshRaw) : null;
  const seen = new Set<string>();
  const sessions: SessionInfo[] = [];
  for (const token of tokens) {
    if (seen.has(token.familyId)) continue;
    seen.add(token.familyId);
    sessions.push({
      id: token.familyId,
      current: currentHash !== null && token.tokenHash === currentHash,
      ip: token.createdByIp,
      userAgent: token.userAgent,
      createdAt: token.createdAt.toISOString(),
      expiresAt: token.expiresAt.toISOString(),
    });
  }
  return sessions;
}

export async function revokeSession(auth: AuthContext, familyId: string): Promise<void> {
  const result = await prisma.refreshToken.updateMany({
    where: { userId: auth.userId, familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (result.count === 0) {
    throw notFound("SESSION_NOT_FOUND", "Session not found");
  }
}

