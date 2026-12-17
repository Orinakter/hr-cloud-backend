import type { AuthContext } from "../modules/auth/auth.interface.js";

export {};

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
      rawBody?: Buffer;
    }
  }
}
