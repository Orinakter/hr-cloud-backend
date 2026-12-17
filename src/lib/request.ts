import type { Request } from "express";
import type { RequestMeta } from "../modules/auth/auth.interface.js";

export function getRequestMeta(req: Request): RequestMeta {
  const userAgentHeader = req.headers["user-agent"];
  return {
    ip: req.ip ?? null,
    userAgent: typeof userAgentHeader === "string" ? userAgentHeader.slice(0, 500) : null,
  };
}
