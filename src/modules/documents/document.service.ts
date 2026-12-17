import { randomUUID } from "node:crypto";
import type { DocumentCategory, Prisma } from "../../generated/prisma/client.js";
import { writeAuditLog } from "../../lib/audit.js";
import {
  createSignedAssetUrl,
  deleteAsset,
  uploadAsset,
  type SignedDownloadLink,
  type UploadedAsset,
} from "../../lib/cloudinary.js";
import { AppError, badRequest, forbidden, notFound, unauthorized } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { prisma } from "../../lib/prisma.js";
import { buildEmployeeScopeWhere, getEmployeeScope } from "../../lib/scope.js";
import { requireOrganizationId } from "../../lib/tenant.js";
import { runTransaction } from "../../lib/transaction.js";
import type { AuthContext, RequestMeta } from "../auth/auth.interface.js";
import { assertStorageLimit } from "../subscriptions/plan-limits.service.js";
import {
  validateAvatarFile,
  validateUploadedFile,
  type UploadedFileInput,
  type UploadedFileKind,
  type ValidatedUploadFile,
} from "./document-file.js";
import type { DocumentListResult, DocumentView, DocumentWithRelations } from "./document.interface.js";
import { documentInclude, toDocumentView } from "./document.interface.js";
import type {
  CreateDocumentInput,
  ListDocumentsQuery,
  UpdateDocumentInput,
} from "./document.validation.js";

type DocumentReader = Pick<Prisma.TransactionClient, "document">;
type TargetReader = Pick<Prisma.TransactionClient, "employee" | "applicant">;

interface ResolvedTarget {
  employeeId: string | null;
  applicantId: string | null;
  category: DocumentCategory;
}

function requireDocumentActor(auth: AuthContext | undefined): AuthContext {
  if (!auth) throw unauthorized("AUTH_REQUIRED", "Authentication is required");
  return auth;
}

function buildDocumentScopeWhere(auth: AuthContext): Prisma.DocumentWhereInput {
  const organizationId = requireOrganizationId(auth);
  const scope = getEmployeeScope(auth);
  if (scope.kind === "ORG") {
    return { organizationId };
  }
  const employeeScope = buildEmployeeScopeWhere(auth);
  const clauses: Prisma.DocumentWhereInput[] = [{ uploadedByUserId: auth.userId }];
  if (employeeScope) {
    clauses.push({ employee: { AND: [{ organizationId }, employeeScope] } });
  }
  return { AND: [{ organizationId }, { OR: clauses }] };
}

async function findScopedDocument(
  client: DocumentReader,
  auth: AuthContext,
  documentId: string,
): Promise<DocumentWithRelations> {
  const document = await client.document.findFirst({
    where: { AND: [{ id: documentId }, buildDocumentScopeWhere(auth)] },
    include: documentInclude,
  });
  if (!document) throw notFound("DOCUMENT_NOT_FOUND", "Document not found");
  return document;
}

function isEmployeeInScope(
  auth: AuthContext,
  employee: { id: string; departmentId: string | null; managerId: string | null },
): boolean {
  const scope = getEmployeeScope(auth);
  if (scope.kind === "ORG") return true;
  if (scope.kind === "SELF") return scope.employeeId !== null && scope.employeeId === employee.id;
  const isSelf = employee.id === scope.employeeId;
  const isDirectReport = employee.managerId === scope.employeeId;
  const isSameDepartment = scope.departmentId !== null && employee.departmentId === scope.departmentId;
  return isSelf || isDirectReport || isSameDepartment;
}

