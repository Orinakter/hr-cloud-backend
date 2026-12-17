import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as workflowController from "./workflow.controller.js";
import {
  createWorkflowSchema,
  updateWorkflowSchema,
  workflowIdParamsSchema,
} from "./workflow.validation.js";

export const workflowRouter = Router();

workflowRouter.use(requireAuth, requireOrganization, requireFeature("workflows"));

workflowRouter.get("/", authorize(PERMISSIONS.WORKFLOW_READ), workflowController.listWorkflows);
workflowRouter.get(
  "/:id",
  authorize(PERMISSIONS.WORKFLOW_READ),
  validate({ params: workflowIdParamsSchema }),
  workflowController.getWorkflow,
);
workflowRouter.post(
  "/",
  authorize(PERMISSIONS.WORKFLOW_MANAGE),
  validate({ body: createWorkflowSchema }),
  workflowController.createWorkflow,
);
workflowRouter.patch(
  "/:id",
  authorize(PERMISSIONS.WORKFLOW_MANAGE),
  validate({ params: workflowIdParamsSchema, body: updateWorkflowSchema }),
  workflowController.updateWorkflow,
);
workflowRouter.delete(
  "/:id",
  authorize(PERMISSIONS.WORKFLOW_MANAGE),
  validate({ params: workflowIdParamsSchema }),
  workflowController.deleteWorkflow,
);
