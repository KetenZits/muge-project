import { z } from "zod";
import { isSafeSocialHandleOrUrl } from "@/lib/security/url-sanitizer";
import type {
  AddGalleryItemInput,
  UpdateGalleryItemInput,
  UpdateProfileInput,
} from "@/services/contracts";
import {
  LOCALES,
  OPEN_TO_OPTIONS,
  hasDuplicateStrings,
  safeHttpUrlSchema,
  safeImageUrlSchema,
} from "./shared";

const socialHandleOrUrlSchema = z
  .string()
  .trim()
  .min(1, "Handle cannot be blank")
  .max(120, "Handle or link is too long")
  .refine(
    (value) => isSafeSocialHandleOrUrl(value),
    "Enter a valid handle or http(s) profile URL",
  );

/** Optional social links block for `/profile/[username]`. */
export const socialLinksSchema = z.object({
  instagram: socialHandleOrUrlSchema.optional(),
  line: socialHandleOrUrlSchema.optional(),
  github: socialHandleOrUrlSchema.optional(),
  linkedin: safeHttpUrlSchema.optional(),
  portfolio: safeHttpUrlSchema.optional(),
});

/**
 * Shared Zod schema for editing a student's profile (`/profile/[username]` & `/onboarding`).
 */
export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters")
    .max(60, "Display name must be 60 characters or fewer"),
  bio: z
    .string()
    .trim()
    .max(400, "Bio must be 400 characters or fewer"),
  faculty: z
    .string()
    .trim()
    .min(2, "Select or enter your faculty")
    .max(120, "Faculty name must be 120 characters or fewer"),
  major: z
    .string()
    .trim()
    .min(2, "Enter your major or program")
    .max(120, "Major must be 120 characters or fewer"),
  year: z
    .number()
    .int("Academic year must be a whole number")
    .min(1, "Academic year must be between 1 and 6")
    .max(6, "Academic year must be between 1 and 6"),
  avatarUrl: safeImageUrlSchema.nullable().optional(),
  interests: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Interest tag cannot be empty")
        .max(40, "Interest tag must be 40 characters or fewer"),
    )
    .min(1, "Select at least 1 interest")
    .max(15, "Select up to 15 interests")
    .refine(
      (items) => !hasDuplicateStrings(items),
      "Remove duplicate interests",
    ),
  skills: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Skill tag cannot be empty")
        .max(40, "Skill tag must be 40 characters or fewer"),
    )
    .max(20, "Select up to 20 skills")
    .refine((items) => !hasDuplicateStrings(items), "Remove duplicate skills"),
  openTo: z
    .array(z.enum(OPEN_TO_OPTIONS))
    .max(OPEN_TO_OPTIONS.length)
    .refine(
      (items) => new Set(items).size === items.length,
      "Duplicate availability preferences are not allowed",
    ),
  socialLinks: socialLinksSchema.optional(),
  preferredLocale: z.enum(LOCALES).optional(),
  onboarded: z.boolean().optional(),
  showFollowLists: z.boolean().optional(),
});

export type UpdateProfileSchemaInput = z.infer<typeof updateProfileSchema>;

/** Partial variant for single-step onboarding or settings-only updates (e.g. TH/EN switch). */
export const patchProfileSchema = updateProfileSchema.partial();
export type PatchProfileSchemaInput = z.infer<typeof patchProfileSchema>;

// Compile-time check: both full and partial profile schemas satisfy IUserService.updateProfile.
type _AssertUpdateProfileMatchesContract =
  UpdateProfileSchemaInput extends UpdateProfileInput ? true : never;
const _updateProfileContractCheck: _AssertUpdateProfileMatchesContract = true;
void _updateProfileContractCheck;

type _AssertPatchProfileMatchesContract =
  PatchProfileSchemaInput extends UpdateProfileInput ? true : never;
const _patchProfileContractCheck: _AssertPatchProfileMatchesContract = true;
void _patchProfileContractCheck;

/** Shared Zod schema for adding an item to the Instagram-style profile gallery. */
export const addGalleryItemSchema = z.object({
  imageUrl: safeImageUrlSchema,
  caption: z
    .string()
    .trim()
    .max(300, "Caption must be 300 characters or fewer"),
  tags: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Tag cannot be empty")
        .max(30, "Tag must be 30 characters or fewer"),
    )
    .max(8, "Add up to 8 tags")
    .refine((tags) => !hasDuplicateStrings(tags), "Remove duplicate tags"),
});

export type AddGalleryItemSchemaInput = z.infer<typeof addGalleryItemSchema>;

type _AssertAddGalleryMatchesContract =
  AddGalleryItemSchemaInput extends AddGalleryItemInput ? true : never;
const _addGalleryContractCheck: _AssertAddGalleryMatchesContract = true;
void _addGalleryContractCheck;

/** Shared Zod schema for editing caption/tags (and optional photo swap) on a gallery item. */
export const updateGalleryItemSchema = z.object({
  imageUrl: safeImageUrlSchema.optional(),
  caption: z
    .string()
    .trim()
    .max(300, "Caption must be 300 characters or fewer"),
  tags: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Tag cannot be empty")
        .max(30, "Tag must be 30 characters or fewer"),
    )
    .max(8, "Add up to 8 tags")
    .refine((tags) => !hasDuplicateStrings(tags), "Remove duplicate tags"),
});

export type UpdateGalleryItemSchemaInput = z.infer<
  typeof updateGalleryItemSchema
>;

type _AssertUpdateGalleryMatchesContract =
  UpdateGalleryItemSchemaInput extends UpdateGalleryItemInput ? true : never;
const _updateGalleryContractCheck: _AssertUpdateGalleryMatchesContract = true;
void _updateGalleryContractCheck;

/** Shared Zod schema for posting a comment on a profile gallery photo (max 500 chars). */
export const addGalleryCommentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Comment cannot be empty")
    .max(500, "Comment must be 500 characters or fewer"),
});

export type AddGalleryCommentSchemaInput = z.infer<
  typeof addGalleryCommentSchema
>;
