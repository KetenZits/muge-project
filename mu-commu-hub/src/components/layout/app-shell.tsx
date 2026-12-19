"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ReportContentModal } from "@/components/shared/report-content-modal";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CreateCommunityModal } from "@/features/communities/components/create-community-modal";
import { CreateCommunityPostModal } from "@/features/communities/components/create-community-post-modal";
import { CreateConnectListingModal } from "@/features/connect/components/create-connect-listing-modal";
import { CreateEventModal } from "@/features/home/components/create-event-modal";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import { AppSidebar } from "./app-sidebar";
import { AppTopbar } from "./app-topbar";
import { GlobalSearchPalette } from "./global-search-palette";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { getActiveSection } from "./nav-config";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useTranslation();
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const setSearchPaletteOpen = useUiStore((s) => s.setSearchPaletteOpen);

  const activeSection = getActiveSection(pathname);
  const isMessagesRoute = pathname === "/messages";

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

        {/* Global Command Search Palette (⌘K / Ctrl+K) */}
        <GlobalSearchPalette />

        {/* Global V7 Creation & Edit Modals */}
        <CreateEventModal />
        <CreateCommunityModal />
        <CreateCommunityPostModal />
        <CreateConnectListingModal />

        {/* Global Campus Safety & Content Reporting Modal */}
        <ReportContentModal />
      </div>
    </TooltipProvider>
  );
}
