"use client";

import { useEffect, useState } from "react";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { isBlobDbUri } from "@/lib/media/image-validation";
import { isStorageUri, parseStorageUri } from "@/lib/media/media-adapter";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

const SIGNED_URL_EXPIRY_SECONDS = 3600; // 60 min server expiry
const SIGNED_URL_CACHE_TTL_MS = 45 * 60 * 1000; // 45 min client cache TTL
const MAX_SIGNED_URL_CACHE_ENTRIES = 250;

interface CachedSignedUrl {
  url: string;
  expiresAt: number;
}

const signedUrlCache = new Map<string, CachedSignedUrl>();
const signedUrlInFlight = new Map<string, Promise<string | null>>();

/**
 * Clears all cached private `chat-media` signed URLs from memory.
 * Called on sign-out, account suspension, and account switch to prevent
 * cross-session media leaks on shared devices.
 */
export function clearSignedUrlCache(): void {
  signedUrlCache.clear();
  signedUrlInFlight.clear();
}

function readCachedSignedUrl(uri: string): string | null {
  const cached = signedUrlCache.get(uri);
  if (!cached) return null;
  if (Date.now() < cached.expiresAt) {
    return cached.url;
  }
  signedUrlCache.delete(uri);
  return null;
}

async function resolveStorageSignedUrl(uri: string): Promise<string | null> {
  const cached = readCachedSignedUrl(uri);
  if (cached) return cached;

  const existingPromise = signedUrlInFlight.get(uri);
  if (existingPromise) return existingPromise;

  const parsed = parseStorageUri(uri);
  if (!parsed || !isSupabaseMode()) return null;

  const promise = (async () => {
    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase.storage
        .from(parsed.bucket)
        .createSignedUrl(parsed.path, SIGNED_URL_EXPIRY_SECONDS);

      if (error || !data?.signedUrl) {
        return null;
      }

      if (signedUrlCache.size >= MAX_SIGNED_URL_CACHE_ENTRIES) {
        const oldestKey = signedUrlCache.keys().next().value;
        if (oldestKey) signedUrlCache.delete(oldestKey);
      }
      signedUrlCache.set(uri, {
        url: data.signedUrl,
        expiresAt: Date.now() + SIGNED_URL_CACHE_TTL_MS,
      });
      return data.signedUrl;
    } catch {
      return null;
    } finally {
      signedUrlInFlight.delete(uri);
    }
  })();

  signedUrlInFlight.set(uri, promise);
  return promise;
}

/**
 * Resolves a media source into a browser-renderable URL:
 * - `blob-db://<id>`: loads local Dexie binary `Blob`, creates an Object URL, and revokes on unmount.
 * - `storage://<bucket>/<path>` (private `chat-media`): resolves via cached Supabase Signed URL (~45m TTL).
 * - `https://`, `http://`, `/images/...`: passed through directly without network overhead.
 */
export function useMediaUrl(src?: string | null): string | null {
  const isLocalBlob = isBlobDbUri(src);
  const isPrivateStorage = isStorageUri(src);
  const cachedSigned =
    isPrivateStorage && src ? readCachedSignedUrl(src) : null;

  const [resolved, setResolved] = useState<{
    key: string;
    url: string | null;
  } | null>(null);

  useEffect(() => {
    if (!src) return;

    if (isLocalBlob) {
      if (process.env.NEXT_PUBLIC_DATA_MODE !== "supabase") {
        let cancelled = false;
        let objectUrl: string | null = null;

        void import("@/lib/db/media-store")
          .then(({ getImageBlob }) => getImageBlob(src))
          .then((blob) => {
            if (cancelled) return;
            if (!blob) {
              setResolved({ key: src, url: null });
              return;
            }
            objectUrl = URL.createObjectURL(blob);
            setResolved({ key: src, url: objectUrl });
          })
          .catch(() => {
            if (!cancelled) {
              setResolved({ key: src, url: null });
            }
          });

        return () => {
          cancelled = true;
          if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
          }
        };
      }
      return;
    }

    if (isPrivateStorage) {
      if (readCachedSignedUrl(src)) return;
      let cancelled = false;

      void resolveStorageSignedUrl(src).then((signedUrl) => {
        if (!cancelled) {
          setResolved({ key: src, url: signedUrl });
        }
      });

      return () => {
        cancelled = true;
      };
    }
  }, [isLocalBlob, isPrivateStorage, src]);

  if (!src) return null;
  if (isPrivateStorage) {
    if (cachedSigned) return cachedSigned;
    return resolved?.key === src ? resolved.url : null;
  }
  if (!isLocalBlob) return src;
  return resolved?.key === src ? resolved.url : null;
}
