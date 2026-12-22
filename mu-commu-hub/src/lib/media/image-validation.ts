export const BLOB_DB_URI_PREFIX = "blob-db://";
export const MAX_MEDIA_BYTES = 8 * 1024 * 1024; // 8 MB (< 10 MB cap)
export const MAX_MEDIA_DIMENSION = 1440;
export const ALLOWED_MEDIA_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const ALLOWED_IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
]);

const BLOCKED_ACTIVE_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/svg+xml",
  "text/html",
  "application/xhtml+xml",
  "text/xml",
  "application/xml",
]);

type AllowedMimeType = (typeof ALLOWED_MEDIA_MIME_TYPES)[number];

function isAllowedMimeType(mime: string): mime is AllowedMimeType {
  return (ALLOWED_MEDIA_MIME_TYPES as readonly string[]).includes(mime);
}

/**
 * Sniffs binary magic bytes of the first 12 bytes to confirm a genuine JPEG,
 * PNG, or WebP payload (blocks renamed `.svg` / HTML / script polyglots).
 */
function hasValidImageMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return true;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return true;
  }

  // WebP: "RIFF" (52 49 46 46) .... "WEBP" (57 45 42 50)
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }

  return false;
}

/**
 * Strict upload validation shared across both `local` and `supabase` modes:
 * - Explicitly blocks SVG/HTML/XML active content (`image/svg+xml`, `.svg`, etc.)
 * - Enforces MIME (`image/jpeg`, `image/png`, `image/webp`) and extension allowlists
 * - Enforces raw byte cap (`<= maxBytes`, max 8 MB)
 * - Verifies JPEG/PNG/WebP magic-byte binary header
 */
export async function validateImageFile(
  file: File,
  maxBytes: number = MAX_MEDIA_BYTES,
): Promise<void> {
  const normalizedMime = file.type.trim().toLowerCase();
  if (
    BLOCKED_ACTIVE_MIME_TYPES.has(normalizedMime) ||
    !isAllowedMimeType(normalizedMime)
  ) {
    throw new Error(
      "Unsupported image format. Please choose a JPEG, PNG, or WebP file.",
    );
  }

  const fileName = file.name.trim();
  const dotIdx = fileName.lastIndexOf(".");
  if (dotIdx > 0 && dotIdx < fileName.length - 1) {
    const ext = fileName.slice(dotIdx + 1).toLowerCase();
    if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
      throw new Error(
        "Unsupported file extension. Only .jpg, .jpeg, .png, and .webp images are allowed.",
      );
    }
  }

  if (file.size <= 0) {
    throw new Error("The selected image file is empty.");
  }

  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`Image exceeds the ${limitMb} MB size limit.`);
  }

  const headerBuf = await file.slice(0, 12).arrayBuffer();
  if (!hasValidImageMagicBytes(new Uint8Array(headerBuf))) {
    throw new Error(
      "Invalid image file content. Please choose a valid JPEG, PNG, or WebP image.",
    );
  }
}

export function isBlobDbUri(src?: string | null): src is `blob-db://${string}` {
  return typeof src === "string" && src.startsWith(BLOB_DB_URI_PREFIX);
}

export function extractBlobDbId(ref: string): string | null {
  if (!isBlobDbUri(ref)) return null;
  const id = ref.slice(BLOB_DB_URI_PREFIX.length).trim();
  return /^[a-zA-Z0-9_-]+$/.test(id) ? id : null;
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
