import type { Locale } from "@/types";
import { en } from "./en";
import { th } from "./th";
import type { TranslationDictionary } from "./types";

export const dictionaries: Record<Locale, TranslationDictionary> = {
  th,
  en,
};

export { en, th };
export type { TranslationDictionary };
