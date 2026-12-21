import { deleteImageBlob, isBlobDbUri } from "@/lib/db/media-store";
import { getV7Db } from "@/lib/db/v7-db";
import { getActiveDemoUserId } from "@/lib/db/v7-session";
import {
  ALLOWED_CONSOLE_TIMEOUT_MINUTES,
  CONSOLE_LOCKOUT_SECONDS,
  CONSOLE_SECURITY_SETTING_KEY,
  DEFAULT_CONSOLE_TIMEOUT_MINUTES,
  MAX_CONSOLE_FAILED_ATTEMPTS,
  clearConsoleUnlockSession,
  hashPasscode,
  readConsoleUnlockSession,
  writeConsoleUnlockSession,
} from "@/lib/security/console-crypto";
import {
  buildDefaultConsoleSecurityConfig,
  ensureSeeded,
} from "@/lib/seed/v7-seed";
import type {
  AdminExportKind,
  AdminExportPayload,
  AdminModerationContentSnapshot,
  AdminModerationEventRow,
  AdminModerationGalleryRow,
  AdminModerationListingRow,
  AdminModerationPostRow,
  AdminModerationUserRow,
  AdminSidebarCounts,
  ExportDatasetOptions,
  IAdminService,
  ListAuditLogsFilters,
  ModerateContentResult,
  RecordAuditLogInput,
  ReportTargetPreview,
  UpdateConsoleSecurityInput,
  UpdateConsoleSecurityResult,
  VerifyConsolePasswordResult,
} from "@/services/contracts";
import type {
  AdminOverviewStats,
  ApiResponse,
  AuditCategory,
  AuditLogEntry,
  AuditSeverity,
  ConsoleGateStatus,
  ConsoleSecurityConfig,
  ConsoleUnlockSession,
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
  UserProfile,
  UserRole,
} from "@/types";
import { recordAuditLogSafe, writeAuditLog } from "./audit-writer";
import { useOpsCacheStore } from "@/stores/ops-cache-store";
import {
  fail,
  handleServiceError,
  matchesAnyText,
  ok,
  paginate,
} from "./helpers";
import {
  getEffectiveUserRole,
  isStaffRole,
  requireAdminActor,
  requireStaffActor,
  resolveActorProfile,
} from "./rbac-helper";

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

