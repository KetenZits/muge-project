"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Locale } from "@/types";

export type CreateModalKind = "event" | "listing" | "post" | null;

export interface UiState {
  locale: Locale;
  sidebarCollapsed: boolean;
  activeCreateModal: CreateModalKind;
  searchPaletteOpen: boolean;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  openCreateModal: (kind: Exclude<CreateModalKind, null>) => void;
  closeCreateModal: () => void;
  setSearchPaletteOpen: (open: boolean) => void;
}

export const DEFAULT_LOCALE: Locale = "th";

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      locale: DEFAULT_LOCALE,
      sidebarCollapsed: false,
      activeCreateModal: null,
      searchPaletteOpen: false,

      setLocale: (locale) => set({ locale }),
      toggleLocale: () =>
        set((state) => ({ locale: state.locale === "th" ? "en" : "th" })),
      toggleSidebar: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      openCreateModal: (kind) => set({ activeCreateModal: kind }),
      closeCreateModal: () => set({ activeCreateModal: null }),
      setSearchPaletteOpen: (open) => set({ searchPaletteOpen: open }),
    }),
    {
      name: "mu-connect-v7-ui",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        locale: state.locale,
        sidebarCollapsed: state.sidebarCollapsed,
      }),
    },
  ),
);
