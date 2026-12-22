"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useTranslation } from "@/hooks/use-translation";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import { AppSidebar } from "./app-sidebar";
import { AppTopbar } from "./app-topbar";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { getActiveSection } from "./nav-config";

const GlobalSearchPalette = dynamic(
  () =>
    import("./global-search-palette").then((m) => m.GlobalSearchPalette),
  { ssr: false },
);

const CreateEventModal = dynamic(
  () =>
    import("@/features/home/components/create-event-modal").then(
      (m) => m.CreateEventModal,
    ),
  { ssr: false },
);

const CreateCommunityModal = dynamic(
  () =>
    import("@/features/communities/components/create-community-modal").then(
      (m) => m.CreateCommunityModal,
    ),
  { ssr: false },
);

const CreateCommunityPostModal = dynamic(
  () =>
    import(
      "@/features/communities/components/create-community-post-modal"
    ).then((m) => m.CreateCommunityPostModal),
  { ssr: false },
);

const CreateConnectListingModal = dynamic(
  () =>
    import("@/features/connect/components/create-connect-listing-modal").then(
      (m) => m.CreateConnectListingModal,
    ),
  { ssr: false },
);

const ReportContentModal = dynamic(
  () =>
    import("@/components/shared/report-content-modal").then(
      (m) => m.ReportContentModal,
    ),
  { ssr: false },
);

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useTranslation();
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const currentUser = useAuthStore((s) => s.currentUser);
  const suspendedNotice = useAuthStore((s) => s.suspendedNotice);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const setSearchPaletteOpen = useUiStore((s) => s.setSearchPaletteOpen);
  const searchPaletteOpen = useUiStore((s) => s.searchPaletteOpen);
  const activeCreateModal = useUiStore((s) => s.activeCreateModal);
  const reportTarget = useUiStore((s) => s.reportTarget);

  const activeSection = getActiveSection(pathname);
  const isMessagesRoute = pathname === "/messages";

  // Prevent signed-out or mid-session suspended users from staying stranded in `(app)` views
  useEffect(() => {
    if (!isSupabaseMode() || !authInitialized || currentUser) return;
    router.replace(
      suspendedNotice ? "/login?error=account_suspended" : "/login",
    );
  }, [authInitialized, currentUser, suspendedNotice, router]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === "b") {
        event.preventDefault();
        toggleSidebar();
      } else if (key === "k") {
        event.preventDefault();
        setSearchPaletteOpen(!useUiStore.getState().searchPaletteOpen);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [toggleSidebar, setSearchPaletteOpen]);

  return (
    <TooltipProvider delayDuration={150}>
      <div
        data-section={activeSection}
        className={cn(
          "flex w-full bg-canvas text-ink",
          isMessagesRoute ? "h-dvh overflow-hidden" : "min-h-dvh",
        )}
      >
        <a href="#main-content" className="skip-link">
          {t.actions.skipToContent}
        </a>

        <AppSidebar />

        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col overflow-x-clip",
            isMessagesRoute ? "h-dvh overflow-hidden" : "min-h-dvh",
          )}
        >
          <AppTopbar />

          <main
            id="main-content"
            tabIndex={-1}
            className={
              isMessagesRoute
                ? "flex h-[calc(100dvh-64px)] min-h-0 w-full flex-1 flex-col overflow-hidden bg-white pb-[calc(64px+env(safe-area-inset-bottom))] outline-none dark:bg-[#09090B] lg:pb-0"
                : "mx-auto w-full max-w-[1200px] flex-1 px-4 pt-6 pb-24 outline-none sm:px-6 lg:px-8 lg:pt-8 lg:pb-10"
            }
          >
            {children}
          </main>
        </div>

        <MobileBottomNav />

        {/* Global Command Search Palette (⌘K / Ctrl+K) — lazy-loaded on demand */}
        {searchPaletteOpen && <GlobalSearchPalette />}

        {/* Global V7 Creation & Edit Modals — lazy-loaded when opened */}
        {activeCreateModal === "event" && <CreateEventModal />}
        {activeCreateModal === "community" && <CreateCommunityModal />}
        {activeCreateModal === "post" && <CreateCommunityPostModal />}
        {activeCreateModal === "listing" && <CreateConnectListingModal />}

        {/* Global Campus Safety & Content Reporting Modal — lazy-loaded when opened */}
        {reportTarget && <ReportContentModal />}
      </div>
    </TooltipProvider>
  );
}
