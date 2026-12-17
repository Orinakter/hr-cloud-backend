import type { RequestHandler } from "express";
import { badRequest } from "../../lib/errors.js";
import { sendResponse } from "../../lib/response.js";
import { processStripeEvent, verifyStripeWebhook } from "./stripe-webhook.service.js";

export const handleStripeWebhook: RequestHandler = async (req, res) => {
  const signatureHeader = req.headers["stripe-signature"];
  if (typeof signatureHeader !== "string" || signatureHeader.trim() === "") {
    throw badRequest("WEBHOOK_SIGNATURE_INVALID", "Missing Stripe signature header");
  }
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    throw badRequest("WEBHOOK_PAYLOAD_INVALID", "Stripe webhook payload is empty");
  }
  const event = verifyStripeWebhook(req.body, signatureHeader);
  const result = await processStripeEvent(event);
  sendResponse(res, {
    message: result.duplicate ? "Webhook already processed" : "Webhook processed",
    code: "WEBHOOK_PROCESSED",
    data: result,
  });
};
