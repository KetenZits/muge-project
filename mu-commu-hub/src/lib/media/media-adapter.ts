import { isSupabaseMode } from "@/lib/config/data-mode";
import {
  ALLOWED_MEDIA_MIME_TYPES,
  compressImageInBrowser,
  deleteImageBlob,
  isBlobDbUri,
  saveImageBlob,
} from "@/lib/db/media-store";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

export type MediaBucket = "avatars" | "gallery" | "event-covers" | "chat-media";

export const STORAGE_URI_PREFIX = "storage://";

const VALID_BUCKETS: ReadonlySet<MediaBucket> = new Set<MediaBucket>([
  "avatars",
  "gallery",
  "event-covers",
  "chat-media",
]);

const BUCKET_MAX_BYTES: Record<MediaBucket, number> = {
  avatars: 4 * 1024 * 1024, // 4 MB (matches 002_rls_and_storage.sql)
  gallery: 8 * 1024 * 1024, // 8 MB
  "event-covers": 8 * 1024 * 1024, // 8 MB
  "chat-media": 8 * 1024 * 1024, // 8 MB
};

interface BucketCompressionProfile {
  maxDimension: number;
  quality: number;
  targetMaxBytes: number;
  stepDownTriggerBytes: number;
}

const BUCKET_COMPRESSION_PROFILES: Record<MediaBucket, BucketCompressionProfile> = {
  avatars: {
    maxDimension: 512,
    quality: 0.8,
    targetMaxBytes: 80 * 1024, // < 80 KB target
    stepDownTriggerBytes: 80 * 1024,
  },
  gallery: {
    maxDimension: 1440,
    quality: 0.78,
    targetMaxBytes: 150 * 1024, // < 150 KB target
    stepDownTriggerBytes: 180 * 1024, // step down when > 180 KB
  },
  "event-covers": {
    maxDimension: 1440,
    quality: 0.78,
    targetMaxBytes: 150 * 1024,
    stepDownTriggerBytes: 180 * 1024,
  },
  "chat-media": {
    maxDimension: 1440,
    quality: 0.78,
    targetMaxBytes: 150 * 1024,
    stepDownTriggerBytes: 180 * 1024,
  },
};

/** 1-year immutable CDN/browser Cache-Control for UUID-named uploaded objects. */
const IMMUTABLE_STORAGE_CACHE_CONTROL = "31536000";

function isAllowedMime(mime: string): boolean {
  return (ALLOWED_MEDIA_MIME_TYPES as readonly string[]).includes(mime);
}

function isMediaBucket(value: string): value is MediaBucket {
  return VALID_BUCKETS.has(value as MediaBucket);
}

function generateObjectUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function isStorageUri(src?: string | null): src is `storage://${string}` {
  return typeof src === "string" && src.startsWith(STORAGE_URI_PREFIX);
}

/**
 * Parse a private storage reference (`storage://<bucket>/<path>`) into its
 * bucket and path while rejecting directory traversal (`..`).
 */
export function parseStorageUri(
  uri: string,
): { bucket: MediaBucket; path: string } | null {
  if (!isStorageUri(uri)) return null;
  const rest = uri.slice(STORAGE_URI_PREFIX.length);
  const slashIdx = rest.indexOf("/");
  if (slashIdx <= 0) return null;

  const bucket = rest.slice(0, slashIdx);
  const objectPath = rest.slice(slashIdx + 1).trim();
  if (!isMediaBucket(bucket) || !objectPath || objectPath.includes("..")) {
    return null;
  }
  return { bucket, path: objectPath };
}

/**
 * Extract `(bucket, path)` from a Supabase Storage public URL matching
 * `/storage/v1/object/public/<bucket>/<path>`.
 */
export function parseSupabasePublicUrl(
  url: string,
): { bucket: MediaBucket; path: string } | null {
  try {
    const parsed = new URL(url);
    const marker = "/storage/v1/object/public/";
    const idx = parsed.pathname.indexOf(marker);
    if (idx < 0) return null;

    const rest = decodeURIComponent(parsed.pathname.slice(idx + marker.length));
    const slashIdx = rest.indexOf("/");
    if (slashIdx <= 0) return null;

    const bucket = rest.slice(0, slashIdx);
    const objectPath = rest.slice(slashIdx + 1).trim();
    if (!isMediaBucket(bucket) || !objectPath || objectPath.includes("..")) {
      return null;
    }
    return { bucket, path: objectPath };
  } catch {
    return null;
  }
}

