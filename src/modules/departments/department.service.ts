import type { Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import { conflict, notFound, unauthorized } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import type { DepartmentView } from "./department.interface.js";
import { departmentInclude, toDepartmentView } from "./department.interface.js";
import type {
  CreateDepartmentInput,
  ListDepartmentsQuery,
  UpdateDepartmentInput,
} from "./department.validation.js";

export interface DepartmentListResult {
  items: DepartmentView[];
  total: number;
}

function requireActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

async function assertManagerInOrganization(
  tx: Prisma.TransactionClient,
  organizationId: string,
  managerId: string,
): Promise<void> {
  const manager = await tx.employee.findFirst({
    where: { id: managerId, organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!manager) throw notFound("EMPLOYEE_NOT_FOUND", "Manager employee not found");
}

export async function listDepartments(
  auth: AuthContext | undefined,
  query: ListDepartmentsQuery,
): Promise<DepartmentListResult> {
  const organizationId = requireOrganizationId(auth);
  const where: Prisma.DepartmentWhereInput = {
    organizationId,
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { description: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const orderBy: Prisma.DepartmentOrderByWithRelationInput = { [query.sortBy]: query.sortOrder };
  const [departments, total] = await Promise.all([
    prisma.department.findMany({
      where,
      include: departmentInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.department.count({ where }),
  ]);
  return { items: departments.map(toDepartmentView), total };
}

export async function getDepartment(
  auth: AuthContext | undefined,
  departmentId: string,
): Promise<DepartmentView> {
  const organizationId = requireOrganizationId(auth);
  const department = await prisma.department.findFirst({
    where: { id: departmentId, organizationId },
    include: departmentInclude,
  });
  if (!department) throw notFound("DEPARTMENT_NOT_FOUND", "Department not found");
  return toDepartmentView(department);
}

export async function createDepartment(
  auth: AuthContext | undefined,
  input: CreateDepartmentInput,
  meta: RequestMeta,
): Promise<DepartmentView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const created = await runTransaction(async (tx) => {
    const duplicate = await tx.department.findUnique({
      where: { organizationId_name: { organizationId, name: input.name } },
      select: { id: true },
    });
    if (duplicate) throw conflict("DEPARTMENT_NAME_TAKEN", "A department with this name already exists");
    if (input.managerId) await assertManagerInOrganization(tx, organizationId, input.managerId);

    const department = await tx.department.create({
      data: {
        organizationId,
        name: input.name,
        description: input.description ?? null,
        managerId: input.managerId ?? null,
      },
      include: departmentInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "DEPARTMENT_CREATED",
      entityType: "Department",
      entityId: department.id,
      metadata: { name: department.name },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return department;
  });
  return toDepartmentView(created);
}

export async function updateDepartment(
  auth: AuthContext | undefined,
  departmentId: string,
  input: UpdateDepartmentInput,
  meta: RequestMeta,
): Promise<DepartmentView> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  const updated = await runTransaction(async (tx) => {
    const existing = await tx.department.findFirst({
      where: { id: departmentId, organizationId },
      select: { id: true, name: true },
    });
    if (!existing) throw notFound("DEPARTMENT_NOT_FOUND", "Department not found");

    if (input.name !== undefined && input.name !== existing.name) {
      const duplicate = await tx.department.findFirst({
        where: { organizationId, name: input.name, id: { not: departmentId } },
        select: { id: true },
      });
      if (duplicate) throw conflict("DEPARTMENT_NAME_TAKEN", "A department with this name already exists");
    }
    if (input.managerId) await assertManagerInOrganization(tx, organizationId, input.managerId);

    const department = await tx.department.update({
      where: { id: departmentId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.managerId !== undefined ? { managerId: input.managerId } : {}),
      },
      include: departmentInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "DEPARTMENT_UPDATED",
      entityType: "Department",
      entityId: departmentId,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return department;
  });
  return toDepartmentView(updated);
}

export async function deleteDepartment(
  auth: AuthContext | undefined,
  departmentId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireActor(auth);
  const organizationId = requireOrganizationId(actor);
  await runTransaction(async (tx) => {
    const existing = await tx.department.findFirst({
      where: { id: departmentId, organizationId },
      select: { id: true, name: true },
    });
    if (!existing) throw notFound("DEPARTMENT_NOT_FOUND", "Department not found");

    const assigned = await tx.employee.count({
      where: { organizationId, departmentId, deletedAt: null },
    });
    if (assigned > 0) {
      throw conflict("DEPARTMENT_IN_USE", "Department cannot be deleted while employees are assigned to it", {
        employeeCount: assigned,
      });
    }

    await tx.department.delete({ where: { id: departmentId } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "DEPARTMENT_DELETED",
      entityType: "Department",
      entityId: departmentId,
      metadata: { name: existing.name },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}
