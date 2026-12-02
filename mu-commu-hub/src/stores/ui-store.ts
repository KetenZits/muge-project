"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  DEFAULT_LOCALE,
  getClientLocaleCookie,
  setClientLocaleCookie,
} from "@/lib/locale-cookie";
import type { ActivityMode, Locale } from "@/types";

export { DEFAULT_LOCALE };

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

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      locale: getClientLocaleCookie() ?? DEFAULT_LOCALE,
      sidebarCollapsed: false,
      activeCreateModal: null,
      createEventDefaultDate: null,
      createEventDefaultCommunityId: null,
      createPostDefaultCommunityId: null,
      createListingDefaultMode: null,
      searchPaletteOpen: false,
      dataRevision: 0,

      setLocale: (locale) => {
        setClientLocaleCookie(locale);
        set({ locale });
      },
      toggleLocale: () =>
        set((state) => {
          const next: Locale = state.locale === "th" ? "en" : "th";
          setClientLocaleCookie(next);
          return { locale: next };
        }),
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
      merge: (persistedState, currentState) => {
        const persisted =
          persistedState && typeof persistedState === "object"
            ? (persistedState as Partial<
                Pick<UiState, "locale" | "sidebarCollapsed">
              >)
            : undefined;
        const cookieLocale = getClientLocaleCookie();
        const resolvedLocale: Locale =
          cookieLocale ??
          (persisted?.locale === "en" || persisted?.locale === "th"
            ? persisted.locale
            : currentState.locale);

        return {
          ...currentState,
          ...(persisted ?? {}),
          locale: resolvedLocale,
        };
      },
    },
  ),
);
