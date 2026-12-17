import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import { getEntitlements } from "./entitlements.service.js";

type LimitClient = Pick<Prisma.TransactionClient, "plan" | "subscription" | "employee" | "user" | "document">;

const ADMIN_ROLES = ["COMPANY_ADMIN", "HR_MANAGER"] as const;

export async function assertEmployeeLimit(client: LimitClient, organizationId: string): Promise<void> {
  const entitlements = await getEntitlements(organizationId, client);
  const limit = entitlements.limits.maxEmployees;
  if (limit === null) return;

  const current = await client.employee.count({
    where: {
      organizationId,
      deletedAt: null,
      employmentStatus: { notIn: ["TERMINATED", "INACTIVE"] },
    },
  });
  if (current >= limit) {
    throw new AppError(403, "PLAN_LIMIT_REACHED", "Employee limit reached for the current plan", {
      limitType: "EMPLOYEES",
      current,
      limit,
      planCode: entitlements.plan.code,
    });
  }
}

export async function assertAdminSeatLimit(
  client: LimitClient,
  organizationId: string,
  options: { additionalSeats?: number; excludeUserId?: string } = {},
): Promise<void> {
  const additionalSeats = options.additionalSeats ?? 1;
  if (additionalSeats <= 0) return;

  const entitlements = await getEntitlements(organizationId, client);
  const limit = entitlements.limits.maxAdminSeats;
  if (limit === null) return;

  const current = await client.user.count({
    where: {
      organizationId,
      isActive: true,
      role: { in: [...ADMIN_ROLES] },
      ...(options.excludeUserId ? { id: { not: options.excludeUserId } } : {}),
    },
  });
  if (current + additionalSeats > limit) {
    throw new AppError(403, "PLAN_LIMIT_REACHED", "Administrator seat limit reached for the current plan", {
      limitType: "ADMIN_SEATS",
      current,
      limit,
      requested: additionalSeats,
      planCode: entitlements.plan.code,
    });
  }
}

export async function assertStorageLimit(
  client: LimitClient,
  organizationId: string,
  additionalBytes: number,
): Promise<void> {
  if (additionalBytes <= 0) return;
  const entitlements = await getEntitlements(organizationId, client);
  const limitMb = entitlements.limits.maxStorageMb;
  if (limitMb === null) return;

  const aggregate = await client.document.aggregate({
    where: { organizationId },
    _sum: { sizeBytes: true },
  });
  const usedBytes = aggregate._sum.sizeBytes ?? 0;
  const limitBytes = limitMb * 1024 * 1024;
  if (usedBytes + additionalBytes > limitBytes) {
    throw new AppError(403, "PLAN_LIMIT_REACHED", "Storage limit reached for the current plan", {
      limitType: "STORAGE",
      usedBytes,
      additionalBytes,
      limitMb,
      limitBytes,
      planCode: entitlements.plan.code,
    });
  }
}
