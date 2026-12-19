import { deleteImage } from "@/lib/media/media-adapter";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  mapGalleryItemRowToDomain,
  mapGalleryItemToInsertRow,
  mapGalleryItemToUpdateRow,
  mapProfileRowToUserProfile,
  mapUserProfilePatchToRow,
  type GalleryItemRow,
  type ProfileRow,
} from "@/lib/supabase/mappers";
import {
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
  GalleryItem,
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

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle<ProfileRow>();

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
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .ilike("username", normalized)
        .maybeSingle<ProfileRow>();

      if (error) {
        return handleSupabaseError(error, "Could not load this student profile.");
      }
      return ok(data ? mapProfileRowToUserProfile(data) : null);
    } catch (error) {
      return handleSupabaseError(error, "Could not load this student profile.");
    }
  }

  async getByIds(ids: EntityId[]): Promise<ApiResponse<UserProfile[]>> {
    try {
      const uniqueIds = [...new Set(ids.filter(Boolean))];
      if (uniqueIds.length === 0) return ok([]);

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .in("id", uniqueIds)
        .returns<ProfileRow[]>();

      if (error) {
        return handleSupabaseError(error, "Could not load student profiles.");
      }

      const byId = new Map(
        (data ?? []).map((row) => [row.id, mapProfileRowToUserProfile(row)]),
      );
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
      const viewerId = await getAuthenticatedUserId();

      let queryBuilder = supabase.from("profiles").select("*");
      if (typeof filters?.year === "number") {
        queryBuilder = queryBuilder.eq("year", filters.year);
      }

      const { data, error } = await queryBuilder.returns<ProfileRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not search students.");
      }

      const allUsers = (data ?? []).map(mapProfileRowToUserProfile);
      const viewer = viewerId
        ? (allUsers.find((u) => u.id === viewerId) ?? null)
        : null;

      const query = filters?.query?.trim() ?? "";
      const faculty = filters?.faculty?.trim() ?? "";
      const major = filters?.major?.trim() ?? "";
      const interest = filters?.interest?.trim() ?? "";
      const skill = filters?.skill?.trim() ?? "";
      const openTo = filters?.openTo;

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

      const sortBy = filters?.sortBy ?? "relevance";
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

      return ok(paginate(sorted, filters));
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
      const { data: existingRow, error: fetchError } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", auth.userId)
        .maybeSingle<ProfileRow>();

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
        patchKeys.every((k) => k === "onboarded" || k === "preferredLocale");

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
        .select("*")
        .single<ProfileRow>();

      if (updateError) {
        return handleSupabaseError(updateError, "Could not update your profile.");
      }

      const finalProfile = mapProfileRowToUserProfile(updatedRow);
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
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("gallery_items")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .returns<GalleryItemRow[]>();

      if (error) {
        return handleSupabaseError(error, "Could not load gallery items.");
      }

      const items = (data ?? []).map(mapGalleryItemRowToDomain);
      return ok(paginate(items, pagination));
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
        .select("*")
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
        .select("*")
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
        .select("*")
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
        .select("*")
        .eq("id", itemId)
        .maybeSingle<GalleryItemRow>();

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
}
