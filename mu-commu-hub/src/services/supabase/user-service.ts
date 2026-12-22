import { deleteImage } from "@/lib/media/media-adapter";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  mapGalleryItemRowToDomain,
  mapGalleryItemToInsertRow,
  mapGalleryItemToUpdateRow,
  mapProfileRowToUserProfile,
  mapUserProfilePatchToRow,
  type GalleryCommentRow,
  type GalleryItemRow,
  type GalleryLikeRow,
  type ProfileRow,
} from "@/lib/supabase/mappers";
import {
  addGalleryCommentSchema,
  addGalleryItemSchema,
  patchProfileSchema,
  updateGalleryItemSchema,
  updateProfileSchema,
} from "@/lib/validation";
import type {
  AddGalleryItemInput,
  IUserService,
  UpdateGalleryItemInput,
  UpdateProfileInput,
  UserSearchFilters,
} from "@/services/contracts";
import {
  fail,
  matchesAnyText,
  matchesText,
  ok,
  paginate,
  zodFail,
} from "@/services/local/helpers";
import type {
  ApiResponse,
  EntityId,
  FollowCounts,
  FollowListResult,
  GalleryComment,
  GalleryInteractionSummary,
  GalleryItem,
  GalleryPhotoInteractions,
  PaginatedResult,
  PaginationParams,
  UserProfile,
} from "@/types";
import {
  getAuthenticatedUserId,
  handleSupabaseError,
  recordSupabaseUserAudit,
  requireAuthenticatedUserId,
} from "./helpers";

const PROFILE_FULL_COLUMNS =
  "id, username, display_name, email, avatar_url, bio, faculty, major, year, interests, skills, open_to, social_links, preferred_locale, role, moderation_status, onboarded, show_follow_lists, created_at, updated_at";

/** Public profile projection for peer profiles — strictly excludes email, role, moderation_status, onboarded & preferred_locale. */
const PROFILE_PUBLIC_COLUMNS =
  "id, username, display_name, avatar_url, bio, faculty, major, year, interests, skills, open_to, social_links, show_follow_lists, created_at, updated_at";

const PROFILE_DIRECTORY_COLUMNS =
  "id, username, display_name, avatar_url, bio, faculty, major, year, interests, skills, open_to, created_at, updated_at";

async function fetchOwnFullProfileRow(
  userId: string,
): Promise<{ data: ProfileRow | null; error: unknown }> {
  const supabase = getSupabaseBrowserClient();
  const { data: rpcData, error: rpcError } = await supabase
    .rpc("get_my_profile")
    .maybeSingle<ProfileRow>();

  if (!rpcError && rpcData && rpcData.id === userId) {
    return { data: rpcData, error: null };
  }

  if (rpcError) {
    // Graceful fallback before migration 010 is applied
    const { data: tableData, error: tableError } = await supabase
      .from("profiles")
      .select(PROFILE_FULL_COLUMNS)
      .eq("id", userId)
      .maybeSingle<ProfileRow>();
    return { data: tableData ?? null, error: tableError ?? null };
  }

  return { data: null, error: null };
}

const GALLERY_ITEM_COLUMNS =
  "id, user_id, image_url, caption, tags, created_at, updated_at";

const GALLERY_COMMENT_COLUMNS = "id, photo_id, user_id, content, created_at";

const MAX_DIRECTORY_SCAN_LIMIT = 200;
const GET_BY_IDS_CHUNK_SIZE = 60;
const VIEWER_RELEVANCE_CACHE_TTL_MS = 60_000;

let cachedViewerRelevanceProfile: {
  userId: string;
  profile: UserProfile;
  fetchedAt: number;
} | null = null;

