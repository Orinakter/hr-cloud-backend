import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateOpaqueToken(byteLength = 32): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(byteLength).toString("base64url");
  return { rawToken, tokenHash: hashToken(rawToken) };
}

export function safeStringEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, "utf8");
  const bufferB = Buffer.from(b, "utf8");
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}
