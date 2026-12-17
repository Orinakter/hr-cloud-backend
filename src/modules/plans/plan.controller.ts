import type { RequestHandler } from "express";
import { getRequestMeta } from "../../lib/request.js";
import { sendResponse } from "../../lib/response.js";
import * as planService from "./plan.service.js";
import type {
  CreatePlanInput,
  CreatePriceInput,
  UpdatePlanInput,
  UpdatePriceInput,
} from "./plan.validation.js";

export const listPublicPlans: RequestHandler = async (_req, res) => {
  const plans = await planService.listPublicPlans();
  sendResponse(res, { message: "Plans retrieved", code: "PLANS_RETRIEVED", data: plans });
};

export const getPublicPlan: RequestHandler<{ code: string }> = async (req, res) => {
  const plan = await planService.getPublicPlanByCode(req.params.code);
  sendResponse(res, { message: "Plan retrieved", code: "PLAN_RETRIEVED", data: plan });
};

export const listPlatformPlans: RequestHandler = async (_req, res) => {
  const plans = await planService.listPlatformPlans();
  sendResponse(res, { message: "Plans retrieved", code: "PLANS_RETRIEVED", data: plans });
};

export const createPlan: RequestHandler<Record<string, never>, unknown, CreatePlanInput> = async (req, res) => {
  const plan = await planService.createPlan(req.auth, req.body, getRequestMeta(req));
  sendResponse(res, { statusCode: 201, message: "Plan created", code: "PLAN_CREATED", data: plan });
};

export const updatePlan: RequestHandler<{ id: string }, unknown, UpdatePlanInput> = async (req, res) => {
  const plan = await planService.updatePlan(req.auth, req.params.id, req.body, getRequestMeta(req));
  sendResponse(res, { message: "Plan updated", code: "PLAN_UPDATED", data: plan });
};

export const deletePlan: RequestHandler<{ id: string }> = async (req, res) => {
  await planService.deletePlan(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Plan deleted", code: "PLAN_DELETED", data: { deleted: true } });
};

export const createPlanPrice: RequestHandler<{ planId: string }, unknown, CreatePriceInput> = async (req, res) => {
  const price = await planService.createPlanPrice(req.auth, req.params.planId, req.body, getRequestMeta(req));
  sendResponse(res, { statusCode: 201, message: "Plan price created", code: "PLAN_PRICE_CREATED", data: price });
};

export const updatePlanPrice: RequestHandler<{ id: string }, unknown, UpdatePriceInput> = async (req, res) => {
  const price = await planService.updatePlanPrice(req.auth, req.params.id, req.body, getRequestMeta(req));
  sendResponse(res, { message: "Plan price updated", code: "PLAN_PRICE_UPDATED", data: price });
};

export const deletePlanPrice: RequestHandler<{ id: string }> = async (req, res) => {
  await planService.deletePlanPrice(req.auth, req.params.id, getRequestMeta(req));
  sendResponse(res, { message: "Plan price deleted", code: "PLAN_PRICE_DELETED", data: { deleted: true } });
};
