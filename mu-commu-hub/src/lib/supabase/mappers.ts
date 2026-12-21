import { sanitizeSocialLinks } from "@/lib/security/url-sanitizer";
import type {
  ActivityMode,
  AuditCategory,
  AuditClientContext,
  AuditLogEntry,
  AuditSeverity,
  AuditTargetType,
  CampusEvent,
  Community,
  CommunityCategory,
  CommunityMember,
  CommunityMemberRole,
  CommunityPost,
  ConnectCategory,
  ConnectListing,
  ConnectListingStatus,
  ConnectRequest,
  ConnectRequestStatus,
  ContentReport,
  Conversation,
  ConversationType,
  EntityId,
  EventCategory,
  EventParticipation,
  EventParticipationStatus,
  EventStatus,
  GalleryItem,
  ISODateString,
  Locale,
  Message,
  ModerationActionType,
  OpenToOption,
  ReportPriority,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  SocialLinks,
  UserProfile,
  UserRole,
  WorkMode,
} from "@/types";

// ============================================================================
// PostgreSQL Row Interfaces (snake_case, aligned 1:1 with 001_initial_schema)
// ============================================================================

export type ProfileModerationStatus = "active" | "warned" | "suspended";
export type CommunityMembershipDbRole = "member" | "moderator" | "owner";

export interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  email?: string;
  avatar_url: string | null;
  bio: string;
  faculty: string;
  major: string;
  year: number;
  interests: string[];
  skills: string[];
  open_to: string[];
  social_links?: Record<string, unknown> | null;
  preferred_locale?: string;
  role?: string;
  moderation_status?: string;
  onboarded?: boolean;
  show_follow_lists?: boolean;
  created_at: string;
  updated_at: string;
}