function sanitizePostgrestSearchTerm(raw: string): string {
  return raw
    .trim()
    .replace(/[,()\\*"']/g, " ")
    .replace(/[%_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function resolveViewerProfileForRelevance(
  viewerId: string | null,
  pageItems: readonly UserProfile[],
): Promise<UserProfile | null> {
  if (!viewerId) return null;
  const fromPage = pageItems.find((u) => u.id === viewerId);
  if (fromPage) {
    cachedViewerRelevanceProfile = {
      userId: viewerId,
      profile: fromPage,
      fetchedAt: Date.now(),
    };
    return fromPage;
  }

  if (
    cachedViewerRelevanceProfile &&
    cachedViewerRelevanceProfile.userId === viewerId &&
    Date.now() - cachedViewerRelevanceProfile.fetchedAt <
      VIEWER_RELEVANCE_CACHE_TTL_MS
  ) {
    return cachedViewerRelevanceProfile.profile;
  }

  const supabase = getSupabaseBrowserClient();
  const { data } = await supabase
    .from("profiles")
    .select(PROFILE_DIRECTORY_COLUMNS)
    .eq("id", viewerId)
    .maybeSingle<ProfileRow>();

  if (!data) return null;
  const mapped = mapProfileRowToUserProfile(data);
  cachedViewerRelevanceProfile = {
    userId: viewerId,
    profile: mapped,
    fetchedAt: Date.now(),
  };
  return mapped;
}

function computeRelevanceScore(
  candidate: UserProfile,
  viewer: UserProfile | null,
): number {
  if (!viewer) return 0;
  let score = 0;
  const viewerInterests = new Set(
    viewer.interests.map((item) => item.toLocaleLowerCase()),
  );
  const viewerSkills = new Set(
    viewer.skills.map((item) => item.toLocaleLowerCase()),
  );
  const viewerOpenTo = new Set(viewer.openTo);

  for (const interest of candidate.interests) {
    if (viewerInterests.has(interest.toLocaleLowerCase())) score += 3;
  }
  for (const skill of candidate.skills) {
    if (viewerSkills.has(skill.toLocaleLowerCase())) score += 2;
  }
  for (const open of candidate.openTo) {
    if (viewerOpenTo.has(open)) score += 1;
  }
  if (candidate.faculty !== viewer.faculty) {
    score += 1;
  }
  return score;
}

export class SupabaseUserService implements IUserService {
  async getCurrentUser(): Promise<ApiResponse<UserProfile | null>> {
    try {
      const userId = await getAuthenticatedUserId();
      if (!userId) return ok(null);

      const { data, error } = await fetchOwnFullProfileRow(userId);
      if (error) {
        return handleSupabaseError(error, "Could not load the current user profile.");
      }
      return ok(data ? mapProfileRowToUserProfile(data) : null);
    } catch (error) {
      return handleSupabaseError(error, "Could not load the current user profile.");
    }
  }

  async getByUsername(
    username: string,
  ): Promise<ApiResponse<UserProfile | null>> {
    try {
      const normalized = username.trim().replace(/^@/, "");
      if (!normalized) return ok(null);

      const supabase = getSupabaseBrowserClient();
      const [viewerId, profileRes] = await Promise.all([
        getAuthenticatedUserId(),
        supabase
          .from("profiles")
          .select(PROFILE_PUBLIC_COLUMNS)
          .ilike("username", normalized)
          .maybeSingle<ProfileRow>(),
      ]);

      if (profileRes.error) {
        return handleSupabaseError(
          profileRes.error,
          "Could not load this student profile.",
        );
      }
      if (!profileRes.data) {
        return ok(null);
      }

      // Only enrich own private fields (`email`, `role`, `preferred_locale`, `moderation_status`)
      // when viewing the authenticated caller's own profile; peers receive strictly public columns.
      if (viewerId && profileRes.data.id === viewerId) {
        const own = await fetchOwnFullProfileRow(viewerId);
        if (own.data) {
          return ok(mapProfileRowToUserProfile(own.data));
        }
      }

      return ok(mapProfileRowToUserProfile(profileRes.data));
    } catch (error) {
      return handleSupabaseError(error, "Could not load this student profile.");
    }
  }

  async getByIds(ids: EntityId[]): Promise<ApiResponse<UserProfile[]>> {
    try {
      const uniqueIds = [...new Set(ids.filter(Boolean))];
      if (uniqueIds.length === 0) return ok([]);

      const supabase = getSupabaseBrowserClient();
      const chunks: EntityId[][] = [];
      for (let i = 0; i < uniqueIds.length; i += GET_BY_IDS_CHUNK_SIZE) {
        chunks.push(uniqueIds.slice(i, i + GET_BY_IDS_CHUNK_SIZE));
      }

      const chunkResults = await Promise.all(
        chunks.map((chunk) =>
          supabase
            .from("profiles")
            .select(PROFILE_DIRECTORY_COLUMNS)
            .in("id", chunk)
            .returns<ProfileRow[]>(),
        ),
      );

      const byId = new Map<EntityId, UserProfile>();
      for (const res of chunkResults) {
        if (res.error) {
          return handleSupabaseError(
            res.error,
            "Could not load student profiles.",
          );
        }
        for (const row of res.data ?? []) {
          byId.set(row.id, mapProfileRowToUserProfile(row));
        }
      }

      const ordered = uniqueIds
        .map((id) => byId.get(id))
        .filter((u): u is UserProfile => u !== undefined);
      return ok(ordered);
    } catch (error) {
      return handleSupabaseError(error, "Could not load student profiles.");
    }
  }

  async searchUsers(
    filters?: UserSearchFilters,
  ): Promise<ApiResponse<PaginatedResult<UserProfile>>> {
    try {
      const supabase = getSupabaseBrowserClient();
      const query = filters?.query?.trim() ?? "";
      const faculty = filters?.faculty?.trim() ?? "";
      const major = filters?.major?.trim() ?? "";
      const interest = filters?.interest?.trim() ?? "";
      const skill = filters?.skill?.trim() ?? "";
      const openTo = filters?.openTo;
      const sortBy = filters?.sortBy ?? "relevance";

      const page = Math.max(1, Math.floor(filters?.page ?? 1));
      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(filters?.pageSize ?? 24)),
      );
      const offset = (page - 1) * pageSize;

      // Only case-insensitive array-element substring filters (`interest` / `skill`)
      // require scanning a bounded filtered slice in JS. All normal directory pages
      // (including `sortBy: "relevance"` and "Load more" pagination) use true SQL
      // `.range()` + `{ count: "exact" }` so we never re-fetch 200 rows or cap at 200 users.
      const needsArraySubstringScan = Boolean(interest || skill);

      if (!needsArraySubstringScan) {
        let pagedQuery = supabase
          .from("profiles")
          .select(PROFILE_DIRECTORY_COLUMNS, { count: "exact" });

        if (typeof filters?.year === "number") {
          pagedQuery = pagedQuery.eq("year", filters.year);
        }
        if (openTo) {
          pagedQuery = pagedQuery.contains("open_to", [openTo]);
        }
        if (faculty && faculty !== "all") {
          const safeFaculty = sanitizePostgrestSearchTerm(faculty);
          if (safeFaculty) {
            pagedQuery = pagedQuery.ilike("faculty", `%${safeFaculty}%`);
          }
        }
        if (major) {
          const safeMajor = sanitizePostgrestSearchTerm(major);
          if (safeMajor) {
            pagedQuery = pagedQuery.ilike("major", `%${safeMajor}%`);
          }
        }
        if (query) {
          const safeQ = sanitizePostgrestSearchTerm(query);
          if (safeQ) {
            pagedQuery = pagedQuery.or(
              `display_name.ilike.%${safeQ}%,username.ilike.%${safeQ}%,faculty.ilike.%${safeQ}%,major.ilike.%${safeQ}%,bio.ilike.%${safeQ}%`,
            );
          }
        }

        if (sortBy === "name_asc") {
          pagedQuery = pagedQuery.order("display_name", { ascending: true });
        } else {
          pagedQuery = pagedQuery
            .order("created_at", { ascending: false })
            .order("id", { ascending: true });
        }

        const [viewerId, queryRes] = await Promise.all([
          sortBy === "relevance"
            ? getAuthenticatedUserId()
            : Promise.resolve(null),
          pagedQuery
            .range(offset, offset + pageSize - 1)
            .returns<ProfileRow[]>(),
        ]);

        if (queryRes.error) {
          return handleSupabaseError(
            queryRes.error,
            "Could not search students.",
          );
        }

        let items = (queryRes.data ?? []).map(mapProfileRowToUserProfile);
        if (sortBy === "relevance" && items.length > 1) {
          const viewer = await resolveViewerProfileForRelevance(
            viewerId,
            items,
          );
          if (viewer) {
            items = [...items].sort((a, b) => {
              const diff =
                computeRelevanceScore(b, viewer) -
                computeRelevanceScore(a, viewer);
              return diff !== 0
                ? diff
                : a.displayName.localeCompare(b.displayName);
            });
          }
        }

        const total = queryRes.count ?? offset + items.length;
        return ok({
          items,
          total,
          page,
          pageSize,
          hasMore: offset + items.length < total,
        });
      }

      const viewerId =
        sortBy === "relevance" ? await getAuthenticatedUserId() : null;

      let queryBuilder = supabase
        .from("profiles")
        .select(PROFILE_DIRECTORY_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(MAX_DIRECTORY_SCAN_LIMIT);
      if (typeof filters?.year === "number") {
        queryBuilder = queryBuilder.eq("year", filters.year);
      }
      if (openTo) {
        queryBuilder = queryBuilder.contains("open_to", [openTo]);
      }
      if (faculty && faculty !== "all") {
        const safeFaculty = sanitizePostgrestSearchTerm(faculty);
        if (safeFaculty) {
          queryBuilder = queryBuilder.ilike("faculty", `%${safeFaculty}%`);
        }
      }
      if (major) {
        const safeMajor = sanitizePostgrestSearchTerm(major);
        if (safeMajor) {
          queryBuilder = queryBuilder.ilike("major", `%${safeMajor}%`);
        }
      }

      const { data, error } = await queryBuilder.returns<ProfileRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not search students.");
      }

      const allUsers = (data ?? []).map(mapProfileRowToUserProfile);
      const viewer = await resolveViewerProfileForRelevance(viewerId, allUsers);

      const filtered = allUsers.filter((user) => {
        if (
          query &&
          !matchesAnyText(
            [
              user.displayName,
              user.username,
              user.bio,
              user.faculty,
              user.major,
              ...user.interests,
              ...user.skills,
            ],
            query,
          )
        ) {
          return false;
        }
        if (
          faculty &&
          faculty !== "all" &&
          !matchesText(user.faculty, faculty)
        ) {
          return false;
        }
        if (major && !matchesText(user.major, major)) {
          return false;
        }
        if (
          interest &&
          !user.interests.some((item) => matchesText(item, interest))
        ) {
          return false;
        }
        if (skill && !user.skills.some((item) => matchesText(item, skill))) {
          return false;
        }
        if (openTo && !user.openTo.includes(openTo)) {
          return false;
        }
        return true;
      });

      const sorted = [...filtered].sort((a, b) => {
        if (sortBy === "name_asc") {
          return a.displayName.localeCompare(b.displayName);
        }
        if (sortBy === "newest") {
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        }
        const diff =
          computeRelevanceScore(b, viewer) - computeRelevanceScore(a, viewer);
        return diff !== 0 ? diff : a.displayName.localeCompare(b.displayName);
      });

      return ok(paginate(sorted, { page, pageSize }));
    } catch (error) {
      return handleSupabaseError(error, "Could not search students.");
    }
  }

  async updateProfile(
    input: UpdateProfileInput,
  ): Promise<ApiResponse<UserProfile>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsedPatch = patchProfileSchema.safeParse(input);
      if (!parsedPatch.success) {
        return zodFail(parsedPatch.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data: existingRow, error: fetchError } =
        await fetchOwnFullProfileRow(auth.userId);

      if (fetchError) {
        return handleSupabaseError(fetchError, "Could not load your profile.");
      }
      if (!existingRow) {
        return fail("NOT_FOUND", "Current user profile could not be found.");
      }

      const existing = mapProfileRowToUserProfile(existingRow);
      const patchKeys = Object.keys(parsedPatch.data);
      const isLightweightPatchOnly =
        patchKeys.length > 0 &&
        patchKeys.every(
          (k) =>
            k === "onboarded" ||
            k === "preferredLocale" ||
            k === "showFollowLists",
        );

      // Validate full profile invariants whenever core identity/profile fields are edited
      if (!isLightweightPatchOnly) {
        const mergedEditable = {
          displayName: parsedPatch.data.displayName ?? existing.displayName,
          bio: parsedPatch.data.bio ?? existing.bio,
          faculty: parsedPatch.data.faculty ?? existing.faculty,
          major: parsedPatch.data.major ?? existing.major,
          year: parsedPatch.data.year ?? existing.year,
          avatarUrl:
            parsedPatch.data.avatarUrl !== undefined
              ? parsedPatch.data.avatarUrl
              : existing.avatarUrl,
          interests: parsedPatch.data.interests ?? existing.interests,
          skills: parsedPatch.data.skills ?? existing.skills,
          openTo: parsedPatch.data.openTo ?? existing.openTo,
          socialLinks:
            parsedPatch.data.socialLinks !== undefined
              ? { ...existing.socialLinks, ...parsedPatch.data.socialLinks }
              : existing.socialLinks,
          preferredLocale:
            parsedPatch.data.preferredLocale ?? existing.preferredLocale,
          ...(parsedPatch.data.onboarded !== undefined
            ? { onboarded: parsedPatch.data.onboarded }
            : {}),
          ...(parsedPatch.data.showFollowLists !== undefined
            ? { showFollowLists: parsedPatch.data.showFollowLists }
            : {}),
        };

        const fullCheck = updateProfileSchema.safeParse(mergedEditable);
        if (!fullCheck.success) {
          return zodFail(fullCheck.error);
        }
      }

      // Explicitly map ONLY safe editable columns (never sends `role` or `moderation_status`)
      const rowPatch = mapUserProfilePatchToRow({
        ...parsedPatch.data,
        ...(parsedPatch.data.socialLinks !== undefined
          ? {
              socialLinks: {
                ...existing.socialLinks,
                ...parsedPatch.data.socialLinks,
              },
            }
          : {}),
      });

      const { data: updatedRow, error: updateError } = await supabase
        .from("profiles")
        .update(rowPatch)
        .eq("id", auth.userId)
        .select(PROFILE_PUBLIC_COLUMNS)
        .single<ProfileRow>();

      if (updateError) {
        return handleSupabaseError(updateError, "Could not update your profile.");
      }

      const finalProfile = mapProfileRowToUserProfile({
        ...updatedRow,
        email: existingRow.email,
        role: existingRow.role,
        moderation_status: existingRow.moderation_status,
        onboarded: parsedPatch.data.onboarded ?? existingRow.onboarded,
        preferred_locale:
          parsedPatch.data.preferredLocale ?? existingRow.preferred_locale,
      });

      // Best-effort cleanup of replaced or removed avatar in Supabase Storage
      if (
        parsedPatch.data.avatarUrl !== undefined &&
        existing.avatarUrl &&
        existing.avatarUrl !== finalProfile.avatarUrl
      ) {
        void deleteImage(existing.avatarUrl);
      }
      recordSupabaseUserAudit({
        category: "profile",
        action: "profile.update",
        severity: "info",
        actorId: auth.userId,
        actorName: finalProfile.displayName,
        actorFaculty: finalProfile.faculty,
        targetType: "user",
        targetId: finalProfile.id,
        targetLabel: finalProfile.displayName,
        metadata: { updatedFields: patchKeys },
      });

      return ok(finalProfile);
    } catch (error) {
      return handleSupabaseError(error, "Could not update your profile.");
    }
  }

  async getGallery(
    userId: EntityId,
    pagination?: PaginationParams,
  ): Promise<ApiResponse<PaginatedResult<GalleryItem>>> {
    try {
      const page = Math.max(1, Math.floor(pagination?.page ?? 1));
      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(pagination?.pageSize ?? 24)),
      );
      const offset = (page - 1) * pageSize;

      const supabase = getSupabaseBrowserClient();
      const { data, count, error } = await supabase
        .from("gallery_items")
        .select(GALLERY_ITEM_COLUMNS, { count: "exact" })
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .range(offset, offset + pageSize - 1)
        .returns<GalleryItemRow[]>();

      if (error) {
        return handleSupabaseError(error, "Could not load gallery items.");
      }

      const items = (data ?? []).map(mapGalleryItemRowToDomain);
      const total = count ?? offset + items.length;
      return ok({
        items,
        total,
        page,
        pageSize,
        hasMore: offset + items.length < total,
      });
    } catch (error) {
      return handleSupabaseError(error, "Could not load gallery items.");
    }
  }

  async addGalleryItem(
    input: AddGalleryItemInput,
  ): Promise<ApiResponse<GalleryItem>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = addGalleryItemSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const insertRow = mapGalleryItemToInsertRow({
        userId: auth.userId,
        imageUrl: parsed.data.imageUrl,
        caption: parsed.data.caption,
        tags: parsed.data.tags,
      });

      const { data, error } = await supabase
        .from("gallery_items")
        .insert(insertRow)
        .select(GALLERY_ITEM_COLUMNS)
        .single<GalleryItemRow>();

      if (error) {
        return handleSupabaseError(error, "Could not add gallery photo.");
      }

      const item = mapGalleryItemRowToDomain(data);
      recordSupabaseUserAudit({
        category: "media",
        action: "profile.gallery.add",
        severity: "info",
        actorId: auth.userId,
        targetType: "gallery_item",
        targetId: item.id,
        targetLabel: item.caption || item.id,
        metadata: { tagsCount: item.tags.length },
      });

      return ok(item);
    } catch (error) {
      return handleSupabaseError(error, "Could not add gallery photo.");
    }
  }

  async updateGalleryItem(
    itemId: EntityId,
    input: UpdateGalleryItemInput,
  ): Promise<ApiResponse<GalleryItem>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = updateGalleryItemSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("gallery_items")
        .select(GALLERY_ITEM_COLUMNS)
        .eq("id", itemId)
        .maybeSingle<GalleryItemRow>();

      if (fetchError) {
        return handleSupabaseError(fetchError, "Could not find gallery photo.");
      }
      if (!existing) {
        return fail("NOT_FOUND", "Gallery item not found.");
      }
      if (existing.user_id !== auth.userId) {
        return fail(
          "FORBIDDEN",
          "You can only edit your own gallery photos.",
        );
      }

      const { data: updatedRow, error: updateError } = await supabase
        .from("gallery_items")
        .update(
          mapGalleryItemToUpdateRow({
            imageUrl: parsed.data.imageUrl,
            caption: parsed.data.caption,
            tags: parsed.data.tags,
          }),
        )
        .eq("id", itemId)
        .eq("user_id", auth.userId)
        .select(GALLERY_ITEM_COLUMNS)
        .single<GalleryItemRow>();

      if (updateError) {
        return handleSupabaseError(
          updateError,
          "Could not update gallery photo.",
        );
      }

      if (
        parsed.data.imageUrl &&
        existing.image_url !== parsed.data.imageUrl
      ) {
        void deleteImage(existing.image_url);
      }

      const item = mapGalleryItemRowToDomain(updatedRow);
      recordSupabaseUserAudit({
        category: "media",
        action: "profile.gallery.update",
        severity: "info",
        actorId: auth.userId,
        targetType: "gallery_item",
        targetId: item.id,
        targetLabel: item.caption || item.id,
        metadata: { tagsCount: item.tags.length },
      });

      return ok(item);
    } catch (error) {
      return handleSupabaseError(error, "Could not update gallery photo.");
    }
  }

  async deleteGalleryItem(
    itemId: EntityId,
  ): Promise<ApiResponse<{ id: EntityId }>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("gallery_items")
        .select("id, user_id, image_url, caption")
        .eq("id", itemId)
        .maybeSingle<Pick<GalleryItemRow, "id" | "user_id" | "image_url" | "caption">>();

      if (fetchError) {
        return handleSupabaseError(fetchError, "Could not find gallery photo.");
      }
      if (!existing) {
        return fail("NOT_FOUND", "Gallery item not found.");
      }
      if (existing.user_id !== auth.userId) {
        return fail("FORBIDDEN", "You can only delete your own gallery photos.");
      }

      const { error: deleteError } = await supabase
        .from("gallery_items")
        .delete()
        .eq("id", itemId);

      if (deleteError) {
        return handleSupabaseError(deleteError, "Could not delete gallery photo.");
      }

      // Best-effort storage object cleanup
      void deleteImage(existing.image_url);

      recordSupabaseUserAudit({
        category: "media",
        action: "profile.gallery.delete",
        severity: "info",
        actorId: auth.userId,
        targetType: "gallery_item",
        targetId: itemId,
        targetLabel: existing.caption || itemId,
      });

      return ok({ id: itemId });
    } catch (error) {
      return handleSupabaseError(error, "Could not delete gallery photo.");
    }
  }

  async followUser(
    targetUserId: EntityId,
  ): Promise<ApiResponse<{ following: true }>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      if (!targetUserId || targetUserId === auth.userId) {
        return fail("INVALID_INPUT", "You cannot follow yourself.");
      }

      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase.from("user_follows").insert({
        follower_id: auth.userId,
        following_id: targetUserId,
      });

      if (error && error.code !== "23505") {
        return handleSupabaseError(error, "Could not follow this student.");
      }

      if (!error) {
        recordSupabaseUserAudit({
          category: "profile",
          action: "profile.follow",
          severity: "info",
          actorId: auth.userId,
          targetType: "user",
          targetId: targetUserId,
        });
      }

      return ok({ following: true });
    } catch (error) {
      return handleSupabaseError(error, "Could not follow this student.");
    }
  }

  async unfollowUser(
    targetUserId: EntityId,
  ): Promise<ApiResponse<{ following: false }>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      if (!targetUserId || targetUserId === auth.userId) {
        return ok({ following: false });
      }

      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase
        .from("user_follows")
        .delete()
        .eq("follower_id", auth.userId)
        .eq("following_id", targetUserId);

      if (error) {
        return handleSupabaseError(error, "Could not unfollow this student.");
      }

      recordSupabaseUserAudit({
        category: "profile",
        action: "profile.unfollow",
        severity: "info",
        actorId: auth.userId,
        targetType: "user",
        targetId: targetUserId,
      });

      return ok({ following: false });
    } catch (error) {
      return handleSupabaseError(error, "Could not unfollow this student.");
    }
  }

  async isFollowing(targetUserId: EntityId): Promise<ApiResponse<boolean>> {
    try {
      const viewerId = await getAuthenticatedUserId();
      if (!viewerId || !targetUserId || viewerId === targetUserId) {
        return ok(false);
      }

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("user_follows")
        .select("following_id")
        .eq("follower_id", viewerId)
        .eq("following_id", targetUserId)
        .maybeSingle<{ following_id: string }>();

      if (error) {
        return handleSupabaseError(error, "Could not check follow status.");
      }

      return ok(Boolean(data));
    } catch (error) {
      return handleSupabaseError(error, "Could not check follow status.");
    }
  }

  async getFollowCounts(userId: EntityId): Promise<ApiResponse<FollowCounts>> {
    try {
      if (!userId) {
        return ok({ followersCount: 0, followingCount: 0 });
      }

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase.rpc("get_follow_counts", {
        target_user_id: userId,
      });

      if (error) {
        return handleSupabaseError(error, "Could not load follow counts.");
      }

      const row = Array.isArray(data)
        ? (data[0] as
            | {
                followers_count?: number | string;
                following_count?: number | string;
              }
            | undefined)
        : (data as {
            followers_count?: number | string;
            following_count?: number | string;
          } | null);

      return ok({
        followersCount: Number(row?.followers_count ?? 0) || 0,
        followingCount: Number(row?.following_count ?? 0) || 0,
      });
    } catch (error) {
      return handleSupabaseError(error, "Could not load follow counts.");
    }
  }

  private async fetchFollowList(
    userId: EntityId,
    listType: "followers" | "following",
  ): Promise<ApiResponse<FollowListResult>> {
    try {
      if (!userId) {
        return ok({ isPrivate: false, items: [], total: 0 });
      }

      const supabase = getSupabaseBrowserClient();
      const viewerId = await getAuthenticatedUserId();

      const { data: targetRow, error: targetError } = await supabase
        .from("profiles")
        .select("id, show_follow_lists")
        .eq("id", userId)
        .maybeSingle<{ id: string; show_follow_lists?: boolean }>();

      if (targetError) {
        return handleSupabaseError(
          targetError,
          "Could not check follow list privacy.",
        );
      }
      if (!targetRow) {
        return ok({ isPrivate: false, items: [], total: 0 });
      }

      if (targetRow.show_follow_lists === false && viewerId !== userId) {
        return ok({ isPrivate: true, items: [], total: 0 });
      }

      const { data: rpcRows, error: rpcError } = await supabase.rpc(
        "get_follow_list",
        {
          target_user_id: userId,
          list_type: listType,
        },
      );

      if (rpcError) {
        return handleSupabaseError(
          rpcError,
          listType === "followers"
            ? "Could not load followers list."
            : "Could not load following list.",
        );
      }

      const listRows = Array.isArray(rpcRows)
        ? (rpcRows as { user_id: string; followed_at: string }[])
        : [];

      const orderedIds = listRows.map((row) => row.user_id).filter(Boolean);
      if (orderedIds.length === 0) {
        return ok({ isPrivate: false, items: [], total: 0 });
      }

      const usersRes = await this.getByIds(orderedIds);
      if (!usersRes.success) return usersRes;

      return ok({
        isPrivate: false,
        items: usersRes.data,
        total: usersRes.data.length,
      });
    } catch (error) {
      return handleSupabaseError(
        error,
        listType === "followers"
          ? "Could not load followers list."
          : "Could not load following list.",
      );
    }
  }

  async getFollowers(userId: EntityId): Promise<ApiResponse<FollowListResult>> {
    return this.fetchFollowList(userId, "followers");
  }

  async getFollowing(userId: EntityId): Promise<ApiResponse<FollowListResult>> {
    return this.fetchFollowList(userId, "following");
  }

  async getFollowingIds(userId: EntityId): Promise<ApiResponse<EntityId[]>> {
    try {
      if (!userId) return ok([]);

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("user_follows")
        .select("following_id")
        .eq("follower_id", userId)
        .returns<{ following_id: string }[]>();

      if (error) {
        return handleSupabaseError(error, "Could not load following IDs.");
      }

      return ok((data ?? []).map((row) => row.following_id));
    } catch (error) {
      return handleSupabaseError(error, "Could not load following IDs.");
    }
  }

  async getGalleryInteractionCounts(
    photoIds: EntityId[],
  ): Promise<ApiResponse<Record<EntityId, GalleryInteractionSummary>>> {
    try {
      const uniqueIds = [...new Set(photoIds.filter(Boolean))];
      const result: Record<EntityId, GalleryInteractionSummary> = {};
      if (uniqueIds.length === 0) return ok(result);

      for (const id of uniqueIds) {
        result[id] = {
          photoId: id,
          likeCount: 0,
          commentCount: 0,
          isLikedByMe: false,
        };
      }

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase.rpc(
        "get_gallery_interaction_counts",
        { photo_ids: uniqueIds },
      );

      if (error) {
        return handleSupabaseError(
          error,
          "Could not load gallery interaction counts.",
        );
      }

      const rows = Array.isArray(data)
        ? (data as {
            photo_id: string;
            like_count: number | string;
            comment_count: number | string;
            is_liked_by_me: boolean;
          }[])
        : [];

      for (const row of rows) {
        if (!row.photo_id) continue;
        result[row.photo_id] = {
          photoId: row.photo_id,
          likeCount: Number(row.like_count ?? 0) || 0,
          commentCount: Number(row.comment_count ?? 0) || 0,
          isLikedByMe: Boolean(row.is_liked_by_me),
        };
      }

      return ok(result);
    } catch (error) {
      return handleSupabaseError(
        error,
        "Could not load gallery interaction counts.",
      );
    }
  }

  async toggleGalleryLike(
    photoId: EntityId,
  ): Promise<ApiResponse<{ liked: boolean; likeCount: number }>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;
      if (!photoId) {
        return fail("INVALID_INPUT", "Photo ID is required.");
      }

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: checkError } = await supabase
        .from("gallery_likes")
        .select("photo_id")
        .eq("photo_id", photoId)
        .eq("user_id", auth.userId)
        .maybeSingle<Pick<GalleryLikeRow, "photo_id">>();

      if (checkError) {
        return handleSupabaseError(checkError, "Could not update photo like.");
      }

      let liked: boolean;
      if (existing) {
        const { error: deleteError } = await supabase
          .from("gallery_likes")
          .delete()
          .eq("photo_id", photoId)
          .eq("user_id", auth.userId);
        if (deleteError) {
          return handleSupabaseError(
            deleteError,
            "Could not remove photo like.",
          );
        }
        liked = false;
      } else {
        const { error: insertError } = await supabase
          .from("gallery_likes")
          .insert({ photo_id: photoId, user_id: auth.userId });
        if (insertError && insertError.code !== "23505") {
          return handleSupabaseError(insertError, "Could not like photo.");
        }
        liked = true;
      }

      const { count, error: countError } = await supabase
        .from("gallery_likes")
        .select("photo_id", { count: "exact", head: true })
        .eq("photo_id", photoId);

      if (countError) {
        return handleSupabaseError(
          countError,
          "Could not refresh photo like count.",
        );
      }

      const likeCount = count ?? 0;
      recordSupabaseUserAudit({
        category: "media",
        action: liked ? "profile.gallery.like" : "profile.gallery.unlike",
        severity: "info",
        actorId: auth.userId,
        targetType: "gallery_item",
        targetId: photoId,
        metadata: { likeCount },
      });

      return ok({ liked, likeCount });
    } catch (error) {
      return handleSupabaseError(error, "Could not update photo like.");
    }
  }

  async getGalleryPhotoInteractions(
    photoId: EntityId,
    options?: { limit?: number; offset?: number },
  ): Promise<ApiResponse<GalleryPhotoInteractions>> {
    try {
      const limit = Math.max(1, Math.min(50, options?.limit ?? 20));
      const offset = Math.max(0, options?.offset ?? 0);

      const supabase = getSupabaseBrowserClient();
      const viewerId = await getAuthenticatedUserId();

      const [likesCountRes, myLikeRes, commentsRes] = await Promise.all([
        supabase
          .from("gallery_likes")
          .select("photo_id", { count: "exact", head: true })
          .eq("photo_id", photoId),
        viewerId
          ? supabase
              .from("gallery_likes")
              .select("photo_id")
              .eq("photo_id", photoId)
              .eq("user_id", viewerId)
              .maybeSingle<Pick<GalleryLikeRow, "photo_id">>()
          : Promise.resolve({ data: null, error: null }),
        supabase
          .from("gallery_comments")
          .select(GALLERY_COMMENT_COLUMNS, { count: "exact" })
          .eq("photo_id", photoId)
          .order("created_at", { ascending: true })
          .range(offset, offset + limit - 1)
          .returns<GalleryCommentRow[]>(),
      ]);

      if (likesCountRes.error) {
        return handleSupabaseError(
          likesCountRes.error,
          "Could not load photo likes.",
        );
      }
      if (myLikeRes.error) {
        return handleSupabaseError(
          myLikeRes.error,
          "Could not verify photo like state.",
        );
      }
      if (commentsRes.error) {
        return handleSupabaseError(
          commentsRes.error,
          "Could not load photo comments.",
        );
      }

      const rawRows = commentsRes.data ?? [];
      const totalComments = commentsRes.count ?? rawRows.length;
      const authorIds = [...new Set(rawRows.map((row) => row.user_id))];
      const authorsRes =
        authorIds.length > 0 ? await this.getByIds(authorIds) : ok([]);

      const authorById = new Map<EntityId, UserProfile>();
      if (authorsRes.success) {
        for (const u of authorsRes.data) {
          authorById.set(u.id, u);
        }
      }

      const comments: GalleryComment[] = rawRows.map((row) => {
        const author = authorById.get(row.user_id);
        return {
          id: row.id,
          photoId: row.photo_id,
          userId: row.user_id,
          content: row.content,
          createdAt: row.created_at,
          author: author
            ? {
                id: author.id,
                username: author.username,
                displayName: author.displayName,
                avatarUrl: author.avatarUrl,
                faculty: author.faculty,
                year: author.year,
              }
            : null,
        };
      });

      const nextOffset = offset + comments.length;
      return ok({
        photoId,
        likeCount: likesCountRes.count ?? 0,
        commentCount: totalComments,
        isLikedByMe: Boolean(myLikeRes.data),
        comments,
        hasMoreComments: nextOffset < totalComments,
        nextOffset,
      });
    } catch (error) {
      return handleSupabaseError(
        error,
        "Could not load photo likes and comments.",
      );
    }
  }

  async addGalleryComment(
    photoId: EntityId,
    content: string,
  ): Promise<ApiResponse<{ comment: GalleryComment; commentCount: number }>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = addGalleryCommentSchema.safeParse({ content });
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data: insertedRow, error: insertError } = await supabase
        .from("gallery_comments")
        .insert({
          photo_id: photoId,
          user_id: auth.userId,
          content: parsed.data.content,
        })
        .select(GALLERY_COMMENT_COLUMNS)
        .single<GalleryCommentRow>();

      if (insertError) {
        return handleSupabaseError(insertError, "Could not post comment.");
      }

      const [authorRes, countRes] = await Promise.all([
        this.getByIds([auth.userId]),
        supabase
          .from("gallery_comments")
          .select("id", { count: "exact", head: true })
          .eq("photo_id", photoId),
      ]);

      const author =
        authorRes.success && authorRes.data[0] ? authorRes.data[0] : null;
      const commentCount = countRes.count ?? 1;

      const comment: GalleryComment = {
        id: insertedRow.id,
        photoId: insertedRow.photo_id,
        userId: insertedRow.user_id,
        content: insertedRow.content,
        createdAt: insertedRow.created_at,
        author: author
          ? {
              id: author.id,
              username: author.username,
              displayName: author.displayName,
              avatarUrl: author.avatarUrl,
              faculty: author.faculty,
              year: author.year,
            }
          : null,
      };

      recordSupabaseUserAudit({
        category: "media",
        action: "profile.gallery.comment.add",
        severity: "info",
        actorId: auth.userId,
        actorName: author?.displayName,
        actorFaculty: author?.faculty,
        targetType: "gallery_item",
        targetId: photoId,
        metadata: { commentId: comment.id, commentCount },
      });

      return ok({ comment, commentCount });
    } catch (error) {
      return handleSupabaseError(error, "Could not post comment.");
    }
  }

  async deleteGalleryComment(
    commentId: EntityId,
  ): Promise<
    ApiResponse<{ id: EntityId; photoId: EntityId; commentCount: number }>
  > {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("gallery_comments")
        .select("id, photo_id, user_id")
        .eq("id", commentId)
        .maybeSingle<Pick<GalleryCommentRow, "id" | "photo_id" | "user_id">>();

      if (fetchError) {
        return handleSupabaseError(fetchError, "Could not find comment.");
      }
      if (!existing) {
        return fail("NOT_FOUND", "Comment not found.");
      }

      if (existing.user_id !== auth.userId) {
        const { data: photoRow } = await supabase
          .from("gallery_items")
          .select("user_id")
          .eq("id", existing.photo_id)
          .maybeSingle<{ user_id: string }>();
        if (!photoRow || photoRow.user_id !== auth.userId) {
          return fail(
            "FORBIDDEN",
            "You can only delete your own comments or comments on your photos.",
          );
        }
      }

      const { error: deleteError } = await supabase
        .from("gallery_comments")
        .delete()
        .eq("id", commentId);

      if (deleteError) {
        return handleSupabaseError(deleteError, "Could not delete comment.");
      }

      const { count } = await supabase
        .from("gallery_comments")
        .select("id", { count: "exact", head: true })
        .eq("photo_id", existing.photo_id);

      const commentCount = count ?? 0;
      recordSupabaseUserAudit({
        category: "media",
        action: "profile.gallery.comment.delete",
        severity: "info",
        actorId: auth.userId,
        targetType: "gallery_item",
        targetId: existing.photo_id,
        metadata: { commentId, commentCount },
      });

      return ok({
        id: commentId,
        photoId: existing.photo_id,
        commentCount,
      });
    } catch (error) {
      return handleSupabaseError(error, "Could not delete comment.");
    }
  }
}
