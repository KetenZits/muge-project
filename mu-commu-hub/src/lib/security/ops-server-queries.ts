import "server-only";

import {
  parseStorageUri,
  parseSupabasePublicUrl,
} from "@/lib/media/media-adapter";
import { writeServerAuditLog, type OpsSessionContext } from "@/lib/security/server-vault";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  mapAuditLogRowToDomain,
  mapReportRowToDomain,
  type AuditLogRow,
  type ReportRow,
} from "@/lib/supabase/mappers";
import type {
  AdminSidebarCounts,
  ListAuditLogsFilters,
  ListReportsFilters,
} from "@/services/contracts";
import { matchesAnyText, paginate } from "@/services/local/helpers";
import type {
  AdminOverviewStats,
  AuditCategory,
  AuditLogEntry,
  AuditSeverity,
  ContentReport,
  DailyTrendPoint,
  EntityId,
  KeyCountItem,
  ModerationActionType,
  PaginatedResult,
  ReportPriority,
  ReportReason,
  ReportTargetType,
  TopActiveUserStat,
  TopCommunityStat,
} from "@/types";

const ALL_AUDIT_CATEGORIES: readonly AuditCategory[] = [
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
];

const ALL_REPORT_REASONS: readonly ReportReason[] = [
  "spam",
  "harassment",
  "inappropriate_content",
  "misleading_info",
  "scam_or_commercial",
  "impersonation",
  "other",
];

const ALL_REPORT_TARGET_TYPES: readonly ReportTargetType[] = [
  "user",
  "event",
  "community_post",
  "connect_listing",
  "conversation",
  "gallery_item",
];

const ALL_REPORT_PRIORITIES: readonly ReportPriority[] = [
  "low",
  "medium",
  "high",
  "critical",
];

const PRIORITY_WEIGHT: Record<ReportPriority, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function toSortedKeyCounts(
  map: Map<string, number>,
  limit?: number,
): KeyCountItem[] {
  const arr = [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  return typeof limit === "number" ? arr.slice(0, limit) : arr;
}

function formatDayKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = typeof value === "string" ? value : JSON.stringify(value);
  // Neutralize spreadsheet CSV/DDE formula injection (Excel/Sheets/Calc)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildRfc4180Csv(
  headers: readonly string[],
  rows: readonly unknown[][],
): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return lines.join("\n");
}

/**
 * Best-effort server-side cleanup of a Supabase Storage object referenced by
 * either `storage://<bucket>/<path>` or a Supabase Storage public HTTPS URL.
 */
export async function deleteSupabaseStorageObjectServer(
  urlOrRef: string | null | undefined,
): Promise<void> {
  if (!urlOrRef) return;
  const target =
    parseStorageUri(urlOrRef) ?? parseSupabasePublicUrl(urlOrRef);
  if (!target) return;

  try {
    const admin = getSupabaseAdminClient();
    await admin.storage.from(target.bucket).remove([target.path]);
  } catch {
    // Non-blocking storage cleanup
  }
}

/**
 * Best-effort query of total stored object count and bytes across our 4 buckets
 * from Supabase's `storage.objects` schema, falling back cleanly to 0 if unavailable.
 */
async function estimateSupabaseStorageFootprint(): Promise<{
  totalObjects: number;
  totalBytes: number;
}> {
  try {
    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .schema("storage")
      .from("objects")
      .select("metadata")
      .in("bucket_id", ["avatars", "gallery", "event-covers", "chat-media"])
      .returns<{ metadata: Record<string, unknown> | null }[]>();

    if (error || !data) {
      return { totalObjects: 0, totalBytes: 0 };
    }

    let totalBytes = 0;
    for (const row of data) {
      const rawSize = row.metadata?.size;
      if (typeof rawSize === "number" && Number.isFinite(rawSize)) {
        totalBytes += rawSize;
      } else if (typeof rawSize === "string") {
        const parsed = Number(rawSize);
        if (Number.isFinite(parsed)) totalBytes += parsed;
      }
    }

    return {
      totalObjects: data.length,
      totalBytes,
    };
  } catch {
    return { totalObjects: 0, totalBytes: 0 };
  }
}

/**
 * Ultra-lightweight 3-query SQL HEAD count for Operations Console sidebar badges
 * (`activeReports`, `urgentReports`, `logs24h`). Zero row payloads transferred.
 */
export async function computeServerSidebarCounts(): Promise<AdminSidebarCounts> {
  const admin = getSupabaseAdminClient();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [activeReportsRes, urgentReportsRes, logs24hRes] = await Promise.all([
    admin
      .from("reports")
      .select("id", { count: "exact", head: true })
      .in("status", ["open", "investigating"]),
    admin
      .from("reports")
      .select("id", { count: "exact", head: true })
      .in("status", ["open", "investigating"])
      .in("priority", ["high", "critical"]),
    admin
      .from("audit_logs")
      .select("id", { count: "exact", head: true })
      .gte("timestamp", since24h),
  ]);

  return {
    activeReports: activeReportsRes.count ?? 0,
    urgentReports: urgentReportsRes.count ?? 0,
    logs24h: logs24hRes.count ?? 0,
  };
}

