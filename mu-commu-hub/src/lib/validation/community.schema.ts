import { z } from "zod";
import type {
  CreateCommunityInput,
  CreateCommunityPostInput,
  UpdateCommunityInput,
  UpdateCommunityPostInput,
} from "@/services/contracts";
import {
  COMMUNITY_CATEGORIES,
  entityIdSchema,
  hasDuplicateStrings,
  safeImageUrlSchema,
} from "./shared";

const MAX_COMMUNITY_POST_IMAGES = 5;

/** Shared Zod schema for creating or editing a cross-faculty Community. */
export const createCommunitySchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Community name must be at least 3 characters")
    .max(80, "Community name must be 80 characters or fewer"),
  description: z
    .string()
    .trim()
    .min(10, "Describe what this community is about (at least 10 characters)")
    .max(1000, "Description must be 1,000 characters or fewer"),
  category: z.enum(COMMUNITY_CATEGORIES),
  coverImageUrl: safeImageUrlSchema.nullable().optional(),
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

export type CreateCommunitySchemaInput = z.infer<typeof createCommunitySchema>;

export const updateCommunitySchema = createCommunitySchema;
export type UpdateCommunitySchemaInput = z.infer<typeof updateCommunitySchema>;

type _AssertCreateCommunityMatchesContract =
  CreateCommunitySchemaInput extends CreateCommunityInput ? true : never;
const _createCommunityContractCheck: _AssertCreateCommunityMatchesContract =
  true;
void _createCommunityContractCheck;

type _AssertUpdateCommunityMatchesContract =
  UpdateCommunitySchemaInput extends UpdateCommunityInput ? true : never;
const _updateCommunityContractCheck: _AssertUpdateCommunityMatchesContract =
  true;
void _updateCommunityContractCheck;

const baseCommunityPostSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Post title must be at least 3 characters")
    .max(140, "Post title must be 140 characters or fewer"),
  content: z
    .string()
    .trim()
    .max(3000, "Post content must be 3,000 characters or fewer"),
  imageUrls: z
    .array(safeImageUrlSchema)
    .max(
      MAX_COMMUNITY_POST_IMAGES,
      `You can attach up to ${MAX_COMMUNITY_POST_IMAGES} images`,
    )
    .refine(
      (urls) => !hasDuplicateStrings(urls),
      "Duplicate image attachments are not allowed",
    ),
  isPinned: z.boolean().optional(),
});

/**
 * Shared Zod schema for creating a structured CommunityPost in `/communities/[slug]`.
 * Text-only threads require meaningful body copy; photo posts allow shorter captions.
 */
export const createCommunityPostSchema = baseCommunityPostSchema
  .extend({
    communityId: entityIdSchema,
  })
  .superRefine((data, context) => {
    if (data.imageUrls.length === 0 && data.content.length < 10) {
      context.addIssue({
        code: "custom",
        path: ["content"],
        message: "Write at least 10 characters when posting without images",
      });
    }
  });

export type CreateCommunityPostSchemaInput = z.infer<
  typeof createCommunityPostSchema
>;

/** Shared Zod schema for editing an existing CommunityPost. */
export const updateCommunityPostSchema = baseCommunityPostSchema.superRefine(
  (data, context) => {
    if (data.imageUrls.length === 0 && data.content.length < 10) {
      context.addIssue({
        code: "custom",
        path: ["content"],
        message: "Write at least 10 characters when posting without images",
      });
    }
  },
);

export type UpdateCommunityPostSchemaInput = z.infer<
  typeof updateCommunityPostSchema
>;

// Compile-time check: schema outputs must satisfy ICommunityService contract inputs.
type _AssertCreateCommunityPostMatchesContract =
  CreateCommunityPostSchemaInput extends CreateCommunityPostInput
    ? true
    : never;
const _createCommunityPostContractCheck: _AssertCreateCommunityPostMatchesContract =
  true;
void _createCommunityPostContractCheck;

type _AssertUpdateCommunityPostMatchesContract =
  UpdateCommunityPostSchemaInput extends UpdateCommunityPostInput
    ? true
    : never;
const _updateCommunityPostContractCheck: _AssertUpdateCommunityPostMatchesContract =
  true;
void _updateCommunityPostContractCheck;
