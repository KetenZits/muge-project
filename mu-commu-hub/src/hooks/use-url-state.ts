"use client";

import { useCallback, useMemo, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export interface SetUrlStateOptions {
  /** Use `router.push` instead of `router.replace` when creating a discrete history entry. */
  push?: boolean;
}

/**
 * Clean, strictly typed URL search-param state hook for Phase 3–5 & Admin filters,
 * tabs, search queries, and calendar dates.
 * - Omits keys matching their default value to keep URLs readable.
 * - Batches rapid back-to-back updates cleanly before Next.js finishes async transitions.
 * - Uses `{ scroll: false }` so filter tweaks never jump the viewport.
 */
export function useUrlState<T extends Record<string, string>>(defaults: T) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const pendingRef = useRef<{
    pathname: string;
    baseQuery: string;
    nextQuery: string;
  } | null>(null);

  const state = useMemo(() => {
    const resolved: Record<string, string> = {};
    for (const key of Object.keys(defaults)) {
      const paramValue = searchParams.get(key);
      resolved[key] = paramValue !== null ? paramValue : defaults[key];
    }
    return resolved as T;
  }, [defaults, searchParams]);

  const setState = useCallback(
    (patch: Partial<T>, options?: SetUrlStateOptions) => {
      const currentQuery = searchParams.toString();
      const baseSource =
        pendingRef.current &&
        pendingRef.current.pathname === pathname &&
        pendingRef.current.baseQuery === currentQuery
          ? pendingRef.current.nextQuery
          : currentQuery;
      const next = new URLSearchParams(baseSource);

      for (const [key, rawValue] of Object.entries(patch)) {
        const value = rawValue ?? "";
        const defaultValue = defaults[key] ?? "";
        if (!value || value === defaultValue) {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }

      const query = next.toString();
      pendingRef.current = {
        pathname,
        baseQuery: currentQuery,
        nextQuery: query,
      };
      const targetUrl = query ? `${pathname}?${query}` : pathname;
      if (options?.push) {
        router.push(targetUrl, { scroll: false });
      } else {
        router.replace(targetUrl, { scroll: false });
      }
    },
    [defaults, pathname, router, searchParams],
  );

  const resetState = useCallback(
    (options?: SetUrlStateOptions) => {
      const currentQuery = searchParams.toString();
      const next = new URLSearchParams(currentQuery);
      for (const key of Object.keys(defaults)) {
        next.delete(key);
      }
      const query = next.toString();
      pendingRef.current = {
        pathname,
        baseQuery: currentQuery,
        nextQuery: query,
      };
      const targetUrl = query ? `${pathname}?${query}` : pathname;
      if (options?.push) {
        router.push(targetUrl, { scroll: false });
      } else {
        router.replace(targetUrl, { scroll: false });
      }
    },
    [defaults, pathname, router, searchParams],
  );

  return [state, setState, resetState] as const;
}
