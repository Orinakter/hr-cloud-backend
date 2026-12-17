import { createAuthToken } from "../auth/auth-account.service.js";
import type { AuthContext, PublicUser, RequestMeta } from "../auth/auth.interface.js";
import { toPublicUser } from "../auth/auth.interface.js";
import { writeAuditLog } from "../../lib/audit.js";
import { env } from "../../config/env.js";
import { AppError, conflict, notFound, unauthorized } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { sendInvitationEmail } from "../../lib/mail.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import { assertAdminSeatLimit } from "../subscriptions/plan-limits.service.js";
import type { InviteUserInput, ListUsersQuery, UpdateUserInput } from "./user.validation.js";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const userInclude = { employee: { select: { id: true, departmentId: true } } } as const;

export interface UserListResult {
  items: PublicUser[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

function isAdminRole(role: string): boolean {
  return role === "COMPANY_ADMIN" || role === "HR_MANAGER";
}

export async function listUsers(auth: AuthContext | undefined, query: ListUsersQuery): Promise<UserListResult> {
  const organizationId = requireOrganizationId(auth);
  const where = {
    organizationId,
    ...(query.role ? { role: query.role } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            { email: { contains: query.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const orderBy = { [query.sortBy]: query.sortOrder };
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      include: userInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.user.count({ where }),
  ]);
  return { items: users.map((user) => toPublicUser(user)), total };
}

export async function getUser(auth: AuthContext | undefined, userId: string): Promise<PublicUser> {
  const organizationId = requireOrganizationId(auth);
  const user = await prisma.user.findFirst({
    where: { id: userId, organizationId },
    include: userInclude,
  });
  if (!user) throw notFound("USER_NOT_FOUND", "User not found");
  return toPublicUser(user);
}

export async function inviteUser(
  auth: AuthContext | undefined,
  input: InviteUserInput,
  meta: RequestMeta,
): Promise<{ user: PublicUser; devToken?: string }> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);

  const outcome = await runTransaction(async (tx) => {
    const organization = await tx.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true },
    });
    if (!organization) throw notFound("ORGANIZATION_NOT_FOUND", "Organization not found");
    const existing = await tx.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (existing) throw conflict("USER_EMAIL_TAKEN", "A user with this email already exists");
    await assertAdminSeatLimit(tx, organizationId, { additionalSeats: isAdminRole(input.role) ? 1 : 0 });

    const user = await tx.user.create({
      data: {
        organizationId,
        email: input.email,
        name: input.name,
        role: input.role,
        isActive: true,
        locale: "en",
      },
      include: userInclude,
    });
    const token = await createAuthToken(tx, user.id, "PASSWORD_RESET", INVITATION_TTL_MS);
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "USER_INVITED",
      entityType: "User",
      entityId: user.id,
      metadata: { email: user.email, role: user.role },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { user, token, organizationName: organization.name };
  });

  try {
    await sendInvitationEmail(outcome.user.email, outcome.user.name, outcome.organizationName, outcome.token);
  } catch (error) {
    // The invited account still exists; an administrator can resend via forgot-password.
    logger.warn({ err: error, userId: outcome.user.id }, "Could not send invitation email");
  }

  return {
    user: toPublicUser(outcome.user),
    ...(env.AUTH_DEV_EXPOSE_TOKENS ? { devToken: outcome.token } : {}),
  };
}

async function applyUserUpdate(
  auth: AuthContext | undefined,
  userId: string,
  input: UpdateUserInput,
  meta: RequestMeta,
  action: string,
): Promise<PublicUser> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);

  const updated = await runTransaction(async (tx) => {
    const target = await tx.user.findFirst({
      where: { id: userId, organizationId },
    });
    if (!target) throw notFound("USER_NOT_FOUND", "User not found");

    const isSelf = target.id === actor.userId;
    if (isSelf && (input.isActive === false || (input.role !== undefined && input.role !== target.role))) {
      throw new AppError(
        409,
        "USER_SELF_MODIFICATION",
        "You cannot deactivate your own account or change your own role",
      );
    }

    const resultingActive = input.isActive ?? target.isActive;
    const resultingRole = input.role ?? target.role;
    const wasActiveAdmin = target.isActive && isAdminRole(target.role);
    const willBeActiveAdmin = resultingActive && isAdminRole(resultingRole);
    if (!wasActiveAdmin && willBeActiveAdmin) {
      await assertAdminSeatLimit(tx, organizationId, { additionalSeats: 1, excludeUserId: target.id });
    }

    const willDeactivate = input.isActive === false;
    const isDemotingAdmin = input.role !== undefined && !isAdminRole(input.role);
    if (isAdminRole(target.role) && (willDeactivate || isDemotingAdmin)) {
      const otherAdmins = await tx.user.count({
        where: {
          organizationId,
          id: { not: target.id },
          isActive: true,
          role: { in: ["COMPANY_ADMIN", "HR_MANAGER"] },
        },
      });
      if (otherAdmins === 0) {
        throw conflict("USER_LAST_ADMIN", "At least one active administrator is required");
      }
    }

    const user = await tx.user.update({
      where: { id: target.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: userInclude,
    });

    if (input.isActive === false) {
      await tx.refreshToken.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action,
      entityType: "User",
      entityId: target.id,
      metadata: {
        fields: Object.keys(input),
        ...(input.role !== undefined ? { oldRole: target.role, newRole: input.role } : {}),
        ...(input.isActive !== undefined ? { oldIsActive: target.isActive, newIsActive: input.isActive } : {}),
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return user;
  });

  return toPublicUser(updated);
}

export async function updateUser(
  auth: AuthContext | undefined,
  userId: string,
  input: UpdateUserInput,
  meta: RequestMeta,
): Promise<PublicUser> {
  const action =
    input.isActive === false ? "USER_DEACTIVATED" : input.isActive === true ? "USER_REACTIVATED" : "USER_UPDATED";
  return applyUserUpdate(auth, userId, input, meta, action);
}

export async function deactivateUser(
  auth: AuthContext | undefined,
  userId: string,
  meta: RequestMeta,
): Promise<PublicUser> {
  return applyUserUpdate(auth, userId, { isActive: false }, meta, "USER_DEACTIVATED");
}

export async function updateMyLocale(auth: AuthContext | undefined, locale: string): Promise<PublicUser> {
  const actor = requireActor(auth);
  const user = await prisma.user.update({
    where: { id: actor.userId },
    data: { locale },
    include: userInclude,
  });
  return toPublicUser(user);
}