/**
 * Returns `true` for uploaded media URIs owned by our local blob store or
 * Supabase Storage (never static `/images/...` demo assets).
 */
export function isManagedMediaUri(src?: string | null): boolean {
  if (!src) return false;
  if (isBlobDbUri(src)) return true;
  if (parseStorageUri(src) !== null) return true;
  if (parseSupabasePublicUrl(src) !== null) return true;
  return false;
}

/**
 * Dual-mode image uploader:
 * - Validates MIME (`image/jpeg`, `image/png`, `image/webp`) and bucket-specific size limit
 *   (`4 MB` for `avatars`, `8 MB` for `gallery`, `event-covers`, `chat-media`).
 * - In `local` mode: stores compressed blob in Dexie (`blob-db://<id>`).
 * - In `supabase` mode: compresses/converts to lightweight WebP on the client and uploads
 *   to `<bucket>/<auth.uid()>/<uuid>.webp`.
 *   - Public buckets (`avatars`, `gallery`, `event-covers`) return their public HTTPS URL.
 *   - Private bucket (`chat-media`) returns `storage://chat-media/<uid>/<uuid>.webp`
 *     which `useMediaUrl` resolves via short-lived signed URLs protected by Storage RLS.
 */
export async function uploadImage(
  file: File,
  bucket: MediaBucket,
): Promise<string> {
  if (!isAllowedMime(file.type)) {
    throw new Error(
      "Unsupported image format. Please choose a JPEG, PNG, or WebP file.",
    );
  }

  if (file.size <= 0) {
    throw new Error("The selected image file is empty.");
  }

  const maxBytes = BUCKET_MAX_BYTES[bucket];
  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`Image exceeds the ${limitMb} MB size limit.`);
  }

  if (!isSupabaseMode()) {
    return saveImageBlob(file);
  }

  const supabase = getSupabaseBrowserClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Please sign in to upload images.");
  }

  const profile = BUCKET_COMPRESSION_PROFILES[bucket];
  const compressed = await compressImageInBrowser(file, {
    maxDimension: profile.maxDimension,
    quality: profile.quality,
    targetMaxBytes: profile.targetMaxBytes,
    stepDownTriggerBytes: profile.stepDownTriggerBytes,
    forceReencode: true,
  });

  const mimeType =
    compressed.mimeType && isAllowedMime(compressed.mimeType)
      ? compressed.mimeType
      : "image/webp";
  const ext =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/jpeg"
        ? "jpg"
        : "webp";
  const objectPath = `${user.id}/${generateObjectUuid()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(objectPath, compressed.blob, {
      contentType: mimeType,
      cacheControl: IMMUTABLE_STORAGE_CACHE_CONTROL,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(uploadError.message || "Could not upload image.");
  }

  if (bucket === "chat-media") {
    return `${STORAGE_URI_PREFIX}${bucket}/${objectPath}`;
  }

  const { data: publicUrlData } = supabase.storage
    .from(bucket)
    .getPublicUrl(objectPath);
  return publicUrlData.publicUrl;
}

/**
 * Dual-mode image cleanup:
 * - Removes `blob-db://` entries from local Dexie `mediaBlobs`.
 * - Removes `storage://<bucket>/<path>` or Supabase Storage public URLs from cloud storage.
 * - Safe no-op on static `/images/...` demo assets or external URLs.
 */
export async function deleteImage(urlOrRef: string): Promise<void> {
  if (!urlOrRef) return;

  if (isBlobDbUri(urlOrRef)) {
    await deleteImageBlob(urlOrRef);
    return;
  }

  if (!isSupabaseMode()) return;

  const target =
    parseStorageUri(urlOrRef) ?? parseSupabasePublicUrl(urlOrRef);
  if (!target) return;

  try {
    const supabase = getSupabaseBrowserClient();
    await supabase.storage.from(target.bucket).remove([target.path]);
  } catch {
    // Best-effort cloud cleanup — never blocks user delete flows
  }
}
