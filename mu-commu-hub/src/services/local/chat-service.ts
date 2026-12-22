import { getV7Db } from "@/lib/db/v7-db";
import { getActiveDemoUserId } from "@/lib/db/v7-session";
import { ensureSeeded } from "@/lib/seed/v7-seed";
import { sendMessageSchema } from "@/lib/validation";
import type {
  ConversationListFilters,
  IChatService,
  MarkConversationReadResult,
  MessageListFilters,
  SendMessageInput,
  UnreadCountsResult,
} from "@/services/contracts";
import type {
  ApiResponse,
  Conversation,
  EntityId,
  GroupConversationType,
  Message,
  PaginatedResult,
} from "@/types";
import { recordAuditLogSafe } from "./audit-writer";
import {
  fail,
  generateId,
  handleServiceError,
  matchesAnyText,
  ok,
  paginate,
  zodFail,
} from "./helpers";

export class LocalChatService implements IChatService {
  async listConversations(
    filters?: ConversationListFilters,
  ): Promise<ApiResponse<PaginatedResult<Conversation>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      let conversations = await db.conversations
        .where("participantIds")
        .equals(userId)
        .toArray();

      if (filters?.type) {
        conversations = conversations.filter((c) => c.type === filters.type);
      }

      const search = filters?.search?.trim() ?? "";
      if (search) {
        const participantIdSet = new Set<EntityId>();
        for (const conv of conversations) {
          for (const pid of conv.participantIds) {
            participantIdSet.add(pid);
          }
        }
        const [users, allMessages] = await Promise.all([
          db.users.where("id").anyOf([...participantIdSet]).toArray(),
          db.messages
            .where("conversationId")
            .anyOf(conversations.map((c) => c.id))
            .toArray(),
        ]);

        const userById = new Map(users.map((u) => [u.id, u]));
        const messagesByConv = new Map<EntityId, string[]>();
        for (const msg of allMessages) {
          const list = messagesByConv.get(msg.conversationId) ?? [];
          list.push(msg.content);
          messagesByConv.set(msg.conversationId, list);
        }

        conversations = conversations.filter((conv) => {
          const peerNames = conv.participantIds
            .filter((pid) => pid !== userId)
            .flatMap((pid) => {
              const peer = userById.get(pid);
              return peer ? [peer.displayName, peer.username] : [];
            });
          const msgTexts = messagesByConv.get(conv.id) ?? [];
          return matchesAnyText([conv.title, ...peerNames, ...msgTexts], search);
        });
      }

      conversations.sort(
        (a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt),
      );

      // Attach compact lastMessagePreview in one batched query so sidebar never needs N+1 message fetches
      const convIds = conversations.map((c) => c.id);
      if (convIds.length > 0) {
        const allConvMsgs = await db.messages
          .where("conversationId")
          .anyOf(convIds)
          .toArray();
        const latestByConv = new Map<EntityId, Message>();
        for (const msg of allConvMsgs) {
          const prev = latestByConv.get(msg.conversationId);
          if (!prev || Date.parse(msg.createdAt) >= Date.parse(prev.createdAt)) {
            latestByConv.set(msg.conversationId, msg);
          }
        }
        conversations = conversations.map((conv) => {
          if (conv.lastMessagePreview) return conv;
          const latest = latestByConv.get(conv.id);
          if (!latest) return conv;
          const preview = latest.content.trim()
            ? latest.content.trim().slice(0, 120)
            : latest.imageUrl
              ? "[Photo]"
              : "";
          return preview ? { ...conv, lastMessagePreview: preview } : conv;
        });
      }