function toSortedKeyCounts(map: Map<string, number>, limit?: number): KeyCountItem[] {
  const arr = [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  return typeof limit === "number" ? arr.slice(0, limit) : arr;
}

function formatDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = typeof value === "string" ? value : JSON.stringify(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(headers: readonly string[], rows: readonly unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return lines.join("\n");
}

function isValidConsoleSecurityConfig(
  raw: unknown,
): raw is ConsoleSecurityConfig {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Partial<ConsoleSecurityConfig>;
  return (
    typeof obj.passwordHash === "string" &&
    obj.passwordHash.length > 0 &&
    typeof obj.passwordUpdatedAt === "string" &&
    typeof obj.sessionTimeoutMinutes === "number" &&
    typeof obj.failedAttempts === "number"
  );
}

async function loadOrInitConsoleSecurityConfig(): Promise<ConsoleSecurityConfig> {
  const db = getV7Db();
  const row = await db.systemSettings.get(CONSOLE_SECURITY_SETTING_KEY);
  if (row && isValidConsoleSecurityConfig(row.value)) {
    return {
      ...row.value,
      lockedUntil:
        typeof row.value.lockedUntil === "string" ? row.value.lockedUntil : null,
      updatedByUserId:
        typeof row.value.updatedByUserId === "string"
          ? row.value.updatedByUserId
          : null,
      sessionTimeoutMinutes:
        row.value.sessionTimeoutMinutes > 0
          ? row.value.sessionTimeoutMinutes
          : DEFAULT_CONSOLE_TIMEOUT_MINUTES,
    };
  }

  const nowIso = new Date().toISOString();
  const initial = await buildDefaultConsoleSecurityConfig(nowIso);
  await db.systemSettings.put({
    key: CONSOLE_SECURITY_SETTING_KEY,
    value: initial,
    updatedAt: nowIso,
  });
  return initial;
}

async function saveConsoleSecurityConfig(
  config: ConsoleSecurityConfig,
): Promise<void> {
  const db = getV7Db();
  await db.systemSettings.put({
    key: CONSOLE_SECURITY_SETTING_KEY,
    value: config,
    updatedAt: new Date().toISOString(),
  });
}

export class LocalAdminService implements IAdminService {
  async recordLog(
    input: RecordAuditLogInput,
  ): Promise<ApiResponse<AuditLogEntry | null>> {
    const entry = await writeAuditLog(input);
    return ok(entry);
  }

  async getConsoleGateStatus(
    actorId?: EntityId,
  ): Promise<ApiResponse<ConsoleGateStatus>> {
    try {
      await ensureSeeded();
      const actor = await resolveActorProfile(actorId);
      const role = getEffectiveUserRole(actor);
      const isSuspended = (actor?.moderationStatus ?? "active") === "suspended";
      const isAuthorizedRole = Boolean(actor && isStaffRole(role) && !isSuspended);

      const config = await loadOrInitConsoleSecurityConfig();
      const nowMs = Date.now();
      const lockMs = config.lockedUntil ? Date.parse(config.lockedUntil) : null;
      const isLockedOut = Boolean(
        lockMs !== null && !Number.isNaN(lockMs) && lockMs > nowMs,
      );
      const effectiveLockedUntil = isLockedOut ? config.lockedUntil : null;
      const effectiveFailedAttempts =
        !isLockedOut && config.lockedUntil ? 0 : config.failedAttempts;
      const remainingAttempts = isLockedOut
        ? 0
        : Math.max(0, MAX_CONSOLE_FAILED_ATTEMPTS - effectiveFailedAttempts);

      let isUnlocked = false;
      let sessionExpiresAt: string | null = null;
      const session = readConsoleUnlockSession();
      if (session) {
        const expMs = Date.parse(session.expiresAt);
        const sessionValid =
          isAuthorizedRole &&
          actor !== null &&
          session.userId === actor.id &&
          session.role === role &&
          !Number.isNaN(expMs) &&
          expMs > nowMs;

        if (sessionValid) {
          isUnlocked = true;
          sessionExpiresAt = session.expiresAt;
        } else {
          // Auto-invalidate stale, expired, demoted, or account-mismatched unlock token
          clearConsoleUnlockSession();
        }
      }

      return ok({
        userId: actor?.id ?? null,
        username: actor?.username ?? null,
        displayName: actor?.displayName ?? null,
        role,
        isAuthorizedRole,
        isSuspended,
        isUnlocked,
        sessionExpiresAt,
        sessionTimeoutMinutes: config.sessionTimeoutMinutes,
        failedAttempts: effectiveFailedAttempts,
        remainingAttempts,
        lockedUntil: effectiveLockedUntil,
        passwordUpdatedAt: config.passwordUpdatedAt,
      });
    } catch (error) {
      return handleServiceError(error, "Could not inspect console security gate.");
    }
  }

  async verifyConsolePassword(
    password: string,
  ): Promise<ApiResponse<VerifyConsolePasswordResult>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.gate.unlock");
      if (!guard.ok) return guard.response;

      const config = await loadOrInitConsoleSecurityConfig();
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      const lockMs = config.lockedUntil ? Date.parse(config.lockedUntil) : null;
      if (lockMs !== null && !Number.isNaN(lockMs) && lockMs > nowMs) {
        return ok({
          unlocked: false,
          failedAttempts: config.failedAttempts,
          remainingAttempts: 0,
          lockedUntil: config.lockedUntil,
          reason: "locked_out",
        });
      }

      // If a previous lockout expired, reset the counter before counting this attempt
      const baseFailedAttempts = config.lockedUntil ? 0 : config.failedAttempts;
      const candidateHash = await hashPasscode(password);

      if (candidateHash !== config.passwordHash) {
        const nextFailed = baseFailedAttempts + 1;
        if (nextFailed >= MAX_CONSOLE_FAILED_ATTEMPTS) {
          const nextLockedUntil = new Date(
            nowMs + CONSOLE_LOCKOUT_SECONDS * 1000,
          ).toISOString();
          await saveConsoleSecurityConfig({
            ...config,
            failedAttempts: nextFailed,
            lockedUntil: nextLockedUntil,
          });
          await writeAuditLog({
            category: "admin",
            action: "admin.gate.lockout",
            severity: "critical",
            actorId: guard.actor.id,
            targetType: "system",
            targetId: "console_vault",
            targetLabel: `Operations Vault locked out for ${CONSOLE_LOCKOUT_SECONDS}s`,
            metadata: {
              failedAttempts: nextFailed,
              lockoutSeconds: CONSOLE_LOCKOUT_SECONDS,
              lockedUntil: nextLockedUntil,
            },
          });
          return ok({
            unlocked: false,
            failedAttempts: nextFailed,
            remainingAttempts: 0,
            lockedUntil: nextLockedUntil,
            reason: "locked_out",
          });
        }

        const remaining = Math.max(0, MAX_CONSOLE_FAILED_ATTEMPTS - nextFailed);
        await saveConsoleSecurityConfig({
          ...config,
          failedAttempts: nextFailed,
          lockedUntil: null,
        });
        await writeAuditLog({
          category: "admin",
          action: "admin.gate.unlock_failed",
          severity: "warn",
          actorId: guard.actor.id,
          targetType: "system",
          targetId: "console_vault",
          targetLabel: `Failed Operations Vault unlock (${nextFailed}/${MAX_CONSOLE_FAILED_ATTEMPTS})`,
          metadata: {
            failedAttempts: nextFailed,
            remainingAttempts: remaining,
          },
        });
        return ok({
          unlocked: false,
          failedAttempts: nextFailed,
          remainingAttempts: remaining,
          lockedUntil: null,
          reason: "invalid_password",
        });
      }

      // Passcode verified — reset failure counters & issue ephemeral sessionStorage token
      await saveConsoleSecurityConfig({
        ...config,
        failedAttempts: 0,
        lockedUntil: null,
      });

      const expiresAt = new Date(
        nowMs + config.sessionTimeoutMinutes * 60_000,
      ).toISOString();
      const session: ConsoleUnlockSession = {
        userId: guard.actor.id,
        role: guard.role,
        unlockedAt: nowIso,
        expiresAt,
      };
      writeConsoleUnlockSession(session);

      await writeAuditLog({
        category: "admin",
        action: "admin.gate.unlock_success",
        severity: "info",
        actorId: guard.actor.id,
        targetType: "system",
        targetId: "console_vault",
        targetLabel: `Operations Vault unlocked (${guard.role})`,
        metadata: {
          role: guard.role,
          sessionTimeoutMinutes: config.sessionTimeoutMinutes,
          expiresAt,
        },
      });

      return ok({
        unlocked: true,
        session,
        failedAttempts: 0,
        remainingAttempts: MAX_CONSOLE_FAILED_ATTEMPTS,
        lockedUntil: null,
      });
    } catch (error) {
      return handleServiceError(error, "Could not verify console passcode.");
    }
  }

  async lockConsole(): Promise<ApiResponse<{ locked: true }>> {
    try {
      clearConsoleUnlockSession();
      useOpsCacheStore.getState().clearAll();
      await writeAuditLog({
        category: "admin",
        action: "admin.gate.lock",
        severity: "info",
        actorId: getActiveDemoUserId(),
        targetType: "system",
        targetId: "console_vault",
        targetLabel: "Operations Console locked",
      });
      return ok({ locked: true });
    } catch (error) {
      return handleServiceError(error, "Could not lock Operations Console.");
    }
  }

  async changeUserRole(
    targetUserId: EntityId,
    newRole: UserRole,
    note: string,
  ): Promise<ApiResponse<UserProfile>> {
    try {
      await ensureSeeded();
      const guard = await requireAdminActor("admin.role.change");
      if (!guard.ok) return guard.response;

      if (newRole !== "user" && newRole !== "personnel" && newRole !== "admin") {
        return fail("VALIDATION_ERROR", "Invalid platform role selected.");
      }

      if (targetUserId === guard.actor.id) {
        return fail(
          "SELF_ROLE_CHANGE_FORBIDDEN",
          "You cannot modify your own role while signed in.",
        );
      }

      const trimmedNote = note.trim();
      if (trimmedNote.length < 5) {
        return fail(
          "VALIDATION_ERROR",
          "Please provide an audit reason of at least 5 characters.",
        );
      }

      const db = getV7Db();
      const target = await db.users.get(targetUserId);
      if (!target) {
        return fail("NOT_FOUND", "Target user profile not found.");
      }

      const oldRole = getEffectiveUserRole(target);
      if (oldRole === "admin" && newRole !== "admin") {
        const allUsers = await db.users.toArray();
        const remainingActiveAdmins = allUsers.filter(
          (u) =>
            u.id !== target.id &&
            getEffectiveUserRole(u) === "admin" &&
            (u.moderationStatus ?? "active") !== "suspended",
        );
        if (remainingActiveAdmins.length === 0) {
          return fail(
            "LAST_ADMIN_PROTECTED",
            "At least one active Admin must remain on the platform.",
          );
        }
      }

      const updated: UserProfile = {
        ...target,
        role: newRole,
        updatedAt: new Date().toISOString(),
      };
      await db.users.put(updated);

      await writeAuditLog({
        category: "admin",
        action: "admin.role.change",
        severity: "critical",
        actorId: guard.actor.id,
        targetType: "user",
        targetId: target.id,
        targetLabel: `${target.displayName} (@${target.username})`,
        metadata: {
          oldRole,
          newRole,
          note: trimmedNote,
        },
      });

      return ok(updated);
    } catch (error) {
      return handleServiceError(error, "Could not update user role.");
    }
  }

  async updateConsoleSecurity(
    input: UpdateConsoleSecurityInput,
  ): Promise<ApiResponse<UpdateConsoleSecurityResult>> {
    try {
      await ensureSeeded();
      const guard = await requireAdminActor("admin.security.update");
      if (!guard.ok) return guard.response;

      if (
        input.newPassword === undefined &&
        input.sessionTimeoutMinutes === undefined
      ) {
        return fail("VALIDATION_ERROR", "No security changes were supplied.");
      }

      const config = await loadOrInitConsoleSecurityConfig();
      const nowIso = new Date().toISOString();
      let nextHash = config.passwordHash;
      let nextPasswordUpdatedAt = config.passwordUpdatedAt;
      let passwordRotated = false;

      if (input.newPassword !== undefined) {
        if (!input.currentPassword) {
          return fail(
            "INVALID_CURRENT_PASSWORD",
            "Please enter the current console passcode.",
          );
        }
        const currentHash = await hashPasscode(input.currentPassword);
        if (currentHash !== config.passwordHash) {
          return fail(
            "INVALID_CURRENT_PASSWORD",
            "Current console passcode is incorrect.",
          );
        }
        if (input.newPassword.length < 8) {
          return fail(
            "VALIDATION_ERROR",
            "New console passcode must be at least 8 characters long.",
          );
        }
        nextHash = await hashPasscode(input.newPassword);
        nextPasswordUpdatedAt = nowIso;
        passwordRotated = true;
      }

      let nextTimeout = config.sessionTimeoutMinutes;
      let timeoutUpdated = false;
      if (input.sessionTimeoutMinutes !== undefined) {
        if (
          !(ALLOWED_CONSOLE_TIMEOUT_MINUTES as readonly number[]).includes(
            input.sessionTimeoutMinutes,
          )
        ) {
          return fail(
            "VALIDATION_ERROR",
            "Auto-lock timeout must be 15, 30, or 60 minutes.",
          );
        }
        if (input.sessionTimeoutMinutes !== config.sessionTimeoutMinutes) {
          nextTimeout = input.sessionTimeoutMinutes;
          timeoutUpdated = true;
        }
      }

      const nextConfig: ConsoleSecurityConfig = {
        ...config,
        passwordHash: nextHash,
        passwordUpdatedAt: nextPasswordUpdatedAt,
        updatedByUserId: guard.actor.id,
        sessionTimeoutMinutes: nextTimeout,
        ...(passwordRotated ? { failedAttempts: 0, lockedUntil: null } : {}),
      };
      await saveConsoleSecurityConfig(nextConfig);

      // Keep active tab session timeout aligned when policy changes
      const activeSession = readConsoleUnlockSession();
      if (timeoutUpdated && activeSession && activeSession.userId === guard.actor.id) {
        writeConsoleUnlockSession({
          ...activeSession,
          expiresAt: new Date(Date.now() + nextTimeout * 60_000).toISOString(),
        });
      }

      if (passwordRotated) {
        await writeAuditLog({
          category: "admin",
          action: "admin.security.password_rotate",
          severity: "critical",
          actorId: guard.actor.id,
          targetType: "system",
          targetId: "console_vault",
          targetLabel: "Operations Console passcode rotated",
          metadata: {
            rotatedBy: guard.actor.username,
          },
        });
      }

      if (timeoutUpdated) {
        await writeAuditLog({
          category: "admin",
          action: "admin.security.config_update",
          severity: "warn",
          actorId: guard.actor.id,
          targetType: "system",
          targetId: "console_vault",
          targetLabel: `Console auto-lock timeout -> ${nextTimeout}m`,
          metadata: {
            previousTimeoutMinutes: config.sessionTimeoutMinutes,
            sessionTimeoutMinutes: nextTimeout,
          },
        });
      }

      return ok({
        passwordRotated,
        sessionTimeoutMinutes: nextTimeout,
        passwordUpdatedAt: nextPasswordUpdatedAt,
      });
    } catch (error) {
      return handleServiceError(error, "Could not update console security settings.");
    }
  }

  async listLogs(
    filters?: ListAuditLogsFilters,
  ): Promise<ApiResponse<PaginatedResult<AuditLogEntry>>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.logs.list");
      if (!guard.ok) return guard.response;

      const db = getV7Db();
      let rows = await db.auditLogs.toArray();

      if (filters?.category && filters.category !== "all") {
        rows = rows.filter((l) => l.category === filters.category);
      }
      if (filters?.severity && filters.severity !== "all") {
        rows = rows.filter((l) => l.severity === filters.severity);
      }
      if (filters?.actorId && filters.actorId !== "all") {
        rows = rows.filter((l) => l.actorId === filters.actorId);
      }

      const fromMs = filters?.from ? Date.parse(filters.from) : null;
      if (fromMs !== null && !Number.isNaN(fromMs)) {
        rows = rows.filter((l) => Date.parse(l.timestamp) >= fromMs);
      }

      const toMs = filters?.to ? Date.parse(filters.to) : null;
      if (toMs !== null && !Number.isNaN(toMs)) {
        rows = rows.filter((l) => Date.parse(l.timestamp) <= toMs);
      }

      const q = filters?.q?.trim() ?? "";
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

      rows.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

      return ok(
        paginate(rows, {
          page: filters?.page ?? 1,
          pageSize: filters?.pageSize ?? 25,
        }),
      );
    } catch (error) {
      return handleServiceError(error, "Could not load audit logs.");
    }
  }

  async getOverviewStats(
    rangeDays: 7 | 14 | 30 = 14,
  ): Promise<ApiResponse<AdminOverviewStats>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.stats.overview");
      if (!guard.ok) return guard.response;

      const db = getV7Db();

      const [
        users,
        galleryItems,
        events,
        eventParticipations,
        communities,
        communityMembers,
        communityPosts,
        connectListings,
        connectRequests,
        conversations,
        messages,
        mediaBlobs,
        auditLogs,
        reports,
      ] = await Promise.all([
        db.users.toArray(),
        db.galleryItems.toArray(),
        db.events.toArray(),
        db.eventParticipations.toArray(),
        db.communities.toArray(),
        db.communityMembers.toArray(),
        db.communityPosts.toArray(),
        db.connectListings.toArray(),
        db.connectRequests.toArray(),
        db.conversations.toArray(),
        db.messages.toArray(),
        db.mediaBlobs.toArray(),
        db.auditLogs.toArray(),
        db.reports.toArray(),
      ]);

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
        const st = u.moderationStatus ?? "active";
        if (st === "suspended") usersSuspended++;
        else if (st === "warned") usersWarned++;
        else usersActive++;

        const role = getEffectiveUserRole(u);
        roleBreakdown[role]++;

        facultyMap.set(u.faculty, (facultyMap.get(u.faculty) ?? 0) + 1);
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

        if (ev.maxParticipants && ev.maxParticipants > 0) {
          fillRateSum += Math.min(
            1,
            ev.currentParticipantsCount / ev.maxParticipants,
          );
          cappedEventsCount++;
        }
      }

      const goingParticipations = eventParticipations.filter(
        (p) => p.status === "going",
      );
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
          p.communityId,
          (postsByCommunity.get(p.communityId) ?? 0) + 1,
        );
        if (p.isPinned) pinnedPosts++;
      }

      const facultiesByCommunity = new Map<EntityId, Set<string>>();
      for (const m of communityMembers) {
        const faculty = userById.get(m.userId)?.faculty;
        if (!faculty) continue;
        const set = facultiesByCommunity.get(m.communityId) ?? new Set<string>();
        set.add(faculty);
        facultiesByCommunity.set(m.communityId, set);
      }

      const topCommunities: TopCommunityStat[] = [...communities]
        .sort((a, b) => b.memberCount - a.memberCount)
        .slice(0, 8)
        .map((c) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
          category: c.category,
          memberCount: c.memberCount,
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
        const hostFaculty = userById.get(ev.hostId)?.faculty;
        if (hostFaculty) set.add(hostFaculty);
        facultiesByEvent.set(ev.id, set);
      }
      for (const ep of goingParticipations) {
        const faculty = userById.get(ep.userId)?.faculty;
        if (!faculty) continue;
        const set = facultiesByEvent.get(ep.eventId) ?? new Set<string>();
        set.add(faculty);
        facultiesByEvent.set(ep.eventId, set);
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
      const photoMessages = messages.filter((m) => Boolean(m.imageUrl)).length;

      // 7. Media breakdown
      const estimatedStorageBytes = mediaBlobs.reduce(
        (sum, rec) => sum + (rec.blob?.size ?? 0),
        0,
      );

      // 8. Reports breakdown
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

        reportsByReason[rep.reason] = (reportsByReason[rep.reason] ?? 0) + 1;
        reportsByTargetType[rep.targetType] =
          (reportsByTargetType[rep.targetType] ?? 0) + 1;
        reportsByPriority[rep.priority] =
          (reportsByPriority[rep.priority] ?? 0) + 1;
      }

      // 9. Logs & Daily Trends breakdown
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

      // Initialize exact rangeDays buckets ending today
      const trendMap = new Map<string, DailyTrendPoint>();
      for (let i = rangeDays - 1; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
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

        logsByCategory[log.category] = (logsByCategory[log.category] ?? 0) + 1;
        logsBySeverity[log.severity] = (logsBySeverity[log.severity] ?? 0) + 1;

        if (log.locale === "en") localeSplit.en++;
        else localeSplit.th++;

        if (log.action === "navigation.page_view" && log.route) {
          const baseRoute = log.route.split("?")[0] || "/";
          routeCounts.set(baseRoute, (routeCounts.get(baseRoute) ?? 0) + 1);
        }

        if (log.action === "search.query") {
          const rawQ =
            typeof log.metadata?.query === "string"
              ? log.metadata.query
              : log.targetLabel;
          const cleanQ = rawQ?.trim().toLocaleLowerCase();
          if (cleanQ) {
            searchCounts.set(cleanQ, (searchCounts.get(cleanQ) ?? 0) + 1);
          }
        }

        if (log.actorId && userById.has(log.actorId)) {
          actorActionCounts.set(
            log.actorId,
            (actorActionCounts.get(log.actorId) ?? 0) + 1,
          );
        }
      }

      const topActiveUsers: TopActiveUserStat[] = [...actorActionCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([uid, actionCount]) => {
          const u = userById.get(uid)!;
          return {
            id: u.id,
            username: u.username,
            displayName: u.displayName,
            avatarUrl: u.avatarUrl,
            faculty: u.faculty,
            year: u.year,
            actionCount,
            moderationStatus: u.moderationStatus ?? "active",
          };
        });

      const stats: AdminOverviewStats = {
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
          totalMessages: messages.length,
          photoMessages,
        },
        media: {
          totalGalleryItems: galleryItems.length,
          totalMediaBlobs: mediaBlobs.length,
          estimatedStorageBytes,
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

      return ok(stats);
    } catch (error) {
      return handleServiceError(
        error,
        "Could not compute platform overview statistics.",
      );
    }
  }

  async getSidebarCounts(): Promise<ApiResponse<AdminSidebarCounts>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.sidebar.counts");
      if (!guard.ok) return guard.response;

      const db = getV7Db();
      const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const [reports, logs24h] = await Promise.all([
        db.reports.toArray(),
        db.auditLogs.where("timestamp").aboveOrEqual(cutoff24h).count(),
      ]);

      let activeReports = 0;
      let urgentReports = 0;
      for (const rep of reports) {
        if (rep.status === "open" || rep.status === "investigating") {
          activeReports += 1;
          if (rep.priority === "high" || rep.priority === "critical") {
            urgentReports += 1;
          }
        }
      }

      return ok({ activeReports, urgentReports, logs24h });
    } catch (error) {
      return handleServiceError(error, "Could not load sidebar badge counts.");
    }
  }

  async listRoleUsers(): Promise<ApiResponse<AdminModerationUserRow[]>> {
    try {
      await ensureSeeded();
      const guard = await requireAdminActor("admin.roles.list");
      if (!guard.ok) return guard.response;

      const db = getV7Db();
      const users = await db.users.toArray();
      const rows: AdminModerationUserRow[] = users
        .map((u) => ({
          ...u,
          openReportsCount: 0,
          totalReportsCount: 0,
        }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
      return ok(rows);
    } catch (error) {
      return handleServiceError(error, "Could not load campus user directory.");
    }
  }

  async moderateUser(
    userId: EntityId,
    status: "active" | "warned" | "suspended",
    note?: string,
  ): Promise<ApiResponse<UserProfile>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.user.moderate");
      if (!guard.ok) return guard.response;

      const db = getV7Db();
      const existing = await db.users.get(userId);
      if (!existing) {
        return fail("NOT_FOUND", "Student profile not found.");
      }

      // Self-suspension protection
      if (userId === guard.actor.id && status === "suspended") {
        return fail(
          "SELF_MODERATION_FORBIDDEN",
          "You cannot suspend your own account.",
        );
      }

      // Role hierarchy: Personnel cannot warn or suspend an Admin account
      if (
        guard.role === "personnel" &&
        getEffectiveUserRole(existing) === "admin"
      ) {
        recordAuditLogSafe({
          category: "admin",
          action: "admin.access.denied",
          severity: "warn",
          actorId: guard.actor.id,
          targetType: "user",
          targetId: existing.id,
          targetLabel: `${existing.displayName} (@${existing.username})`,
          metadata: {
            attemptedAction: `moderate_user:${status}`,
            actorRole: guard.role,
            targetRole: "admin",
          },
        });
        return fail(
          "ROLE_HIERARCHY_FORBIDDEN",
          "Personnel cannot moderate an Admin account.",
        );
      }

      const previousStatus = existing.moderationStatus ?? "active";
      const updated: UserProfile = {
        ...existing,
        moderationStatus: status,
        updatedAt: new Date().toISOString(),
      };
      await db.users.put(updated);

      recordAuditLogSafe({
        category: "admin",
        action: "admin.content.moderate",
        severity: status === "suspended" ? "critical" : "warn",
        actorId: guard.actor.id,
        targetType: "user",
        targetId: userId,
        targetLabel: `${existing.displayName} (@${existing.username})`,
        metadata: {
          action:
            status === "suspended"
              ? "suspend_user"
              : status === "warned"
                ? "warn_user"
                : "restore_user",
          previousStatus,
          newStatus: status,
          ...(note ? { note } : {}),
        },
      });

      return ok(updated);
    } catch (error) {
      return handleServiceError(error, "Could not update user moderation status.");
    }
  }

  async moderateContent(
    targetType: ReportTargetType,
    targetId: EntityId,
    action: ModerationActionType,
    note?: string,
  ): Promise<ApiResponse<ModerateContentResult>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.content.moderate");
      if (!guard.ok) return guard.response;

      const db = getV7Db();
      const nowIso = new Date().toISOString();
      let applied = false;
      let targetLabel = targetId;
      let summary = "No action applied.";
      let blobUrlToDelete: string | null = null;

      if (action === "warn_user" || action === "suspend_user") {
        const user = await db.users.get(targetId);
        if (!user) return fail("NOT_FOUND", "Target user not found.");
        if (targetId === guard.actor.id && action === "suspend_user") {
          return fail(
            "SELF_MODERATION_FORBIDDEN",
            "You cannot suspend your own account.",
          );
        }
        if (
          guard.role === "personnel" &&
          getEffectiveUserRole(user) === "admin"
        ) {
          recordAuditLogSafe({
            category: "admin",
            action: "admin.access.denied",
            severity: "warn",
            actorId: guard.actor.id,
            targetType: "user",
            targetId: user.id,
            targetLabel: `${user.displayName} (@${user.username})`,
            metadata: {
              attemptedAction: action,
              actorRole: guard.role,
              targetRole: "admin",
            },
          });
          return fail(
            "ROLE_HIERARCHY_FORBIDDEN",
            "Personnel cannot moderate an Admin account.",
          );
        }
        const nextStatus = action === "suspend_user" ? "suspended" : "warned";
        await db.users.update(targetId, {
          moderationStatus: nextStatus,
          updatedAt: nowIso,
        });
        applied = true;
        targetLabel = `${user.displayName} (@${user.username})`;
        summary = `User marked as ${nextStatus}.`;
      } else if (action === "cancel_event") {
        const event = await db.events.get(targetId);
        if (!event) return fail("NOT_FOUND", "Target event not found.");
        await db.events.update(targetId, {
          status: "cancelled",
          updatedAt: nowIso,
        });
        applied = true;
        targetLabel = event.title;
        summary = "Event marked as cancelled.";
      } else if (action === "close_listing") {
        const listing = await db.connectListings.get(targetId);
        if (!listing) return fail("NOT_FOUND", "Target listing not found.");
        await db.connectListings.update(targetId, {
          status: "closed",
          updatedAt: nowIso,
        });
        applied = true;
        targetLabel = listing.title;
        summary = "Connect listing marked as closed.";
      } else if (action === "delete_post") {
        const post = await db.communityPosts.get(targetId);
        if (!post) return fail("NOT_FOUND", "Target community post not found.");
        await db.communityPosts.delete(targetId);
        applied = true;
        targetLabel = post.title;
        summary = "Community post removed.";
      } else if (action === "delete_gallery_item") {
        const item = await db.galleryItems.get(targetId);
        if (!item) return fail("NOT_FOUND", "Target gallery item not found.");
        if (isBlobDbUri(item.imageUrl)) {
          blobUrlToDelete = item.imageUrl;
        }
        await db.galleryItems.delete(targetId);
        applied = true;
        targetLabel = item.caption || item.id;
        summary = "Gallery item removed.";
      }

      if (blobUrlToDelete) {
        await deleteImageBlob(blobUrlToDelete);
      }

      recordAuditLogSafe({
        category: "admin",
        action: "admin.content.moderate",
        severity: action === "suspend_user" ? "critical" : "warn",
        actorId: getActiveDemoUserId(),
        targetType,
        targetId,
        targetLabel,
        metadata: {
          action,
          applied,
          ...(note ? { note } : {}),
        },
      });

      return ok({
        targetType,
        targetId,
        action,
        applied,
        summary,
      });
    } catch (error) {
      return handleServiceError(error, "Could not moderate target content.");
    }
  }

  async resolveReportTargetPreview(
    targetType: ReportTargetType,
    targetId: EntityId,
  ): Promise<ApiResponse<ReportTargetPreview>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.reports.preview");
      if (!guard.ok) return guard.response;

      const db = getV7Db();

      if (targetType === "user") {
        const user = await db.users.get(targetId);
        if (!user) {
          return ok({
            exists: false,
            targetType,
            targetId,
            title: targetId,
            metaPairs: [],
          });
        }
        return ok({
          exists: true,
          targetType,
          targetId,
          title: user.displayName,
          subtitle: `@${user.username} · ${user.faculty}`,
          body: user.bio,
          status: user.moderationStatus ?? "active",
          imageUrl: user.avatarUrl,
          ownerId: user.id,
          ownerName: user.displayName,
          ownerUsername: user.username,
          ownerFaculty: user.faculty,
          ownerModerationStatus: user.moderationStatus ?? "active",
          metaPairs: [
            { label: "Major", value: user.major },
            { label: "Year", value: `Year ${user.year}` },
            { label: "Email", value: user.email },
          ],
          deepLink: `/profile/${encodeURIComponent(user.username)}`,
        });
      }

      if (targetType === "event") {
        const ev = await db.events.get(targetId);
        if (!ev) {
          return ok({
            exists: false,
            targetType,
            targetId,
            title: targetId,
            metaPairs: [],
          });
        }
        const host = await db.users.get(ev.hostId);
        return ok({
          exists: true,
          targetType,
          targetId,
          title: ev.title,
          subtitle: `${ev.location} · ${ev.startAt.slice(0, 10)}`,
          body: ev.description,
          status: ev.status,
          imageUrl: ev.coverImageUrl,
          ownerId: ev.hostId,
          ownerName: host?.displayName,
          ownerUsername: host?.username,
          ownerFaculty: host?.faculty,
          ownerModerationStatus: host?.moderationStatus ?? "active",
          metaPairs: [
            { label: "Mode", value: ev.mode },
            { label: "Category", value: ev.category },
            {
              label: "Capacity",
              value:
                ev.maxParticipants !== null
                  ? `${ev.currentParticipantsCount} / ${ev.maxParticipants}`
                  : `${ev.currentParticipantsCount}`,
            },
          ],
          deepLink: `/home?event=${encodeURIComponent(ev.id)}`,
        });
      }

      if (targetType === "community_post") {
        const post = await db.communityPosts.get(targetId);
        if (!post) {
          return ok({
            exists: false,
            targetType,
            targetId,
            title: targetId,
            metaPairs: [],
          });
        }
        const [author, community] = await Promise.all([
          db.users.get(post.authorId),
          db.communities.get(post.communityId),
        ]);
        return ok({
          exists: true,
          targetType,
          targetId,
          title: post.title,
          subtitle: community ? community.name : post.communityId,
          body: post.content,
          status: post.isPinned ? "pinned" : "published",
          imageUrl: post.imageUrls[0] ?? null,
          ownerId: post.authorId,
          ownerName: author?.displayName,
          ownerUsername: author?.username,
          ownerFaculty: author?.faculty,
          ownerModerationStatus: author?.moderationStatus ?? "active",
          metaPairs: [
            { label: "Likes", value: String(post.likeCount) },
            { label: "Comments", value: String(post.commentCount) },
            { label: "Photos", value: String(post.imageUrls.length) },
          ],
          ...(community
            ? { deepLink: `/communities/${encodeURIComponent(community.slug)}` }
            : {}),
        });
      }

      if (targetType === "connect_listing") {
        const listing = await db.connectListings.get(targetId);
        if (!listing) {
          return ok({
            exists: false,
            targetType,
            targetId,
            title: targetId,
            metaPairs: [],
          });
        }
        const author = await db.users.get(listing.authorId);
        return ok({
          exists: true,
          targetType,
          targetId,
          title: listing.title,
          subtitle: `${listing.category} · ${listing.workMode}`,
          body: listing.description,
          status: listing.status,
          ownerId: listing.authorId,
          ownerName: author?.displayName,
          ownerUsername: author?.username,
          ownerFaculty: author?.faculty,
          ownerModerationStatus: author?.moderationStatus ?? "active",
          metaPairs: [
            { label: "Mode", value: listing.mode },
            {
              label: "Slots",
              value: `${listing.filledSlots} / ${listing.maxSlots}`,
            },
            ...(listing.location
              ? [{ label: "Location", value: listing.location }]
              : []),
          ],
          deepLink: `/connect?listing=${encodeURIComponent(listing.id)}`,
        });
      }

      if (targetType === "gallery_item") {
        const item = await db.galleryItems.get(targetId);
        if (!item) {
          return ok({
            exists: false,
            targetType,
            targetId,
            title: targetId,
            metaPairs: [],
          });
        }
        const owner = await db.users.get(item.userId);
        return ok({
          exists: true,
          targetType,
          targetId,
          title: item.caption || item.id,
          subtitle: owner ? `@${owner.username} · ${owner.faculty}` : item.userId,
          body: item.tags.length > 0 ? `#${item.tags.join(" #")}` : undefined,
          status: isBlobDbUri(item.imageUrl) ? "local_blob" : "asset",
          imageUrl: item.imageUrl,
          ownerId: item.userId,
          ownerName: owner?.displayName,
          ownerUsername: owner?.username,
          ownerFaculty: owner?.faculty,
          ownerModerationStatus: owner?.moderationStatus ?? "active",
          metaPairs: [
            { label: "Tags", value: String(item.tags.length) },
            { label: "Created", value: item.createdAt.slice(0, 10) },
          ],
          ...(owner
            ? { deepLink: `/profile/${encodeURIComponent(owner.username)}` }
            : {}),
        });
      }

      // conversation
      const conv = await db.conversations.get(targetId);
      if (!conv) {
        return ok({
          exists: false,
          targetType,
          targetId,
          title: targetId,
          metaPairs: [],
        });
      }
      const [convMsgs, participants] = await Promise.all([
        db.messages.where("conversationId").equals(conv.id).toArray(),
        db.users.where("id").anyOf(conv.participantIds).toArray(),
      ]);
      convMsgs.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      const latestMsg = convMsgs[0];
      const latestSender = latestMsg
        ? participants.find((p) => p.id === latestMsg.senderId)
        : participants[0];
      return ok({
        exists: true,
        targetType,
        targetId,
        title: conv.title || participants.map((p) => p.displayName).join(" & "),
        subtitle: `${conv.type} · ${conv.participantIds.length} participants`,
        body: latestMsg
          ? `Latest: "${latestMsg.content || "[Photo attachment]"}"`
          : undefined,
        status: conv.type,
        ownerId: latestSender?.id,
        ownerName: latestSender?.displayName,
        ownerUsername: latestSender?.username,
        ownerFaculty: latestSender?.faculty,
        ownerModerationStatus: latestSender?.moderationStatus ?? "active",
        metaPairs: [
          { label: "Messages", value: String(convMsgs.length) },
          { label: "Participants", value: String(conv.participantIds.length) },
        ],
        deepLink: `/messages?conversation=${encodeURIComponent(conv.id)}`,
      });
    } catch (error) {
      return handleServiceError(
        error,
        "Could not resolve target content preview.",
      );
    }
  }

  async listModerationContent(): Promise<
    ApiResponse<AdminModerationContentSnapshot>
  > {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.content.list");
      if (!guard.ok) return guard.response;

      const db = getV7Db();

      const [
        users,
        events,
        communities,
        communityPosts,
        connectListings,
        galleryItems,
        reports,
      ] = await Promise.all([
        db.users.toArray(),
        db.events.toArray(),
        db.communities.toArray(),
        db.communityPosts.toArray(),
        db.connectListings.toArray(),
        db.galleryItems.toArray(),
        db.reports.toArray(),
      ]);

      const userById = new Map(users.map((u) => [u.id, u]));
      const communityById = new Map(communities.map((c) => [c.id, c]));

      const openReportsByUser = new Map<EntityId, number>();
      const totalReportsByUser = new Map<EntityId, number>();
      for (const rep of reports) {
        const subjectId =
          rep.targetType === "user" ? rep.targetId : rep.targetOwnerId;
        if (!subjectId) continue;
        totalReportsByUser.set(
          subjectId,
          (totalReportsByUser.get(subjectId) ?? 0) + 1,
        );
        if (rep.status === "open" || rep.status === "investigating") {
          openReportsByUser.set(
            subjectId,
            (openReportsByUser.get(subjectId) ?? 0) + 1,
          );
        }
      }

      const userRows: AdminModerationUserRow[] = [...users]
        .map((u) => ({
          ...u,
          openReportsCount: openReportsByUser.get(u.id) ?? 0,
          totalReportsCount: totalReportsByUser.get(u.id) ?? 0,
        }))
        .sort(
          (a, b) =>
            b.openReportsCount - a.openReportsCount ||
            a.displayName.localeCompare(b.displayName),
        );

      const eventRows: AdminModerationEventRow[] = [...events]
        .map((ev) => {
          const host = userById.get(ev.hostId);
          const comm = ev.communityId
            ? communityById.get(ev.communityId)
            : undefined;
          return {
            ...ev,
            hostName: host?.displayName ?? ev.hostId,
            hostFaculty: host?.faculty ?? "",
            ...(comm ? { communityName: comm.name } : {}),
          };
        })
        .sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt));

      const postRows: AdminModerationPostRow[] = [...communityPosts]
        .map((post) => {
          const author = userById.get(post.authorId);
          const comm = communityById.get(post.communityId);
          return {
            ...post,
            communityName: comm?.name ?? post.communityId,
            communitySlug: comm?.slug ?? "",
            authorName: author?.displayName ?? post.authorId,
            authorUsername: author?.username ?? post.authorId,
            authorFaculty: author?.faculty ?? "",
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const listingRows: AdminModerationListingRow[] = [...connectListings]
        .map((listing) => {
          const author = userById.get(listing.authorId);
          return {
            ...listing,
            authorName: author?.displayName ?? listing.authorId,
            authorUsername: author?.username ?? listing.authorId,
            authorFaculty: author?.faculty ?? "",
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const galleryRows: AdminModerationGalleryRow[] = [...galleryItems]
        .map((item) => {
          const author = userById.get(item.userId);
          return {
            ...item,
            authorName: author?.displayName ?? item.userId,
            authorUsername: author?.username ?? item.userId,
            authorFaculty: author?.faculty ?? "",
            isLocalBlob: isBlobDbUri(item.imageUrl),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      return ok({
        users: userRows,
        events: eventRows,
        posts: postRows,
        listings: listingRows,
        gallery: galleryRows,
      });
    } catch (error) {
      return handleServiceError(
        error,
        "Could not load campus moderation directory.",
      );
    }
  }

  async exportDataset(
    kind: AdminExportKind,
    options?: ExportDatasetOptions,
  ): Promise<ApiResponse<AdminExportPayload>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.export");
      if (!guard.ok) return guard.response;

      const db = getV7Db();
      const exportedAt = new Date().toISOString();
      const stamp = exportedAt.slice(0, 10);

      if (kind === "logs") {
        let logs = await db.auditLogs.toArray();
        const lf = options?.logFilters;
        if (lf?.category && lf.category !== "all") {
          logs = logs.filter((l) => l.category === lf.category);
        }
        if (lf?.severity && lf.severity !== "all") {
          logs = logs.filter((l) => l.severity === lf.severity);
        }
        if (lf?.actorId && lf.actorId !== "all") {
          logs = logs.filter((l) => l.actorId === lf.actorId);
        }
        if (lf?.from) {
          const fromMs = Date.parse(lf.from);
          if (!Number.isNaN(fromMs)) {
            logs = logs.filter((l) => Date.parse(l.timestamp) >= fromMs);
          }
        }
        if (lf?.to) {
          const toMs = Date.parse(lf.to);
          if (!Number.isNaN(toMs)) {
            logs = logs.filter((l) => Date.parse(l.timestamp) <= toMs);
          }
        }
        if (lf?.q?.trim()) {
          const q = lf.q.trim();
          logs = logs.filter((l) =>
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

        logs.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
        const csv = buildCsv(
          [
            "id",
            "timestamp",
            "category",
            "action",
            "severity",
            "actorId",
            "actorName",
            "actorFaculty",
            "targetType",
            "targetId",
            "targetLabel",
            "route",
            "locale",
          ],
          logs.map((l) => [
            l.id,
            l.timestamp,
            l.category,
            l.action,
            l.severity,
            l.actorId ?? "",
            l.actorName ?? "",
            l.actorFaculty ?? "",
            l.targetType ?? "",
            l.targetId ?? "",
            l.targetLabel ?? "",
            l.route ?? "",
            l.locale ?? "",
          ]),
        );

        recordAuditLogSafe({
          category: "admin",
          action: "admin.export",
          severity: "info",
          actorId: getActiveDemoUserId(),
          targetType: "system",
          targetId: "export_logs",
          targetLabel: `Exported ${logs.length} audit logs`,
          metadata: { kind, recordCount: logs.length },
        });

        return ok({
          kind,
          exportedAt,
          recordCount: logs.length,
          filenameBase: `mu-connect-logs-${stamp}`,
          json: JSON.stringify(logs, null, 2),
          csv,
          data: logs,
        });
      }

      if (kind === "reports") {
        let reports = await db.reports.toArray();
        const rf = options?.reportFilters;
        if (rf?.status && rf.status !== "all") {
          reports = reports.filter((r) => r.status === rf.status);
        }
        if (rf?.priority && rf.priority !== "all") {
          reports = reports.filter((r) => r.priority === rf.priority);
        }
        if (rf?.targetType && rf.targetType !== "all") {
          reports = reports.filter((r) => r.targetType === rf.targetType);
        }
        if (rf?.reason && rf.reason !== "all") {
          reports = reports.filter((r) => r.reason === rf.reason);
        }
        if (rf?.q?.trim()) {
          const q = rf.q.trim();
          reports = reports.filter((r) =>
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
        reports.sort(
          (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
        );
        const csv = buildCsv(
          [
            "id",
            "status",
            "priority",
            "targetType",
            "targetId",
            "targetLabel",
            "reason",
            "reporterId",
            "targetOwnerId",
            "resolutionAction",
            "createdAt",
            "updatedAt",
          ],
          reports.map((r) => [
            r.id,
            r.status,
            r.priority,
            r.targetType,
            r.targetId,
            r.targetLabel,
            r.reason,
            r.reporterId,
            r.targetOwnerId ?? "",
            r.resolutionAction ?? "",
            r.createdAt,
            r.updatedAt,
          ]),
        );

        recordAuditLogSafe({
          category: "admin",
          action: "admin.export",
          severity: "info",
          actorId: getActiveDemoUserId(),
          targetType: "system",
          targetId: "export_reports",
          targetLabel: `Exported ${reports.length} reports`,
          metadata: { kind, recordCount: reports.length },
        });

        return ok({
          kind,
          exportedAt,
          recordCount: reports.length,
          filenameBase: `mu-connect-reports-${stamp}`,
          json: JSON.stringify(reports, null, 2),
          csv,
          data: reports,
        });
      }

      const rangeDays = options?.rangeDays ?? 14;
      const statsRes = await this.getOverviewStats(rangeDays);
      if (!statsRes.success) return statsRes;

      const s = statsRes.data;
      const statsCsvRows: unknown[][] = [
        ["users", "total", s.users.total],
        ["users", "active", s.users.active],
        ["users", "warned", s.users.warned],
        ["users", "suspended", s.users.suspended],
        ["events", "total", s.events.total],
        ["events", "casual", s.events.casual],
        ["events", "serious", s.events.serious],
        ["events", "totalRsvps", s.events.totalRsvps],
        ["events", "avgFillRatePercent", s.events.avgFillRate],
        ["communities", "total", s.communities.total],
        ["communities", "totalMemberships", s.communities.totalMemberships],
        ["communities", "totalPosts", s.communities.totalPosts],
        ["communities", "pinnedPosts", s.communities.pinnedPosts],
        ["connect", "totalListings", s.connect.totalListings],
        ["connect", "casual", s.connect.casual],
        ["connect", "serious", s.connect.serious],
        ["connect", "totalRequests", s.connect.totalRequests],
        ["connect", "acceptedRequests", s.connect.acceptedRequests],
        ["connect", "pendingRequests", s.connect.pendingRequests],
        ["connect", "rejectedRequests", s.connect.rejectedRequests],
        ["connect", "withdrawnRequests", s.connect.withdrawnRequests],
        ["chat", "totalConversations", s.chat.totalConversations],
        ["chat", "totalMessages", s.chat.totalMessages],
        ["chat", "photoMessages", s.chat.photoMessages],
        ["media", "totalGalleryItems", s.media.totalGalleryItems],
        ["media", "totalMediaBlobs", s.media.totalMediaBlobs],
        ["media", "estimatedStorageBytes", s.media.estimatedStorageBytes],
        ["reports", "total", s.reports.total],
        ["reports", "open", s.reports.open],
        ["reports", "investigating", s.reports.investigating],
        ["reports", "resolved", s.reports.resolved],
        ["reports", "dismissed", s.reports.dismissed],
        ["reports", "highOrCriticalOpen", s.reports.highOrCriticalOpen],
        ["logs", "total", s.logs.total],
        ["logs", "last24h", s.logs.last24h],
        ["logs", "last7d", s.logs.last7d],
        ["logs", "localeTh", s.logs.localeSplit.th],
        ["logs", "localeEn", s.logs.localeSplit.en],
        [
          "crossFaculty",
          "eventParticipationRatePercent",
          s.crossFacultyMetrics.crossFacultyEventParticipationRate,
        ],
        [
          "crossFaculty",
          "multiFacultyCommunitiesCount",
          s.crossFacultyMetrics.multiFacultyCommunitiesCount,
        ],
        ...s.dailyTrends.map((d) => [
          "dailyTrend",
          d.date,
          `total=${d.totalActions};views=${d.pageViews};events=${d.eventsCreated};rsvps=${d.rsvps};posts=${d.posts};messages=${d.messages};listings=${d.listings};reports=${d.reports}`,
        ]),
      ];

      const statsCsv = buildCsv(["section", "metric", "value"], statsCsvRows);

      recordAuditLogSafe({
        category: "admin",
        action: "admin.export",
        severity: "info",
        actorId: getActiveDemoUserId(),
        targetType: "system",
        targetId: "export_stats",
        targetLabel: `Exported overview statistics (${rangeDays}d)`,
        metadata: { kind, rangeDays },
      });

      return ok({
        kind: "stats",
        exportedAt,
        recordCount: statsCsvRows.length,
        filenameBase: `mu-connect-stats-${stamp}`,
        json: JSON.stringify(s, null, 2),
        csv: statsCsv,
        data: s,
      });
    } catch (error) {
      return handleServiceError(error, "Could not export admin dataset.");
    }
  }
}
