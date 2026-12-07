import { z } from "zod";
import type {
  ActivityMode,
  CasualConnectCategory,
  CommunityCategory,
  ConnectCategory,
  EventCategory,
  EventParticipationStatus,
  Locale,
  OpenToOption,
  SeriousConnectCategory,
  WorkMode,
} from "@/types";

/** Runtime enum tuples statically verified against canonical V7 domain types. */
export const LOCALES = ["th", "en"] as const satisfies readonly Locale[];

export const ACTIVITY_MODES = [
  "casual",
  "serious",
] as const satisfies readonly ActivityMode[];

export const WORK_MODES = [
  "onsite",
  "online",
  "hybrid",
] as const satisfies readonly WorkMode[];

export const OPEN_TO_OPTIONS = [
  "hangouts",
  "sports",
  "hobbies",
  "study_groups",
  "projects",
  "competitions",
  "hackathons",
  "research",
] as const satisfies readonly OpenToOption[];

export const EVENT_CATEGORIES = [
  "sports",
  "social",
  "arts_music",
  "gaming",
  "club_activity",
  "workshop",
  "hackathon",
  "competition",
  "talk_seminar",
  "career",
  "study_session",
  "volunteer",
  "other",
] as const satisfies readonly EventCategory[];

export const EVENT_PARTICIPATION_STATUSES = [
  "going",
  "interested",
  "cancelled",
] as const satisfies readonly EventParticipationStatus[];

export const COMMUNITY_CATEGORIES = [
  "sports",
  "gaming",
  "art_design",
  "tech_coding",
  "music_film",
  "travel_food",
  "study_academic",
  "entrepreneurship",
  "lifestyle",
  "volunteer",
  "other",
] as const satisfies readonly CommunityCategory[];

export const CASUAL_CONNECT_CATEGORIES = [
  "sports_fitness",
  "board_games_gaming",
  "art_creative",
  "hangout_food",
  "study_buddy",
  "music_jam",
  "travel_explore",
] as const satisfies readonly CasualConnectCategory[];

export const SERIOUS_CONNECT_CATEGORIES = [
  "competition",
  "hackathon",
  "project",
  "research",
  "startup",
] as const satisfies readonly SeriousConnectCategory[];

export const CONNECT_CATEGORIES = [
  ...CASUAL_CONNECT_CATEGORIES,
  ...SERIOUS_CONNECT_CATEGORIES,
  "other",
] as const satisfies readonly ConnectCategory[];

/** Validates an http(s) URL while rejecting unsafe schemes like `javascript:`. */
export const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(2048, "URL is too long")
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  }, "Enter a valid http:// or https:// URL");

/**
 * Validates image URLs across Phase 2 (local `/images/...`, `blob:` object URLs,
 * and `blob-db://<id>` IndexedDB media references) and Phase 6 (CDN `https://` URLs),
 * rejecting unsafe schemes and protocol-relative URLs.
 */
export const safeImageUrlSchema = z
  .string()
  .trim()
  .min(1, "Image URL cannot be empty")
  .max(2048, "Image URL is too long")
  .refine((value) => {
    if (value.startsWith("/") && !value.startsWith("//")) {
      return true;
    }
    if (/^blob-db:\/\/[a-zA-Z0-9_-]+$/.test(value)) {
      return true;
    }
    if (
      /^storage:\/\/(?:avatars|gallery|event-covers|chat-media)\/[a-zA-Z0-9/_.-]+$/.test(
        value,
      ) &&
      !value.includes("..")
    ) {
      return true;
    }
    try {
      const parsed = new URL(value);
      return (
        parsed.protocol === "https:" ||
        parsed.protocol === "http:" ||
        parsed.protocol === "blob:"
      );
    } catch {
      return false;
    }
  }, "Provide a valid image URL or local asset path");

/** Non-empty trimmed entity ID helper. */
export const entityIdSchema = z
  .string()
  .trim()
  .min(1, "Identifier is required")
  .max(120, "Identifier is too long");

/** Checks whether a list of trimmed strings contains case-insensitive duplicates. */
export function hasDuplicateStrings(values: readonly string[]): boolean {
  const seen = new Set<string>();
  for (const raw of values) {
    const normalized = raw.trim().toLowerCase();
    if (seen.has(normalized)) return true;
    seen.add(normalized);
  }
  return false;
}
