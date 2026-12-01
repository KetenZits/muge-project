import { z } from "zod";
import type { CreateCommunityPostInput } from "@/services/contracts";
import {
  entityIdSchema,
  hasDuplicateStrings,
  safeImageUrlSchema,
} from "./shared";

const MAX_COMMUNITY_POST_IMAGES = 5;

/**
 * Shared Zod schema for creating a structured CommunityPost in `/communities/[slug]`.
 * Text-only threads require meaningful body copy; photo posts allow shorter captions.
 */
export const createCommunityPostSchema = z
  .object({
    communityId: entityIdSchema,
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

// Compile-time check: schema output must satisfy the ICommunityService contract input.
type _AssertCreateCommunityPostMatchesContract =
  CreateCommunityPostSchemaInput extends CreateCommunityPostInput
    ? true
    : never;
const _createCommunityPostContractCheck: _AssertCreateCommunityPostMatchesContract =
  true;
void _createCommunityPostContractCheck;
