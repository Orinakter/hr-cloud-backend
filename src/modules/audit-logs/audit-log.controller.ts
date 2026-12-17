import type { RequestHandler } from "express";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as auditLogService from "./audit-log.service.js";
import type { ListAuditLogsQuery } from "./audit-log.validation.js";

export const listAuditLogs: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListAuditLogsQuery;
  const result = await auditLogService.listAuditLogs(req.auth, query);
  sendResponse(res, {
    message: "Audit logs retrieved",
    code: "AUDIT_LOGS_RETRIEVED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getAuditLog: RequestHandler<{ id: string }> = async (req, res) => {
  const log = await auditLogService.getAuditLog(req.auth, req.params.id);
  sendResponse(res, {
    message: "Audit log retrieved",
    code: "AUDIT_LOG_RETRIEVED",
    data: log,
  });
};
