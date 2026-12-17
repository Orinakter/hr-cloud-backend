import type { Prisma } from "../../generated/prisma/client.js";
import { PERMISSIONS } from "../../config/permissions.js";
import { writeAuditLog } from "../../lib/audit.js";
import { badRequest, conflict, notFound } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { PerformanceReviewView } from "./performance.interface.js";
import { performanceReviewInclude, toPerformanceReviewView } from "./performance.interface.js";
import {
  buildScopedEmployeeWhere,
  requirePerformanceActor,
  resolveEmployeeInScope,
} from "./performance.scope.js";
import type {
  CreateReviewInput,
  ListReviewsQuery,
  MyReviewsQuery,
  UpdateReviewInput,
} from "./performance.validation.js";

export interface ReviewListResult {
  items: PerformanceReviewView[];
  total: number;
}

function assertValidPeriod(start: Date, end: Date): void {
  if (end.getTime() < start.getTime()) {
    throw badRequest("VALIDATION_ERROR", "Validation failed", {
      path: "body.periodEnd",
      message: "Period end cannot be before period start",
    });
  }
}

export async function listReviews(
  auth: AuthContext | undefined,
  query: ListReviewsQuery,
): Promise<ReviewListResult> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const employeeWhere: Prisma.EmployeeWhereInput = buildScopedEmployeeWhere(actor);
  if (query.departmentId) employeeWhere.departmentId = query.departmentId;

  const where: Prisma.PerformanceReviewWhereInput = {
    organizationId,
    employee: employeeWhere,
    ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    ...(query.cycleName ? { cycleName: { contains: query.cycleName, mode: "insensitive" } } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.year
      ? {
          periodStart: {
            gte: new Date(Date.UTC(query.year, 0, 1)),
            lt: new Date(Date.UTC(query.year + 1, 0, 1)),
          },
        }
      : {}),
  };
  const orderBy: Prisma.PerformanceReviewOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { createdAt: "desc" },
  ];
  const [reviews, total] = await Promise.all([
    prisma.performanceReview.findMany({
      where,
      include: performanceReviewInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.performanceReview.count({ where }),
  ]);
  return { items: reviews.map(toPerformanceReviewView), total };
}

export async function listMyReviews(
  auth: AuthContext | undefined,
  query: MyReviewsQuery,
): Promise<ReviewListResult> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view reviews");
  }
  const status =
    query.status === "DRAFT"
      ? { in: [] as ("SUBMITTED" | "COMPLETED")[] }
      : query.status
        ? query.status
        : ({ in: ["SUBMITTED", "COMPLETED"] as ("SUBMITTED" | "COMPLETED")[] });
  const where: Prisma.PerformanceReviewWhereInput = {
    organizationId,
    employeeId: actor.employeeId,
    status,
    ...(query.cycleName ? { cycleName: { contains: query.cycleName, mode: "insensitive" } } : {}),
    ...(query.year
      ? {
          periodStart: {
            gte: new Date(Date.UTC(query.year, 0, 1)),
            lt: new Date(Date.UTC(query.year + 1, 0, 1)),
          },
        }
      : {}),
  };
  const [reviews, total] = await Promise.all([
    prisma.performanceReview.findMany({
      where,
      include: performanceReviewInclude,
      orderBy: [{ periodEnd: "desc" }, { createdAt: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.performanceReview.count({ where }),
  ]);
  return { items: reviews.map(toPerformanceReviewView), total };
}

export async function getReview(
  auth: AuthContext | undefined,
  reviewId: string,
): Promise<PerformanceReviewView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const canReadAll = actor.permissions.includes(PERMISSIONS.PERFORMANCE_READ);
  if (canReadAll) {
    const review = await prisma.performanceReview.findFirst({
      where: {
        id: reviewId,
        organizationId,
        employee: buildScopedEmployeeWhere(actor),
      },
      include: performanceReviewInclude,
    });
    if (!review) throw notFound("PERFORMANCE_REVIEW_NOT_FOUND", "Performance review not found");
    return toPerformanceReviewView(review);
  }
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view reviews");
  }
  const review = await prisma.performanceReview.findFirst({
    where: {
      id: reviewId,
      organizationId,
      employeeId: actor.employeeId,
      status: { in: ["SUBMITTED", "COMPLETED"] },
    },
    include: performanceReviewInclude,
  });
  if (!review) throw notFound("PERFORMANCE_REVIEW_NOT_FOUND", "Performance review not found");
  return toPerformanceReviewView(review);
}

export async function createReview(
  auth: AuthContext | undefined,
  input: CreateReviewInput,
  meta: RequestMeta,
): Promise<PerformanceReviewView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  assertValidPeriod(input.periodStart, input.periodEnd);
  const created = await runTransaction(async (tx) => {
    const employee = await resolveEmployeeInScope(tx, actor, input.employeeId);
    const review = await tx.performanceReview.create({
      data: {
        organizationId,
        employeeId: employee.id,
        reviewerUserId: actor.userId,
        cycleName: input.cycleName,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        overallRating: input.overallRating ?? null,
        strengths: input.strengths ?? null,
        areasForImprovement: input.areasForImprovement ?? null,
        comments: input.comments ?? null,
      },
      include: performanceReviewInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_REVIEW_CREATED",
      entityType: "PerformanceReview",
      entityId: review.id,
      metadata: { employeeId: employee.id, cycleName: review.cycleName },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return review;
  });
  return toPerformanceReviewView(created);
}

export async function updateReview(
  auth: AuthContext | undefined,
  reviewId: string,
  input: UpdateReviewInput,
  meta: RequestMeta,
): Promise<PerformanceReviewView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.performanceReview.findFirst({
      where: { id: reviewId, organizationId },
      select: {
        id: true,
        employeeId: true,
        status: true,
        periodStart: true,
        periodEnd: true,
      },
    });
    if (!existing) throw notFound("PERFORMANCE_REVIEW_NOT_FOUND", "Performance review not found");
    await resolveEmployeeInScope(tx, actor, existing.employeeId);
    if (existing.status !== "DRAFT") {
      throw conflict("PERFORMANCE_REVIEW_INVALID_STATE", "Only draft reviews can be edited", {
        status: existing.status,
      });
    }
    const nextStart = input.periodStart ?? existing.periodStart;
    const nextEnd = input.periodEnd ?? existing.periodEnd;
    assertValidPeriod(nextStart, nextEnd);

    const review = await tx.performanceReview.update({
      where: { id: reviewId },
      data: {
        ...(input.cycleName !== undefined ? { cycleName: input.cycleName } : {}),
        ...(input.periodStart !== undefined ? { periodStart: input.periodStart } : {}),
        ...(input.periodEnd !== undefined ? { periodEnd: input.periodEnd } : {}),
        ...(input.overallRating !== undefined ? { overallRating: input.overallRating } : {}),
        ...(input.strengths !== undefined ? { strengths: input.strengths } : {}),
        ...(input.areasForImprovement !== undefined
          ? { areasForImprovement: input.areasForImprovement }
          : {}),
        ...(input.comments !== undefined ? { comments: input.comments } : {}),
      },
      include: performanceReviewInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_REVIEW_UPDATED",
      entityType: "PerformanceReview",
      entityId: reviewId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return review;
  });
  return toPerformanceReviewView(updated);
}

export async function submitReview(
  auth: AuthContext | undefined,
  reviewId: string,
  meta: RequestMeta,
): Promise<PerformanceReviewView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.performanceReview.findFirst({
      where: { id: reviewId, organizationId },
      select: { id: true, employeeId: true, status: true },
    });
    if (!existing) throw notFound("PERFORMANCE_REVIEW_NOT_FOUND", "Performance review not found");
    await resolveEmployeeInScope(tx, actor, existing.employeeId);
    if (existing.status !== "DRAFT") {
      throw conflict("PERFORMANCE_REVIEW_INVALID_STATE", "Only draft reviews can be submitted", {
        status: existing.status,
      });
    }
    const review = await tx.performanceReview.update({
      where: { id: reviewId },
      data: { status: "SUBMITTED", submittedAt: new Date() },
      include: performanceReviewInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_REVIEW_SUBMITTED",
      entityType: "PerformanceReview",
      entityId: reviewId,
      metadata: { employeeId: existing.employeeId },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return review;
  });
  return toPerformanceReviewView(updated);
}

