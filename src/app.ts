import cookieParser from "cookie-parser";
import express, { type Express, type Request, type Response } from "express";
import { pinoHttp } from "pino-http";
import { randomUUID } from "node:crypto";
import { env } from "./config/env.js";
import { checkDatabase } from "./lib/prisma.js";
import { logger } from "./lib/logger.js";
import { sendResponse } from "./lib/response.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import { corsMiddleware, globalRateLimiter, originGuard, securityHeaders } from "./middleware/security.js";
import { webhookRouter } from "./modules/webhooks/webhook.route.js";
import { apiRouter } from "./routes/index.js";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const headerId = req.headers["x-request-id"];
        const id = typeof headerId === "string" && headerId.length <= 100 ? headerId : randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
      autoLogging: {
        ignore: (req) => req.url === "/health" || req.url === "/ready",
      },
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return "error";
        if (res.statusCode >= 400) return "warn";
        return "info";
      },
      serializers: {
        req(req) {
          return { id: req.id, method: req.method, url: req.url };
        },
        res(res) {
          return { statusCode: res.statusCode };
        },
      },
    }),
  );

  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use(globalRateLimiter);
  app.use(originGuard);

  app.use((req, _res, next) => {
    req.requestId = typeof req.id === "string" ? req.id : randomUUID();
    next();
  });

  app.use("/api/v1/webhooks", webhookRouter);

  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));

  app.get("/health", (_req: Request, res: Response) => {
    sendResponse(res, {
      message: "Service is healthy",
      code: "HEALTHY",
      data: {
        status: "ok",
        service: "hr-cloud-backend",
        environment: env.NODE_ENV,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.get("/ready", async (_req: Request, res: Response) => {
    try {
      await checkDatabase();
      sendResponse(res, {
        message: "Service is ready",
        code: "READY",
        data: {
          status: "ready",
          checks: { database: "up" },
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error({ err: error }, "Readiness check failed");
      res.status(503).json({
        success: false,
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "Service is not ready",
        errors: { database: "down" },
        requestId: _req.requestId,
      });
    }
  });

  app.use("/api/v1", apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