interface NarrowProfileStatsRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  faculty: string;
  year: number;
  role: string;
  moderation_status: string;
}

interface NarrowEventStatsRow {
  id: string;
  mode: string;
  category: string;
  status: string;
  capacity: number | null;
  current_participants_count: number;
  host_id: string;
}

interface NarrowEventRsvpStatsRow {
  event_id: string;
  user_id: string;
}

interface NarrowCommunityStatsRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  member_count: number;
}

interface NarrowMembershipStatsRow {
  community_id: string;
  user_id: string;
}

interface NarrowPostStatsRow {
  community_id: string;
  is_pinned: boolean;
}

interface NarrowListingStatsRow {
  mode: string;
  status: string;
}

interface NarrowRequestStatsRow {
  status: string;
}

interface NarrowConversationStatsRow {
  type: string;
}

interface NarrowReportStatsRow {
  status: string;
  priority: string;
  reason: string;
  target_type: string;
}

interface NarrowAuditLogStatsRow {
  timestamp: string;
  category: string;
  action: string;
  severity: string;
  actor_id: string | null;
  route: string | null;
  locale: string | null;
  target_label: string | null;
  metadata: Record<string, unknown> | null;
}

/**
 * Computes the complete `AdminOverviewStats` snapshot across PostgreSQL tables
 * using narrow column projections + SQL `head: true, count: 'exact'` queries
 * in a single `Promise.all` wave (eliminating full-table `SELECT *` dumps).
 */