async function resolveDocumentTarget(
  client: TargetReader,
  auth: AuthContext,
  input: CreateDocumentInput,
  fileKind: UploadedFileKind,
): Promise<ResolvedTarget> {
  const organizationId = requireOrganizationId(auth);
  const scope = getEmployeeScope(auth);

  if (input.employeeId) {
    const employee = await client.employee.findFirst({
      where: { id: input.employeeId, organizationId, deletedAt: null },
      select: { id: true, departmentId: true, managerId: true },
    });
    if (!employee) throw notFound("EMPLOYEE_NOT_FOUND", "Employee not found");
    if (!isEmployeeInScope(auth, employee)) {
      throw forbidden("DOCUMENT_SCOPE_FORBIDDEN", "You cannot manage documents for this employee");
    }
  }

  if (input.applicantId) {
    if (scope.kind !== "ORG") {
      throw forbidden("DOCUMENT_SCOPE_FORBIDDEN", "You cannot manage documents for this applicant");
    }
    const applicant = await client.applicant.findFirst({
      where: { id: input.applicantId, organizationId },
      select: { id: true },
    });
    if (!applicant) throw notFound("APPLICANT_NOT_FOUND", "Applicant not found");
  }

  const category: DocumentCategory =
    input.category ??
    (input.employeeId ? "EMPLOYEE_DOCUMENT" : input.applicantId ? "APPLICANT_RESUME" : "OTHER");

  if (category === "PROFILE_IMAGE" && fileKind !== "image") {
    throw badRequest("INVALID_FILE_TYPE", "Profile images must be JPEG, PNG, GIF or WebP");
  }

  return {
    employeeId: input.employeeId ?? null,
    applicantId: input.applicantId ?? null,
    category,
  };
}

function documentFolder(organizationId: string): string {
  return `hr-cloud/${organizationId}/documents`;
}

function avatarFolder(organizationId: string): string {
  return `hr-cloud/${organizationId}/avatars`;
}

function visibilityToDeliveryType(visibility: "PRIVATE" | "PUBLIC"): "private" | "upload" {
  return visibility === "PUBLIC" ? "upload" : "private";
}

async function cleanupAsset(
  asset: { publicId: string; resourceType: string; deliveryType: string },
  context: string,
): Promise<void> {
  try {
    await deleteAsset(asset);
  } catch (error) {
    logger.warn({ err: error, publicId: asset.publicId, context }, "Cloudinary cleanup failed");
  }
}

async function withAssetRollback<T>(asset: UploadedAsset, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    await cleanupAsset(asset, "document operation rollback");
    throw error;
  }
}

