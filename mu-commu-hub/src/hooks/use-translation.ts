"use client";

import { useSyncExternalStore } from "react";
import { dictionaries, type TranslationDictionary } from "@/locales";
import { DEFAULT_LOCALE, useUiStore } from "@/stores/ui-store";
import type { Locale } from "@/types";

const emptySubscribe = () => () => {};

/**
 * Hydration-safe bilingual translation hook.
 * Returns the default locale ("th") during SSR and the initial client hydration
 * pass so React never raises hydration mismatches when reading persisted `localStorage`.
 */
export function useTranslation(): {
  t: TranslationDictionary;
  locale: Locale;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  isHydrated: boolean;
} {
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const storedLocale = useUiStore((s) => s.locale);
  const setLocale = useUiStore((s) => s.setLocale);
  const toggleLocale = useUiStore((s) => s.toggleLocale);

  const locale: Locale = isHydrated ? storedLocale : DEFAULT_LOCALE;
  const t = dictionaries[locale];

  return {
    t,
    locale,
    setLocale,
    toggleLocale,
    isHydrated,
  };
}