export async function computeServerOverviewStats(
  rangeDays: 7 | 14 | 30 = 14,
): Promise<AdminOverviewStats> {
  const admin = getSupabaseAdminClient();

  const [
    profilesRes,
    galleryCountRes,
    eventsRes,
    rsvpsRes,
    communitiesRes,
    membershipsRes,
    postsRes,
    listingsRes,
    requestsRes,
    conversationsRes,
    totalMessagesCountRes,
    photoMessagesCountRes,
    logsRes,
    reportsRes,
    storageFootprint,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select(
        "id, username, display_name, avatar_url, faculty, year, role, moderation_status",
      )
      .returns<NarrowProfileStatsRow[]>(),
    admin.from("gallery_items").select("id", { count: "exact", head: true }),
    admin
      .from("events")
      .select(
        "id, mode, category, status, capacity, current_participants_count, host_id",
      )
      .returns<NarrowEventStatsRow[]>(),
    admin
      .from("event_rsvps")
      .select("event_id, user_id")
      .eq("status", "going")
      .returns<NarrowEventRsvpStatsRow[]>(),
    admin
      .from("communities")
      .select("id, slug, name, category, member_count")
      .returns<NarrowCommunityStatsRow[]>(),
    admin
      .from("community_memberships")
      .select("community_id, user_id")
      .returns<NarrowMembershipStatsRow[]>(),
    admin
      .from("community_posts")
      .select("community_id, is_pinned")
      .returns<NarrowPostStatsRow[]>(),
    admin
      .from("connect_listings")
      .select("mode, status")
      .returns<NarrowListingStatsRow[]>(),
    admin
      .from("connect_requests")
      .select("status")
      .returns<NarrowRequestStatsRow[]>(),
    admin
      .from("conversations")
      .select("type")
      .returns<NarrowConversationStatsRow[]>(),
    admin.from("messages").select("id", { count: "exact", head: true }),
    admin
      .from("messages")
      .select("id", { count: "exact", head: true })
      .not("image_url", "is", null),
    admin
      .from("audit_logs")
      .select(
        "timestamp, category, action, severity, actor_id, route, locale, target_label, metadata",
      )
      .order("timestamp", { ascending: false })
      .limit(5000)
      .returns<NarrowAuditLogStatsRow[]>(),
    admin
      .from("reports")
      .select("status, priority, reason, target_type")
      .returns<NarrowReportStatsRow[]>(),
    estimateSupabaseStorageFootprint(),
  ]);

  const users = profilesRes.data ?? [];
  const totalGalleryItems = galleryCountRes.count ?? 0;
  const events = eventsRes.data ?? [];
  const goingParticipations = rsvpsRes.data ?? [];
  const communities = communitiesRes.data ?? [];
  const communityMembers = membershipsRes.data ?? [];
  const communityPosts = postsRes.data ?? [];
  const connectListings = listingsRes.data ?? [];
  const connectRequests = requestsRes.data ?? [];
  const conversations = conversationsRes.data ?? [];
  const totalMessages = totalMessagesCountRes.count ?? 0;
  const photoMessages = photoMessagesCountRes.count ?? 0;
  const auditLogs = logsRes.data ?? [];
  const reports = reportsRes.data ?? [];

  const now = new Date();
  const nowMs = now.getTime();
  const ms24h = 24 * 60 * 60 * 1000;
  const ms7d = 7 * ms24h;

  const userById = new Map(users.map((u) => [u.id, u]));

  // 1. Users breakdown
  const facultyMap = new Map<string, number>();
  const yearMap = new Map<string, number>();
  let usersActive = 0;
  let usersWarned = 0;
  let usersSuspended = 0;
  const roleBreakdown = { admin: 0, personnel: 0, user: 0 };

  for (const u of users) {
    const st = u.moderation_status ?? "active";
    if (st === "suspended") usersSuspended++;
    else if (st === "warned") usersWarned++;
    else usersActive++;

    const role =
      u.role === "admin" || u.role === "personnel" ? u.role : "user";
    roleBreakdown[role]++;

    if (u.faculty) {
      facultyMap.set(u.faculty, (facultyMap.get(u.faculty) ?? 0) + 1);
    }
    const yearKey = `Year ${u.year}`;
    yearMap.set(yearKey, (yearMap.get(yearKey) ?? 0) + 1);
  }

  // 2. Events breakdown
  const eventCategoryMap = new Map<string, number>();
  let evCasual = 0;
  let evSerious = 0;
  let evUpcoming = 0;
  let evOngoing = 0;
  let evEnded = 0;
  let evCancelled = 0;
  let fillRateSum = 0;
  let cappedEventsCount = 0;

  for (const ev of events) {
    if (ev.mode === "casual") evCasual++;
    else evSerious++;

    if (ev.status === "upcoming") evUpcoming++;
    else if (ev.status === "ongoing") evOngoing++;
    else if (ev.status === "ended") evEnded++;
    else if (ev.status === "cancelled") evCancelled++;

    eventCategoryMap.set(
      ev.category,
      (eventCategoryMap.get(ev.category) ?? 0) + 1,
    );

    if (ev.capacity && ev.capacity > 0) {
      fillRateSum += Math.min(1, ev.current_participants_count / ev.capacity);
      cappedEventsCount++;
    }
  }

  const avgFillRate =
    cappedEventsCount > 0
      ? Math.round((fillRateSum / cappedEventsCount) * 100)
      : 0;

  // 3. Communities breakdown
  const communityCategoryMap = new Map<string, number>();
  for (const c of communities) {
    communityCategoryMap.set(
      c.category,
      (communityCategoryMap.get(c.category) ?? 0) + 1,
    );
  }

  const postsByCommunity = new Map<EntityId, number>();
  let pinnedPosts = 0;
  for (const p of communityPosts) {
    postsByCommunity.set(
      p.community_id,
      (postsByCommunity.get(p.community_id) ?? 0) + 1,
    );
    if (p.is_pinned) pinnedPosts++;
  }

  const facultiesByCommunity = new Map<EntityId, Set<string>>();
  for (const m of communityMembers) {
    const faculty = userById.get(m.user_id)?.faculty;
    if (!faculty) continue;
    const set = facultiesByCommunity.get(m.community_id) ?? new Set<string>();
    set.add(faculty);
    facultiesByCommunity.set(m.community_id, set);
  }

  const topCommunities: TopCommunityStat[] = [...communities]
    .sort((a, b) => b.member_count - a.member_count)
    .slice(0, 8)
    .map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      category: c.category as TopCommunityStat["category"],
      memberCount: c.member_count,
      postCount: postsByCommunity.get(c.id) ?? 0,
      facultyCount: facultiesByCommunity.get(c.id)?.size ?? 0,
    }));

  const multiFacultyCommunitiesCount = communities.filter(
    (c) => (facultiesByCommunity.get(c.id)?.size ?? 0) >= 2,
  ).length;

  // 4. Cross-faculty event participation metrics
  const facultiesByEvent = new Map<EntityId, Set<string>>();
  for (const ev of events) {
    const set = new Set<string>();
    const hostFaculty = userById.get(ev.host_id)?.faculty;
    if (hostFaculty) set.add(hostFaculty);
    facultiesByEvent.set(ev.id, set);
  }
  for (const ep of goingParticipations) {
    const faculty = userById.get(ep.user_id)?.faculty;
    if (!faculty) continue;
    const set = facultiesByEvent.get(ep.event_id) ?? new Set<string>();
    set.add(faculty);
    facultiesByEvent.set(ep.event_id, set);
  }
  const crossFacultyEventsCount = events.filter(
    (ev) => (facultiesByEvent.get(ev.id)?.size ?? 0) >= 2,
  ).length;
  const crossFacultyEventParticipationRate =
    events.length > 0
      ? Math.round((crossFacultyEventsCount / events.length) * 100)
      : 0;

  // 5. Connect breakdown
  let clCasual = 0;
  let clSerious = 0;
  let clOpen = 0;
  let clFull = 0;
  let clClosed = 0;
  for (const cl of connectListings) {
    if (cl.mode === "casual") clCasual++;
    else clSerious++;
    if (cl.status === "open") clOpen++;
    else if (cl.status === "full") clFull++;
    else clClosed++;
  }

  let reqAccepted = 0;
  let reqPending = 0;
  let reqRejected = 0;
  let reqWithdrawn = 0;
  for (const cr of connectRequests) {
    if (cr.status === "accepted") reqAccepted++;
    else if (cr.status === "pending") reqPending++;
    else if (cr.status === "rejected") reqRejected++;
    else if (cr.status === "withdrawn") reqWithdrawn++;
  }

  // 6. Chat breakdown
  let directConvs = 0;
  let eventGroupConvs = 0;
  let teamGroupConvs = 0;
  for (const conv of conversations) {
    if (conv.type === "direct") directConvs++;
    else if (conv.type === "event_group") eventGroupConvs++;
    else teamGroupConvs++;
  }

  // 7. Reports breakdown
  const reportsByReason = Object.fromEntries(
    ALL_REPORT_REASONS.map((r) => [r, 0]),
  ) as Record<ReportReason, number>;
  const reportsByTargetType = Object.fromEntries(
    ALL_REPORT_TARGET_TYPES.map((t) => [t, 0]),
  ) as Record<ReportTargetType, number>;
  const reportsByPriority = Object.fromEntries(
    ALL_REPORT_PRIORITIES.map((p) => [p, 0]),
  ) as Record<ReportPriority, number>;

  let repOpen = 0;
  let repInvestigating = 0;
  let repResolved = 0;
  let repDismissed = 0;
  let highOrCriticalOpen = 0;

  for (const rep of reports) {
    if (rep.status === "open") repOpen++;
    else if (rep.status === "investigating") repInvestigating++;
    else if (rep.status === "resolved") repResolved++;
    else repDismissed++;

    if (
      (rep.status === "open" || rep.status === "investigating") &&
      (rep.priority === "high" || rep.priority === "critical")
    ) {
      highOrCriticalOpen++;
    }

    const rKey = rep.reason as ReportReason;
    if (rKey in reportsByReason) reportsByReason[rKey]++;
    const tKey = rep.target_type as ReportTargetType;
    if (tKey in reportsByTargetType) reportsByTargetType[tKey]++;
    const pKey = rep.priority as ReportPriority;
    if (pKey in reportsByPriority) reportsByPriority[pKey]++;
  }

  // 8. Audit logs & daily trends
  const logsByCategory = Object.fromEntries(
    ALL_AUDIT_CATEGORIES.map((c) => [c, 0]),
  ) as Record<AuditCategory, number>;
  const logsBySeverity: Record<AuditSeverity, number> = {
    info: 0,
    warn: 0,
    critical: 0,
  };
  const localeSplit = { th: 0, en: 0 };
  const routeCounts = new Map<string, number>();
  const searchCounts = new Map<string, number>();
  const actorActionCounts = new Map<string, number>();

  const trendMap = new Map<string, DailyTrendPoint>();
  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * ms24h);
    const key = formatDayKey(d);
    trendMap.set(key, {
      date: key,
      pageViews: 0,
      eventsCreated: 0,
      rsvps: 0,
      posts: 0,
      messages: 0,
      listings: 0,
      reports: 0,
      totalActions: 0,
    });
  }

  let logsLast24h = 0;
  let logsLast7d = 0;

  for (const log of auditLogs) {
    const tsMs = Date.parse(log.timestamp);
    if (!Number.isNaN(tsMs)) {
      const delta = nowMs - tsMs;
      if (delta <= ms24h && delta >= -60_000) logsLast24h++;
      if (delta <= ms7d && delta >= -60_000) logsLast7d++;

      const dayBucket = trendMap.get(formatDayKey(new Date(tsMs)));
      if (dayBucket) {
        dayBucket.totalActions++;
        if (log.action === "navigation.page_view") dayBucket.pageViews++;
        else if (log.action === "event.create") dayBucket.eventsCreated++;
        else if (
          log.action === "event.rsvp.join" ||
          log.action === "event.rsvp.cancel"
        ) {
          dayBucket.rsvps++;
        } else if (log.action === "community.post.create") {
          dayBucket.posts++;
        } else if (log.action === "chat.message.send") {
          dayBucket.messages++;
        } else if (log.action === "connect.listing.create") {
          dayBucket.listings++;
        } else if (log.action === "report.submit") {
          dayBucket.reports++;
        }
      }
    }

    const cat = log.category as AuditCategory;
    if (cat in logsByCategory) logsByCategory[cat]++;
    const sev = log.severity as AuditSeverity;
    if (sev in logsBySeverity) logsBySeverity[sev]++;

    if (log.locale === "en") localeSplit.en++;
    else localeSplit.th++;

    if (log.action === "navigation.page_view" && log.route) {
      const baseRoute = log.route.split("?")[0] || "/";
      if (!baseRoute.startsWith("/wingardiumleviosa")) {
        routeCounts.set(baseRoute, (routeCounts.get(baseRoute) ?? 0) + 1);
      }
    }

    if (log.action === "search.query") {
      const rawQ =
        typeof log.metadata?.query === "string"
          ? log.metadata.query
          : log.target_label;
      const cleanQ = rawQ?.trim().toLocaleLowerCase();
      if (cleanQ) {
        searchCounts.set(cleanQ, (searchCounts.get(cleanQ) ?? 0) + 1);
      }
    }

    if (log.actor_id && userById.has(log.actor_id)) {
      actorActionCounts.set(
        log.actor_id,
        (actorActionCounts.get(log.actor_id) ?? 0) + 1,
      );
    }
  }

  const topActiveUsers: TopActiveUserStat[] = [...actorActionCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([uid, actionCount]) => {
      const u = userById.get(uid)!;
      const standing =
        u.moderation_status === "suspended" || u.moderation_status === "warned"
          ? u.moderation_status
          : "active";
      return {
        id: u.id,
        username: u.username,
        displayName: u.display_name,
        avatarUrl: u.avatar_url,
        faculty: u.faculty ?? "",
        year: u.year,
        actionCount,
        moderationStatus: standing,
      };
    });

  return {
    generatedAt: now.toISOString(),
    rangeDays,
    users: {
      total: users.length,
      active: usersActive,
      warned: usersWarned,
      suspended: usersSuspended,
      roleBreakdown,
      byFaculty: toSortedKeyCounts(facultyMap),
      byYear: toSortedKeyCounts(yearMap),
    },
    events: {
      total: events.length,
      casual: evCasual,
      serious: evSerious,
      upcoming: evUpcoming,
      ongoing: evOngoing,
      ended: evEnded,
      cancelled: evCancelled,
      totalRsvps: goingParticipations.length,
      avgFillRate,
      byCategory: toSortedKeyCounts(eventCategoryMap),
    },
    communities: {
      total: communities.length,
      totalMemberships: communityMembers.length,
      totalPosts: communityPosts.length,
      pinnedPosts,
      byCategory: toSortedKeyCounts(communityCategoryMap),
    },
    connect: {
      totalListings: connectListings.length,
      casual: clCasual,
      serious: clSerious,
      open: clOpen,
      full: clFull,
      closed: clClosed,
      totalRequests: connectRequests.length,
      acceptedRequests: reqAccepted,
      pendingRequests: reqPending,
      rejectedRequests: reqRejected,
      withdrawnRequests: reqWithdrawn,
    },
    chat: {
      totalConversations: conversations.length,
      directConversations: directConvs,
      eventGroupConversations: eventGroupConvs,
      teamGroupConversations: teamGroupConvs,
      totalMessages,
      photoMessages,
    },
    media: {
      totalGalleryItems,
      totalMediaBlobs: storageFootprint.totalObjects,
      estimatedStorageBytes: storageFootprint.totalBytes,
    },
    reports: {
      total: reports.length,
      open: repOpen,
      investigating: repInvestigating,
      resolved: repResolved,
      dismissed: repDismissed,
      highOrCriticalOpen,
      byReason: reportsByReason,
      byTargetType: reportsByTargetType,
      byPriority: reportsByPriority,
    },
    logs: {
      total: auditLogs.length,
      last24h: logsLast24h,
      last7d: logsLast7d,
      byCategory: logsByCategory,
      bySeverity: logsBySeverity,
      localeSplit,
      topRoutes: toSortedKeyCounts(routeCounts, 8),
      topSearchQueries: toSortedKeyCounts(searchCounts, 8),
    },
    dailyTrends: [...trendMap.values()],
    topCommunities,
    topActiveUsers,
    crossFacultyMetrics: {
      crossFacultyEventParticipationRate,
      crossFacultyEventsCount,
      multiFacultyCommunitiesCount,
      uniqueFacultiesRepresented: facultyMap.size,
    },
  };
}