export async function listDocuments(
  auth: AuthContext | undefined,
  query: ListDocumentsQuery,
): Promise<DocumentListResult> {
  const actor = requireDocumentActor(auth);
  const filters: Prisma.DocumentWhereInput[] = [buildDocumentScopeWhere(actor)];
  if (query.category) filters.push({ category: query.category });
  if (query.visibility) {
    filters.push({ deliveryType: visibilityToDeliveryType(query.visibility) });
  }
  if (query.employeeId) filters.push({ employeeId: query.employeeId });
  if (query.applicantId) filters.push({ applicantId: query.applicantId });
  if (query.uploadedByUserId) filters.push({ uploadedByUserId: query.uploadedByUserId });
  if (query.search) {
    filters.push({
      OR: [
        { name: { contains: query.search, mode: "insensitive" } },
        { originalName: { contains: query.search, mode: "insensitive" } },
      ],
    });
  }
  const where: Prisma.DocumentWhereInput = { AND: filters };
  const orderBy: Prisma.DocumentOrderByWithRelationInput[] =
    query.sortBy === "name"
      ? [{ name: query.sortOrder }, { createdAt: "desc" }]
      : query.sortBy === "sizeBytes"
        ? [{ sizeBytes: query.sortOrder }, { createdAt: "desc" }]
        : [{ createdAt: query.sortOrder }];

  const [documents, total] = await Promise.all([
    prisma.document.findMany({
      where,
      include: documentInclude,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.document.count({ where }),
  ]);
  return { items: documents.map(toDocumentView), total };
}

export async function getDocument(auth: AuthContext | undefined, documentId: string): Promise<DocumentView> {
  const actor = requireDocumentActor(auth);
  const document = await findScopedDocument(prisma, actor, documentId);
  return toDocumentView(document);
}

export async function createDocumentDownloadLink(
  auth: AuthContext | undefined,
  documentId: string,
): Promise<SignedDownloadLink> {
  const actor = requireDocumentActor(auth);
  const document = await findScopedDocument(prisma, actor, documentId);
  return createSignedAssetUrl({
    publicId: document.publicId,
    format: document.format ?? document.extension,
    resourceType: document.resourceType,
    deliveryType: document.deliveryType,
    expiresInSeconds: 300,
  });
}

export async function uploadDocument(
  auth: AuthContext | undefined,
  input: CreateDocumentInput,
  file: UploadedFileInput | undefined,
  meta: RequestMeta,
): Promise<DocumentView> {
  const actor = requireDocumentActor(auth);
  const organizationId = requireOrganizationId(actor);
  const validated: ValidatedUploadFile = await validateUploadedFile(file);
  await resolveDocumentTarget(prisma, actor, input, validated.kind);
  await assertStorageLimit(prisma, organizationId, validated.sizeBytes);

  const deliveryType = visibilityToDeliveryType(input.visibility ?? "PRIVATE");
  const asset = await uploadAsset({
    buffer: validated.buffer,
    folder: documentFolder(organizationId),
    publicId: randomUUID(),
    resourceType: validated.resourceType,
    deliveryType,
  });

  const created = await withAssetRollback(asset, () =>
    runTransaction(async (tx) => {
      const target = await resolveDocumentTarget(tx, actor, input, validated.kind);
      await assertStorageLimit(tx, organizationId, validated.sizeBytes);
      const document = await tx.document.create({
        data: {
          organizationId,
          uploadedByUserId: actor.userId,
          employeeId: target.employeeId,
          applicantId: target.applicantId,
          name: input.name ?? validated.baseName,
          originalName: validated.originalName,
          mimeType: validated.mimeType,
          extension: validated.extension,
          sizeBytes: validated.sizeBytes,
          category: target.category,
          provider: "cloudinary",
          publicId: asset.publicId,
          resourceType: asset.resourceType,
          deliveryType,
          format: asset.format,
          width: asset.width,
          height: asset.height,
          secureUrl: asset.secureUrl,
        },
        include: documentInclude,
      });
      await writeAuditLog(tx, {
        organizationId,
        actorUserId: actor.userId,
        action: "DOCUMENT_UPLOADED",
        entityType: "Document",
        entityId: document.id,
        metadata: {
          name: document.name,
          category: document.category,
          sizeBytes: document.sizeBytes,
          deliveryType,
          ...(target.employeeId ? { employeeId: target.employeeId } : {}),
          ...(target.applicantId ? { applicantId: target.applicantId } : {}),
        },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return document;
    }),
  );

  return toDocumentView(created);
}

export async function replaceDocumentFile(
  auth: AuthContext | undefined,
  documentId: string,
  file: UploadedFileInput | undefined,
  meta: RequestMeta,
): Promise<DocumentView> {
  const actor = requireDocumentActor(auth);
  const organizationId = requireOrganizationId(actor);
  const validated = await validateUploadedFile(file);
  const existing = await findScopedDocument(prisma, actor, documentId);
  if (existing.category === "PROFILE_IMAGE" && validated.kind !== "image") {
    throw badRequest("INVALID_FILE_TYPE", "Profile images must be JPEG, PNG, GIF or WebP");
  }
  await assertStorageLimit(prisma, organizationId, validated.sizeBytes - existing.sizeBytes);

  const deliveryType = existing.deliveryType === "private" ? "private" : "upload";
  const asset = await uploadAsset({
    buffer: validated.buffer,
    folder: documentFolder(organizationId),
    publicId: randomUUID(),
    resourceType: validated.resourceType,
    deliveryType,
  });

  const updated = await withAssetRollback(asset, () =>
    runTransaction(async (tx) => {
      const current = await findScopedDocument(tx, actor, documentId);
      await assertStorageLimit(tx, organizationId, validated.sizeBytes - current.sizeBytes);
      const document = await tx.document.update({
        where: { id: current.id },
        data: {
          originalName: validated.originalName,
          mimeType: validated.mimeType,
          extension: validated.extension,
          sizeBytes: validated.sizeBytes,
          publicId: asset.publicId,
          resourceType: asset.resourceType,
          format: asset.format,
          width: asset.width,
          height: asset.height,
          secureUrl: asset.secureUrl,
        },
        include: documentInclude,
      });
      await writeAuditLog(tx, {
        organizationId,
        actorUserId: actor.userId,
        action: "DOCUMENT_REPLACED",
        entityType: "Document",
        entityId: document.id,
        metadata: {
          name: document.name,
          previousSizeBytes: current.sizeBytes,
          sizeBytes: document.sizeBytes,
          deliveryType,
        },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return document;
    }),
  );

  await cleanupAsset(
    {
      publicId: existing.publicId,
      resourceType: existing.resourceType,
      deliveryType: existing.deliveryType,
    },
    "replaced document cleanup",
  );
  return toDocumentView(updated);
}

export async function updateDocument(
  auth: AuthContext | undefined,
  documentId: string,
  input: UpdateDocumentInput,
  meta: RequestMeta,
): Promise<DocumentView> {
  const actor = requireDocumentActor(auth);
  const organizationId = requireOrganizationId(actor);
  const existing = await findScopedDocument(prisma, actor, documentId);
  if (input.category === "PROFILE_IMAGE" && !existing.mimeType.startsWith("image/")) {
    throw badRequest("INVALID_FILE_TYPE", "Profile images must be JPEG, PNG, GIF or WebP");
  }

  const updated = await runTransaction(async (tx) => {
    const current = await findScopedDocument(tx, actor, documentId);
    const document = await tx.document.update({
      where: { id: current.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
      },
      include: documentInclude,
    });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "DOCUMENT_UPDATED",
      entityType: "Document",
      entityId: document.id,
      metadata: { fields: Object.keys(input) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return document;
  });

  return toDocumentView(updated);
}

export async function deleteDocument(
  auth: AuthContext | undefined,
  documentId: string,
  meta: RequestMeta,
): Promise<void> {
  const actor = requireDocumentActor(auth);
  const organizationId = requireOrganizationId(actor);
  const existing = await findScopedDocument(prisma, actor, documentId);

  await deleteAsset({
    publicId: existing.publicId,
    resourceType: existing.resourceType,
    deliveryType: existing.deliveryType,
  });

  await runTransaction(async (tx) => {
    const fresh = await tx.document.findFirst({
      where: { id: existing.id, organizationId },
      select: { id: true },
    });
    if (!fresh) throw notFound("DOCUMENT_NOT_FOUND", "Document not found");
    await tx.document.delete({ where: { id: fresh.id } });
    await writeAuditLog(tx, {
      organizationId,
      actorUserId: actor.userId,
      action: "DOCUMENT_DELETED",
      entityType: "Document",
      entityId: existing.id,
      metadata: {
        name: existing.name,
        category: existing.category,
        sizeBytes: existing.sizeBytes,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });
}

export async function updateAvatar(
  auth: AuthContext | undefined,
  file: UploadedFileInput | undefined,
  meta: RequestMeta,
): Promise<{ avatarUrl: string }> {
  const actor = requireDocumentActor(auth);
  const organizationId = requireOrganizationId(actor);
  const validated = await validateAvatarFile(file);
  const user = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: { id: true, avatarPublicId: true },
  });
  if (!user) throw notFound("AUTH_USER_NOT_FOUND", "User no longer exists");

  const asset = await uploadAsset({
    buffer: validated.buffer,
    folder: avatarFolder(organizationId),
    publicId: randomUUID(),
    resourceType: "image",
    deliveryType: "upload",
  });
  const avatarUrl = asset.secureUrl;
  if (!avatarUrl) {
    await cleanupAsset(asset, "avatar upload rollback");
    throw new AppError(502, "CLOUDINARY_ERROR", "File storage provider request failed");
  }

  try {
    await runTransaction(async (tx) => {
      await tx.user.update({
        where: { id: actor.userId },
        data: { avatarUrl, avatarPublicId: asset.publicId },
      });
      await writeAuditLog(tx, {
        organizationId,
        actorUserId: actor.userId,
        action: "USER_AVATAR_UPDATED",
        entityType: "User",
        entityId: actor.userId,
        metadata: {
          ...(user.avatarPublicId ? { previousPublicId: user.avatarPublicId } : {}),
          publicId: asset.publicId,
        },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });
  } catch (error) {
    await cleanupAsset(asset, "avatar update rollback");
    throw error;
  }

  if (user.avatarPublicId && user.avatarPublicId !== asset.publicId) {
    await cleanupAsset(
      { publicId: user.avatarPublicId, resourceType: "image", deliveryType: "upload" },
      "previous avatar cleanup",
    );
  }

  return { avatarUrl };
}
