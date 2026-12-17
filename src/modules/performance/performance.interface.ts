import type { Prisma } from "../../generated/prisma/client.js";
import { formatDateOnly } from "../../lib/date.js";

const performanceEmployeeSelect = {
  id: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  departmentId: true,
  department: { select: { id: true, name: true } },
} satisfies Prisma.EmployeeSelect;

export interface PerformanceEmployeeSummary {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  departmentId: string | null;
  department: { id: string; name: string } | null;
}

function toEmployeeSummary(employee: {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  departmentId: string | null;
  department: { id: string; name: string } | null;
}): PerformanceEmployeeSummary {
  return {
    ...employee,
    fullName: `${employee.firstName} ${employee.lastName}`.trim(),
  };
}

export const performanceReviewInclude = {
  employee: { select: performanceEmployeeSelect },
  reviewer: { select: { id: true, name: true, email: true } },
  _count: { select: { feedbacks: true } },
} satisfies Prisma.PerformanceReviewInclude;

export type PerformanceReviewWithRelations = Prisma.PerformanceReviewGetPayload<{
  include: typeof performanceReviewInclude;
}>;

export interface PerformanceReviewView {
  id: string;
  employeeId: string;
  employee: PerformanceEmployeeSummary;
  reviewerUserId: string | null;
  reviewer: { id: string; name: string; email: string } | null;
  cycleName: string;
  periodStart: string;
  periodEnd: string;
  overallRating: number | null;
  status: string;
  strengths: string | null;
  areasForImprovement: string | null;
  comments: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  feedbackCount: number;
  createdAt: string;
  updatedAt: string;
}

export function toPerformanceReviewView(
  review: PerformanceReviewWithRelations,
): PerformanceReviewView {
  return {
    id: review.id,
    employeeId: review.employeeId,
    employee: toEmployeeSummary(review.employee),
    reviewerUserId: review.reviewerUserId,
    reviewer: review.reviewer,
    cycleName: review.cycleName,
    periodStart: formatDateOnly(review.periodStart) ?? "",
    periodEnd: formatDateOnly(review.periodEnd) ?? "",
    overallRating: review.overallRating,
    status: review.status,
    strengths: review.strengths,
    areasForImprovement: review.areasForImprovement,
    comments: review.comments,
    submittedAt: review.submittedAt?.toISOString() ?? null,
    completedAt: review.completedAt?.toISOString() ?? null,
    feedbackCount: review._count.feedbacks,
    createdAt: review.createdAt.toISOString(),
    updatedAt: review.updatedAt.toISOString(),
  };
}

export const goalInclude = {
  employee: { select: performanceEmployeeSelect },
  createdBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.GoalInclude;

export type GoalWithRelations = Prisma.GoalGetPayload<{
  include: typeof goalInclude;
}>;

export interface GoalView {
  id: string;
  employeeId: string;
  employee: PerformanceEmployeeSummary;
  title: string;
  description: string | null;
  dueDate: string | null;
  status: string;
  progress: number;
  createdByUserId: string | null;
  createdBy: { id: string; name: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
}

export function toGoalView(goal: GoalWithRelations): GoalView {
  return {
    id: goal.id,
    employeeId: goal.employeeId,
    employee: toEmployeeSummary(goal.employee),
    title: goal.title,
    description: goal.description,
    dueDate: formatDateOnly(goal.dueDate),
    status: goal.status,
    progress: goal.progress,
    createdByUserId: goal.createdByUserId,
    createdBy: goal.createdBy,
    createdAt: goal.createdAt.toISOString(),
    updatedAt: goal.updatedAt.toISOString(),
  };
}

export const feedbackInclude = {
  employee: { select: performanceEmployeeSelect },
  author: { select: { id: true, name: true, email: true } },
  review: { select: { id: true, cycleName: true, status: true } },
} satisfies Prisma.FeedbackInclude;

export type FeedbackWithRelations = Prisma.FeedbackGetPayload<{
  include: typeof feedbackInclude;
}>;

export interface FeedbackView {
  id: string;
  employeeId: string;
  employee: PerformanceEmployeeSummary;
  authorUserId: string;
  author: { id: string; name: string; email: string };
  reviewId: string | null;
  review: { id: string; cycleName: string; status: string } | null;
  type: string;
  content: string;
  createdAt: string;
}

export function toFeedbackView(feedback: FeedbackWithRelations): FeedbackView {
  return {
    id: feedback.id,
    employeeId: feedback.employeeId,
    employee: toEmployeeSummary(feedback.employee),
    authorUserId: feedback.authorUserId,
    author: feedback.author,
    reviewId: feedback.reviewId,
    review: feedback.review,
    type: feedback.type,
    content: feedback.content,
    createdAt: feedback.createdAt.toISOString(),
  };
}
