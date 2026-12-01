"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ActivityMode, Locale } from "@/types";

export type CreateModalKind = "event" | "listing" | "post" | null;

export interface OpenCreateModalOptions {
  defaultDate?: string | null;
  defaultCommunityId?: string | null;
  defaultListingMode?: ActivityMode | null;
}

export interface UiState {
  locale: Locale;
  sidebarCollapsed: boolean;
  activeCreateModal: CreateModalKind;
  createEventDefaultDate: string | null;
  createEventDefaultCommunityId: string | null;
  createPostDefaultCommunityId: string | null;
  createListingDefaultMode: ActivityMode | null;
  searchPaletteOpen: boolean;
  dataRevision: number;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  openCreateModal: (
    kind: Exclude<CreateModalKind, null>,
    options?: OpenCreateModalOptions,
  ) => void;
  closeCreateModal: () => void;
  setSearchPaletteOpen: (open: boolean) => void;
  bumpDataRevision: () => void;
}

export const DEFAULT_LOCALE: Locale = "th";

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      locale: DEFAULT_LOCALE,
      sidebarCollapsed: false,
      activeCreateModal: null,
      createEventDefaultDate: null,
      createEventDefaultCommunityId: null,
      createPostDefaultCommunityId: null,
      createListingDefaultMode: null,
      searchPaletteOpen: false,
      dataRevision: 0,

      setLocale: (locale) => set({ locale }),
      toggleLocale: () =>
        set((state) => ({ locale: state.locale === "th" ? "en" : "th" })),
      toggleSidebar: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      openCreateModal: (kind, options) =>
        set({
          activeCreateModal: kind,
          createEventDefaultDate:
            kind === "event" ? (options?.defaultDate ?? null) : null,
          createEventDefaultCommunityId:
            kind === "event" ? (options?.defaultCommunityId ?? null) : null,
          createPostDefaultCommunityId:
            kind === "post" ? (options?.defaultCommunityId ?? null) : null,
          createListingDefaultMode:
            kind === "listing" ? (options?.defaultListingMode ?? null) : null,
        }),
      closeCreateModal: () =>
        set({
          activeCreateModal: null,
          createEventDefaultDate: null,
          createEventDefaultCommunityId: null,
          createPostDefaultCommunityId: null,
          createListingDefaultMode: null,
        }),
      setSearchPaletteOpen: (open) => set({ searchPaletteOpen: open }),
      bumpDataRevision: () =>
        set((state) => ({ dataRevision: state.dataRevision + 1 })),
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
