import { v2 as cloudinary, type UploadApiOptions } from "cloudinary";
import { env } from "../config/env.js";
import { AppError } from "./errors.js";
import { logger } from "./logger.js";

export type CloudinaryResourceType = "image" | "raw";
export type CloudinaryDeliveryType = "upload" | "private";

export interface UploadAssetInput {
  buffer: Buffer;
  folder: string;
  publicId: string;
  resourceType: CloudinaryResourceType;
  deliveryType: CloudinaryDeliveryType;
}

export interface UploadedAsset {
  publicId: string;
  resourceType: CloudinaryResourceType;
  deliveryType: CloudinaryDeliveryType;
  format: string | null;
  width: number | null;
  height: number | null;
  bytes: number;
  secureUrl: string | null;
}

export interface DeleteAssetInput {
  publicId: string;
  resourceType: string;
  deliveryType: string;
}

export interface SignedDownloadInput {
  publicId: string;
  format: string;
  resourceType: string;
  deliveryType: string;
  expiresInSeconds?: number;
}

export interface SignedDownloadLink {
  url: string;
  expiresAt: string;
}

let configured = false;

export function isCloudinaryConfigured(): boolean {
  return Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
}

function ensureConfigured(): void {
  if (!isCloudinaryConfigured()) {
    throw new AppError(503, "CLOUDINARY_NOT_CONFIGURED", "File storage is not configured");
  }
  if (!configured) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    configured = true;
  }
}

function toResourceType(value: string): CloudinaryResourceType {
  return value === "image" ? "image" : "raw";
}

function toDeliveryType(value: string): CloudinaryDeliveryType {
  return value === "private" ? "private" : "upload";
}

function toErrorDetails(error: unknown): Record<string, unknown> {
  if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;
    const details: Record<string, unknown> = {};
    if (typeof record.http_code === "number") details.httpCode = record.http_code;
    if (typeof record.name === "string") details.name = record.name;
    return details;
  }
  return {};
}

export async function uploadAsset(input: UploadAssetInput): Promise<UploadedAsset> {
  ensureConfigured();
  const options: UploadApiOptions = {
    folder: input.folder,
    public_id: input.publicId,
    resource_type: input.resourceType,
    type: input.deliveryType,
    overwrite: false,
    unique_filename: false,
    use_filename: false,
  };

  const result = await new Promise<UploadedAsset>((resolve, reject) => {
    const callback = (error?: unknown, uploaded?: unknown): void => {
      if (error instanceof Error) {
        logger.warn({ err: error, ...toErrorDetails(error) }, "Cloudinary upload failed");
        reject(new AppError(502, "CLOUDINARY_ERROR", "File storage provider request failed", toErrorDetails(error)));
        return;
      }
      if (typeof error === "object" && error !== null && "error" in error) {
        const nested = (error as { error?: unknown }).error;
        if (nested !== undefined && nested !== null) {
          logger.warn({ details: toErrorDetails(nested) }, "Cloudinary upload failed");
          reject(new AppError(502, "CLOUDINARY_ERROR", "File storage provider request failed", toErrorDetails(nested)));
          return;
        }
      }
      const response = uploaded ?? error;
      if (typeof response !== "object" || response === null) {
        reject(new AppError(502, "CLOUDINARY_ERROR", "File storage provider request failed"));
        return;
      }
      const record = response as Record<string, unknown>;
      if (typeof record.public_id !== "string" || record.public_id.length === 0) {
        reject(new AppError(502, "CLOUDINARY_ERROR", "File storage provider request failed"));
        return;
      }
      const format = typeof record.format === "string" && record.format.length > 0 ? record.format : null;
      const width = typeof record.width === "number" ? record.width : null;
      const height = typeof record.height === "number" ? record.height : null;
      const bytes = typeof record.bytes === "number" ? record.bytes : input.buffer.length;
      const secureUrl =
        input.deliveryType === "upload" && typeof record.secure_url === "string" ? record.secure_url : null;
      resolve({
        publicId: record.public_id,
        resourceType: input.resourceType,
        deliveryType: input.deliveryType,
        format,
        width,
        height,
        bytes,
        secureUrl,
      });
    };

    try {
      const stream = cloudinary.uploader.upload_stream(options, callback);
      stream.on("error", (streamError: Error) => {
        logger.warn({ err: streamError }, "Cloudinary upload stream failed");
        reject(new AppError(502, "CLOUDINARY_ERROR", "File storage provider request failed"));
      });
      stream.end(input.buffer);
    } catch (error) {
      logger.warn({ err: error }, "Cloudinary upload request failed");
      reject(new AppError(502, "CLOUDINARY_ERROR", "File storage provider request failed"));
    }
  });

  return result;
}

export async function deleteAsset(input: DeleteAssetInput): Promise<void> {
  ensureConfigured();
  try {
    const result: unknown = await cloudinary.uploader.destroy(input.publicId, {
      resource_type: toResourceType(input.resourceType),
      type: toDeliveryType(input.deliveryType),
      invalidate: true,
    });
    const outcome =
      typeof result === "object" && result !== null && "result" in result
        ? (result as { result?: unknown }).result
        : undefined;
    if (outcome === "ok" || outcome === "not found") return;
    logger.warn({ outcome, publicId: input.publicId }, "Cloudinary asset deletion returned unexpected result");
    throw new AppError(502, "CLOUDINARY_ERROR", "File storage provider request failed");
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.warn({ err: error }, "Cloudinary asset deletion failed");
    throw new AppError(502, "CLOUDINARY_ERROR", "File storage provider request failed");
  }
}

export function createSignedAssetUrl(input: SignedDownloadInput): SignedDownloadLink {
  ensureConfigured();
  const expiresInSeconds = input.expiresInSeconds ?? 300;
  const expiresAtSeconds = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const url = cloudinary.utils.private_download_url(input.publicId, input.format, {
    resource_type: toResourceType(input.resourceType),
    type: toDeliveryType(input.deliveryType),
    expires_at: expiresAtSeconds,
  });
  return { url, expiresAt: new Date(expiresAtSeconds * 1000).toISOString() };
}