const AUDIT_LOG_COLUMNS =
  "id, timestamp, category, action, severity, actor_id, actor_name, actor_faculty, target_type, target_id, target_label, route, locale, metadata, client_context";

/**
 * Indexed PostgreSQL query for `audit_logs` supporting all `ListAuditLogsFilters`.
 * Uses true SQL `.range()` + `{ count: "exact" }` when paginated without free-text
 * search (99% of calls, transferring 20–25 rows instead of 2,000).
 */
export async function queryServerAuditLogs(
  filters?: ListAuditLogsFilters,
  options?: { unpaginated?: boolean },
): Promise<{ all: AuditLogEntry[]; paginated: PaginatedResult<AuditLogEntry> }> {
  const admin = getSupabaseAdminClient();
  const q = filters?.q?.trim() ?? "";
  const page = Math.max(1, Math.floor(filters?.page ?? 1));
  const pageSize = Math.max(1, Math.min(100, Math.floor(filters?.pageSize ?? 25)));
  const useSqlPagination = !options?.unpaginated && q.length === 0;

  let queryBuilder = admin
    .from("audit_logs")
    .select(AUDIT_LOG_COLUMNS, useSqlPagination ? { count: "exact" } : undefined)
    .order("timestamp", { ascending: false });

  if (filters?.category && filters.category !== "all") {
    queryBuilder = queryBuilder.eq("category", filters.category);
  }
  if (filters?.severity && filters.severity !== "all") {
    queryBuilder = queryBuilder.eq("severity", filters.severity);
  }
  if (filters?.actorId && filters.actorId !== "all") {
    queryBuilder = queryBuilder.eq("actor_id", filters.actorId);
  }
  if (filters?.from) {
    const fromMs = Date.parse(filters.from);
    if (!Number.isNaN(fromMs)) {
      queryBuilder = queryBuilder.gte(
        "timestamp",
        new Date(fromMs).toISOString(),
      );
    }
  }
  if (filters?.to) {
    const toMs = Date.parse(filters.to);
    if (!Number.isNaN(toMs)) {
      queryBuilder = queryBuilder.lte("timestamp", new Date(toMs).toISOString());
    }
  }

  if (useSqlPagination) {
    const offset = (page - 1) * pageSize;
    const { data, count, error } = await queryBuilder
      .range(offset, offset + pageSize - 1)
      .returns<AuditLogRow[]>();
    if (error) {
      throw new Error(error.message || "Could not load audit logs.");
    }

    const items = (data ?? []).map(mapAuditLogRowToDomain);
    const total = count ?? offset + items.length;
    return {
      all: items,
      paginated: {
        items,
        total,
        page,
        pageSize,
        hasMore: offset + items.length < total,
      },
    };
  }

  const { data, error } = await queryBuilder.limit(2000).returns<AuditLogRow[]>();
  if (error) {
    throw new Error(error.message || "Could not load audit logs.");
  }

  let rows = (data ?? []).map(mapAuditLogRowToDomain);

  if (q) {
    rows = rows.filter((l) =>
      matchesAnyText(
        [
          l.id,
          l.action,
          l.category,
          l.actorId,
          l.actorName,
          l.actorFaculty,
          l.targetId,
          l.targetLabel,
          l.route,
          l.metadata ? JSON.stringify(l.metadata) : undefined,
        ],
        q,
      ),
    );
  }

  const paginated = options?.unpaginated
    ? paginate(rows, { page: 1, pageSize: Math.max(1, rows.length) })
    : paginate(rows, { page, pageSize });

  return { all: rows, paginated };
}

