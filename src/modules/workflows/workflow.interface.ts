import type { ApprovalWorkflow, Prisma } from "../../generated/prisma/client.js";
import { workflowApproverRoles, type WorkflowApproverRole } from "./workflow.validation.js";

export interface WorkflowStepView {
  role: WorkflowApproverRole;
  name?: string;
}

export interface WorkflowView {
  id: string;
  name: string;
  module: string;
  steps: WorkflowStepView[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

function isApproverRole(value: unknown): value is WorkflowApproverRole {
  return typeof value === "string" && (workflowApproverRoles as readonly string[]).includes(value);
}

export function parseWorkflowSteps(value: Prisma.JsonValue | null | undefined): WorkflowStepView[] {
  if (!Array.isArray(value)) return [];
  const steps: WorkflowStepView[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (!isApproverRole(record.role)) continue;
    const step: WorkflowStepView = { role: record.role };
    if (typeof record.name === "string" && record.name.trim() !== "") {
      step.name = record.name.trim();
    }
    steps.push(step);
  }
  return steps;
}

export function toWorkflowView(workflow: ApprovalWorkflow): WorkflowView {
  return {
    id: workflow.id,
    name: workflow.name,
    module: workflow.module,
    steps: parseWorkflowSteps(workflow.steps),
    isActive: workflow.isActive,
    createdAt: workflow.createdAt.toISOString(),
    updatedAt: workflow.updatedAt.toISOString(),
  };
}
