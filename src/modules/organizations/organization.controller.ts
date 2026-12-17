import type { Request, RequestHandler } from "express";
import { sendResponse } from "../../lib/response.js";
import type { RequestMeta } from "../auth/auth.interface.js";
import * as organizationService from "./organization.service.js";
import type {
  UpdateOrganizationInput,
  UpdateOrganizationSettingsInput,
} from "./organization.validation.js";

function requestMeta(req: Request): RequestMeta {
  const userAgentHeader = req.headers["user-agent"];
  return {
    ip: req.ip ?? null,
    userAgent: typeof userAgentHeader === "string" ? userAgentHeader.slice(0, 500) : null,
  };
}

export const getOrganization: RequestHandler = async (req, res) => {
  const organization = await organizationService.getOrganization(req.auth);
  sendResponse(res, { message: "Organization retrieved", code: "ORGANIZATION_RETRIEVED", data: organization });
};

export const updateOrganization: RequestHandler<Record<string, never>, unknown, UpdateOrganizationInput> = async (
  req,
  res,
) => {
  const organization = await organizationService.updateOrganization(req.auth, req.body, requestMeta(req));
  sendResponse(res, { message: "Organization updated", code: "ORGANIZATION_UPDATED", data: organization });
};

export const getOrganizationSettings: RequestHandler = async (req, res) => {
  const settings = await organizationService.getOrganizationSettings(req.auth);
  sendResponse(res, { message: "Organization settings retrieved", code: "SETTINGS_RETRIEVED", data: settings });
};

export const updateOrganizationSettings: RequestHandler<
  Record<string, never>,
  unknown,
  UpdateOrganizationSettingsInput
> = async (req, res) => {
  const settings = await organizationService.updateOrganizationSettings(req.auth, req.body, requestMeta(req));
  sendResponse(res, { message: "Organization settings updated", code: "SETTINGS_UPDATED", data: settings });
};
