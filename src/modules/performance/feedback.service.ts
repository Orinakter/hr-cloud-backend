import type { Prisma } from "../../generated/prisma/client.js";
import { PERMISSIONS } from "../../config/permissions.js";
import { writeAuditLog } from "../../lib/audit.js";
import { badRequest, notFound } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { FeedbackView } from "./performance.interface.js";
import { feedbackInclude, toFeedbackView } from "./performance.interface.js";
import {
  buildScopedEmployeeWhere,
  requirePerformanceActor,
  resolveEmployeeInScope,
} from "./performance.scope.js";
import type {
  CreateFeedbackInput,
  ListFeedbackQuery,
  MyFeedbackQuery,
  UpdateFeedbackInput,
} from "./performance.validation.js";

export interface FeedbackListResult {
  items: FeedbackView[];
  total: number;
}

export async function listFeedback(
  auth: AuthContext | undefined,
  query: ListFeedbackQuery,
): Promise<FeedbackListResult> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const employeeWhere: Prisma.EmployeeWhereInput = buildScopedEmployeeWhere(actor);
  if (query.departmentId) employeeWhere.departmentId = query.departmentId;

  const where: Prisma.FeedbackWhereInput = {
    organizationId,
    employee: employeeWhere,
    ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    ...(query.reviewId ? { reviewId: query.reviewId } : {}),
    ...(query.type ? { type: query.type } : {}),
  };
  const orderBy: Prisma.FeedbackOrderByWithRelationInput[] = [
    { [query.sortBy]: query.sortOrder },
    { createdAt: "desc" },
  ];
  const [feedbacks, total] = await Promise.all([
    prisma.feedback.findMany({
      where,
      include: feedbackInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.feedback.count({ where }),
  ]);
  return { items: feedbacks.map(toFeedbackView), total };
}

export async function listMyFeedback(
  auth: AuthContext | undefined,
  query: MyFeedbackQuery,
): Promise<FeedbackListResult> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view feedback");
  }
  const where: Prisma.FeedbackWhereInput = {
    organizationId,
    employeeId: actor.employeeId,
    ...(query.type ? { type: query.type } : {}),
  };
  const [feedbacks, total] = await Promise.all([
    prisma.feedback.findMany({
      where,
      include: feedbackInclude,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.feedback.count({ where }),
  ]);
  return { items: feedbacks.map(toFeedbackView), total };
}

export async function getFeedback(
  auth: AuthContext | undefined,
  feedbackId: string,
): Promise<FeedbackView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const canReadAll = actor.permissions.includes(PERMISSIONS.PERFORMANCE_READ);
  if (canReadAll) {
    const feedback = await prisma.feedback.findFirst({
      where: {
        id: feedbackId,
        organizationId,
        employee: buildScopedEmployeeWhere(actor),
      },
      include: feedbackInclude,
    });
    if (!feedback) throw notFound("PERFORMANCE_FEEDBACK_NOT_FOUND", "Feedback not found");
    return toFeedbackView(feedback);
  }
  if (!actor.employeeId) {
    throw badRequest("EMPLOYEE_PROFILE_REQUIRED", "An employee profile is required to view feedback");
  }
  const feedback = await prisma.feedback.findFirst({
    where: { id: feedbackId, organizationId, employeeId: actor.employeeId },
    include: feedbackInclude,
  });
  if (!feedback) throw notFound("PERFORMANCE_FEEDBACK_NOT_FOUND", "Feedback not found");
  return toFeedbackView(feedback);
}

export async function createFeedback(
  auth: AuthContext | undefined,
  input: CreateFeedbackInput,
  meta: RequestMeta,
): Promise<FeedbackView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const created = await runTransaction(async (tx) => {
    const employee = await resolveEmployeeInScope(tx, actor, input.employeeId);
    const reviewId = input.reviewId ?? null;
    if (reviewId) {
      const review = await tx.performanceReview.findFirst({
        where: { id: reviewId, organizationId, employeeId: employee.id },
        select: { id: true },
      });
      if (!review) {
        throw notFound(
          "PERFORMANCE_REVIEW_NOT_FOUND",
          "Performance review not found for this employee",
        );
      }
    }
    const feedback = await tx.feedback.create({
      data: {
        organizationId,
        employeeId: employee.id,
        authorUserId: actor.userId,
        reviewId,
        type: input.type,
        content: input.content,
      },
      include: feedbackInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_FEEDBACK_CREATED",
      entityType: "Feedback",
      entityId: feedback.id,
      metadata: {
        employeeId: employee.id,
        reviewId,
        type: feedback.type,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return feedback;
  });
  return toFeedbackView(created);
}

export async function updateFeedback(
  auth: AuthContext | undefined,
  feedbackId: string,
  input: UpdateFeedbackInput,
  meta: RequestMeta,
): Promise<FeedbackView> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.feedback.findFirst({
      where: { id: feedbackId, organizationId },
      select: { id: true, employeeId: true, type: true },
    });
    if (!existing) throw notFound("PERFORMANCE_FEEDBACK_NOT_FOUND", "Feedback not found");
    await resolveEmployeeInScope(tx, actor, existing.employeeId);
    const feedback = await tx.feedback.update({
      where: { id: feedbackId },
      data: {
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.content !== undefined ? { content: input.content } : {}),
      },
      include: feedbackInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_FEEDBACK_UPDATED",
      entityType: "Feedback",
      entityId: feedbackId,
      metadata: { employeeId: existing.employeeId, fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return feedback;
  });
  return toFeedbackView(updated);
}

export async function deleteFeedback(
  auth: AuthContext | undefined,
  feedbackId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requirePerformanceActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.feedback.findFirst({
      where: { id: feedbackId, organizationId },
      select: { id: true, employeeId: true, type: true },
    });
    if (!existing) throw notFound("PERFORMANCE_FEEDBACK_NOT_FOUND", "Feedback not found");
    await resolveEmployeeInScope(tx, actor, existing.employeeId);
    await tx.feedback.delete({ where: { id: feedbackId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "PERFORMANCE_FEEDBACK_DELETED",
      entityType: "Feedback",
      entityId: feedbackId,
      metadata: { employeeId: existing.employeeId, type: existing.type },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
