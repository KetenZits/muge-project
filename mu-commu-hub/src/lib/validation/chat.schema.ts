import { z } from "zod";
import type { SendMessageInput } from "@/services/contracts";
import { entityIdSchema, safeImageUrlSchema } from "./shared";

/**
 * Shared Zod schema for sending a direct or group chat message in `/messages`.
 * Requires non-empty text content, an attached image URL, or both.
 */
export const sendMessageSchema = z
  .object({
    conversationId: entityIdSchema,
    content: z
      .string()
      .trim()
      .max(2000, "Message must be 2,000 characters or fewer"),
    imageUrl: safeImageUrlSchema.optional(),
  })
  .superRefine((data, context) => {
    if (data.content.length === 0 && !data.imageUrl) {
      context.addIssue({
        code: "custom",
        path: ["content"],
        message: "Enter a message or attach an image",
      });
    }
  });

export type SendMessageSchemaInput = z.infer<typeof sendMessageSchema>;

// Compile-time check: schema output must satisfy the IChatService contract input.
type _AssertSendMessageMatchesContract =
  SendMessageSchemaInput extends SendMessageInput ? true : never;
const _sendMessageContractCheck: _AssertSendMessageMatchesContract = true;
void _sendMessageContractCheck;
