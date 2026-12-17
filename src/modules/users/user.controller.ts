import type { Request, RequestHandler } from "express";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import type { RequestMeta } from "../auth/auth.interface.js";
import * as userService from "./user.service.js";
import {
  listUsersQuerySchema,
  type InviteUserInput,
  type UpdateLocaleInput,
  type UpdateUserInput,
} from "./user.validation.js";

function requestMeta(req: Request): RequestMeta {
  const userAgentHeader = req.headers["user-agent"];
  return {
    ip: req.ip ?? null,
    userAgent: typeof userAgentHeader === "string" ? userAgentHeader.slice(0, 500) : null,
  };
}

export const listUsers: RequestHandler = async (req, res) => {
  const query = listUsersQuerySchema.parse(req.query);
  const result = await userService.listUsers(req.auth, query);
  sendResponse(res, {
    message: "Users retrieved",
    code: "USERS_LISTED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const getUser: RequestHandler<{ id: string }> = async (req, res) => {
  const user = await userService.getUser(req.auth, req.params.id);
  sendResponse(res, { message: "User retrieved", code: "USER_RETRIEVED", data: user });
};

export const inviteUser: RequestHandler<Record<string, never>, unknown, InviteUserInput> = async (req, res) => {
  const result = await userService.inviteUser(req.auth, req.body, requestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "User invited",
    code: "USER_INVITED",
    data: {
      user: result.user,
      ...(result.devToken ? { devToken: result.devToken } : {}),
    },
  });
};

export const updateUser: RequestHandler<{ id: string }, unknown, UpdateUserInput> = async (req, res) => {
  const user = await userService.updateUser(req.auth, req.params.id, req.body, requestMeta(req));
  sendResponse(res, { message: "User updated", code: "USER_UPDATED", data: user });
};

export const deactivateUser: RequestHandler<{ id: string }> = async (req, res) => {
  const user = await userService.deactivateUser(req.auth, req.params.id, requestMeta(req));
  sendResponse(res, { message: "User deactivated", code: "USER_DEACTIVATED", data: user });
};

export const updateMyLocale: RequestHandler<Record<string, never>, unknown, UpdateLocaleInput> = async (req, res) => {
  const user = await userService.updateMyLocale(req.auth, req.body.locale);
  sendResponse(res, { message: "Locale updated", code: "LOCALE_UPDATED", data: user });
};
