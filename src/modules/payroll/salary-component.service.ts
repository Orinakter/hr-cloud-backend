import type { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { badRequest, conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { SalaryComponentView } from "./payroll.interface.js";
import { toSalaryComponentView } from "./payroll.interface.js";
import type {
  CreateSalaryComponentInput,
  ListSalaryComponentsQuery,
  UpdateSalaryComponentInput,
} from "./payroll.validation.js";

export interface SalaryComponentListResult {
  items: SalaryComponentView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

function resolveConfiguration(input: {
  calculationType: "FIXED" | "PERCENTAGE";
  fixedAmountCents: number;
  percentage: number | null;
}): { fixedAmountCents: number; percentage: number | null } {
  if (input.calculationType === "FIXED") {
    if (input.percentage !== null) {
      throw badRequest(
        "VALIDATION_ERROR",
        "Percentage is only allowed for percentage-based components",
        { path: "body.percentage", message: "Percentage is only allowed for percentage-based components" },
      );
    }
    if (input.fixedAmountCents <= 0) {
      throw badRequest("VALIDATION_ERROR", "Fixed amount must be greater than zero", {
        path: "body.fixedAmountCents",
        message: "Fixed amount must be greater than zero",
      });
    }
    return { fixedAmountCents: input.fixedAmountCents, percentage: null };
  }
  if (input.percentage === null || input.percentage <= 0) {
    throw badRequest("VALIDATION_ERROR", "Percentage is required for percentage-based components", {
      path: "body.percentage",
      message: "Percentage is required for percentage-based components",
    });
  }
  return { fixedAmountCents: 0, percentage: input.percentage };
}

export async function listSalaryComponents(
  auth: AuthContext | undefined,
  query: ListSalaryComponentsQuery,
): Promise<SalaryComponentListResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.SalaryComponentWhereInput = {
    organizationId,
    ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
  };
  const orderBy: Prisma.SalaryComponentOrderByWithRelationInput = { [query.sortBy]: query.sortOrder };
  const [components, total] = await Promise.all([
    prisma.salaryComponent.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.salaryComponent.count({ where }),
  ]);
  return { items: components.map(toSalaryComponentView), total };
}

export async function getSalaryComponent(
  auth: AuthContext | undefined,
  componentId: string,
): Promise<SalaryComponentView> {
  const organizationId = requireOrganizationId(auth);
  const component = await prisma.salaryComponent.findFirst({
    where: { id: componentId, organizationId },
  });
  if (!component) throw notFound("SALARY_COMPONENT_NOT_FOUND", "Salary component not found");
  return toSalaryComponentView(component);
}

export async function createSalaryComponent(
  auth: AuthContext | undefined,
  input: CreateSalaryComponentInput,
  meta: RequestMeta,
): Promise<SalaryComponentView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const configuration = resolveConfiguration({
    calculationType: input.calculationType,
    fixedAmountCents: input.fixedAmountCents,
    percentage: input.percentage ?? null,
  });
  const created = await runTransaction(async (tx) => {
    const duplicate = await tx.salaryComponent.findUnique({
      where: { organizationId_name: { organizationId, name: input.name } },
      select: { id: true },
    });
    if (duplicate) {
      throw conflict("SALARY_COMPONENT_NAME_TAKEN", "A salary component with this name already exists");
    }
    const component = await tx.salaryComponent.create({
      data: {
        organizationId,
        name: input.name,
        type: input.type,
        calculationType: input.calculationType,
        fixedAmountCents: configuration.fixedAmountCents,
        percentage: configuration.percentage,
        isActive: input.isActive,
      },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "SALARY_COMPONENT_CREATED",
      entityType: "SalaryComponent",
      entityId: component.id,
      metadata: { name: component.name, type: component.type, calculationType: component.calculationType },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return component;
  });
  return toSalaryComponentView(created);
}

export async function updateSalaryComponent(
  auth: AuthContext | undefined,
  componentId: string,
  input: UpdateSalaryComponentInput,
  meta: RequestMeta,
): Promise<SalaryComponentView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.salaryComponent.findFirst({
      where: { id: componentId, organizationId },
    });
    if (!existing) throw notFound("SALARY_COMPONENT_NOT_FOUND", "Salary component not found");
    if (input.name !== undefined && input.name !== existing.name) {
      const duplicate = await tx.salaryComponent.findFirst({
        where: { organizationId, name: input.name, id: { not: componentId } },
        select: { id: true },
      });
      if (duplicate) {
        throw conflict("SALARY_COMPONENT_NAME_TAKEN", "A salary component with this name already exists");
      }
    }

    const calculationType = input.calculationType ?? existing.calculationType;
    const existingPercentage = existing.percentage !== null ? Number(existing.percentage) : null;
    const requestedPercentage =
      calculationType === "FIXED"
        ? (input.percentage ?? null)
        : (input.percentage ?? existingPercentage);
    const configuration = resolveConfiguration({
      calculationType,
      fixedAmountCents: input.fixedAmountCents ?? existing.fixedAmountCents,
      percentage: requestedPercentage,
    });

    const component = await tx.salaryComponent.update({
      where: { id: componentId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        calculationType,
        fixedAmountCents: configuration.fixedAmountCents,
        percentage: configuration.percentage,
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "SALARY_COMPONENT_UPDATED",
      entityType: "SalaryComponent",
      entityId: componentId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return component;
  });
  return toSalaryComponentView(updated);
}

export async function deleteSalaryComponent(
  auth: AuthContext | undefined,
  componentId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.salaryComponent.findFirst({
      where: { id: componentId, organizationId },
      select: { id: true, name: true },
    });
    if (!existing) throw notFound("SALARY_COMPONENT_NOT_FOUND", "Salary component not found");
    await tx.salaryComponent.delete({ where: { id: componentId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "SALARY_COMPONENT_DELETED",
      entityType: "SalaryComponent",
      entityId: componentId,
      metadata: { name: existing.name },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
