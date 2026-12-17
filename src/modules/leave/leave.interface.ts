import { Prisma, type LeaveRequest, type LeaveType } from "../../generated/prisma/client.js";
import { formatDateOnly } from "../../lib/date.js";
import { parseWorkflowSteps, type WorkflowStepView } from "../workflows/workflow.interface.js";

export interface LeaveTypeView {
  id: string;
  name: string;
  code: string;
  description: string | null;
  defaultAnnualDays: number;
  isPaid: boolean;
  requiresApproval: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toLeaveTypeView(leaveType: LeaveType): LeaveTypeView {
  return {
    id: leaveType.id,
    name: leaveType.name,
    code: leaveType.code,
    description: leaveType.description,
    defaultAnnualDays: Number(leaveType.defaultAnnualDays),
    isPaid: leaveType.isPaid,
    requiresApproval: leaveType.requiresApproval,
    isActive: leaveType.isActive,
    createdAt: leaveType.createdAt.toISOString(),
    updatedAt: leaveType.updatedAt.toISOString(),
  };
}

export const leaveBalanceInclude = {
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      departmentId: true,
    },
  },
  leaveType: { select: { id: true, name: true, code: true } },
} satisfies Prisma.LeaveBalanceInclude;

type LeaveBalanceWithRelations = Prisma.LeaveBalanceGetPayload<{ include: typeof leaveBalanceInclude }>;

export interface LeaveBalanceView {
  id: string;
  employeeId: string;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    fullName: string;
    departmentId: string | null;
  };
  leaveTypeId: string;
  leaveType: { id: string; name: string; code: string };
  year: number;
  allocatedDays: number;
  usedDays: number;
  remainingDays: number;
  createdAt: string;
  updatedAt: string;
}

export function toLeaveBalanceView(balance: LeaveBalanceWithRelations): LeaveBalanceView {
  const allocated = Number(balance.allocatedDays);
  const used = Number(balance.usedDays);
  return {
    id: balance.id,
    employeeId: balance.employeeId,
    employee: {
      ...balance.employee,
      fullName: `${balance.employee.firstName} ${balance.employee.lastName}`.trim(),
    },
    leaveTypeId: balance.leaveTypeId,
    leaveType: balance.leaveType,
    year: balance.year,
    allocatedDays: allocated,
    usedDays: used,
    remainingDays: Math.max(0, Number((allocated - used).toFixed(2))),
    createdAt: balance.createdAt.toISOString(),
    updatedAt: balance.updatedAt.toISOString(),
  };
}

export const leaveRequestInclude = {
  employee: {
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      departmentId: true,
      department: { select: { id: true, name: true } },
      managerId: true,
    },
  },
  leaveType: { select: { id: true, name: true, code: true } },
  workflow: { select: { id: true, name: true, steps: true, isActive: true } },
  reviewedBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.LeaveRequestInclude;

export type LeaveRequestWithRelations = Prisma.LeaveRequestGetPayload<{
  include: typeof leaveRequestInclude;
}>;

export interface LeaveRequestView {
  id: string;
  employeeId: string;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    fullName: string;
    departmentId: string | null;
    department: { id: string; name: string } | null;
    managerId: string | null;
  };
  leaveTypeId: string;
  leaveType: { id: string; name: string; code: string };
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string | null;
  status: string;
  workflowId: string | null;
  workflow: { id: string; name: string; isActive: boolean; steps: WorkflowStepView[] } | null;
  currentStep: number;
  currentStepRole: string | null;
  reviewedByUserId: string | null;
  reviewedBy: { id: string; name: string; email: string } | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export function getCurrentStepRole(request: {
  status: string;
  currentStep: number;
  workflow: { steps: Prisma.JsonValue } | null;
}): string | null {
  if (request.status !== "PENDING" || !request.workflow) return null;
  const steps = parseWorkflowSteps(request.workflow.steps);
  if (steps.length === 0) return null;
  const index = Math.min(request.currentStep, steps.length - 1);
  return steps[index]?.role ?? null;
}

export function toLeaveRequestView(request: LeaveRequestWithRelations): LeaveRequestView {
  const steps = request.workflow ? parseWorkflowSteps(request.workflow.steps) : [];
  return {
    id: request.id,
    employeeId: request.employeeId,
    employee: {
      ...request.employee,
      fullName: `${request.employee.firstName} ${request.employee.lastName}`.trim(),
    },
    leaveTypeId: request.leaveTypeId,
    leaveType: request.leaveType,
    startDate: formatDateOnly(request.startDate) ?? "",
    endDate: formatDateOnly(request.endDate) ?? "",
    totalDays: Number(request.totalDays),
    reason: request.reason,
    status: request.status,
    workflowId: request.workflowId,
    workflow: request.workflow
      ? {
          id: request.workflow.id,
          name: request.workflow.name,
          isActive: request.workflow.isActive,
          steps,
        }
      : null,
    currentStep: request.currentStep,
    currentStepRole: getCurrentStepRole(request),
    reviewedByUserId: request.reviewedByUserId,
    reviewedBy: request.reviewedBy,
    reviewedAt: request.reviewedAt?.toISOString() ?? null,
    reviewNote: request.reviewNote,
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
  };
}

export type { LeaveRequest };
