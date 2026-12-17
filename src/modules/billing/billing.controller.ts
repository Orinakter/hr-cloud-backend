import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { sendResponse } from "../../lib/response.js";
import * as billingService from "./billing.service.js";
import type { CancelSubscriptionInput, ChangePlanInput, CheckoutSessionInput } from "./billing.validation.js";

export const createCheckoutSession: RequestHandler<Record<string, never>, unknown, CheckoutSessionInput> = async (
  req,
  res,
) => {
  const session = await billingService.createCheckoutSession(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Checkout session created",
    code: "BILLING_CHECKOUT_CREATED",
    data: session,
  });
};

export const createPortalSession: RequestHandler = async (req, res) => {
  const session = await billingService.createPortalSession(req.auth, getRequestMeta(req));
  sendResponse(res, {
    statusCode: 201,
    message: "Billing portal session created",
    code: "BILLING_PORTAL_CREATED",
    data: session,
  });
};

export const changePlan: RequestHandler<Record<string, never>, unknown, ChangePlanInput> = async (req, res) => {
  const overview = await billingService.changePlan(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, { message: "Subscription plan changed", code: "BILLING_PLAN_CHANGED", data: overview });
};

export const cancelSubscription: RequestHandler<Record<string, never>, unknown, CancelSubscriptionInput> = async (
  req,
  res,
) => {
  const overview = await billingService.cancelSubscription(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, { message: "Subscription cancellation processed", code: "SUBSCRIPTION_CANCELED", data: overview });
};

export const resumeSubscription: RequestHandler = async (req, res) => {
  const overview = await billingService.resumeSubscription(req.auth, getRequestMeta(req));
  sendResponse(res, { message: "Subscription resumed", code: "SUBSCRIPTION_RESUMED", data: overview });
};
