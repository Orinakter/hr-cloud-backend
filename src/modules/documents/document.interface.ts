import type { DocumentCategory, Prisma } from "../../generated/prisma/client.js";

export const documentInclude = {
  uploadedBy: { select: { id: true, name: true, email: true, role: true } },
  employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
  applicant: { select: { id: true, firstName: true, lastName: true, email: true } },
} satisfies Prisma.DocumentInclude;

export type DocumentWithRelations = Prisma.DocumentGetPayload<{ include: typeof documentInclude }>;

export interface DocumentView {
  id: string;
  name: string;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  category: DocumentCategory;
  visibility: "PRIVATE" | "PUBLIC";
  deliveryType: string;
  resourceType: string;
  format: string | null;
  width: number | null;
  height: number | null;
  secureUrl: string | null;
  metadata: Prisma.JsonValue | null;
  employeeId: string | null;
  employee: { id: string; firstName: string; lastName: string; employeeCode: string } | null;
  applicantId: string | null;
  applicant: { id: string; firstName: string; lastName: string; email: string } | null;
  uploadedByUserId: string;
  uploadedBy: { id: string; name: string; email: string; role: string };
  createdAt: string;
  updatedAt: string;
}

export interface DocumentListResult {
  items: DocumentView[];
  total: number;
}

export function toDocumentView(document: DocumentWithRelations): DocumentView {
  const isPrivate = document.deliveryType === "private";
  return {
    id: document.id,
    name: document.name,
    originalName: document.originalName,
    mimeType: document.mimeType,
    extension: document.extension,
    sizeBytes: document.sizeBytes,
    category: document.category,
    visibility: isPrivate ? "PRIVATE" : "PUBLIC",
    deliveryType: document.deliveryType,
    resourceType: document.resourceType,
    format: document.format,
    width: document.width,
    height: document.height,
    secureUrl: isPrivate ? null : document.secureUrl,
    metadata: document.metadata,
    employeeId: document.employeeId,
    employee: document.employee,
    applicantId: document.applicantId,
    applicant: document.applicant,
    uploadedByUserId: document.uploadedByUserId,
    uploadedBy: document.uploadedBy,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}
