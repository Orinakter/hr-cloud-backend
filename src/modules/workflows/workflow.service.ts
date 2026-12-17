import type { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { WorkflowView } from "./workflow.interface.js";
import { toWorkflowView } from "./workflow.interface.js";
import type {
  CreateWorkflowInput,
  ListWorkflowsQuery,
  UpdateWorkflowInput,
  WorkflowStepInput,
} from "./workflow.validation.js";

export interface WorkflowListResult {
  items: WorkflowView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

function serializeSteps(steps: WorkflowStepInput[]): Prisma.InputJsonValue {
  return steps.map((step) => ({
    role: step.role,
    ...(step.name ? { name: step.name } : {}),
  }));
}

export async function listWorkflows(
  auth: AuthContext | undefined,
  query: ListWorkflowsQuery,
): Promise<WorkflowListResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.ApprovalWorkflowWhereInput = {
    organizationId,
    ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
  };
  const orderBy: Prisma.ApprovalWorkflowOrderByWithRelationInput = { [query.sortBy]: query.sortOrder };
  const [workflows, total] = await Promise.all([
    prisma.approvalWorkflow.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.approvalWorkflow.count({ where }),
  ]);
  return { items: workflows.map(toWorkflowView), total };
}

export async function getWorkflow(auth: AuthContext | undefined, workflowId: string): Promise<WorkflowView> {
  const organizationId = requireOrganizationId(auth);
  const workflow = await prisma.approvalWorkflow.findFirst({
    where: { id: workflowId, organizationId },
  });
  if (!workflow) throw notFound("WORKFLOW_NOT_FOUND", "Approval workflow not found");
  return toWorkflowView(workflow);
}

export async function createWorkflow(
  auth: AuthContext | undefined,
  input: CreateWorkflowInput,
  meta: RequestMeta,
): Promise<WorkflowView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const created = await runTransaction(async (tx) => {
    const duplicate = await tx.approvalWorkflow.findUnique({
      where: { organizationId_name: { organizationId, name: input.name } },
      select: { id: true },
    });
    if (duplicate) throw conflict("WORKFLOW_NAME_TAKEN", "An approval workflow with this name already exists");

    const workflow = await tx.approvalWorkflow.create({
      data: {
        organizationId,
        name: input.name,
        module: input.module,
        steps: serializeSteps(input.steps),
        isActive: input.isActive,
      },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "WORKFLOW_CREATED",
      entityType: "ApprovalWorkflow",
      entityId: workflow.id,
      metadata: { name: workflow.name, steps: input.steps.length },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return workflow;
  });
  return toWorkflowView(created);
}

export async function updateWorkflow(
  auth: AuthContext | undefined,
  workflowId: string,
  input: UpdateWorkflowInput,
  meta: RequestMeta,
): Promise<WorkflowView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.approvalWorkflow.findFirst({
      where: { id: workflowId, organizationId },
      select: { id: true, name: true },
    });
    if (!existing) throw notFound("WORKFLOW_NOT_FOUND", "Approval workflow not found");
    if (input.name !== undefined && input.name !== existing.name) {
      const duplicate = await tx.approvalWorkflow.findFirst({
        where: { organizationId, name: input.name, id: { not: workflowId } },
        select: { id: true },
      });
      if (duplicate) throw conflict("WORKFLOW_NAME_TAKEN", "An approval workflow with this name already exists");
    }

    const workflow = await tx.approvalWorkflow.update({
      where: { id: workflowId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.steps !== undefined ? { steps: serializeSteps(input.steps) } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "WORKFLOW_UPDATED",
      entityType: "ApprovalWorkflow",
      entityId: workflowId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return workflow;
  });
  return toWorkflowView(updated);
}

export async function deleteWorkflow(
  auth: AuthContext | undefined,
  workflowId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.approvalWorkflow.findFirst({
      where: { id: workflowId, organizationId },
      select: { id: true, name: true },
    });
    if (!existing) throw notFound("WORKFLOW_NOT_FOUND", "Approval workflow not found");

    const requests = await tx.leaveRequest.count({ where: { organizationId, workflowId } });
    if (requests > 0) {
      throw conflict("WORKFLOW_IN_USE", "Workflow cannot be deleted while leave requests reference it", {
        requestCount: requests,
      });
    }

    await tx.approvalWorkflow.delete({ where: { id: workflowId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "WORKFLOW_DELETED",
      entityType: "ApprovalWorkflow",
      entityId: workflowId,
      metadata: { name: existing.name },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