export async function completeReview(
  auth: AuthContext | undefined,
  reviewId: string,
  meta: RequestMeta,
): Promise<PerformanceReviewView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.performanceReview.findFirst({
      where: { id: reviewId, organizationId },
      select: { id: true, employeeId: true, status: true },
    });
    if (!existing) throw notFound("PERFORMANCE_REVIEW_NOT_FOUND", "Performance review not found");
    await resolveEmployeeInScope(tx, actor, existing.employeeId);
    if (existing.status !== "SUBMITTED") {
      throw conflict("PERFORMANCE_REVIEW_INVALID_STATE", "Only submitted reviews can be completed", {
        status: existing.status,
      });
    }
    const review = await tx.performanceReview.update({
      where: { id: reviewId },
      data: { status: "COMPLETED", completedAt: new Date() },
      include: performanceReviewInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_REVIEW_COMPLETED",
      entityType: "PerformanceReview",
      entityId: reviewId,
      metadata: { employeeId: existing.employeeId },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return review;
  });
  return toPerformanceReviewView(updated);
}

export async function deleteReview(
  auth: AuthContext | undefined,
  reviewId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.performanceReview.findFirst({
      where: { id: reviewId, organizationId },
      select: { id: true, employeeId: true, status: true, cycleName: true },
    });
    if (!existing) throw notFound("PERFORMANCE_REVIEW_NOT_FOUND", "Performance review not found");
    await resolveEmployeeInScope(tx, actor, existing.employeeId);
    if (existing.status !== "DRAFT") {
      throw conflict("PERFORMANCE_REVIEW_INVALID_STATE", "Only draft reviews can be deleted", {
        status: existing.status,
      });
    }
    await tx.performanceReview.delete({ where: { id: reviewId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_REVIEW_DELETED",
      entityType: "PerformanceReview",
      entityId: reviewId,
      metadata: { employeeId: existing.employeeId, cycleName: existing.cycleName },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
