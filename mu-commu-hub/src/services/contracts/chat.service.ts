import type {
  ApiResponse,
  Conversation,
  ConversationType,
  EntityId,
  GroupConversationType,
  ISODateString,
  Message,
  PaginatedResult,
  PaginationParams,
} from "@/types";

/** Query parameters for listing a student's conversations in `/messages`. */
export interface ConversationListFilters extends PaginationParams {
  type?: ConversationType;
  search?: string;
}

/** Query parameters for loading messages inside a conversation thread. */
export interface MessageListFilters extends PaginationParams {
  /** Load messages strictly older than this ISO-8601 timestamp (scrollback pagination). */
  before?: ISODateString;
}

/** Payload for sending a message, validated by `sendMessageSchema`. */
export interface SendMessageInput {
  conversationId: EntityId;
  content: string;
  imageUrl?: string;
}

/** Confirmation payload returned after marking a conversation as read. */
export interface MarkConversationReadResult {
  conversationId: EntityId;
  readAt: ISODateString;
}

/** Lightweight aggregate unread message counts across all conversations (eliminates N+1 thread scans). */
export interface UnreadCountsResult {
  total: number;
  byConversationId: Record<EntityId, number>;
}

/**
 * Service contract for Direct Messages & Auto-Provisioned Activity/Team Group Chats (`/messages`).
 */
export interface IChatService {
  /** List conversations involving the current student, ordered by `lastMessageAt` descending. */
  listConversations(
    filters?: ConversationListFilters,
  ): Promise<ApiResponse<PaginatedResult<Conversation>>>;

  /** Retrieve a single conversation by ID if the current student is a participant (for deep-linking beyond Page 1). */
  getConversationById(
    conversationId: EntityId,
  ): Promise<ApiResponse<Conversation | null>>;

  /** Retrieve bounded recent messages (or older scrollback page via `before`) within a thread. */
  getMessages(
    conversationId: EntityId,
    filters?: MessageListFilters,
  ): Promise<ApiResponse<PaginatedResult<Message>>>;

  /** Compute unread message totals per conversation in a single lightweight query. */
  getUnreadCounts(): Promise<ApiResponse<UnreadCountsResult>>;

  /** Send a text and/or image message into a conversation. */
  sendMessage(input: SendMessageInput): Promise<ApiResponse<Message>>;

  /** Return an existing 1-on-1 DM with `targetUserId`, or create one if none exists. */
  getOrCreateDirectConversation(
    targetUserId: EntityId,
  ): Promise<ApiResponse<Conversation>>;

  /**
   * Return an existing activity/team group conversation for `(type, referenceId)`,
   * or provision one automatically and ensure the current student is a participant.
   */
  getOrCreateGroupConversation(
    type: GroupConversationType,
    referenceId: EntityId,
    title?: string,
  ): Promise<ApiResponse<Conversation>>;

  /** Mark unread messages in a conversation as read by the current student. */
  markAsRead(
    conversationId: EntityId,
  ): Promise<ApiResponse<MarkConversationReadResult>>;
}
