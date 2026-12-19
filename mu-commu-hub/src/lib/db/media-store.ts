import { getV7Db, isIndexedDbAvailable } from "./v7-db";

export const BLOB_DB_URI_PREFIX = "blob-db://";
export const MAX_MEDIA_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_MEDIA_DIMENSION = 1440;
export const ALLOWED_MEDIA_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

type AllowedMimeType = (typeof ALLOWED_MEDIA_MIME_TYPES)[number];

function isAllowedMimeType(mime: string): mime is AllowedMimeType {
  return (ALLOWED_MEDIA_MIME_TYPES as readonly string[]).includes(mime);
}

export function isBlobDbUri(src?: string | null): src is `blob-db://${string}` {
  return typeof src === "string" && src.startsWith(BLOB_DB_URI_PREFIX);
}

export function extractBlobDbId(ref: string): string | null {
  if (!isBlobDbUri(ref)) return null;
  const id = ref.slice(BLOB_DB_URI_PREFIX.length).trim();
  return /^[a-zA-Z0-9_-]+$/.test(id) ? id : null;
}

function createMediaId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `img_${crypto.randomUUID().replace(/-/g, "")}`;
  }
  return `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
  /** Optional target maximum byte size (triggers adaptive WebP quality step-down). */
  targetMaxBytes?: number;
  /** Optional threshold above which adaptive quality step-down activates (defaults to `targetMaxBytes`). */
  stepDownTriggerBytes?: number;
  minQuality?: number;
  forceReencode?: boolean;
}

export async function compressImageInBrowser(
  file: File,
  options?: CompressImageOptions,
): Promise<{
  blob: Blob;
  mimeType: string;
  width?: number;
  height?: number;
}> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    return { blob: file, mimeType: file.type };
  }

  const maxDimension = options?.maxDimension ?? MAX_MEDIA_DIMENSION;
  const initialQuality = options?.quality ?? 0.78;
  const targetMaxBytes = options?.targetMaxBytes;
  const triggerBytes = options?.stepDownTriggerBytes ?? targetMaxBytes;
  const minQuality = options?.minQuality ?? 0.48;
  const forceReencode = options?.forceReencode ?? false;

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const { width: origW, height: origH } = bitmap;

    const scale = Math.min(1, maxDimension / Math.max(origW, origH, 1));
    let targetW = Math.max(1, Math.round(origW * scale));
    let targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement("canvas");
    const renderAtSize = (w: number, h: number): CanvasRenderingContext2D | null => {
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext("2d");
      if (!context || !bitmap) return null;
      context.clearRect(0, 0, w, h);
      context.drawImage(bitmap, 0, 0, w, h);
      return context;
    };

    const ctx = renderAtSize(targetW, targetH);
    if (!ctx) {
      return { blob: file, mimeType: file.type, width: origW, height: origH };
    }

    const encode = (mime: string, q: number) =>
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob((result) => resolve(result), mime, q);
      });

    let preferredMime = "image/webp";
    let encoded = await encode(preferredMime, initialQuality);
    if (!encoded || encoded.type !== "image/webp") {
      preferredMime = "image/jpeg";
      encoded = await encode(preferredMime, initialQuality);
    }

    if (!encoded) {
      return { blob: file, mimeType: file.type, width: origW, height: origH };
    }

    // Adaptive quality step-down to protect Supabase 1 GB Storage & 5 GB Egress quotas
    if (
      targetMaxBytes &&
      triggerBytes &&
      encoded.size > triggerBytes
    ) {
      let q = initialQuality - 0.08;
      while (encoded.size > targetMaxBytes && q >= minQuality) {
        const candidate = await encode(preferredMime, Number(q.toFixed(2)));
        if (!candidate) break;
        encoded = candidate;
        q -= 0.08;
      }

      // Final gentle resize pass if a very dense photo still exceeds target budget
      if (encoded.size > triggerBytes && Math.max(targetW, targetH) > 768) {
        targetW = Math.max(1, Math.round(targetW * 0.8));
        targetH = Math.max(1, Math.round(targetH * 0.8));
        if (renderAtSize(targetW, targetH)) {
          const resized = await encode(preferredMime, Math.max(minQuality, 0.62));
          if (resized && resized.size < encoded.size) {
            encoded = resized;
          }
        }
      }
    }

    // Keep original if compression made a small file larger and dimensions didn't shrink
    // (unless caller explicitly requested WebP re-encoding for cloud storage).
    if (!forceReencode && scale === 1 && encoded.size >= file.size) {
      return { blob: file, mimeType: file.type, width: origW, height: origH };
    }

    return {
      blob: encoded,
      mimeType: encoded.type || "image/webp",
      width: targetW,
      height: targetH,
    };
  } catch {
    return { blob: file, mimeType: file.type };
  } finally {
    bitmap?.close();
  }
}

/**
 * Validates, resizes/compresses (max 1600px, quality 0.85), stores an image `Blob`
 * in `mu-connect-v7.mediaBlobs`, and returns a stable reference URI `blob-db://<id>`.
 */
export async function saveImageBlob(file: File): Promise<string> {
  if (!isIndexedDbAvailable()) {
    throw new Error("Local media storage is only available in the browser.");
  }

  if (!isAllowedMimeType(file.type)) {
    throw new Error(
      "Unsupported image format. Please choose a JPEG, PNG, or WebP file.",
    );
  }

  if (file.size <= 0) {
    throw new Error("The selected image file is empty.");
  }

  if (file.size > MAX_MEDIA_BYTES) {
    throw new Error("Image exceeds the 8 MB size limit.");
  }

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
