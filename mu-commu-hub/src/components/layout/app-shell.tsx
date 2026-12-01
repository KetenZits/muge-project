"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CreateEventModal } from "@/features/home/components/create-event-modal";
import { useTranslation } from "@/hooks/use-translation";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import { AppSidebar } from "./app-sidebar";
import { AppTopbar } from "./app-topbar";
import { MobileBottomNav } from "./mobile-bottom-nav";
import {
  CORE_NAV_ITEMS,
  PLACEHOLDER_USER,
  getActiveSection,
} from "./nav-config";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t, isHydrated } = useTranslation();
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const activeCreateModal = useUiStore((s) => s.activeCreateModal);
  const closeCreateModal = useUiStore((s) => s.closeCreateModal);
  const searchPaletteOpen = useUiStore((s) => s.searchPaletteOpen);
  const setSearchPaletteOpen = useUiStore((s) => s.setSearchPaletteOpen);
  const currentUser = useAuthStore((s) => s.currentUser);

  const activeSection = getActiveSection(pathname);
  const profileUsername =
    (isHydrated ? currentUser?.username : null) ?? PLACEHOLDER_USER.username;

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

  const isPlaceholderCreateModal =
    activeCreateModal === "listing" || activeCreateModal === "post";

  const placeholderCreateTitle =
    activeCreateModal === "listing"
      ? t.common.createDialogTitleListing
      : t.common.createDialogTitlePost;

  return (
    <TooltipProvider delayDuration={150}>
      <div
        data-section={activeSection}
        className="flex min-h-dvh w-full bg-canvas text-ink"
      >
        <a href="#main-content" className="skip-link">
          {t.actions.skipToContent}
        </a>

        <AppSidebar />

        <div className="flex min-h-dvh min-w-0 flex-1 flex-col overflow-x-clip">
          <AppTopbar />

          <main
            id="main-content"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1200px] flex-1 px-4 pt-6 pb-24 outline-none sm:px-6 lg:px-8 lg:pt-8 lg:pb-10"
          >
            {children}
          </main>
        </div>

        <MobileBottomNav />

        {/* Phase 1 Search Dialog Placeholder */}
        <Dialog open={searchPaletteOpen} onOpenChange={setSearchPaletteOpen}>
          <DialogContent className="rounded-card border border-border-subtle bg-surface-card p-6 sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-ink">
                <Search className="size-4 text-brand-blue" aria-hidden="true" />
                {t.common.searchDialogTitle}
              </DialogTitle>
              <DialogDescription className="pt-1 text-sm leading-relaxed text-muted-ink">
                {t.common.searchDialogDescription}
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-1 gap-1.5 pt-1">
              {CORE_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const href =
                  item.key === "profile"
                    ? `/profile/${profileUsername}`
                    : item.href;
                return (
                  <Link
                    key={item.key}
                    href={href}
                    onClick={() => setSearchPaletteOpen(false)}
                    className="flex min-h-11 items-center gap-3 rounded-xl border border-border-subtle bg-canvas/70 px-3.5 text-sm font-medium text-ink transition-colors hover:border-brand-blue/35 hover:bg-brand-blue-tint hover:text-brand-blue"
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span>{t.nav[item.key]}</span>
                  </Link>
                );
              })}
            </div>

            <DialogFooter className="-mx-6 -mb-6 rounded-b-card border-t border-border-subtle bg-canvas/60 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setSearchPaletteOpen(false)}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border-subtle bg-surface-card px-4 text-sm font-semibold text-ink transition-colors hover:bg-canvas"
              >
                {t.actions.close}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Global Create Event Modal (Phase 3.1) */}
        <CreateEventModal />

        {/* Remaining Create Composer Placeholders (Phase 3.2 / 3.3) */}
        <Dialog
          open={isPlaceholderCreateModal}
          onOpenChange={(open) => {
            if (!open) closeCreateModal();
          }}
        >
          <DialogContent className="rounded-card border border-border-subtle bg-surface-card p-6 sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-lg font-semibold text-ink">
                {placeholderCreateTitle}
              </DialogTitle>
              <DialogDescription className="pt-1 text-sm leading-relaxed text-muted-ink">
                {t.common.createDialogDescription}
              </DialogDescription>
            </DialogHeader>

            <DialogFooter className="-mx-6 -mb-6 rounded-b-card border-t border-border-subtle bg-canvas/60 px-6 py-3.5">
              <button
                type="button"
                onClick={() => {
                  closeCreateModal();
                  toast.info(t.common.comingSoonInPhase3);
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover"
              >
                {t.actions.close}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}
