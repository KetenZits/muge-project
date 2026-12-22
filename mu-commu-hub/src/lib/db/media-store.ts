import {
  BLOB_DB_URI_PREFIX,
  MAX_MEDIA_BYTES,
  compressImageInBrowser,
  extractBlobDbId,
  isBlobDbUri,
  validateImageFile,
} from "@/lib/media/image-validation";
import { getV7Db, isIndexedDbAvailable } from "./v7-db";

export {
  ALLOWED_MEDIA_MIME_TYPES,
  BLOB_DB_URI_PREFIX,
  MAX_MEDIA_BYTES,
  MAX_MEDIA_DIMENSION,
  compressImageInBrowser,
  extractBlobDbId,
  isBlobDbUri,
  validateImageFile,
  type CompressImageOptions,
} from "@/lib/media/image-validation";

function createMediaId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `img_${crypto.randomUUID().replace(/-/g, "")}`;
  }
  return `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Validates, resizes/compresses, stores an image `Blob`
 * in `mu-connect-v7.mediaBlobs`, and returns a stable reference URI `blob-db://<id>`.
 */
export async function saveImageBlob(file: File): Promise<string> {
  if (!isIndexedDbAvailable()) {
    throw new Error("Local media storage is only available in the browser.");
  }

  await validateImageFile(file, MAX_MEDIA_BYTES);

  const processed = await compressImageInBrowser(file);
  const id = createMediaId();
  const db = getV7Db();

  await db.mediaBlobs.put({
    id,
    blob: processed.blob,
    mimeType: processed.mimeType,
    width: processed.width,
    height: processed.height,
    createdAt: new Date().toISOString(),
  });

  return `${BLOB_DB_URI_PREFIX}${id}`;
}

/** Retrieves a stored image `Blob` by `blob-db://<id>` reference (or raw ID). */
export async function getImageBlob(ref: string): Promise<Blob | null> {
  if (!isIndexedDbAvailable()) return null;
  const id = isBlobDbUri(ref) ? extractBlobDbId(ref) : ref.trim();
  if (!id) return null;

  const db = getV7Db();
  const record = await db.mediaBlobs.get(id);
  return record?.blob ?? null;
}

/** Deletes a stored image `Blob` by `blob-db://<id>` reference (or raw ID). */
export async function deleteImageBlob(ref: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const id = isBlobDbUri(ref) ? extractBlobDbId(ref) : ref.trim();
  if (!id) return;

  const db = getV7Db();
  await db.mediaBlobs.delete(id);
}
