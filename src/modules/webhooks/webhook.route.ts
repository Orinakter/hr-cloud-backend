import { Router, raw } from "express";
import { handleStripeWebhook } from "./webhook.controller.js";

export const webhookRouter = Router();

webhookRouter.post("/stripe", raw({ type: "application/json", limit: "1mb" }), handleStripeWebhook);
