"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  DEFAULT_LOCALE,
  getClientLocaleCookie,
  setClientLocaleCookie,
} from "@/lib/locale-cookie";
import {
  DEFAULT_THEME,
  applyThemeToDocument,
  getClientThemeCookie,
  getSystemPrefersDark,
  resolveThemePreference,
  setClientThemeCookie,
  type ThemePreference,
} from "@/lib/theme-cookie";
import { adminService } from "@/services";
import type {
  ActivityMode,
  CampusEvent,
  Community,
  CommunityPost,
  ConnectListing,
  EntityId,
  Locale,
  ReportTargetType,
} from "@/types";

export { DEFAULT_LOCALE, DEFAULT_THEME };

export type CreateModalKind = "event" | "listing" | "post" | "community" | null;

export interface OpenCreateModalOptions {
  defaultDate?: string | null;
  defaultCommunityId?: string | null;
  defaultListingMode?: ActivityMode | null;
}

export interface ReportModalTarget {
  targetType: ReportTargetType;
  targetId: EntityId;
  targetLabel: string;
  targetOwnerId?: EntityId;
}

export interface UiState {
  locale: Locale;
  theme: ThemePreference;
  sidebarCollapsed: boolean;
  activeCreateModal: CreateModalKind;
  createEventDefaultDate: string | null;
  createEventDefaultCommunityId: string | null;
  createPostDefaultCommunityId: string | null;
  createListingDefaultMode: ActivityMode | null;
  editingEvent: CampusEvent | null;
  editingListing: ConnectListing | null;
  editingPost: CommunityPost | null;
  editingCommunity: Community | null;
  searchPaletteOpen: boolean;
  reportTarget: ReportModalTarget | null;
  dataRevision: number;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  openCreateModal: (
    kind: Exclude<CreateModalKind, null>,
    options?: OpenCreateModalOptions,
  ) => void;
  openEditEventModal: (event: CampusEvent) => void;
  openEditListingModal: (listing: ConnectListing) => void;
  openEditPostModal: (post: CommunityPost) => void;
  openEditCommunityModal: (community: Community) => void;
  closeCreateModal: () => void;
  setSearchPaletteOpen: (open: boolean) => void;
  openReportModal: (target: ReportModalTarget) => void;
  closeReportModal: () => void;
  bumpDataRevision: () => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set, get) => ({
      locale: getClientLocaleCookie() ?? DEFAULT_LOCALE,
      theme: getClientThemeCookie() ?? DEFAULT_THEME,
      sidebarCollapsed: false,
      activeCreateModal: null,
      createEventDefaultDate: null,
      createEventDefaultCommunityId: null,
      createPostDefaultCommunityId: null,
      createListingDefaultMode: null,
      editingEvent: null,
      editingListing: null,
      editingPost: null,
      editingCommunity: null,
      searchPaletteOpen: false,
      reportTarget: null,
      dataRevision: 0,

      setLocale: (locale) => {
        const previous = get().locale;
        setClientLocaleCookie(locale);
        if (typeof document !== "undefined") {
          document.documentElement.lang = locale;
        }
        set({ locale });
        if (previous !== locale && typeof window !== "undefined") {
          void adminService
            .recordLog({
              category: "system",
              action: "ui.locale.switch",
              severity: "info",
              targetType: "system",
              targetId: "locale",
              targetLabel: `${previous} -> ${locale}`,
              locale,
              metadata: { from: previous, to: locale },
            })
            .catch(() => {});
        }
      },
      toggleLocale: () => {
        const previous = get().locale;
        const next: Locale = previous === "th" ? "en" : "th";
        setClientLocaleCookie(next);
        if (typeof document !== "undefined") {
          document.documentElement.lang = next;
        }
        set({ locale: next });
        if (typeof window !== "undefined") {
          void adminService
            .recordLog({
              category: "system",
              action: "ui.locale.switch",
              severity: "info",
              targetType: "system",
              targetId: "locale",
              targetLabel: `${previous} -> ${next}`,
              locale: next,
              metadata: { from: previous, to: next },
            })
            .catch(() => {});
        }
      },
      setTheme: (theme) => {
        const previous = get().theme;
        setClientThemeCookie(theme);
        const resolved = applyThemeToDocument(theme);
        set({ theme });
        if (previous !== theme && typeof window !== "undefined") {
          void adminService
            .recordLog({
              category: "system",
              action: "ui.theme.switch",
              severity: "info",
              targetType: "system",
              targetId: "theme",
              targetLabel: `${previous} -> ${theme} (${resolved})`,
              metadata: { from: previous, to: theme, resolved },
            })
            .catch(() => {});
        }
      },
      toggleTheme: () => {
        const previous = get().theme;
        const currentResolved = resolveThemePreference(
          previous,
          getSystemPrefersDark(),
        );
        const next: ThemePreference =
          currentResolved === "dark" ? "light" : "dark";
        setClientThemeCookie(next);
        const resolved = applyThemeToDocument(next);
        set({ theme: next });
        if (typeof window !== "undefined") {
          void adminService
            .recordLog({
              category: "system",
              action: "ui.theme.switch",
              severity: "info",
              targetType: "system",
              targetId: "theme",
              targetLabel: `${previous} -> ${next} (${resolved})`,
              metadata: { from: previous, to: next, resolved },
            })
            .catch(() => {});
        }
      },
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
          editingEvent: null,
          editingListing: null,
          editingPost: null,
          editingCommunity: null,
        }),
      openEditEventModal: (event) =>
        set({
          activeCreateModal: "event",
          createEventDefaultDate: null,
          createEventDefaultCommunityId: null,
          createPostDefaultCommunityId: null,
          createListingDefaultMode: null,
          editingEvent: event,
          editingListing: null,
          editingPost: null,
          editingCommunity: null,
        }),
      openEditListingModal: (listing) =>
        set({
          activeCreateModal: "listing",
          createEventDefaultDate: null,
          createEventDefaultCommunityId: null,
          createPostDefaultCommunityId: null,
          createListingDefaultMode: listing.mode,
          editingEvent: null,
          editingListing: listing,
          editingPost: null,
          editingCommunity: null,
        }),
      openEditPostModal: (post) =>
        set({
          activeCreateModal: "post",
          createEventDefaultDate: null,
          createEventDefaultCommunityId: null,
          createPostDefaultCommunityId: post.communityId,
          createListingDefaultMode: null,
          editingEvent: null,
          editingListing: null,
          editingPost: post,
          editingCommunity: null,
        }),
      openEditCommunityModal: (community) =>
        set({
          activeCreateModal: "community",
          createEventDefaultDate: null,
          createEventDefaultCommunityId: null,
          createPostDefaultCommunityId: null,
          createListingDefaultMode: null,
          editingEvent: null,
          editingListing: null,
          editingPost: null,
          editingCommunity: community,
        }),
      closeCreateModal: () =>
        set({
          activeCreateModal: null,
          createEventDefaultDate: null,
          createEventDefaultCommunityId: null,
          createPostDefaultCommunityId: null,
          createListingDefaultMode: null,
          editingEvent: null,
          editingListing: null,
          editingPost: null,
          editingCommunity: null,
        }),
      setSearchPaletteOpen: (open) => set({ searchPaletteOpen: open }),
      openReportModal: (target) => set({ reportTarget: target }),
      closeReportModal: () => set({ reportTarget: null }),
      bumpDataRevision: () =>
        set((state) => ({ dataRevision: state.dataRevision + 1 })),
    }),
    {
      name: "mu-connect-v7-ui",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        locale: state.locale,
        theme: state.theme,
        sidebarCollapsed: state.sidebarCollapsed,
      }),
      merge: (persistedState, currentState) => {
        const persisted =
          persistedState && typeof persistedState === "object"
            ? (persistedState as Partial<
                Pick<UiState, "locale" | "theme" | "sidebarCollapsed">
              >)
            : undefined;
        const cookieLocale = getClientLocaleCookie();
        const resolvedLocale: Locale =
          cookieLocale ??
          (persisted?.locale === "en" || persisted?.locale === "th"
            ? persisted.locale
            : currentState.locale);

        const cookieTheme = getClientThemeCookie();
        const resolvedTheme: ThemePreference =
          cookieTheme ??
          (persisted?.theme === "light" ||
          persisted?.theme === "dark" ||
          persisted?.theme === "system"
            ? persisted.theme
            : currentState.theme);

        return {
          ...currentState,
          ...(persisted ?? {}),
          locale: resolvedLocale,
          theme: resolvedTheme,
        };
      },
    },
  ),
);
