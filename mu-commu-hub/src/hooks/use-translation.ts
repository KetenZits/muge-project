"use client";

import { useContext, useSyncExternalStore } from "react";
import { InitialLocaleContext } from "@/components/providers";
import { dictionaries, type TranslationDictionary } from "@/locales";
import { useUiStore } from "@/stores/ui-store";
import type { Locale } from "@/types";

const emptySubscribe = () => () => {};

/**
 * Hydration-safe bilingual translation hook.
 * Returns the SSR-resolved `initialLocale` (from the `mu-connect-locale` cookie)
 * during SSR and the initial client hydration pass so Frame 0 renders in the
 * user's persisted language with 0ms flash and 0 React hydration mismatches.
 */
export function useTranslation(): {
  t: TranslationDictionary;
  locale: Locale;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  isHydrated: boolean;
} {
  const initialLocale = useContext(InitialLocaleContext);
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const storedLocale = useUiStore((s) => s.locale);
  const setLocale = useUiStore((s) => s.setLocale);
  const toggleLocale = useUiStore((s) => s.toggleLocale);

  const locale: Locale = isHydrated ? storedLocale : initialLocale;
  const t = dictionaries[locale];

  return {
    t,
    locale,
    setLocale,
    toggleLocale,
    isHydrated,
  };
}
