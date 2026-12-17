import type { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { DesignationView } from "./designation.interface.js";
import { designationInclude, toDesignationView } from "./designation.interface.js";
import type {
  CreateDesignationInput,
  ListDesignationsQuery,
  UpdateDesignationInput,
} from "./designation.validation.js";

export interface DesignationListResult {
  items: DesignationView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

export async function listDesignations(
  auth: AuthContext | undefined,
  query: ListDesignationsQuery,
): Promise<DesignationListResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.DesignationWhereInput = {
    organizationId,
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { description: { contains: query.search, mode: "insensitive" } },
            { level: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const orderBy: Prisma.DesignationOrderByWithRelationInput = { [query.sortBy]: query.sortOrder };
  const [designations, total] = await Promise.all([
    prisma.designation.findMany({
      where,
      include: designationInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.designation.count({ where }),
  ]);
  return { items: designations.map(toDesignationView), total };
}

export async function getDesignation(
  auth: AuthContext | undefined,
  designationId: string,
): Promise<DesignationView> {
  const organizationId = requireOrganizationId(auth);
  const designation = await prisma.designation.findFirst({
    where: { id: designationId, organizationId },
    include: designationInclude,
  });
  if (!designation) throw notFound("DESIGNATION_NOT_FOUND", "Designation not found");
  return toDesignationView(designation);
}

export async function createDesignation(
  auth: AuthContext | undefined,
  input: CreateDesignationInput,
  meta: RequestMeta,
): Promise<DesignationView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const created = await runTransaction(async (tx) => {
    const duplicate = await tx.designation.findUnique({
      where: { organizationId_title: { organizationId, title: input.title } },
      select: { id: true },
    });
    if (duplicate) throw conflict("DESIGNATION_TITLE_TAKEN", "A designation with this title already exists");

    const designation = await tx.designation.create({
      data: {
        organizationId,
        title: input.title,
        description: input.description ?? null,
        level: input.level ?? null,
      },
      include: designationInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "DESIGNATION_CREATED",
      entityType: "Designation",
      entityId: designation.id,
      metadata: { title: designation.title },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return designation;
  });
  return toDesignationView(created);
}

export async function updateDesignation(
  auth: AuthContext | undefined,
  designationId: string,
  input: UpdateDesignationInput,
  meta: RequestMeta,
): Promise<DesignationView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.designation.findFirst({
      where: { id: designationId, organizationId },
      select: { id: true, title: true },
    });
    if (!existing) throw notFound("DESIGNATION_NOT_FOUND", "Designation not found");

    if (input.title !== undefined && input.title !== existing.title) {
      const duplicate = await tx.designation.findFirst({
        where: { organizationId, title: input.title, id: { not: designationId } },
        select: { id: true },
      });
      if (duplicate) throw conflict("DESIGNATION_TITLE_TAKEN", "A designation with this title already exists");
    }

    const designation = await tx.designation.update({
      where: { id: designationId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.level !== undefined ? { level: input.level } : {}),
      },
      include: designationInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "DESIGNATION_UPDATED",
      entityType: "Designation",
      entityId: designationId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return designation;
  });
  return toDesignationView(updated);
}

export async function deleteDesignation(
  auth: AuthContext | undefined,
  designationId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.designation.findFirst({
      where: { id: designationId, organizationId },
      select: { id: true, title: true },
    });
    if (!existing) throw notFound("DESIGNATION_NOT_FOUND", "Designation not found");

    const assigned = await tx.employee.count({
      where: { organizationId, designationId, deletedAt: null },
    });
    if (assigned > 0) {
      throw conflict("DESIGNATION_IN_USE", "Designation cannot be deleted while employees are assigned to it", {
        employeeCount: assigned,
      });
    }

    await tx.designation.delete({ where: { id: designationId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "DESIGNATION_DELETED",
      entityType: "Designation",
      entityId: designationId,
      metadata: { title: existing.title },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