/** Indexed PostgreSQL query for `reports` supporting all `ListReportsFilters`. */
export async function queryServerReports(
  filters?: ListReportsFilters,
): Promise<ContentReport[]> {
  const admin = getSupabaseAdminClient();
  let queryBuilder = admin
    .from("reports")
    .select("*")
    .order("created_at", { ascending: false });

  if (filters?.status && filters.status !== "all") {
    queryBuilder = queryBuilder.eq("status", filters.status);
  }
  if (filters?.priority && filters.priority !== "all") {
    queryBuilder = queryBuilder.eq("priority", filters.priority);
  }
  if (filters?.targetType && filters.targetType !== "all") {
    queryBuilder = queryBuilder.eq("target_type", filters.targetType);
  }
  if (filters?.reason && filters.reason !== "all") {
    queryBuilder = queryBuilder.eq("reason", filters.reason);
  }

  const { data, error } = await queryBuilder.returns<ReportRow[]>();
  if (error) {
    throw new Error(error.message || "Could not load moderation reports.");
  }

  let rows = (data ?? []).map(mapReportRowToDomain);

  const q = filters?.q?.trim() ?? "";
  if (q) {
    rows = rows.filter((r) =>
      matchesAnyText(
        [
          r.id,
          r.targetId,
          r.targetLabel,
          r.details,
          r.adminNote,
          r.reporterId,
          r.targetOwnerId,
          r.reason,
        ],
        q,
      ),
    );
  }

  // Open/investigating prioritized by severity & recency; resolved/dismissed newest first
  rows.sort((a, b) => {
    const aActive = a.status === "open" || a.status === "investigating" ? 1 : 0;
    const bActive = b.status === "open" || b.status === "investigating" ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    if (aActive === 1) {
      const pDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      if (pDiff !== 0) return pDiff;
    }
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });

  if (
    typeof filters?.limit === "number" &&
    Number.isFinite(filters.limit) &&
    filters.limit > 0
  ) {
    rows = rows.slice(0, Math.floor(filters.limit));
  }

  return rows;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResolvedReportTargetResult =
  | {
      ok: true;
      targetOwnerId: string | null;
      targetLabel: string;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
    };

/**
 * Authoritatively resolves a report target against PostgreSQL via `service_role`
 * so callers can NEVER spoof `targetOwnerId` or `targetLabel` to frame another user.
 */
export async function resolveAuthoritativeReportTarget(
  targetType: ReportTargetType,
  targetId: string,
  options?: { requesterId?: string },
): Promise<ResolvedReportTargetResult> {
  const cleanId = targetId.trim();
  if (!UUID_REGEX.test(cleanId)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_TARGET",
      message: "Invalid report target identifier.",
    };
  }

  const admin = getSupabaseAdminClient();

  if (targetType === "user") {
    const { data } = await admin
      .from("profiles")
      .select("id, username, display_name")
      .eq("id", cleanId)
      .maybeSingle<{ id: string; username: string; display_name: string }>();

    if (!data) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Reported student profile was not found.",
      };
    }

    return {
      ok: true,
      targetOwnerId: data.id,
      targetLabel: `${data.display_name} (@${data.username})`.slice(0, 180),
    };
  }

  if (targetType === "event") {
    const { data } = await admin
      .from("events")
      .select("id, title, host_id")
      .eq("id", cleanId)
      .maybeSingle<{ id: string; title: string; host_id: string }>();

    if (!data) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Reported event was not found.",
      };
    }

    return {
      ok: true,
      targetOwnerId: data.host_id,
      targetLabel: (data.title || "Campus event").slice(0, 180),
    };
  }

  if (targetType === "community_post") {
    const { data } = await admin
      .from("community_posts")
      .select("id, title, author_id")
      .eq("id", cleanId)
      .maybeSingle<{ id: string; title: string | null; author_id: string }>();

    if (!data) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Reported community post was not found.",
      };
    }

    return {
      ok: true,
      targetOwnerId: data.author_id,
      targetLabel: (data.title?.trim() || "Community post").slice(0, 180),
    };
  }

  if (targetType === "connect_listing") {
    const { data } = await admin
      .from("connect_listings")
      .select("id, title, author_id")
      .eq("id", cleanId)
      .maybeSingle<{ id: string; title: string; author_id: string }>();

    if (!data) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Reported Connect listing was not found.",
      };
    }

    return {
      ok: true,
      targetOwnerId: data.author_id,
      targetLabel: (data.title || "Connect listing").slice(0, 180),
    };
  }

  if (targetType === "gallery_item") {
    const { data } = await admin
      .from("gallery_items")
      .select("id, caption, user_id")
      .eq("id", cleanId)
      .maybeSingle<{ id: string; caption: string | null; user_id: string }>();

    if (!data) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Reported gallery photo was not found.",
      };
    }

    return {
      ok: true,
      targetOwnerId: data.user_id,
      targetLabel: (data.caption?.trim() || "Gallery photo").slice(0, 180),
    };
  }

  if (targetType === "conversation") {
    const { data } = await admin
      .from("conversations")
      .select("id, type, title, participant_ids, reference_id")
      .eq("id", cleanId)
      .maybeSingle<{
        id: string;
        type: string;
        title: string | null;
        participant_ids: string[] | null;
        reference_id: string | null;
      }>();

    const participants = Array.isArray(data?.participant_ids)
      ? data.participant_ids
      : [];

    // Do not leak whether a private conversation UUID exists to non-participants
    if (
      !data ||
      (options?.requesterId && !participants.includes(options.requesterId))
    ) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Reported conversation was not found.",
      };
    }

    let ownerId: string | null = null;
    if (data.type === "direct" && options?.requesterId) {
      ownerId = participants.find((pid) => pid !== options.requesterId) ?? null;
    } else if (data.type === "event_group" && data.reference_id) {
      const { data: ev } = await admin
        .from("events")
        .select("host_id")
        .eq("id", data.reference_id)
        .maybeSingle<{ host_id: string }>();
      ownerId = ev?.host_id ?? null;
    } else if (data.type === "team_group" && data.reference_id) {
      const { data: listing } = await admin
        .from("connect_listings")
        .select("author_id")
        .eq("id", data.reference_id)
        .maybeSingle<{ author_id: string }>();
      ownerId = listing?.author_id ?? null;
    }

    return {
      ok: true,
      targetOwnerId: ownerId,
      targetLabel: (
        data.title?.trim() ||
        (data.type === "direct" ? "Direct conversation" : "Group conversation")
      ).slice(0, 180),
    };
  }

  return {
    ok: false,
    status: 400,
    code: "INVALID_TARGET",
    message: "Unsupported report target type.",
  };
}

