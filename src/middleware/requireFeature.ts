import type { RequestHandler } from "express";
import type { FeatureKey } from "../config/features.js";
import { AppError } from "../lib/errors.js";
import { requireOrganizationId } from "../lib/tenant.js";
import { getEntitlements, hasFeature } from "../modules/subscriptions/entitlements.service.js";

export function requireFeature(...features: FeatureKey[]): RequestHandler {
  return async (req, _res, next) => {
    const organizationId = requireOrganizationId(req.auth);
    const entitlements = await getEntitlements(organizationId);
    req.entitlements = entitlements;
    const missing = features.find((feature) => !hasFeature(entitlements, feature));
    if (missing) {
      throw new AppError(403, "FEATURE_NOT_AVAILABLE", "This feature is not available on your current plan", {
        feature: missing,
        planCode: entitlements.plan.code,
      });
    }
    next();
  };
}