export interface GalleryItemRow {
  id: string;
  user_id: string;
  image_url: string;
  caption: string;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface GalleryLikeRow {
  photo_id: string;
  user_id: string;
  created_at: string;
}

export interface GalleryCommentRow {
  id: string;
  photo_id: string;
  user_id: string;
  content: string;
  created_at: string;
}

export interface CommunityRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  cover_image_url: string | null;
  member_count: number;
  tags: string[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CommunityMembershipRow {
  id: string;
  community_id: string;
  user_id: string;
  role: string;
  joined_at: string;
  created_at: string;
  updated_at: string;
}

export interface CommunityPostRow {
  id: string;
  community_id: string;
  author_id: string;
  title: string;
  content: string;
  tags: string[];
  image_url: string | null;
  image_urls: string[];
  is_pinned: boolean;
  like_count: number;
  comment_count: number;
  created_at: string;
  updated_at: string;
}

export interface ConversationRow {
  id: string;
  type: string;
  title: string | null;
  reference_id: string | null;
  participant_ids: string[];
  last_message_at: string;
  last_message_preview: string;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  image_url: string | null;
  read_by_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface EventRow {
  id: string;
  title: string;
  description: string;
  mode: string;
  category: string;
  location: string;
  faculty_scope: string;
  start_at: string;
  end_at: string;
  capacity: number | null;
  current_participants_count: number;
  status: string;
  cover_image_url: string | null;
  tags: string[];
  host_id: string;
  community_id: string | null;
  group_conversation_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventRsvpRow {
  id: string;
  event_id: string;
  user_id: string;
  status: string;
  joined_at: string;
  created_at: string;
  updated_at: string;
}

export interface ConnectListingRow {
  id: string;
  author_id: string;
  mode: string;
  category: string;
  title: string;
  description: string;
  work_mode: string;
  location: string;
  max_slots: number;
  filled_slots: number;
  roles_needed: string[];
  skills: string[];
  faculty_requirement: string | null;
  deadline_at: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ConnectRequestRow {
  id: string;
  listing_id: string;
  requester_id: string;
  role: string;
  message: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ReportRow {
  id: string;
  reporter_id: string;
  target_type: string;
  target_id: string;
  target_label: string;
  target_owner_id: string | null;
  reason: string;
  details: string;
  priority: string;
  status: string;
  resolution_action: string | null;
  admin_note: string | null;
  reviewed_by_id: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLogRow {
  id: string;
  timestamp: string;
  category: string;
  action: string;
  severity: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_faculty: string | null;
  target_type: string | null;
  target_id: string | null;
  target_label: string | null;
  route: string | null;
  locale: string | null;
  metadata: Record<string, unknown> | null;
  client_context: Record<string, unknown> | null;
}

export interface SystemSettingRow {
  key: string;
  value: Record<string, unknown>;
  updated_at: string;
  updated_by_id: string | null;
}

export interface SystemSettingEntry {
  key: string;
  value: Record<string, unknown>;
  updatedAt: ISODateString;
  updatedById: EntityId | null;
}

// ============================================================================
// Runtime Enum & JSONB Guard Helpers (Strict TypeScript — Zero `any`)
// ============================================================================

const OPEN_TO_SET: ReadonlySet<OpenToOption> = new Set<OpenToOption>([
  "hangouts",
  "sports",
  "hobbies",
  "study_groups",
  "projects",
  "competitions",
  "hackathons",
  "research",
]);

const USER_ROLE_SET: ReadonlySet<UserRole> = new Set<UserRole>([
  "user",
  "personnel",
  "admin",
]);

const MODERATION_STATUS_SET: ReadonlySet<ProfileModerationStatus> = new Set<ProfileModerationStatus>([
  "active",
  "warned",
  "suspended",
]);

const LOCALE_SET: ReadonlySet<Locale> = new Set<Locale>(["th", "en"]);

const ACTIVITY_MODE_SET: ReadonlySet<ActivityMode> = new Set<ActivityMode>([
  "casual",
  "serious",
]);

const WORK_MODE_SET: ReadonlySet<WorkMode> = new Set<WorkMode>([
  "onsite",
  "online",
  "hybrid",
]);

const EVENT_CATEGORY_SET: ReadonlySet<EventCategory> = new Set<EventCategory>([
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
]);

const EVENT_STATUS_SET: ReadonlySet<EventStatus> = new Set<EventStatus>([
  "upcoming",
  "ongoing",
  "ended",
  "cancelled",
]);

const EVENT_RSVP_STATUS_SET: ReadonlySet<EventParticipationStatus> =
  new Set<EventParticipationStatus>(["going", "interested", "cancelled"]);

const COMMUNITY_CATEGORY_SET: ReadonlySet<CommunityCategory> =
  new Set<CommunityCategory>([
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
  ]);

const CONNECT_CATEGORY_SET: ReadonlySet<ConnectCategory> = new Set<ConnectCategory>([
  "sports_fitness",
  "board_games_gaming",
  "art_creative",
  "hangout_food",
  "study_buddy",
  "music_jam",
  "travel_explore",
  "competition",
  "hackathon",
  "project",
  "research",
  "startup",
  "other",
]);

const CONNECT_LISTING_STATUS_SET: ReadonlySet<ConnectListingStatus> =
  new Set<ConnectListingStatus>(["open", "full", "closed"]);

const CONNECT_REQUEST_STATUS_SET: ReadonlySet<ConnectRequestStatus> =
  new Set<ConnectRequestStatus>(["pending", "accepted", "rejected", "withdrawn"]);

const CONVERSATION_TYPE_SET: ReadonlySet<ConversationType> =
  new Set<ConversationType>(["direct", "event_group", "team_group"]);

const REPORT_TARGET_TYPE_SET: ReadonlySet<ReportTargetType> =
  new Set<ReportTargetType>([
    "user",
    "event",
    "community_post",
    "connect_listing",
    "conversation",
    "gallery_item",
  ]);

const REPORT_REASON_SET: ReadonlySet<ReportReason> = new Set<ReportReason>([
  "spam",
  "harassment",
  "inappropriate_content",
  "misleading_info",
  "scam_or_commercial",
  "impersonation",
  "other",
]);

const REPORT_PRIORITY_SET: ReadonlySet<ReportPriority> = new Set<ReportPriority>([
  "low",
  "medium",
  "high",
  "critical",
]);

const REPORT_STATUS_SET: ReadonlySet<ReportStatus> = new Set<ReportStatus>([
  "open",
  "investigating",
  "resolved",
  "dismissed",
]);

const MODERATION_ACTION_SET: ReadonlySet<ModerationActionType> =
  new Set<ModerationActionType>([
    "none",
    "warn_user",
    "suspend_user",
    "cancel_event",
    "close_listing",
    "delete_post",
    "delete_gallery_item",
  ]);

const AUDIT_CATEGORY_SET: ReadonlySet<AuditCategory> = new Set<AuditCategory>([
  "auth",
  "navigation",
  "event",
  "community",
  "connect",
  "chat",
  "profile",
  "media",
  "search",
  "report",
  "admin",
  "system",
]);

const AUDIT_SEVERITY_SET: ReadonlySet<AuditSeverity> = new Set<AuditSeverity>([
  "info",
  "warn",
  "critical",
]);

const AUDIT_TARGET_TYPE_SET: ReadonlySet<AuditTargetType> =
  new Set<AuditTargetType>([
    "user",
    "event",
    "community",
    "community_post",
    "connect_listing",
    "connect_request",
    "conversation",
    "message",
    "gallery_item",
    "report",
    "route",
    "system",
  ]);

function coerceEnum<T extends string>(
  value: string | null | undefined,
  allowed: ReadonlySet<T>,
  fallback: T,
): T {
  if (typeof value === "string") {
    if (allowed.has(value as T)) {
      return value as T;
    }
    const normalized = value.trim().toLowerCase();
    if (allowed.has(normalized as T)) {
      return normalized as T;
    }
  }
  return fallback;
}

function coerceOptionalEnum<T extends string>(
  value: string | null | undefined,
  allowed: ReadonlySet<T>,
): T | undefined {
  if (typeof value === "string" && allowed.has(value as T)) {
    return value as T;
  }
  return undefined;
}

function toStringArray(value: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function parseOpenToOptions(value: readonly string[] | null | undefined): OpenToOption[] {
  return toStringArray(value).filter((item): item is OpenToOption =>
    OPEN_TO_SET.has(item as OpenToOption),
  );
}

function parseSocialLinks(value: Record<string, unknown> | null | undefined): SocialLinks {
  if (!value || typeof value !== "object") {
    return {};
  }
  const raw: SocialLinks = {};
  if (typeof value.instagram === "string" && value.instagram.length > 0) {
    raw.instagram = value.instagram;
  }
  if (typeof value.line === "string" && value.line.length > 0) {
    raw.line = value.line;
  }
  if (typeof value.github === "string" && value.github.length > 0) {
    raw.github = value.github;
  }
  if (typeof value.linkedin === "string" && value.linkedin.length > 0) {
    raw.linkedin = value.linkedin;
  }
  if (typeof value.portfolio === "string" && value.portfolio.length > 0) {
    raw.portfolio = value.portfolio;
  }
  return sanitizeSocialLinks(raw);
}

function serializeSocialLinks(links: SocialLinks): Record<string, string> {
  const safe = sanitizeSocialLinks(links);
  const result: Record<string, string> = {};
  if (safe.instagram) result.instagram = safe.instagram;
  if (safe.line) result.line = safe.line;
  if (safe.github) result.github = safe.github;
  if (safe.linkedin) result.linkedin = safe.linkedin;
  if (safe.portfolio) result.portfolio = safe.portfolio;
  return result;
}

function parseClientContext(
  value: Record<string, unknown> | null | undefined,
): AuditClientContext | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const ctx: AuditClientContext = {};
  if (typeof value.viewport === "string" && value.viewport.length > 0) {
    ctx.viewport = value.viewport;
  }
  if (typeof value.userAgentShort === "string" && value.userAgentShort.length > 0) {
    ctx.userAgentShort = value.userAgentShort;
  }
  return Object.keys(ctx).length > 0 ? ctx : undefined;
}

function serializeClientContext(
  ctx: AuditClientContext | undefined,
): Record<string, unknown> {
  if (!ctx) {
    return {};
  }
  const out: Record<string, unknown> = {};
  if (ctx.viewport) out.viewport = ctx.viewport;
  if (ctx.userAgentShort) out.userAgentShort = ctx.userAgentShort;
  return out;
}

// ============================================================================
// Pure Entity Mappers: PostgreSQL Row (snake_case) <-> Domain Model (camelCase)
// ============================================================================

export function mapProfileRowToUserProfile(row: ProfileRow): UserProfile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email ?? "",
    avatarUrl: row.avatar_url,
    bio: row.bio ?? "",
    faculty: row.faculty ?? "",
    major: row.major ?? "",
    year: row.year,
    interests: toStringArray(row.interests),
    skills: toStringArray(row.skills),
    openTo: parseOpenToOptions(row.open_to),
    socialLinks: parseSocialLinks(row.social_links),
    preferredLocale: coerceEnum(row.preferred_locale, LOCALE_SET, "th"),
    role: coerceEnum(row.role, USER_ROLE_SET, "user"),
    moderationStatus: coerceEnum(row.moderation_status, MODERATION_STATUS_SET, "active"),
    showFollowLists: row.show_follow_lists ?? true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapUserProfilePatchToRow(
  patch: Partial<
    Pick<
      UserProfile,
      | "username"
      | "displayName"
      | "email"
      | "avatarUrl"
      | "bio"
      | "faculty"
      | "major"
      | "year"
      | "interests"
      | "skills"
      | "openTo"
      | "socialLinks"
      | "preferredLocale"
      | "showFollowLists"
    >
  > & { onboarded?: boolean },
): Partial<Omit<ProfileRow, "id" | "role" | "moderation_status" | "created_at" | "updated_at">> {
  const out: Partial<
    Omit<ProfileRow, "id" | "role" | "moderation_status" | "created_at" | "updated_at">
  > = {};

  if (patch.username !== undefined) out.username = patch.username;
  if (patch.displayName !== undefined) out.display_name = patch.displayName;
  if (patch.email !== undefined) out.email = patch.email;
  if (patch.avatarUrl !== undefined) out.avatar_url = patch.avatarUrl;
  if (patch.bio !== undefined) out.bio = patch.bio;
  if (patch.faculty !== undefined) out.faculty = patch.faculty;
  if (patch.major !== undefined) out.major = patch.major;
  if (patch.year !== undefined) out.year = patch.year;
  if (patch.interests !== undefined) out.interests = [...patch.interests];
  if (patch.skills !== undefined) out.skills = [...patch.skills];
  if (patch.openTo !== undefined) out.open_to = [...patch.openTo];
  if (patch.socialLinks !== undefined) {
    out.social_links = serializeSocialLinks(patch.socialLinks);
  }
  if (patch.preferredLocale !== undefined) {
    out.preferred_locale = patch.preferredLocale;
  }
  if (patch.onboarded !== undefined) out.onboarded = patch.onboarded;
  if (patch.showFollowLists !== undefined) {
    out.show_follow_lists = patch.showFollowLists;
  }

  return out;
}

export function mapGalleryItemRowToDomain(row: GalleryItemRow): GalleryItem {
  return {
    id: row.id,
    userId: row.user_id,
    imageUrl: row.image_url,
    caption: row.caption ?? "",
    tags: toStringArray(row.tags),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapGalleryItemToInsertRow(item: {
  userId: EntityId;
  imageUrl: string;
  caption: string;
  tags: string[];
}): Pick<GalleryItemRow, "user_id" | "image_url" | "caption" | "tags"> {
  return {
    user_id: item.userId,
    image_url: item.imageUrl,
    caption: item.caption,
    tags: [...item.tags],
  };
}

export function mapGalleryItemToUpdateRow(item: {
  imageUrl?: string;
  caption: string;
  tags: string[];
}): Partial<Pick<GalleryItemRow, "image_url" | "caption" | "tags">> {
  return {
    ...(item.imageUrl !== undefined ? { image_url: item.imageUrl } : {}),
    caption: item.caption,
    tags: [...item.tags],
  };
}

export function mapCommunityRowToDomain(row: CommunityRow): Community {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? "",
    category: coerceEnum(row.category, COMMUNITY_CATEGORY_SET, "other"),
    coverImageUrl: row.cover_image_url,
    memberCount: row.member_count,
    tags: toStringArray(row.tags),
    createdBy: row.created_by ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCommunityToInsertRow(input: {
  slug: string;
  name: string;
  description: string;
  category: CommunityCategory;
  coverImageUrl: string | null;
  tags: string[];
  createdBy: EntityId | null;
}): Pick<
  CommunityRow,
  "slug" | "name" | "description" | "category" | "cover_image_url" | "tags" | "created_by"
> {
  return {
    slug: input.slug,
    name: input.name,
    description: input.description,
    category: input.category,
    cover_image_url: input.coverImageUrl,
    tags: [...input.tags],
    created_by: input.createdBy,
  };
}

export function mapCommunityToUpdateRow(input: {
  name: string;
  description: string;
  category: CommunityCategory;
  coverImageUrl?: string | null;
  tags: string[];
}): Pick<
  CommunityRow,
  "name" | "description" | "category" | "cover_image_url" | "tags"
> {
  return {
    name: input.name,
    description: input.description,
    category: input.category,
    cover_image_url: input.coverImageUrl ?? null,
    tags: [...input.tags],
  };
}

export function mapCommunityMembershipRowToDomain(
  row: CommunityMembershipRow,
): CommunityMember {
  const role: CommunityMemberRole =
    row.role === "moderator" || row.role === "owner" ? "moderator" : "member";

  return {
    id: row.id,
    communityId: row.community_id,
    userId: row.user_id,
    role,
    joinedAt: row.joined_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCommunityMembershipToInsertRow(input: {
  communityId: EntityId;
  userId: EntityId;
  role?: CommunityMembershipDbRole;
}): Pick<CommunityMembershipRow, "community_id" | "user_id" | "role"> {
  return {
    community_id: input.communityId,
    user_id: input.userId,
    role: input.role ?? "member",
  };
}

export function mapCommunityPostRowToDomain(row: CommunityPostRow): CommunityPost {
  const arrayUrls = toStringArray(row.image_urls);
  const imageUrls =
    arrayUrls.length > 0 ? arrayUrls : row.image_url ? [row.image_url] : [];

  return {
    id: row.id,
    communityId: row.community_id,
    authorId: row.author_id,
    title: row.title ?? "",
    content: row.content,
    imageUrls,
    isPinned: row.is_pinned,
    likeCount: row.like_count,
    commentCount: row.comment_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCommunityPostToInsertRow(input: {
  communityId: EntityId;
  authorId: EntityId;
  title: string;
  content: string;
  imageUrls: string[];
  tags?: string[];
  isPinned?: boolean;
}): Pick<
  CommunityPostRow,
  "community_id" | "author_id" | "title" | "content" | "tags" | "image_url" | "image_urls" | "is_pinned"
> {
  const cleanUrls = [...input.imageUrls];
  return {
    community_id: input.communityId,
    author_id: input.authorId,
    title: input.title,
    content: input.content,
    tags: input.tags ? [...input.tags] : [],
    image_url: cleanUrls[0] ?? null,
    image_urls: cleanUrls,
    is_pinned: input.isPinned ?? false,
  };
}

export function mapCommunityPostToUpdateRow(input: {
  title: string;
  content: string;
  imageUrls: string[];
  isPinned?: boolean;
}): Pick<
  CommunityPostRow,
  "title" | "content" | "image_url" | "image_urls" | "is_pinned"
> {
  const cleanUrls = [...input.imageUrls];
  return {
    title: input.title,
    content: input.content,
    image_url: cleanUrls[0] ?? null,
    image_urls: cleanUrls,
    is_pinned: input.isPinned ?? false,
  };
}

export function mapConversationRowToDomain(row: ConversationRow): Conversation {
  const conversation: Conversation = {
    id: row.id,
    type: coerceEnum(row.type, CONVERSATION_TYPE_SET, "direct"),
    participantIds: toStringArray(row.participant_ids),
    lastMessageAt: row.last_message_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.title) {
    conversation.title = row.title;
  }
  if (row.reference_id) {
    conversation.referenceId = row.reference_id;
  }
  if (row.last_message_preview) {
    conversation.lastMessagePreview = row.last_message_preview;
  }
  return conversation;
}

export function mapConversationToInsertRow(input: {
  type: ConversationType;
  title?: string;
  referenceId?: EntityId;
  participantIds: EntityId[];
}): Pick<ConversationRow, "type" | "title" | "reference_id" | "participant_ids"> {
  return {
    type: input.type,
    title: input.title ?? null,
    reference_id: input.referenceId ?? null,
    participant_ids: [...input.participantIds],
  };
}

export function mapMessageRowToDomain(row: MessageRow): Message {
  const message: Message = {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    content: row.body ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    readByIds: toStringArray(row.read_by_ids),
  };
  if (row.image_url) {
    message.imageUrl = row.image_url;
  }
  return message;
}

export function mapMessageToInsertRow(input: {
  conversationId: EntityId;
  senderId: EntityId;
  content: string;
  imageUrl?: string;
  readByIds?: EntityId[];
}): Pick<MessageRow, "conversation_id" | "sender_id" | "body" | "image_url" | "read_by_ids"> {
  return {
    conversation_id: input.conversationId,
    sender_id: input.senderId,
    body: input.content,
    image_url: input.imageUrl ?? null,
    read_by_ids: input.readByIds ? [...input.readByIds] : [input.senderId],
  };
}

export function mapEventRowToDomain(row: EventRow): CampusEvent {
  const event: CampusEvent = {
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    mode: coerceEnum(row.mode, ACTIVITY_MODE_SET, "casual"),
    category: coerceEnum(row.category, EVENT_CATEGORY_SET, "other"),
    coverImageUrl: row.cover_image_url,
    startAt: row.start_at,
    endAt: row.end_at,
    location: row.location,
    facultyScope: row.faculty_scope || "all",
    maxParticipants: row.capacity,
    currentParticipantsCount: row.current_participants_count,
    hostId: row.host_id,
    status: coerceEnum(row.status, EVENT_STATUS_SET, "upcoming"),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.community_id) {
    event.communityId = row.community_id;
  }
  return event;
}

export function mapEventToInsertRow(input: {
  title: string;
  description: string;
  mode: ActivityMode;
  category: EventCategory;
  location: string;
  facultyScope: string;
  startAt: ISODateString;
  endAt: ISODateString;
  maxParticipants?: number | null;
  coverImageUrl?: string | null;
  tags?: string[];
  hostId: EntityId;
  communityId?: EntityId;
  groupConversationId?: EntityId;
}): Pick<
  EventRow,
  | "title"
  | "description"
  | "mode"
  | "category"
  | "location"
  | "faculty_scope"
  | "start_at"
  | "end_at"
  | "capacity"
  | "cover_image_url"
  | "tags"
  | "host_id"
  | "community_id"
  | "group_conversation_id"
> {
  return {
    title: input.title,
    description: input.description,
    mode: input.mode,
    category: input.category,
    location: input.location,
    faculty_scope: input.facultyScope || "all",
    start_at: input.startAt,
    end_at: input.endAt,
    capacity: input.maxParticipants ?? null,
    cover_image_url: input.coverImageUrl ?? null,
    tags: input.tags ? [...input.tags] : [],
    host_id: input.hostId,
    community_id: input.communityId ?? null,
    group_conversation_id: input.groupConversationId ?? null,
  };
}

export function mapEventToUpdateRow(input: {
  title: string;
  description: string;
  mode: ActivityMode;
  category: EventCategory;
  location: string;
  facultyScope: string;
  startAt: ISODateString;
  endAt: ISODateString;
  maxParticipants?: number | null;
  coverImageUrl?: string | null;
  communityId?: EntityId;
  status?: EventStatus;
}): Partial<
  Pick<
    EventRow,
    | "title"
    | "description"
    | "mode"
    | "category"
    | "location"
    | "faculty_scope"
    | "start_at"
    | "end_at"
    | "capacity"
    | "cover_image_url"
    | "community_id"
    | "status"
  >
> {
  return {
    title: input.title,
    description: input.description,
    mode: input.mode,
    category: input.category,
    location: input.location,
    faculty_scope: input.facultyScope || "all",
    start_at: input.startAt,
    end_at: input.endAt,
    capacity: input.maxParticipants ?? null,
    cover_image_url: input.coverImageUrl ?? null,
    community_id: input.communityId ?? null,
    ...(input.status !== undefined ? { status: input.status } : {}),
  };
}

export function mapEventRsvpRowToDomain(row: EventRsvpRow): EventParticipation {
  return {
    id: row.id,
    eventId: row.event_id,
    userId: row.user_id,
    status: coerceEnum(row.status, EVENT_RSVP_STATUS_SET, "going"),
    joinedAt: row.joined_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapEventRsvpToInsertRow(input: {
  eventId: EntityId;
  userId: EntityId;
  status: EventParticipationStatus;
}): Pick<EventRsvpRow, "event_id" | "user_id" | "status"> {
  return {
    event_id: input.eventId,
    user_id: input.userId,
    status: input.status,
  };
}

export function mapConnectListingRowToDomain(row: ConnectListingRow): ConnectListing {
  const roles = toStringArray(row.roles_needed);
  const listing: ConnectListing = {
    id: row.id,
    mode: coerceEnum(row.mode, ACTIVITY_MODE_SET, "casual"),
    title: row.title,
    description: row.description ?? "",
    category: coerceEnum(row.category, CONNECT_CATEGORY_SET, "other"),
    authorId: row.author_id,
    skillsNeeded: toStringArray(row.skills),
    workMode: coerceEnum(row.work_mode, WORK_MODE_SET, "hybrid"),
    maxSlots: row.max_slots,
    filledSlots: row.filled_slots,
    status: coerceEnum(row.status, CONNECT_LISTING_STATUS_SET, "open"),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (roles.length > 0) {
    listing.rolesNeeded = roles;
  }
  if (row.faculty_requirement) {
    listing.facultyRequirement = row.faculty_requirement;
  }
  if (row.location) {
    listing.location = row.location;
  }
  if (row.deadline_at) {
    listing.deadlineAt = row.deadline_at;
  }
  return listing;
}

export function mapConnectListingToInsertRow(input: {
  authorId: EntityId;
  mode: ActivityMode;
  category: ConnectCategory;
  title: string;
  description: string;
  workMode: WorkMode;
  location?: string;
  maxSlots: number;
  filledSlots?: number;
  rolesNeeded?: string[];
  skillsNeeded: string[];
  facultyRequirement?: string;
  deadlineAt?: ISODateString;
  status?: ConnectListingStatus;
}): Pick<
  ConnectListingRow,
  | "author_id"
  | "mode"
  | "category"
  | "title"
  | "description"
  | "work_mode"
  | "location"
  | "max_slots"
  | "filled_slots"
  | "roles_needed"
  | "skills"
  | "faculty_requirement"
  | "deadline_at"
  | "status"
> {
  return {
    author_id: input.authorId,
    mode: input.mode,
    category: input.category,
    title: input.title,
    description: input.description,
    work_mode: input.workMode,
    location: input.location ?? "",
    max_slots: input.maxSlots,
    filled_slots: input.filledSlots ?? 1,
    roles_needed: input.rolesNeeded ? [...input.rolesNeeded] : [],
    skills: [...input.skillsNeeded],
    faculty_requirement: input.facultyRequirement ?? null,
    deadline_at: input.deadlineAt ?? null,
    status: input.status ?? "open",
  };
}

export function mapConnectListingToUpdateRow(input: {
  mode: ActivityMode;
  category: ConnectCategory;
  title: string;
  description: string;
  workMode: WorkMode;
  location?: string;
  maxSlots: number;
  rolesNeeded?: string[];
  skillsNeeded: string[];
  facultyRequirement?: string;
  deadlineAt?: ISODateString;
  status: ConnectListingStatus;
}): Pick<
  ConnectListingRow,
  | "mode"
  | "category"
  | "title"
  | "description"
  | "work_mode"
  | "location"
  | "max_slots"
  | "roles_needed"
  | "skills"
  | "faculty_requirement"
  | "deadline_at"
  | "status"
> {
  return {
    mode: input.mode,
    category: input.category,
    title: input.title,
    description: input.description,
    work_mode: input.workMode,
    location: input.location ?? "",
    max_slots: input.maxSlots,
    roles_needed: input.rolesNeeded ? [...input.rolesNeeded] : [],
    skills: [...input.skillsNeeded],
    faculty_requirement: input.facultyRequirement ?? null,
    deadline_at: input.deadlineAt ?? null,
    status: input.status,
  };
}

export function mapConnectRequestRowToDomain(row: ConnectRequestRow): ConnectRequest {
  const request: ConnectRequest = {
    id: row.id,
    listingId: row.listing_id,
    requesterId: row.requester_id,
    message: row.message ?? "",
    status: coerceEnum(row.status, CONNECT_REQUEST_STATUS_SET, "pending"),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.role) {
    request.roleApplied = row.role;
  }
  return request;
}

export function mapConnectRequestToInsertRow(input: {
  listingId: EntityId;
  requesterId: EntityId;
  roleApplied?: string;
  message: string;
}): Pick<ConnectRequestRow, "listing_id" | "requester_id" | "role" | "message"> {
  return {
    listing_id: input.listingId,
    requester_id: input.requesterId,
    role: input.roleApplied ?? "",
    message: input.message,
  };
}

export function mapReportRowToDomain(row: ReportRow): ContentReport {
  const report: ContentReport = {
    id: row.id,
    reporterId: row.reporter_id,
    targetType: coerceEnum(row.target_type, REPORT_TARGET_TYPE_SET, "event"),
    targetId: row.target_id,
    targetLabel: row.target_label,
    reason: coerceEnum(row.reason, REPORT_REASON_SET, "other"),
    details: row.details,
    priority: coerceEnum(row.priority, REPORT_PRIORITY_SET, "medium"),
    status: coerceEnum(row.status, REPORT_STATUS_SET, "open"),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.target_owner_id) {
    report.targetOwnerId = row.target_owner_id;
  }
  const resolutionAction = coerceOptionalEnum(row.resolution_action, MODERATION_ACTION_SET);
  if (resolutionAction) {
    report.resolutionAction = resolutionAction;
  }
  if (row.admin_note) {
    report.adminNote = row.admin_note;
  }
  if (row.reviewed_by_id) {
    report.reviewedById = row.reviewed_by_id;
  }
  if (row.reviewed_at) {
    report.reviewedAt = row.reviewed_at;
  }
  return report;
}

export function mapReportToInsertRow(input: {
  reporterId: EntityId;
  targetType: ReportTargetType;
  targetId: EntityId;
  targetLabel: string;
  targetOwnerId?: EntityId;
  reason: ReportReason;
  details: string;
  priority?: ReportPriority;
}): Pick<
  ReportRow,
  | "reporter_id"
  | "target_type"
  | "target_id"
  | "target_label"
  | "target_owner_id"
  | "reason"
  | "details"
  | "priority"
> {
  return {
    reporter_id: input.reporterId,
    target_type: input.targetType,
    target_id: input.targetId,
    target_label: input.targetLabel,
    target_owner_id: input.targetOwnerId ?? null,
    reason: input.reason,
    details: input.details,
    priority: input.priority ?? "medium",
  };
}

export function mapAuditLogRowToDomain(row: AuditLogRow): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: row.id,
    timestamp: row.timestamp,
    category: coerceEnum(row.category, AUDIT_CATEGORY_SET, "system"),
    action: row.action,
    severity: coerceEnum(row.severity, AUDIT_SEVERITY_SET, "info"),
    actorId: row.actor_id,
  };
  if (row.actor_name) entry.actorName = row.actor_name;
  if (row.actor_faculty) entry.actorFaculty = row.actor_faculty;
  const targetType = coerceOptionalEnum(row.target_type, AUDIT_TARGET_TYPE_SET);
  if (targetType) entry.targetType = targetType;
  if (row.target_id) entry.targetId = row.target_id;
  if (row.target_label) entry.targetLabel = row.target_label;
  if (row.route) entry.route = row.route;
  const locale = coerceOptionalEnum(row.locale, LOCALE_SET);
  if (locale) entry.locale = locale;
  if (row.metadata && Object.keys(row.metadata).length > 0) {
    entry.metadata = row.metadata;
  }
  const clientContext = parseClientContext(row.client_context);
  if (clientContext) {
    entry.clientContext = clientContext;
  }
  return entry;
}

export function mapAuditLogToInsertRow(input: {
  category: AuditCategory;
  action: string;
  severity?: AuditSeverity;
  actorId: EntityId | null;
  actorName?: string;
  actorFaculty?: string;
  targetType?: AuditTargetType;
  targetId?: string;
  targetLabel?: string;
  route?: string;
  locale?: Locale;
  metadata?: Record<string, unknown>;
  clientContext?: AuditClientContext;
}): Omit<AuditLogRow, "id" | "timestamp"> {
  return {
    category: input.category,
    action: input.action,
    severity: input.severity ?? "info",
    actor_id: input.actorId,
    actor_name: input.actorName ?? null,
    actor_faculty: input.actorFaculty ?? null,
    target_type: input.targetType ?? null,
    target_id: input.targetId ?? null,
    target_label: input.targetLabel ?? null,
    route: input.route ?? null,
    locale: input.locale ?? null,
    metadata: input.metadata ?? {},
    client_context: serializeClientContext(input.clientContext),
  };
}

export function mapSystemSettingRowToDomain(row: SystemSettingRow): SystemSettingEntry {
  return {
    key: row.key,
    value: row.value,
    updatedAt: row.updated_at,
    updatedById: row.updated_by_id,
  };
}