export type ServerModerationOutcome =
  | {
      ok: true;
      applied: boolean;
      targetLabel: string;
      summary: string;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
    };

/**
 * Shared server-side moderation executor enforcing non-self checks,
 * authoritative owner re-verification, personnel-cannot-moderate-admin
 * hierarchy guards, and Storage cleanup.
 */
export async function executeServerModerationAction(params: {
  session: OpsSessionContext;
  targetType: ReportTargetType;
  targetId: string;
  targetOwnerId?: string | null;
  action: ModerationActionType;
  route: string;
  reportId?: string;
}): Promise<ServerModerationOutcome> {
  const { session, targetType, targetId, targetOwnerId, action, route, reportId } =
    params;
  if (action === "none") {
    return {
      ok: true,
      applied: false,
      targetLabel: targetId,
      summary: "No action applied.",
    };
  }

  const admin = getSupabaseAdminClient();

  if (action === "warn_user" || action === "suspend_user") {
    // Re-derive the authoritative owner from the target table whenever the target
    // still exists; fall back to stored `targetOwnerId` only if the content was
    // already deleted before sanctioning its owner.
    let resolvedUserId: string | null = null;
    if (targetType === "user") {
      resolvedUserId = targetId;
    } else {
      const authoritative = await resolveAuthoritativeReportTarget(
        targetType,
        targetId,
      );
      if (authoritative.ok && authoritative.targetOwnerId) {
        resolvedUserId = authoritative.targetOwnerId;
      } else {
        resolvedUserId = targetOwnerId ?? null;
      }
    }
    if (!resolvedUserId) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Target user not found.",
      };
    }

    if (resolvedUserId === session.userId) {
      return {
        ok: false,
        status: 403,
        code: "SELF_MODERATION_FORBIDDEN",
        message: "You cannot warn or suspend your own account.",
      };
    }

    const { data: targetProfile } = await admin
      .from("profiles")
      .select("id, username, display_name, role")
      .eq("id", resolvedUserId)
      .maybeSingle<{
        id: string;
        username: string;
        display_name: string;
        role: string;
      }>();

    if (!targetProfile) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Target user not found.",
      };
    }

    if (session.role === "personnel" && targetProfile.role === "admin") {
      await writeServerAuditLog({
        category: "admin",
        action: "admin.access.denied",
        severity: "warn",
        actorId: session.userId,
        actorName: session.profile.displayName,
        actorFaculty: session.profile.faculty,
        targetType: "user",
        targetId: targetProfile.id,
        targetLabel: `${targetProfile.display_name} (@${targetProfile.username})`,
        route,
        metadata: {
          attemptedAction: action,
          ...(reportId ? { reportId } : {}),
          actorRole: session.role,
          targetRole: "admin",
        },
      });
      return {
        ok: false,
        status: 403,
        code: "ROLE_HIERARCHY_FORBIDDEN",
        message: "Personnel cannot warn or suspend an Admin account.",
      };
    }

    const nextStatus = action === "suspend_user" ? "suspended" : "warned";
    const { error } = await admin
      .from("profiles")
      .update({ moderation_status: nextStatus })
      .eq("id", resolvedUserId);

    if (error) {
      console.error("[MU Connect Ops] moderate_user failed:", error);
      return {
        ok: false,
        status: 500,
        code: "MODERATION_ERROR",
        message: "Could not update user standing.",
      };
    }

    return {
      ok: true,
      applied: true,
      targetLabel: `${targetProfile.display_name} (@${targetProfile.username})`,
      summary: `User marked as ${nextStatus}.`,
    };
  }

  if (action === "cancel_event") {
    const { data: ev } = await admin
      .from("events")
      .select("id, title")
      .eq("id", targetId)
      .maybeSingle<{ id: string; title: string }>();

    if (!ev) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Target event not found.",
      };
    }

    const { error } = await admin
      .from("events")
      .update({ status: "cancelled" })
      .eq("id", targetId);

    if (error) {
      console.error("[MU Connect Ops] cancel_event failed:", error);
      return {
        ok: false,
        status: 500,
        code: "MODERATION_ERROR",
        message: "Could not cancel event.",
      };
    }

    return {
      ok: true,
      applied: true,
      targetLabel: ev.title,
      summary: "Event marked as cancelled.",
    };
  }

  if (action === "close_listing") {
    const { data: listing } = await admin
      .from("connect_listings")
      .select("id, title")
      .eq("id", targetId)
      .maybeSingle<{ id: string; title: string }>();

    if (!listing) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Target listing not found.",
      };
    }

    const { error } = await admin
      .from("connect_listings")
      .update({ status: "closed" })
      .eq("id", targetId);

    if (error) {
      console.error("[MU Connect Ops] close_listing failed:", error);
      return {
        ok: false,
        status: 500,
        code: "MODERATION_ERROR",
        message: "Could not close listing.",
      };
    }

    return {
      ok: true,
      applied: true,
      targetLabel: listing.title,
      summary: "Connect listing marked as closed.",
    };
  }

  if (action === "delete_post") {
    const { data: post } = await admin
      .from("community_posts")
      .select("id, title, image_url, image_urls")
      .eq("id", targetId)
      .maybeSingle<{
        id: string;
        title: string;
        image_url: string | null;
        image_urls: string[] | null;
      }>();

    if (!post) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Target community post not found.",
      };
    }

    const { error } = await admin
      .from("community_posts")
      .delete()
      .eq("id", targetId);

    if (error) {
      console.error("[MU Connect Ops] delete_post failed:", error);
      return {
        ok: false,
        status: 500,
        code: "MODERATION_ERROR",
        message: "Could not delete community post.",
      };
    }

    // Best-effort cleanup of post images from Storage
    const urls = new Set<string>([
      ...(post.image_urls ?? []),
      ...(post.image_url ? [post.image_url] : []),
    ]);
    await Promise.all(
      [...urls].map((u) => deleteSupabaseStorageObjectServer(u)),
    );

    return {
      ok: true,
      applied: true,
      targetLabel: post.title || post.id,
      summary: "Community post removed.",
    };
  }

  if (action === "delete_gallery_item") {
    const { data: item } = await admin
      .from("gallery_items")
      .select("id, caption, image_url")
      .eq("id", targetId)
      .maybeSingle<{ id: string; caption: string; image_url: string }>();

    if (!item) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Target gallery item not found.",
      };
    }

    const { error } = await admin
      .from("gallery_items")
      .delete()
      .eq("id", targetId);

    if (error) {
      console.error("[MU Connect Ops] delete_gallery_item failed:", error);
      return {
        ok: false,
        status: 500,
        code: "MODERATION_ERROR",
        message: "Could not delete gallery item.",
      };
    }

    await deleteSupabaseStorageObjectServer(item.image_url);

    return {
      ok: true,
      applied: true,
      targetLabel: item.caption || item.id,
      summary: "Gallery item removed.",
    };
  }

  return {
    ok: true,
    applied: false,
    targetLabel: targetId,
    summary: "No action applied.",
  };
}
