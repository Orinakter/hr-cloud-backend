import cors from "cors";
import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { env } from "../config/env.js";

export const securityHeaders = helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
});

export const corsMiddleware = cors({
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }
    callback(null, env.corsOrigins.includes(origin));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  exposedHeaders: ["X-Request-Id"],
  maxAge: 600,
});

const rateLimitHandler = (_req: unknown, res: { status: (code: number) => { json: (body: unknown) => void } }) => {
  res.status(429).json({
    success: false,
    statusCode: 429,
    code: "RATE_LIMITED",
    message: "Too many requests. Please try again later.",
  });
};

export function createRateLimiter(options: { windowMs: number; limit: number }): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => env.NODE_ENV === "test",
    handler: rateLimitHandler as never,
  });
}

export const globalRateLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 600 });
export const authRateLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 30 });
export const uploadRateLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: 60 });

export const originGuard: RequestHandler = (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    next();
    return;
  }
  const origin = req.headers.origin;
  if (origin && !env.corsOrigins.includes(origin)) {
    res.status(403).json({
      success: false,
      statusCode: 403,
      code: "ORIGIN_NOT_ALLOWED",
      message: "Request origin is not allowed",
      requestId: req.requestId,
    });
    return;
  }
  next();
};
