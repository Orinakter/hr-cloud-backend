import { AppError, unauthorized } from "./errors.js";
import type { AuthContext } from "../modules/auth/auth.interface.js";

export function requireOrganizationId(auth: AuthContext | undefined): string {
  if (!auth) {
    throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  }
  if (!auth.organizationId) {
    throw new AppError(403, "ORGANIZATION_REQUIRED", "This operation requires an organization account");
  }
  return auth.organizationId;
}