      return ok(paginate(conversations, filters));
    } catch (error) {
      return handleServiceError(error, "Could not load conversations.");
    }
  }

  async getConversationById(
    conversationId: EntityId,
  ): Promise<ApiResponse<Conversation | null>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      const conv = await db.conversations.get(conversationId);
      if (!conv || !conv.participantIds.includes(userId)) {
        return ok(null);
      }

      if (!conv.lastMessagePreview) {
        const msgs = await db.messages
          .where("conversationId")
          .equals(conversationId)
          .toArray();
        let latest: Message | undefined;
        for (const msg of msgs) {
          if (
            !latest ||
            Date.parse(msg.createdAt) >= Date.parse(latest.createdAt)
          ) {
            latest = msg;
          }
        }
        if (latest) {
          const preview = latest.content.trim()
            ? latest.content.trim().slice(0, 120)
            : latest.imageUrl
              ? "[Photo]"
              : "";
          if (preview) {
            return ok({ ...conv, lastMessagePreview: preview });
          }
        }
      }

      return ok(conv);
    } catch (error) {
      return handleServiceError(error, "Could not load conversation.");
    }
  }

  async getMessages(
    conversationId: EntityId,
    filters?: MessageListFilters,
  ): Promise<ApiResponse<PaginatedResult<Message>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      const conversation = await db.conversations.get(conversationId);
      if (!conversation) {
        return fail("NOT_FOUND", "Conversation not found.");
      }
      if (!conversation.participantIds.includes(userId)) {
        return fail(
          "FORBIDDEN",
          "You are not a participant in this conversation.",
        );
      }

      let rows = await db.messages
        .where("conversationId")
        .equals(conversationId)
        .toArray();

      if (filters?.before) {
        const beforeMs = Date.parse(filters.before);
        if (!Number.isNaN(beforeMs)) {
          rows = rows.filter((m) => Date.parse(m.createdAt) < beforeMs);
        }
      }

      rows.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

      const pageSize = Math.max(1, Math.min(200, filters?.pageSize ?? 40));
      const total = rows.length;
      const startIdx = Math.max(0, total - pageSize);
      const recentSlice = rows.slice(startIdx);

      return ok({
        items: recentSlice,
        total,
        page: 1,
        pageSize,
        hasMore: startIdx > 0,
      });
    } catch (error) {
      return handleServiceError(error, "Could not load messages.");
    }
  }

  async getUnreadCounts(): Promise<ApiResponse<UnreadCountsResult>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      const conversations = await db.conversations
        .where("participantIds")
        .equals(userId)
        .toArray();

      if (conversations.length === 0) {
        return ok({ total: 0, byConversationId: {} });
      }

      const convIds = conversations.map((c) => c.id);
      const msgs = await db.messages
        .where("conversationId")
        .anyOf(convIds)
        .toArray();

      let total = 0;
      const byConversationId: Record<EntityId, number> = {};
      for (const msg of msgs) {
        if (msg.senderId !== userId && !msg.readByIds.includes(userId)) {
          total += 1;
          byConversationId[msg.conversationId] =
            (byConversationId[msg.conversationId] ?? 0) + 1;
        }
      }

      return ok({ total, byConversationId });
    } catch (error) {
      return handleServiceError(error, "Could not load unread message counts.");
    }
  }

  async sendMessage(input: SendMessageInput): Promise<ApiResponse<Message>> {
    try {
      await ensureSeeded();

      const parsed = sendMessageSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const senderId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let createdMessage: Message | null = null;
      let failure: ApiResponse<Message> | null = null;
      let conversationLabel: string | undefined;

      await db.transaction(
        "rw",
        [db.conversations, db.messages],
        async () => {
          const conversation = await db.conversations.get(
            parsed.data.conversationId,
          );
          if (!conversation) {
            failure = fail("NOT_FOUND", "Conversation not found.");
            return;
          }
          conversationLabel = conversation.title || conversation.id;
          if (!conversation.participantIds.includes(senderId)) {
            failure = fail(
              "FORBIDDEN",
              "You are not a participant in this conversation.",
            );
            return;
          }

          const message: Message = {
            id: generateId("msg"),
            conversationId: parsed.data.conversationId,
            senderId,
            content: parsed.data.content,
            ...(parsed.data.imageUrl ? { imageUrl: parsed.data.imageUrl } : {}),
            createdAt: nowIso,
            updatedAt: nowIso,
            readByIds: [senderId],
          };

          const preview = parsed.data.content.trim()
            ? parsed.data.content.trim().slice(0, 120)
            : parsed.data.imageUrl
              ? "[Photo]"
              : "";

          await db.messages.put(message);
          await db.conversations.update(conversation.id, {
            lastMessageAt: nowIso,
            ...(preview ? { lastMessagePreview: preview } : {}),
            updatedAt: nowIso,
          });

          createdMessage = message;
        },
      );

      if (failure) return failure;
      if (!createdMessage) {
        return fail("UNKNOWN_ERROR", "Could not send message.");
      }
      const finalMsg: Message = createdMessage;
      recordAuditLogSafe({
        category: "chat",
        action: "chat.message.send",
        severity: "info",
        actorId: senderId,
        targetType: "message",
        targetId: finalMsg.id,
        targetLabel: conversationLabel ?? finalMsg.conversationId,
        metadata: {
          conversationId: finalMsg.conversationId,
          hasImage: Boolean(finalMsg.imageUrl),
          contentLength: finalMsg.content.length,
        },
      });
      return ok(finalMsg);
    } catch (error) {
      return handleServiceError(error, "Could not send message.");
    }
  }

  async getOrCreateDirectConversation(
    targetUserId: EntityId,
  ): Promise<ApiResponse<Conversation>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const currentUserId = getActiveDemoUserId();

      if (!targetUserId || targetUserId === currentUserId) {
        return fail(
          "INVALID_TARGET",
          "Choose another student to start a direct conversation.",
        );
      }

      const targetUser = await db.users.get(targetUserId);
      if (!targetUser) {
        return fail("NOT_FOUND", "Student profile not found.");
      }

      let result: Conversation | null = null;
      let createdNew = false;

      await db.transaction("rw", db.conversations, async () => {
        const myDirects = await db.conversations
          .where("participantIds")
          .equals(currentUserId)
          .filter(
            (c) =>
              c.type === "direct" &&
              c.participantIds.length === 2 &&
              c.participantIds.includes(targetUserId),
          )
          .toArray();

        if (myDirects[0]) {
          result = myDirects[0];
          return;
        }

        const nowIso = new Date().toISOString();
        const created: Conversation = {
          id: generateId("conv"),
          type: "direct",
          participantIds: [currentUserId, targetUserId],
          lastMessageAt: nowIso,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await db.conversations.put(created);
        result = created;
        createdNew = true;
      });

      if (!result) {
        return fail("UNKNOWN_ERROR", "Could not open direct conversation.");
      }
      const finalDirect: Conversation = result;
      if (createdNew) {
        recordAuditLogSafe({
          category: "chat",
          action: "chat.conversation.create",
          severity: "info",
          actorId: currentUserId,
          targetType: "conversation",
          targetId: finalDirect.id,
          targetLabel: targetUser.displayName,
          metadata: { type: "direct", targetUserId },
        });
      }
      return ok(finalDirect);
    } catch (error) {
      return handleServiceError(error, "Could not open direct conversation.");
    }
  }

  async getOrCreateGroupConversation(
    type: GroupConversationType,
    referenceId: EntityId,
    title?: string,
  ): Promise<ApiResponse<Conversation>> {
    try {
      await ensureSeeded();
      if (!referenceId.trim()) {
        return fail("VALIDATION_ERROR", "Group referenceId is required.");
      }

      const db = getV7Db();
      const currentUserId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let result: Conversation | null = null;
      let createdNewGroup = false;

      await db.transaction(
        "rw",
        [db.conversations, db.events, db.connectListings],
        async () => {
          const existing = await db.conversations
            .where("referenceId")
            .equals(referenceId)
            .filter((c) => c.type === type)
            .first();

          if (existing) {
            if (!existing.participantIds.includes(currentUserId)) {
              const updated: Conversation = {
                ...existing,
                participantIds: [...existing.participantIds, currentUserId],
                updatedAt: nowIso,
              };
              await db.conversations.put(updated);
              result = updated;
            } else {
              result = existing;
            }
            return;
          }

          let derivedTitle = title?.trim();
          const participants = new Set<EntityId>([currentUserId]);

          if (type === "event_group") {
            const event = await db.events.get(referenceId);
            if (event) {
              derivedTitle = derivedTitle || event.title;
              participants.add(event.hostId);
            }
          } else {
            const listing = await db.connectListings.get(referenceId);
            if (listing) {
              derivedTitle = derivedTitle || listing.title;
              participants.add(listing.authorId);
            }
          }

          const created: Conversation = {
            id: generateId("conv"),
            type,
            title: derivedTitle || "Campus Group Chat",
            referenceId,
            participantIds: [...participants],
            lastMessageAt: nowIso,
            createdAt: nowIso,
            updatedAt: nowIso,
          };

          await db.conversations.put(created);
          result = created;
          createdNewGroup = true;
        },
      );

      if (!result) {
        return fail("UNKNOWN_ERROR", "Could not open group conversation.");
      }
      const finalGroup: Conversation = result;
      if (createdNewGroup) {
        recordAuditLogSafe({
          category: "chat",
          action: "chat.conversation.create",
          severity: "info",
          actorId: currentUserId,
          targetType: "conversation",
          targetId: finalGroup.id,
          targetLabel: finalGroup.title ?? finalGroup.id,
          metadata: { type, referenceId },
        });
      }
      return ok(finalGroup);
    } catch (error) {
      return handleServiceError(error, "Could not open group conversation.");
    }
  }

  async markAsRead(
    conversationId: EntityId,
  ): Promise<ApiResponse<MarkConversationReadResult>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const readAt = new Date().toISOString();

      let notFound = false;

      await db.transaction("rw", [db.conversations, db.messages], async () => {
        const conversation = await db.conversations.get(conversationId);
        if (!conversation) {
          notFound = true;
          return;
        }

        const unreadMessages = await db.messages
          .where("conversationId")
          .equals(conversationId)
          .filter((m) => !m.readByIds.includes(userId))
          .toArray();

        if (unreadMessages.length > 0) {
          await db.messages.bulkPut(
            unreadMessages.map((m) => ({
              ...m,
              readByIds: [...m.readByIds, userId],
              updatedAt: readAt,
            })),
          );
        }
      });

      if (notFound) {
        return fail("NOT_FOUND", "Conversation not found.");
      }
      return ok({ conversationId, readAt });
    } catch (error) {
      return handleServiceError(error, "Could not mark conversation as read.");
    }
  }
}
