import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  mapConversationRowToDomain,
  mapConversationToInsertRow,
  mapMessageRowToDomain,
  mapMessageToInsertRow,
  type ConversationRow,
  type MessageRow,
} from "@/lib/supabase/mappers";
import { sendMessageSchema } from "@/lib/validation";
import type {
  ConversationListFilters,
  IChatService,
  MarkConversationReadResult,
  MessageListFilters,
  SendMessageInput,
  UnreadCountsResult,
} from "@/services/contracts";
import {
  fail,
  matchesAnyText,
  ok,
  paginate,
  zodFail,
} from "@/services/local/helpers";
import type {
  ApiResponse,
  Conversation,
  EntityId,
  GroupConversationType,
  Message,
  PaginatedResult,
} from "@/types";
import {
  handleSupabaseError,
  recordSupabaseUserAudit,
  requireAuthenticatedUserId,
} from "./helpers";

const CONVERSATION_COLUMNS =
  "id, type, title, reference_id, participant_ids, last_message_at, last_message_preview, created_at, updated_at";

const MESSAGE_COLUMNS =
  "id, conversation_id, sender_id, body, image_url, read_by_ids, created_at, updated_at";

export class SupabaseChatService implements IChatService {
  async listConversations(
    filters?: ConversationListFilters,
  ): Promise<ApiResponse<PaginatedResult<Conversation>>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const page = Math.max(1, Math.floor(filters?.page ?? 1));
      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(filters?.pageSize ?? 30)),
      );
      const search = filters?.search?.trim() ?? "";

      const supabase = getSupabaseBrowserClient();

      if (!search) {
        const offset = (page - 1) * pageSize;
        let queryBuilder = supabase
          .from("conversations")
          .select(CONVERSATION_COLUMNS, { count: "exact" })
          .contains("participant_ids", [auth.userId])
          .order("last_message_at", { ascending: false });

        if (filters?.type) {
          queryBuilder = queryBuilder.eq("type", filters.type);
        }

        const { data, count, error } = await queryBuilder
          .range(offset, offset + pageSize - 1)
          .returns<ConversationRow[]>();
        if (error) {
          return handleSupabaseError(error, "Could not load conversations.");
        }

        const items = (data ?? []).map(mapConversationRowToDomain);
        const total = count ?? offset + items.length;
        return ok({
          items,
          total,
          page,
          pageSize,
          hasMore: offset + items.length < total,
        });
      }

      let queryBuilder = supabase
        .from("conversations")
        .select(CONVERSATION_COLUMNS)
        .contains("participant_ids", [auth.userId])
        .order("last_message_at", { ascending: false })
        .limit(100);

      if (filters?.type) {
        queryBuilder = queryBuilder.eq("type", filters.type);
      }

      const { data, error } = await queryBuilder.returns<ConversationRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load conversations.");
      }

      let rows = data ?? [];
      if (rows.length > 0) {
        const participantIdSet = new Set<string>();
        for (const row of rows) {
          for (const pid of row.participant_ids) {
            participantIdSet.add(pid);
          }
        }

        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, display_name, username")
          .in("id", [...participantIdSet])
          .returns<{ id: string; display_name: string; username: string }[]>();

        const profileById = new Map(
          (profiles ?? []).map((p) => [p.id, p]),
        );

        rows = rows.filter((row) => {
          const peerNames = row.participant_ids
            .filter((pid) => pid !== auth.userId)
            .flatMap((pid) => {
              const peer = profileById.get(pid);
              return peer ? [peer.display_name, peer.username] : [];
            });
          return matchesAnyText(
            [row.title, row.last_message_preview, ...peerNames],
            search,
          );
        });
      }

      const conversations = rows.map(mapConversationRowToDomain);
      return ok(paginate(conversations, { page, pageSize }));
    } catch (error) {
      return handleSupabaseError(error, "Could not load conversations.");
    }
  }

  async getConversationById(
    conversationId: EntityId,
  ): Promise<ApiResponse<Conversation | null>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("conversations")
        .select(CONVERSATION_COLUMNS)
        .eq("id", conversationId)
        .maybeSingle<ConversationRow>();

      if (error) {
        return handleSupabaseError(error, "Could not load conversation.");
      }
      if (!data || !data.participant_ids.includes(auth.userId)) {
        return ok(null);
      }

      return ok(mapConversationRowToDomain(data));
    } catch (error) {
      return handleSupabaseError(error, "Could not load conversation.");
    }
  }

  async getMessages(
    conversationId: EntityId,
    filters?: MessageListFilters,
  ): Promise<ApiResponse<PaginatedResult<Message>>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(filters?.pageSize ?? 40)),
      );

      const supabase = getSupabaseBrowserClient();
      const { data: conv, error: convError } = await supabase
        .from("conversations")
        .select("id, participant_ids")
        .eq("id", conversationId)
        .maybeSingle<{ id: string; participant_ids: string[] }>();

      if (convError) {
        return handleSupabaseError(convError, "Could not load messages.");
      }
      if (!conv) {
        return fail("NOT_FOUND", "Conversation not found.");
      }
      if (!conv.participant_ids.includes(auth.userId)) {
        return fail(
          "FORBIDDEN",
          "You are not a participant in this conversation.",
        );
      }

      // Bounded descending fetch of the latest `pageSize` rows (+1 sentinel for `hasMore`), then reverse to chronological order
      let queryBuilder = supabase
        .from("messages")
        .select(MESSAGE_COLUMNS)
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(pageSize + 1);

      if (filters?.before) {
        queryBuilder = queryBuilder.lt("created_at", filters.before);
      }

      const { data, error } = await queryBuilder.returns<MessageRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load messages.");
      }

      const fetched = data ?? [];
      const hasMore = fetched.length > pageSize;
      const sliced = hasMore ? fetched.slice(0, pageSize) : fetched;
      const messages = sliced.reverse().map(mapMessageRowToDomain);

      return ok({
        items: messages,
        total: messages.length,
        page: 1,
        pageSize,
        hasMore,
      });
    } catch (error) {
      return handleSupabaseError(error, "Could not load messages.");
    }
  }

  async getUnreadCounts(): Promise<ApiResponse<UnreadCountsResult>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { data: convRows, error: convError } = await supabase
        .from("conversations")
        .select("id")
        .contains("participant_ids", [auth.userId])
        .limit(100)
        .returns<{ id: string }[]>();

      if (convError) {
        return handleSupabaseError(
          convError,
          "Could not load unread message counts.",
        );
      }

      const convIds = (convRows ?? []).map((row) => row.id);
      if (convIds.length === 0) {
        return ok({ total: 0, byConversationId: {} });
      }

      // Single lightweight ID-only query across all conversations (zero message bodies transferred)
      const { data: unreadRows, error: unreadError } = await supabase
        .from("messages")
        .select("conversation_id")
        .in("conversation_id", convIds)
        .neq("sender_id", auth.userId)
        .not("read_by_ids", "cs", `{${auth.userId}}`)
        .limit(500)
        .returns<{ conversation_id: string }[]>();

      if (unreadError) {
        return handleSupabaseError(
          unreadError,
          "Could not load unread message counts.",
        );
      }

      const byConversationId: Record<EntityId, number> = {};
      let total = 0;
      for (const row of unreadRows ?? []) {
        total += 1;
        byConversationId[row.conversation_id] =
          (byConversationId[row.conversation_id] ?? 0) + 1;
      }

      return ok({ total, byConversationId });
    } catch (error) {
      return handleSupabaseError(
        error,
        "Could not load unread message counts.",
      );
    }
  }

  async sendMessage(input: SendMessageInput): Promise<ApiResponse<Message>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = sendMessageSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data: conv, error: convError } = await supabase
        .from("conversations")
        .select("id, title, participant_ids")
        .eq("id", parsed.data.conversationId)
        .maybeSingle<{
          id: string;
          title: string | null;
          participant_ids: string[];
        }>();

      if (convError) {
        return handleSupabaseError(convError, "Could not send message.");
      }
      if (!conv) {
        return fail("NOT_FOUND", "Conversation not found.");
      }
      if (!conv.participant_ids.includes(auth.userId)) {
        return fail(
          "FORBIDDEN",
          "You are not a participant in this conversation.",
        );
      }

      const { data, error } = await supabase
        .from("messages")
        .insert(
          mapMessageToInsertRow({
            conversationId: parsed.data.conversationId,
            senderId: auth.userId,
            content: parsed.data.content,
            imageUrl: parsed.data.imageUrl,
            readByIds: [auth.userId],
          }),
        )
        .select(MESSAGE_COLUMNS)
        .single<MessageRow>();

      if (error) {
        return handleSupabaseError(error, "Could not send message.");
      }

      const message = mapMessageRowToDomain(data);
      recordSupabaseUserAudit({
        category: "chat",
        action: "chat.message.send",
        severity: "info",
        actorId: auth.userId,
        targetType: "message",
        targetId: message.id,
        targetLabel: conv.title || conv.id,
        metadata: {
          conversationId: message.conversationId,
          hasImage: Boolean(message.imageUrl),
          contentLength: message.content.length,
        },
      });

      return ok(message);
    } catch (error) {
      return handleSupabaseError(error, "Could not send message.");
    }
  }

  async getOrCreateDirectConversation(
    targetUserId: EntityId,
  ): Promise<ApiResponse<Conversation>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      if (!targetUserId || targetUserId === auth.userId) {
        return fail(
          "INVALID_TARGET",
          "Choose another student to start a direct conversation.",
        );
      }

      const supabase = getSupabaseBrowserClient();
      const { data: targetUser, error: targetError } = await supabase
        .from("profiles")
        .select("id, display_name")
        .eq("id", targetUserId)
        .maybeSingle<{ id: string; display_name: string }>();

      if (targetError) {
        return handleSupabaseError(
          targetError,
          "Could not open direct conversation.",
        );
      }
      if (!targetUser) {
        return fail("NOT_FOUND", "Student profile not found.");
      }

      const { data: existingList, error: existingError } = await supabase
        .from("conversations")
        .select(CONVERSATION_COLUMNS)
        .eq("type", "direct")
        .contains("participant_ids", [auth.userId, targetUserId])
        .returns<ConversationRow[]>();

      if (existingError) {
        return handleSupabaseError(
          existingError,
          "Could not open direct conversation.",
        );
      }

      const exactMatch = (existingList ?? []).find(
        (c) =>
          c.participant_ids.length === 2 &&
          c.participant_ids.includes(auth.userId) &&
          c.participant_ids.includes(targetUserId),
      );

      if (exactMatch) {
        return ok(mapConversationRowToDomain(exactMatch));
      }

      const { data: created, error: createError } = await supabase
        .from("conversations")
        .insert(
          mapConversationToInsertRow({
            type: "direct",
            participantIds: [auth.userId, targetUserId],
          }),
        )
        .select(CONVERSATION_COLUMNS)
        .single<ConversationRow>();

      if (createError) {
        return handleSupabaseError(
          createError,
          "Could not open direct conversation.",
        );
      }

      const conversation = mapConversationRowToDomain(created);
      recordSupabaseUserAudit({
        category: "chat",
        action: "chat.conversation.create",
        severity: "info",
        actorId: auth.userId,
        targetType: "conversation",
        targetId: conversation.id,
        targetLabel: targetUser.display_name,
        metadata: { type: "direct", targetUserId },
      });

      return ok(conversation);
    } catch (error) {
      return handleSupabaseError(error, "Could not open direct conversation.");
    }
  }

  async getOrCreateGroupConversation(
    type: GroupConversationType,
    referenceId: EntityId,
    title?: string,
  ): Promise<ApiResponse<Conversation>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      if (!referenceId.trim()) {
        return fail("VALIDATION_ERROR", "Group referenceId is required.");
      }

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: existingError } = await supabase
        .from("conversations")
        .select(CONVERSATION_COLUMNS)
        .eq("type", type)
        .eq("reference_id", referenceId)
        .contains("participant_ids", [auth.userId])
        .maybeSingle<ConversationRow>();

      if (existingError) {
        return handleSupabaseError(
          existingError,
          "Could not open group conversation.",
        );
      }

      if (existing) {
        return ok(mapConversationRowToDomain(existing));
      }

      let derivedTitle = title?.trim();
      const participants = new Set<string>([auth.userId]);

      if (type === "event_group") {
        const { data: eventRow } = await supabase
          .from("events")
          .select("id, title, host_id, group_conversation_id")
          .eq("id", referenceId)
          .maybeSingle<{
            id: string;
            title: string;
            host_id: string;
            group_conversation_id: string | null;
          }>();

        if (eventRow) {
          derivedTitle = derivedTitle || eventRow.title;
          participants.add(eventRow.host_id);

          // If the event already has a linked group conversation the user is part of
          if (eventRow.group_conversation_id) {
            const { data: linkedConv } = await supabase
              .from("conversations")
              .select(CONVERSATION_COLUMNS)
              .eq("id", eventRow.group_conversation_id)
              .maybeSingle<ConversationRow>();

            if (linkedConv) {
              return ok(mapConversationRowToDomain(linkedConv));
            }
          }
        }
      } else {
        const { data: listingRow } = await supabase
          .from("connect_listings")
          .select("id, title, author_id")
          .eq("id", referenceId)
          .maybeSingle<{ id: string; title: string; author_id: string }>();

        if (listingRow) {
          derivedTitle = derivedTitle || listingRow.title;
          participants.add(listingRow.author_id);
        }
      }

      const { data: created, error: createError } = await supabase
        .from("conversations")
        .insert(
          mapConversationToInsertRow({
            type,
            title: derivedTitle || "Campus Group Chat",
            referenceId,
            participantIds: [...participants],
          }),
        )
        .select(CONVERSATION_COLUMNS)
        .single<ConversationRow>();

      if (createError) {
        return handleSupabaseError(
          createError,
          "Could not open group conversation.",
        );
      }

      const conversation = mapConversationRowToDomain(created);
      recordSupabaseUserAudit({
        category: "chat",
        action: "chat.conversation.create",
        severity: "info",
        actorId: auth.userId,
        targetType: "conversation",
        targetId: conversation.id,
        targetLabel: conversation.title ?? conversation.id,
        metadata: { type, referenceId },
      });

      return ok(conversation);
    } catch (error) {
      return handleSupabaseError(error, "Could not open group conversation.");
    }
  }

  async markAsRead(
    conversationId: EntityId,
  ): Promise<ApiResponse<MarkConversationReadResult>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase.rpc("rpc_mark_conversation_read", {
        p_conversation_id: conversationId,
      });

      if (error) {
        return handleSupabaseError(
          error,
          "Could not mark conversation as read.",
        );
      }

      return ok({
        conversationId,
        readAt: new Date().toISOString(),
      });
    } catch (error) {
      return handleSupabaseError(
        error,
        "Could not mark conversation as read.",
      );
    }
  }
}
