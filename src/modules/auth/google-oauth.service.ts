import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import { AppError, badRequest, conflict, forbidden } from "../../lib/errors.js";
import { writeAuditLog } from "../../lib/audit.js";
import { generateOpaqueToken, hashToken, safeStringEqual } from "../../lib/crypto.js";
import { prisma } from "../../lib/prisma.js";
import { runTransaction } from "../../lib/transaction.js";
import { createOrganizationWithAdmin } from "../organizations/organization-bootstrap.service.js";
import type { RequestMeta } from "./auth.interface.js";
import { toPublicUser } from "./auth.interface.js";
import type { AuthResult } from "./auth.service.js";
import { generateRefreshTokenPair, issueAccessToken } from "./auth.service.js";
import { googleOAuthClient } from "./google-oauth.client.js";

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function assertGoogleConfigured(): void {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new AppError(503, "GOOGLE_OAUTH_NOT_CONFIGURED", "Google OAuth is not configured");
  }
}

export function sanitizeRedirectPath(value: string | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("\n") || value.includes("\r")) {
    return "/";
  }
  return value.slice(0, 300);
}

export interface GoogleStartInput {
  redirect?: string;
  organizationName?: string;
  locale?: string;
}

export async function startGoogleOAuth(
  input: GoogleStartInput,
): Promise<{ authorizationUrl: string; state: string; expiresAt: string }> {
  assertGoogleConfigured();
  const { rawToken: state, tokenHash } = generateOpaqueToken(32);
  const expiresAt = new Date(Date.now() + OAUTH_STATE_TTL_MS);
  await prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.oAuthState.create({
    data: {
      stateHash: tokenHash,
      redirectPath: sanitizeRedirectPath(input.redirect),
      organizationName: input.organizationName?.trim() || null,
      expiresAt,
    },
  });

  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: env.GOOGLE_REDIRECT_URI,
    response_type: "code",
    scope: "openid email profile",
    state,
    access_type: "offline",
    prompt: "select_account",
  });
  return {
    authorizationUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    state,
    expiresAt: expiresAt.toISOString(),
  };
}

export interface GoogleCallbackInput {
  code: string;
  state: string;
  stateCookie: string | undefined;
}

export interface GoogleAuthResult extends AuthResult {
  isNewUser: boolean;
  redirectPath: string;
}

export async function completeGoogleOAuth(input: GoogleCallbackInput, meta: RequestMeta): Promise<GoogleAuthResult> {
  assertGoogleConfigured();
  if (!input.stateCookie || !safeStringEqual(input.stateCookie, input.state)) {
    throw badRequest("OAUTH_STATE_INVALID", "OAuth state validation failed");
  }
  const stateHash = hashToken(input.state);
  const stateRow = await prisma.oAuthState.findUnique({ where: { stateHash } });
  const now = new Date();
  if (!stateRow || stateRow.usedAt !== null || stateRow.expiresAt <= now) {
    throw badRequest("OAUTH_STATE_EXPIRED", "OAuth state is invalid or expired");
  }
  const consumed = await prisma.oAuthState.updateMany({
    where: { id: stateRow.id, usedAt: null },
    data: { usedAt: now },
  });
  if (consumed.count !== 1) {
    throw badRequest("OAUTH_STATE_INVALID", "OAuth state has already been used");
  }

  const accessToken = await googleOAuthClient.exchangeCode(input.code);
  const googleUser = await googleOAuthClient.getUserInfo(accessToken);
  if (!googleUser.emailVerified) {
    throw forbidden("GOOGLE_EMAIL_NOT_VERIFIED", "Google account email is not verified");
  }

  const refresh = generateRefreshTokenPair();
  const familyId = randomUUID();
  const verifiedAt = new Date();

  const outcome = await runTransaction(async (tx) => {
    const byGoogle = await tx.user.findUnique({ where: { googleId: googleUser.sub } });
    if (byGoogle) {
      if (!byGoogle.isActive) {
        throw forbidden("AUTH_ACCOUNT_DISABLED", "This account has been deactivated");
      }
      const user = await tx.user.update({
        where: { id: byGoogle.id },
        data: {
          lastLoginAt: now,
          emailVerifiedAt: byGoogle.emailVerifiedAt ?? verifiedAt,
          avatarUrl: byGoogle.avatarUrl ?? googleUser.picture ?? null,
        },
        include: { employee: { select: { id: true, departmentId: true } } },
      });
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: refresh.tokenHash,
          familyId,
          expiresAt: refresh.expiresAt,
          createdByIp: meta.ip,
          userAgent: meta.userAgent,
        },
      });
      await writeAuditLog(tx, {
        organizationId: user.organizationId,
        actorUserId: user.id,
        action: "AUTH_GOOGLE_LOGIN",
        entityType: "User",
        entityId: user.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { user, organization: null, isNewUser: false };
    }

    const byEmail = await tx.user.findUnique({ where: { email: googleUser.email } });
    if (byEmail) {
      if (!byEmail.isActive) {
        throw forbidden("AUTH_ACCOUNT_DISABLED", "This account has been deactivated");
      }
      if (byEmail.googleId && byEmail.googleId !== googleUser.sub) {
        throw conflict("GOOGLE_ACCOUNT_CONFLICT", "This email is already linked to another Google account");
      }
      const user = await tx.user.update({
        where: { id: byEmail.id },
        data: {
          googleId: googleUser.sub,
          emailVerifiedAt: byEmail.emailVerifiedAt ?? verifiedAt,
          avatarUrl: byEmail.avatarUrl ?? googleUser.picture ?? null,
          lastLoginAt: now,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
        include: { employee: { select: { id: true, departmentId: true } } },
      });
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: refresh.tokenHash,
          familyId,
          expiresAt: refresh.expiresAt,
          createdByIp: meta.ip,
          userAgent: meta.userAgent,
        },
      });
      await writeAuditLog(tx, {
        organizationId: user.organizationId,
        actorUserId: user.id,
        action: "AUTH_GOOGLE_LINKED_LOGIN",
        entityType: "User",
        entityId: user.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { user, organization: null, isNewUser: false };
    }

    const displayName = googleUser.name?.trim() || googleUser.email.split("@")[0] || "HR Cloud User";
    const organizationName = stateRow.organizationName?.trim() || `${displayName}'s Organization`;
    const { organization, user } = await createOrganizationWithAdmin(tx, {
      organizationName,
      adminEmail: googleUser.email,
      adminName: displayName,
      googleId: googleUser.sub,
      emailVerifiedAt: verifiedAt,
    });
    if (googleUser.picture) {
      await tx.user.update({ where: { id: user.id }, data: { avatarUrl: googleUser.picture } });
    }
    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: refresh.tokenHash,
        familyId,
        expiresAt: refresh.expiresAt,
        createdByIp: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    await writeAuditLog(tx, {
      organizationId: organization.id,
      actorUserId: user.id,
      action: "AUTH_GOOGLE_REGISTERED",
      entityType: "User",
      entityId: user.id,
      metadata: { email: user.email, organizationName: organization.name },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    const hydrated = await tx.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { employee: { select: { id: true, departmentId: true } } },
    });
    return { user: hydrated, organization, isNewUser: true };
  });

  const tokens = await issueAccessToken(outcome.user);
  return {
    user: toPublicUser(outcome.user),
    tokens,
    refreshToken: refresh.rawToken,
    organization: outcome.organization
      ? { id: outcome.organization.id, name: outcome.organization.name, slug: outcome.organization.slug }
      : undefined,
    isNewUser: outcome.isNewUser,
    redirectPath: stateRow.redirectPath ?? "/",
  };
}
