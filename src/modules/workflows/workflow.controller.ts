import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as workflowService from "./workflow.service.js";
import {
  listWorkflowsQuerySchema,
  type CreateWorkflowInput,
  type UpdateWorkflowInput,
} from "./workflow.validation.js";

export const listWorkflows: RequestHandler = async (req, res) => {
  const query = listWorkflowsQuerySchema.parse(req.query);
  const result = await workflowService.listWorkflows(req.auth, query);
  sendResponse(res, {
    message: "Approval workflows retrieved",
    code: "WORKFLOWS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getWorkflow: RequestHandler<{ id: string }> = async (req, res) => {
  const workflow = await workflowService.getWorkflow(req.auth, req.params.id);
  sendResponse(res, { message: "Approval workflow retrieved", code: "WORKFLOW_RETRIEVED", data: workflow });
};

export const createWorkflow: RequestHandler<Record<string, never>, unknown, CreateWorkflowInput> = async (
  req,
  res,
) => {
  const workflow = await workflowService.createWorkflow(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Approval workflow created",
    code: "WORKFLOW_CREATED",
    data: workflow,
  });
};

export const updateWorkflow: RequestHandler<{ id: string }, unknown, UpdateWorkflowInput> = async (
  req,
  res,
) => {
  const workflow = await workflowService.updateWorkflow(
    req.auth,
    req.params.id,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Approval workflow updated", code: "WORKFLOW_UPDATED", data: workflow });
};

export const deleteWorkflow: RequestHandler<{ id: string }> = async (req, res) => {
  await workflowService.deleteWorkflow(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Approval workflow deleted", code: "WORKFLOW_DELETED", data: { deleted: true } });
};
