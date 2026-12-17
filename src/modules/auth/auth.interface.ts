import type { Employee, Organization, Role, User } from "../../generated/prisma/client.js";
import type { Permission } from "../../config/permissions.js";

export interface AuthContext {
  userId: string;
  organizationId: string | null;
  role: Role;
  email: string;
  name: string;
  locale: string;
  permissions: readonly Permission[];
  employeeId: string | null;
  departmentId: string | null;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  organizationId: string | null;
  locale: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  isActive: boolean;
  employeeId: string | null;
  departmentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokens {
  accessToken: string;
  expiresInSeconds: number;
}

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export type UserWithEmployee = User & {
  employee?: Pick<Employee, "id" | "departmentId"> | null;
};

export type UserWithOrganization = UserWithEmployee & {
  organization?: (Organization & { employee?: never }) | null;
};

export function toPublicUser(user: UserWithEmployee): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organizationId: user.organizationId,
    locale: user.locale,
    avatarUrl: user.avatarUrl,
    emailVerified: user.emailVerifiedAt !== null,
    isActive: user.isActive,
    employeeId: user.employee?.id ?? null,
    departmentId: user.employee?.departmentId ?? null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}
