import type { AuthContext } from "../modules/auth/auth.interface.js";
import type { EffectiveEntitlements } from "../modules/subscriptions/entitlements.service.js";

export {};

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
      entitlements?: EffectiveEntitlements;
      rawBody?: Buffer;
    }
  }
}
