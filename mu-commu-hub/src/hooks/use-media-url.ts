"use client";

import { useEffect, useState } from "react";
import { getImageBlob, isBlobDbUri } from "@/lib/db/media-store";

/**
 * Resolves a media source into a browser-renderable URL:
 * - If `src` starts with `blob-db://`, loads the binary `Blob` from IndexedDB,
 *   creates an Object URL, and revokes it cleanly on change/unmount.
 * - Otherwise returns `src` directly (or `null` when absent).
 */
export function useMediaUrl(src?: string | null): string | null {
  const isLocalBlob = isBlobDbUri(src);
  const [resolved, setResolved] = useState<{
    key: string;
    url: string | null;
  } | null>(null);

  useEffect(() => {
    if (!isLocalBlob || !src) return;

    let cancelled = false;
    let objectUrl: string | null = null;

    void getImageBlob(src)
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
  }, [isLocalBlob, src]);

  if (!src) return null;
  if (!isLocalBlob) return src;
  return resolved?.key === src ? resolved.url : null;
}
