import { randomUUID } from "node:crypto";
import { errors, SignJWT, jwtVerify } from "jose";
import { env } from "../config/env.js";
import { AppError, unauthorized } from "./errors.js";

const secretKey = new TextEncoder().encode(env.ACCESS_TOKEN_SECRET);
const ISSUER = "hr-cloud";
const AUDIENCE = "hr-cloud-api";

export interface AccessTokenPayload {
  userId: string;
  organizationId: string | null;
  role: string;
  tokenType: "access";
}

export async function signAccessToken(input: {
  userId: string;
  organizationId: string | null;
  role: string;
}): Promise<{ token: string; expiresInSeconds: number }> {
  const expiresInSeconds = env.ACCESS_TOKEN_TTL_MINUTES * 60;
  const token = await new SignJWT({
    orgId: input.organizationId,
    role: input.role,
    typ: "access",
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(input.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_MINUTES}m`)
    .setJti(randomUUID())
    .sign(secretKey);
  return { token, expiresInSeconds };
}

export async function verifyAccessToken(token: string): Promise<AccessTokenPayload> {
  try {
    const { payload } = await jwtVerify(token, secretKey, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["HS256"],
    });
    if (
      typeof payload.sub !== "string" ||
      payload.typ !== "access" ||
      typeof payload.role !== "string" ||
      !(typeof payload.orgId === "string" || payload.orgId === null)
    ) {
      throw unauthorized("AUTH_TOKEN_INVALID", "Invalid access token");
    }
    return {
      userId: payload.sub,
      organizationId: typeof payload.orgId === "string" ? payload.orgId : null,
      role: payload.role,
      tokenType: "access",
    };
  } catch (error) {
    if (error instanceof errors.JWTExpired) {
      throw unauthorized("AUTH_TOKEN_EXPIRED", "Access token has expired");
    }
    if (error instanceof AppError) {
      throw error;
    }
    throw unauthorized("AUTH_TOKEN_INVALID", "Invalid access token");
  }
}
