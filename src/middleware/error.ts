import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { AppError } from "../lib/errors.js";
import { getLocalizedMessage, getRequestLocale } from "../lib/i18n.js";
import { logger } from "../lib/logger.js";

interface PrismaLikeError {
  code: string;
  meta?: Record<string, unknown>;
}

function isPrismaLikeError(error: unknown): error is PrismaLikeError {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code: unknown }).code === "string" &&
    /^P\d{4}$/.test((error as { code: string }).code)
  );
}

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    success: false,
    statusCode: 404,
    code: "ROUTE_NOT_FOUND",
    message: getLocalizedMessage(
      "ROUTE_NOT_FOUND",
      getRequestLocale(req),
      `Route ${req.method} ${req.originalUrl} not found`,
    ),
    requestId: req.requestId,
  });
};

export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  let statusCode = 500;
  let code = "INTERNAL_ERROR";
  let message = "Internal server error";
  let details: unknown;
  let logLevel: "warn" | "error" = "error";

  if (error instanceof ZodError) {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    message = "Validation failed";
    details = error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    logLevel = "warn";
  } else if (error instanceof AppError) {
    statusCode = error.statusCode;
    code = error.code;
    message = error.message;
    details = error.details;
    logLevel = statusCode >= 500 ? "error" : "warn";
  } else if (isPrismaLikeError(error)) {
    logLevel = "warn";
    if (error.code === "P2002") {
      statusCode = 409;
      code = "CONFLICT";
      message = "A record with the same unique value already exists";
      details = error.meta?.target;
    } else if (error.code === "P2025") {
      statusCode = 404;
      code = "NOT_FOUND";
      message = "The requested record was not found";
    } else if (error.code === "P2003" || error.code === "P2014") {
      statusCode = 409;
      code = "RELATION_CONFLICT";
      message = "The operation conflicts with related records";
    } else {
      statusCode = 500;
      code = "DATABASE_ERROR";
      message = "Database operation failed";
    }
  } else if (
    error instanceof SyntaxError &&
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status?: number }).status === 400
  ) {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "Malformed JSON request body";
    logLevel = "warn";
  } else if (error instanceof Error && error.name === "MulterError") {
    const multerCode = (error as Error & { code?: string }).code;
    statusCode = multerCode === "LIMIT_FILE_SIZE" ? 413 : 400;
    code = multerCode === "LIMIT_FILE_SIZE" ? "FILE_TOO_LARGE" : "UPLOAD_ERROR";
    message = multerCode === "LIMIT_FILE_SIZE" ? "Uploaded file exceeds the allowed size" : "File upload failed";
    logLevel = "warn";
  }

  if (res.headersSent) {
    logger.error({ err: error, requestId: req.requestId }, "Error after response headers were sent");
    return;
  }

  if (statusCode >= 500) {
    logger.error({ err: error, requestId: req.requestId, code }, "Request failed");
  } else if (logLevel === "warn") {
    logger.warn({ code, requestId: req.requestId, details }, "Request rejected");
  }

  const rawMessage =
    statusCode >= 500 && env.NODE_ENV === "production" && !(error instanceof AppError)
      ? "Internal server error"
      : message;
  const localizedMessage = getLocalizedMessage(code, getRequestLocale(req), rawMessage);
  const body: Record<string, unknown> = {
    success: false,
    statusCode,
    code,
    message: localizedMessage,
    requestId: req.requestId,
  };
  if (details !== undefined) body.errors = details;
  res.status(statusCode).json(body);
};
