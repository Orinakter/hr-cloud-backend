import type { Request, RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError } from "../lib/errors.js";

type RequestPart = "body" | "query" | "params";

export type RequestSchemas = Partial<Record<RequestPart, ZodType>>;

function assignPart(req: Request, part: RequestPart, value: unknown): void {
  if (part === "body") {
    req.body = value;
    return;
  }
  Object.defineProperty(req, part, { value, writable: true, configurable: true });
}

export function validate(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    for (const part of ["params", "query", "body"] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const parsed = schema.safeParse(req[part]);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Validation failed",
          parsed.error.issues.map((issue) => ({
            path: [part, ...issue.path].join("."),
            message: issue.message,
          })),
        );
      }
      assignPart(req, part, parsed.data);
    }
    next();
  };
}
