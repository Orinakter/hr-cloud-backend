import { randomUUID } from "node:crypto";
import {
  createSignedAssetUrl,
  deleteAsset,
  isCloudinaryConfigured,
  uploadAsset,
} from "../src/lib/cloudinary.js";

const SAMPLE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lzB9WQAAAABJRU5ErkJggg==",
  "base64",
);

async function main(): Promise<void> {
  if (!isCloudinaryConfigured()) {
    throw new Error("Cloudinary is not configured");
  }
  const asset = await uploadAsset({
    buffer: SAMPLE_PNG,
    folder: "hr-cloud/_healthcheck",
    publicId: `check-${randomUUID()}`,
    resourceType: "image",
    deliveryType: "private",
  });
  try {
    const signed = createSignedAssetUrl({
      publicId: asset.publicId,
      format: asset.format ?? "png",
      resourceType: asset.resourceType,
      deliveryType: asset.deliveryType,
      expiresInSeconds: 120,
    });
    const response = await fetch(signed.url);
    if (response.status !== 200) {
      throw new Error(`Signed download check failed with status ${response.status}`);
    }
    console.log(
      JSON.stringify({
        ok: true,
        provider: "cloudinary",
        uploadResourceType: asset.resourceType,
        uploadDeliveryType: asset.deliveryType,
        signedDownloadStatus: response.status,
        bytes: asset.bytes,
      }),
    );
  } finally {
    await deleteAsset({
      publicId: asset.publicId,
      resourceType: asset.resourceType,
      deliveryType: asset.deliveryType,
    });
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Cloudinary check failed");
  process.exit(1);
});
