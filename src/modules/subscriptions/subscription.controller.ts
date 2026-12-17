import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { buildPaginationMeta, sendResponse } from "../../lib/response.js";
import * as subscriptionService from "./subscription.service.js";
import { listPlatformSubscriptionsQuerySchema, type AssignSubscriptionInput } from "./subscription.validation.js";

export const getSubscriptionOverview: RequestHandler = async (req, res) => {
  const overview = await subscriptionService.getSubscriptionOverview(req.auth);
  sendResponse(res, { message: "Subscription retrieved", code: "SUBSCRIPTION_RETRIEVED", data: overview });
};

export const listPlatformSubscriptions: RequestHandler = async (req, res) => {
  const query = listPlatformSubscriptionsQuerySchema.parse(req.query);
  const result = await subscriptionService.listPlatformSubscriptions(req.auth, query);
  sendResponse(res, {
    message: "Subscriptions retrieved",
    code: "SUBSCRIPTIONS_LISTED",
    data: result.items,
    meta: buildPaginationMeta(result.total, query.page, query.limit),
  });
};

export const assignSubscription: RequestHandler<{ organizationId: string }, unknown, AssignSubscriptionInput> = async (
  req,
  res,
) => {
  const overview = await subscriptionService.assignSubscription(
    req.auth,
    req.params.organizationId,
    req.body,
    getRequestMeta(req),
  );
  sendResponse(res, { message: "Subscription updated", code: "SUBSCRIPTION_ASSIGNED", data: overview });
};
