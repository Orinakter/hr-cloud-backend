import { Router } from "express";
import { PERMISSIONS } from "../../config/permissions.js";
import { authorize, requireAuth, requireOrganization } from "../../middleware/auth.js";
import { requireFeature } from "../../middleware/requireFeature.js";
import { validate } from "../../middleware/validate.js";
import * as auditLogController from "./audit-log.controller.js";
import { auditLogIdParamsSchema, listAuditLogsQuerySchema } from "./audit-log.validation.js";

export const auditLogRouter = Router();

auditLogRouter.use(
  requireAuth,
  requireOrganization,
  requireFeature("audit_logs"),
  authorize(PERMISSIONS.AUDIT_READ),
);

auditLogRouter.get(
  "/",
  validate({ query: listAuditLogsQuerySchema }),
  auditLogController.listAuditLogs,
);
auditLogRouter.get(
  "/:id",
  validate({ params: auditLogIdParamsSchema }),
  auditLogController.getAuditLog,
);
