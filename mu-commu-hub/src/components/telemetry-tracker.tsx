"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { adminService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";

let lastLoggedRoute = "";
let lastLoggedAt = 0;

/**
 * Lightweight, non-blocking client route telemetry tracker mounted once in `ClientProviders`.
 * Records `navigation.page_view` whenever the active route changes while deduplicating
 * React 19 Strict Mode double-mounts cleanly.
 */
export function TelemetryTracker() {
  const pathname = usePathname();
  const isInitialized = useAuthStore((s) => s.isInitialized);

  useEffect(() => {
    if (!isInitialized || !pathname || typeof window === "undefined") return;

    const search = window.location.search;
    const fullRoute = search ? `${pathname}${search}` : pathname;
    const now = Date.now();

    if (lastLoggedRoute === fullRoute && now - lastLoggedAt < 1500) {
      return;
    }

    lastLoggedRoute = fullRoute;
    lastLoggedAt = now;

    const currentUser = useAuthStore.getState().currentUser;
    const locale = useUiStore.getState().locale;
    const isAdminConsole = pathname.startsWith("/wingardiumleviosa");

    void adminService
      .recordLog({
        category: isAdminConsole ? "admin" : "navigation",
        action: isAdminConsole ? "admin.console.view" : "navigation.page_view",
        severity: "info",
        actorId: currentUser?.id ?? "anonymous",
        ...(currentUser
          ? {
              actorName: currentUser.displayName,
              actorFaculty: currentUser.faculty,
            }
          : {}),
        targetType: "route",
        targetId: pathname,
        targetLabel: fullRoute,
        route: fullRoute,
        locale,
        clientContext: {
          viewport: `${window.innerWidth}x${window.innerHeight}`,
        },
      })
      .catch(() => {});
  }, [pathname, isInitialized]);

  return null;
}
