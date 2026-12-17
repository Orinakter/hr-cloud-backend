import path from "node:path";
import { fileTypeFromBuffer } from "file-type";
import { badRequest } from "../../lib/errors.js";

export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_AVATAR_SIZE_BYTES = 5 * 1024 * 1024;

export type UploadedFileKind = "image" | "document";

interface FileTypeRule {
  canonicalExtension: string;
  extensions: readonly string[];
  mimeTypes: readonly string[];
  kind: UploadedFileKind;
  resourceType: "image" | "raw";
  detectedExtension: string;
  detectedMimeType: string;
}

const FILE_TYPE_RULES: readonly FileTypeRule[] = [
  {
    canonicalExtension: "jpg",
    extensions: ["jpg", "jpeg"],
    mimeTypes: ["image/jpeg"],
    kind: "image",
    resourceType: "image",
    detectedExtension: "jpg",
    detectedMimeType: "image/jpeg",
  },
  {
    canonicalExtension: "png",
    extensions: ["png"],
    mimeTypes: ["image/png"],
    kind: "image",
    resourceType: "image",
    detectedExtension: "png",
    detectedMimeType: "image/png",
  },
  {
    canonicalExtension: "gif",
    extensions: ["gif"],
    mimeTypes: ["image/gif"],
    kind: "image",
    resourceType: "image",
    detectedExtension: "gif",
    detectedMimeType: "image/gif",
  },
  {
    canonicalExtension: "webp",
    extensions: ["webp"],
    mimeTypes: ["image/webp"],
    kind: "image",
    resourceType: "image",
    detectedExtension: "webp",
    detectedMimeType: "image/webp",
  },
  {
    canonicalExtension: "pdf",
    extensions: ["pdf"],
    mimeTypes: ["application/pdf"],
    kind: "document",
    resourceType: "raw",
    detectedExtension: "pdf",
    detectedMimeType: "application/pdf",
  },
  {
    canonicalExtension: "docx",
    extensions: ["docx"],
    mimeTypes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    kind: "document",
    resourceType: "raw",
    detectedExtension: "docx",
    detectedMimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
];

const LEGACY_DOC_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

export interface UploadedFileInput {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface ValidatedUploadFile {
  originalName: string;
  baseName: string;
  extension: string;
  mimeType: string;
  kind: UploadedFileKind;
  resourceType: "image" | "raw";
  sizeBytes: number;
  buffer: Buffer;
}

function invalidFileType(message = "The uploaded file type is not allowed"): never {
  throw badRequest("INVALID_FILE_TYPE", message);
}

function sanitizeOriginalName(value: string): string {
  const normalized = value.replace(/\\/g, "/");
  const base = path.posix.basename(normalized).trim();
  const cleaned = Array.from(base)
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code >= 32 && code !== 127;
    })
    .join("")
    .slice(0, 255);
  return cleaned.length > 0 ? cleaned : "file";
}

function extractExtension(originalName: string): string | null {
  const dotIndex = originalName.lastIndexOf(".");
  if (dotIndex <= 0 || dotIndex === originalName.length - 1) return null;
  return originalName.slice(dotIndex + 1).toLowerCase();
}

function stripExtension(originalName: string): string {
  const dotIndex = originalName.lastIndexOf(".");
  if (dotIndex <= 0) return originalName;
  return originalName.slice(0, dotIndex);
}

function hasLegacyDocSignature(buffer: Buffer): boolean {
  return buffer.length >= LEGACY_DOC_SIGNATURE.length && buffer.subarray(0, LEGACY_DOC_SIGNATURE.length).equals(LEGACY_DOC_SIGNATURE);
}

export function nameFromOriginalName(originalName: string): string {
  const base = stripExtension(originalName).trim();
  return base.length > 0 ? base.slice(0, 200) : "Document";
}

export async function validateUploadedFile(file: UploadedFileInput | undefined): Promise<ValidatedUploadFile> {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw badRequest("FILE_REQUIRED", "A file upload is required");
  }

  const originalName = sanitizeOriginalName(file.originalname);
  const declaredMime = file.mimetype.trim().toLowerCase();
  const extension = extractExtension(originalName);
  if (!extension || !declaredMime) invalidFileType();

  const matchingRule = FILE_TYPE_RULES.find(
    (rule) => rule.extensions.includes(extension) && rule.mimeTypes.includes(declaredMime),
  );

  if (matchingRule) {
    const detected = await fileTypeFromBuffer(file.buffer);
    if (
      !detected ||
      detected.ext.toLowerCase() !== matchingRule.detectedExtension ||
      detected.mime.toLowerCase() !== matchingRule.detectedMimeType
    ) {
      invalidFileType();
    }
    return {
      originalName,
      baseName: nameFromOriginalName(originalName),
      extension: matchingRule.canonicalExtension,
      mimeType: matchingRule.mimeTypes[0],
      kind: matchingRule.kind,
      resourceType: matchingRule.resourceType,
      sizeBytes: file.buffer.length,
      buffer: file.buffer,
    };
  }

  if (extension === "doc" && declaredMime === "application/msword") {
    if (!hasLegacyDocSignature(file.buffer)) invalidFileType();
    return {
      originalName,
      baseName: nameFromOriginalName(originalName),
      extension: "doc",
      mimeType: "application/msword",
      kind: "document",
      resourceType: "raw",
      sizeBytes: file.buffer.length,
      buffer: file.buffer,
    };
  }

  invalidFileType();
}

export async function validateAvatarFile(file: UploadedFileInput | undefined): Promise<ValidatedUploadFile> {
  const validated = await validateUploadedFile(file);
  if (validated.kind !== "image") {
    invalidFileType("Profile images must be JPEG, PNG, GIF or WebP");
  }
  return validated;
}
