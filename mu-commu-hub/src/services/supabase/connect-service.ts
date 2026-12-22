import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  mapConnectListingRowToDomain,
  mapConnectListingToInsertRow,
  mapConnectListingToUpdateRow,
  mapConnectRequestRowToDomain,
  mapConnectRequestToInsertRow,
  type ConnectListingRow,
  type ConnectRequestRow,
} from "@/lib/supabase/mappers";
import {
  createConnectListingSchema,
  createConnectRequestSchema,
  updateConnectListingSchema,
} from "@/lib/validation";
import type {
  ConnectListingFilters,
  CreateConnectListingInput,
  IConnectService,
  MyListingsFilters,
  MyRequestsFilters,
  RequestToJoinInput,
  UpdateConnectListingInput,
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
  ConnectListing,
  ConnectRequest,
  EntityId,
  PaginatedResult,
} from "@/types";
import {
  handleSupabaseError,
  recordSupabaseUserAudit,
  requireAuthenticatedUserId,
} from "./helpers";

const CONNECT_LISTING_COLUMNS =
  "id, author_id, mode, category, title, description, work_mode, location, max_slots, filled_slots, roles_needed, skills, faculty_requirement, deadline_at, status, created_at, updated_at";

const CONNECT_REQUEST_COLUMNS =
  "id, listing_id, requester_id, role, message, status, created_at, updated_at";

const MAX_LISTING_SCAN_LIMIT = 200;

export class SupabaseConnectService implements IConnectService {
  async listListings(
    filters?: ConnectListingFilters,
  ): Promise<ApiResponse<PaginatedResult<ConnectListing>>> {
    try {
      const supabase = getSupabaseBrowserClient();
      const page = Math.max(1, Math.floor(filters?.page ?? 1));
      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(filters?.pageSize ?? 24)),
      );
      const faculty = filters?.faculty?.trim() ?? "";
      const search = filters?.search?.trim() ?? "";
      const skill = filters?.skill?.trim() ?? "";
      const sortBy = filters?.sortBy ?? "newest";

      const hasFuzzyClientFilter =
        Boolean(
          search ||
            skill ||
            (faculty && faculty.toLocaleLowerCase() !== "all"),
        ) || sortBy === "slots_remaining";

      const buildQuery = (withCount: boolean) => {
        let qb = supabase
          .from("connect_listings")
          .select(
            CONNECT_LISTING_COLUMNS,
            withCount ? { count: "exact" } : undefined,
          );
        if (filters?.mode) qb = qb.eq("mode", filters.mode);
        if (filters?.category) qb = qb.eq("category", filters.category);
        if (filters?.workMode) qb = qb.eq("work_mode", filters.workMode);
        if (filters?.status) qb = qb.eq("status", filters.status);
        if (filters?.authorId) qb = qb.eq("author_id", filters.authorId);
        return qb;
      };

      if (!hasFuzzyClientFilter) {
        const offset = (page - 1) * pageSize;
        let queryBuilder = buildQuery(true);

        if (sortBy === "deadline_soon") {
          queryBuilder = queryBuilder.order("deadline_at", {
            ascending: true,
            nullsFirst: false,
          });
        } else {
          queryBuilder = queryBuilder.order("created_at", { ascending: false });
        }

        const { data, count, error } = await queryBuilder
          .range(offset, offset + pageSize - 1)
          .returns<ConnectListingRow[]>();
        if (error) {
          return handleSupabaseError(error, "Could not load Connect listings.");
        }

        const items = (data ?? []).map(mapConnectListingRowToDomain);
        const total = count ?? offset + items.length;
        return ok({
          items,
          total,
          page,
          pageSize,
          hasMore: offset + items.length < total,
        });
      }

      const queryBuilder = buildQuery(false)
        .order("created_at", { ascending: false })
        .limit(MAX_LISTING_SCAN_LIMIT);

      const { data, error } = await queryBuilder.returns<ConnectListingRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load Connect listings.");
      }

      const allListings = (data ?? []).map(mapConnectListingRowToDomain);

      const userFacultyById = new Map<string, string>();
      if (
        faculty &&
        faculty.toLocaleLowerCase() !== "all" &&
        allListings.length > 0
      ) {
        const authorIds = [...new Set(allListings.map((l) => l.authorId))];
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, faculty")
          .in("id", authorIds)
          .returns<{ id: string; faculty: string }[]>();

        for (const row of profiles ?? []) {
          userFacultyById.set(row.id, row.faculty);
        }
      }

      const filtered = allListings.filter((listing) => {
        if (faculty && faculty.toLocaleLowerCase() !== "all") {
          const reqFaculty = listing.facultyRequirement;
          const authorFaculty = userFacultyById.get(listing.authorId);
          const matchesReq = reqFaculty
            ? matchesText(reqFaculty, faculty)
            : false;
          const matchesAuthor = authorFaculty
            ? matchesText(authorFaculty, faculty)
            : false;
          if (!matchesReq && !matchesAuthor) {
            return false;
          }
        }
        if (
          skill &&
          !matchesAnyText(
            [...listing.skillsNeeded, ...(listing.rolesNeeded ?? [])],
            skill,
          )
        ) {
          return false;
        }
        if (
          search &&
          !matchesAnyText(
            [
              listing.title,
              listing.description,
              listing.category,
              listing.location,
              listing.facultyRequirement,
              ...listing.skillsNeeded,
              ...(listing.rolesNeeded ?? []),
            ],
            search,
          )
        ) {
          return false;
        }
        return true;
      });

      const sorted = [...filtered].sort((a, b) => {
        if (sortBy === "deadline_soon") {
          const aTime = a.deadlineAt
            ? Date.parse(a.deadlineAt)
            : Number.MAX_SAFE_INTEGER;
          const bTime = b.deadlineAt
            ? Date.parse(b.deadlineAt)
            : Number.MAX_SAFE_INTEGER;
          return aTime - bTime;
        }
        if (sortBy === "slots_remaining") {
          const aRem = Math.max(0, a.maxSlots - a.filledSlots);
          const bRem = Math.max(0, b.maxSlots - b.filledSlots);
          return bRem - aRem || Date.parse(b.createdAt) - Date.parse(a.createdAt);
        }
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });

      return ok(paginate(sorted, { page, pageSize }));
    } catch (error) {
      return handleSupabaseError(error, "Could not load Connect listings.");
    }
  }

  async getListingById(
    listingId: EntityId,
  ): Promise<ApiResponse<ConnectListing | null>> {
    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("connect_listings")
        .select(CONNECT_LISTING_COLUMNS)
        .eq("id", listingId)
        .maybeSingle<ConnectListingRow>();

      if (error) {
        return handleSupabaseError(error, "Could not load listing details.");
      }
      return ok(data ? mapConnectListingRowToDomain(data) : null);
    } catch (error) {
      return handleSupabaseError(error, "Could not load listing details.");
    }
  }

  async createListing(
    input: CreateConnectListingInput,
  ): Promise<ApiResponse<ConnectListing>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = createConnectListingSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("connect_listings")
        .insert(
          mapConnectListingToInsertRow({
            authorId: auth.userId,
            mode: parsed.data.mode,
            category: parsed.data.category,
            title: parsed.data.title,
            description: parsed.data.description,
            workMode: parsed.data.workMode,
            location: parsed.data.location,
            maxSlots: parsed.data.maxSlots,
            filledSlots: 1,
            rolesNeeded: parsed.data.rolesNeeded,
            skillsNeeded: parsed.data.skillsNeeded,
            facultyRequirement: parsed.data.facultyRequirement,
            deadlineAt: parsed.data.deadlineAt,
            status: parsed.data.maxSlots <= 1 ? "full" : "open",
          }),
        )
        .select(CONNECT_LISTING_COLUMNS)
        .single<ConnectListingRow>();

      if (error) {
        return handleSupabaseError(error, "Could not create Connect listing.");
      }

      const listing = mapConnectListingRowToDomain(data);
      recordSupabaseUserAudit({
        category: "connect",
        action: "connect.listing.create",
        severity: "info",
        actorId: auth.userId,
        targetType: "connect_listing",
        targetId: listing.id,
        targetLabel: listing.title,
        metadata: {
          mode: listing.mode,
          category: listing.category,
          maxSlots: listing.maxSlots,
        },
      });

      return ok(listing);
    } catch (error) {
      return handleSupabaseError(error, "Could not create Connect listing.");
    }
  }

  async updateListing(
    listingId: EntityId,
    input: UpdateConnectListingInput,
  ): Promise<ApiResponse<ConnectListing>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = updateConnectListingSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("connect_listings")
        .select("id, author_id, filled_slots, title")
        .eq("id", listingId)
        .maybeSingle<
          Pick<ConnectListingRow, "id" | "author_id" | "filled_slots" | "title">
        >();

      if (fetchError) {
        return handleSupabaseError(fetchError, "Could not find this listing.");
      }
      if (!existing) {
        return fail("NOT_FOUND", "Listing not found.");
      }
      if (existing.author_id !== auth.userId) {
        return fail(
          "FORBIDDEN",
          "Only the listing creator can edit this listing.",
        );
      }
      if (parsed.data.maxSlots < existing.filled_slots) {
        return fail(
          "VALIDATION_ERROR",
          `Max slots cannot be lower than filled slots (${existing.filled_slots}).`,
        );
      }

      const resolvedStatus =
        parsed.data.status === "closed"
          ? "closed"
          : parsed.data.maxSlots <= existing.filled_slots
            ? "full"
            : "open";

      const { data: updatedRow, error: updateError } = await supabase
        .from("connect_listings")
        .update(
          mapConnectListingToUpdateRow({
            mode: parsed.data.mode,
            category: parsed.data.category,
            title: parsed.data.title,
            description: parsed.data.description,
            workMode: parsed.data.workMode,
            location: parsed.data.location,
            maxSlots: parsed.data.maxSlots,
            rolesNeeded:
              parsed.data.mode === "serious"
                ? parsed.data.rolesNeeded
                : undefined,
            skillsNeeded: parsed.data.skillsNeeded,
            facultyRequirement: parsed.data.facultyRequirement,
            deadlineAt:
              parsed.data.mode === "serious"
                ? parsed.data.deadlineAt
                : undefined,
            status: resolvedStatus,
          }),
        )
        .eq("id", listingId)
        .eq("author_id", auth.userId)
        .select(CONNECT_LISTING_COLUMNS)
        .single<ConnectListingRow>();

      if (updateError) {
        return handleSupabaseError(
          updateError,
          "Could not update Connect listing.",
        );
      }

      const listing = mapConnectListingRowToDomain(updatedRow);
      recordSupabaseUserAudit({
        category: "connect",
        action: "connect.listing.update",
        severity: "info",
        actorId: auth.userId,
        targetType: "connect_listing",
        targetId: listing.id,
        targetLabel: listing.title,
        metadata: {
          mode: listing.mode,
          category: listing.category,
          status: listing.status,
          maxSlots: listing.maxSlots,
        },
      });

      return ok(listing);
    } catch (error) {
      return handleSupabaseError(error, "Could not update Connect listing.");
    }
  }

  async deleteListing(
    listingId: EntityId,
  ): Promise<ApiResponse<{ id: EntityId }>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("connect_listings")
        .select("id, author_id, filled_slots, title")
        .eq("id", listingId)
        .maybeSingle<
          Pick<ConnectListingRow, "id" | "author_id" | "filled_slots" | "title">
        >();

      if (fetchError) {
        return handleSupabaseError(fetchError, "Could not find this listing.");
      }
      if (!existing) {
        return fail("NOT_FOUND", "Listing not found.");
      }
      if (existing.author_id !== auth.userId) {
        return fail(
          "FORBIDDEN",
          "Only the listing creator can delete this listing.",
        );
      }

      const { error: deleteError } = await supabase
        .from("connect_listings")
        .delete()
        .eq("id", listingId)
        .eq("author_id", auth.userId);

      if (deleteError) {
        return handleSupabaseError(
          deleteError,
          "Could not delete Connect listing.",
        );
      }

      recordSupabaseUserAudit({
        category: "connect",
        action: "connect.listing.delete",
        severity: "info",
        actorId: auth.userId,
        targetType: "connect_listing",
        targetId: listingId,
        targetLabel: existing.title,
      });

      return ok({ id: listingId });
    } catch (error) {
      return handleSupabaseError(error, "Could not delete Connect listing.");
    }
  }

  async requestToJoin(
    input: RequestToJoinInput,
  ): Promise<ApiResponse<ConnectRequest>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = createConnectRequestSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data: listing, error: listingError } = await supabase
        .from("connect_listings")
        .select("id, author_id, title, status, max_slots, filled_slots")
        .eq("id", parsed.data.listingId)
        .maybeSingle<{
          id: string;
          author_id: string;
          title: string;
          status: string;
          max_slots: number;
          filled_slots: number;
        }>();

      if (listingError) {
        return handleSupabaseError(
          listingError,
          "Could not submit join request.",
        );
      }
      if (!listing) {
        return fail("NOT_FOUND", "Listing not found.");
      }
      if (listing.author_id === auth.userId) {
        return fail(
          "OWN_LISTING",
          "You cannot send a join request to your own listing.",
        );
      }
      if (
        listing.status !== "open" ||
        listing.filled_slots >= listing.max_slots
      ) {
        return fail(
          "LISTING_UNAVAILABLE",
          "This listing is currently full or closed.",
        );
      }

      const { data: existing, error: existingError } = await supabase
        .from("connect_requests")
        .select(CONNECT_REQUEST_COLUMNS)
        .eq("listing_id", parsed.data.listingId)
        .eq("requester_id", auth.userId)
        .maybeSingle<ConnectRequestRow>();

      if (existingError) {
        return handleSupabaseError(
          existingError,
          "Could not submit join request.",
        );
      }

      if (
        existing &&
        (existing.status === "pending" || existing.status === "accepted")
      ) {
        return fail(
          "DUPLICATE_REQUEST",
          "You already have an active request for this listing.",
        );
      }
      if (existing && existing.status === "rejected") {
        return fail(
          "REQUEST_REJECTED",
          "Your previous join request for this listing was declined.",
        );
      }

      let savedRow: ConnectRequestRow;
      if (existing) {
        // Re-activate previously withdrawn request without violating UNIQUE (listing_id, requester_id)
        const { data: reactivated, error: updateError } = await supabase
          .from("connect_requests")
          .update({
            role: parsed.data.roleApplied ?? "",
            message: parsed.data.message,
            status: "pending",
          })
          .eq("id", existing.id)
          .select(CONNECT_REQUEST_COLUMNS)
          .single<ConnectRequestRow>();

        if (updateError) {
          return handleSupabaseError(
            updateError,
            "Could not submit join request.",
          );
        }
        savedRow = reactivated;
      } else {
        const { data: inserted, error: insertError } = await supabase
          .from("connect_requests")
          .insert(
            mapConnectRequestToInsertRow({
              listingId: parsed.data.listingId,
              requesterId: auth.userId,
              roleApplied: parsed.data.roleApplied,
              message: parsed.data.message,
            }),
          )
          .select(CONNECT_REQUEST_COLUMNS)
          .single<ConnectRequestRow>();

        if (insertError) {
          if (insertError.code === "23505") {
            return fail(
              "DUPLICATE_REQUEST",
              "You already have an active request for this listing.",
            );
          }
          return handleSupabaseError(
            insertError,
            "Could not submit join request.",
          );
        }
        savedRow = inserted;
      }

      const finalRequest = mapConnectRequestRowToDomain(savedRow);
      recordSupabaseUserAudit({
        category: "connect",
        action: "connect.request.send",
        severity: "info",
        actorId: auth.userId,
        targetType: "connect_request",
        targetId: finalRequest.id,
        targetLabel: listing.title,
        metadata: {
          listingId: finalRequest.listingId,
          ...(finalRequest.roleApplied
            ? { roleApplied: finalRequest.roleApplied }
            : {}),
        },
      });

      return ok(finalRequest);
    } catch (error) {
      return handleSupabaseError(error, "Could not submit join request.");
    }
  }

  async withdrawRequest(
    requestId: EntityId,
  ): Promise<ApiResponse<ConnectRequest>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("connect_requests")
        .select("id, requester_id, status")
        .eq("id", requestId)
        .maybeSingle<Pick<ConnectRequestRow, "id" | "requester_id" | "status">>();

      if (fetchError) {
        return handleSupabaseError(
          fetchError,
          "Could not withdraw join request.",
        );
      }
      if (!existing) {
        return fail("NOT_FOUND", "Join request not found.");
      }
      if (existing.requester_id !== auth.userId) {
        return fail(
          "FORBIDDEN",
          "You can only withdraw your own join requests.",
        );
      }
      if (existing.status !== "pending") {
        return fail(
          "INVALID_STATE",
          "Only pending join requests can be withdrawn.",
        );
      }

      const { data: updated, error: updateError } = await supabase
        .from("connect_requests")
        .update({ status: "withdrawn" })
        .eq("id", requestId)
        .select(CONNECT_REQUEST_COLUMNS)
        .single<ConnectRequestRow>();

      if (updateError) {
        return handleSupabaseError(
          updateError,
          "Could not withdraw join request.",
        );
      }

      const finalWithdrawn = mapConnectRequestRowToDomain(updated);
      recordSupabaseUserAudit({
        category: "connect",
        action: "connect.request.withdraw",
        severity: "info",
        actorId: auth.userId,
        targetType: "connect_request",
        targetId: finalWithdrawn.id,
        targetLabel: finalWithdrawn.listingId,
        metadata: { listingId: finalWithdrawn.listingId },
      });

      return ok(finalWithdrawn);
    } catch (error) {
      return handleSupabaseError(error, "Could not withdraw join request.");
    }
  }

  async getMyListings(
    filters?: MyListingsFilters,
  ): Promise<ApiResponse<PaginatedResult<ConnectListing>>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const page = Math.max(1, Math.floor(filters?.page ?? 1));
      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(filters?.pageSize ?? 24)),
      );
      const offset = (page - 1) * pageSize;

      const supabase = getSupabaseBrowserClient();
      let queryBuilder = supabase
        .from("connect_listings")
        .select(CONNECT_LISTING_COLUMNS, { count: "exact" })
        .eq("author_id", auth.userId)
        .order("created_at", { ascending: false });

      if (filters?.mode) {
        queryBuilder = queryBuilder.eq("mode", filters.mode);
      }
      if (filters?.status) {
        queryBuilder = queryBuilder.eq("status", filters.status);
      }

      const { data, count, error } = await queryBuilder
        .range(offset, offset + pageSize - 1)
        .returns<ConnectListingRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load your listings.");
      }

      const items = (data ?? []).map(mapConnectListingRowToDomain);
      const total = count ?? offset + items.length;
      return ok({
        items,
        total,
        page,
        pageSize,
        hasMore: offset + items.length < total,
      });
    } catch (error) {
      return handleSupabaseError(error, "Could not load your listings.");
    }
  }

  async getMyRequests(
    filters?: MyRequestsFilters,
  ): Promise<ApiResponse<PaginatedResult<ConnectRequest>>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const page = Math.max(1, Math.floor(filters?.page ?? 1));
      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(filters?.pageSize ?? 30)),
      );
      const offset = (page - 1) * pageSize;

      const supabase = getSupabaseBrowserClient();
      let queryBuilder = supabase
        .from("connect_requests")
        .select(CONNECT_REQUEST_COLUMNS, { count: "exact" })
        .eq("requester_id", auth.userId)
        .order("created_at", { ascending: false });

      if (filters?.status) {
        queryBuilder = queryBuilder.eq("status", filters.status);
      }

      const { data, count, error } = await queryBuilder
        .range(offset, offset + pageSize - 1)
        .returns<ConnectRequestRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load your join requests.");
      }

      const items = (data ?? []).map(mapConnectRequestRowToDomain);
      const total = count ?? offset + items.length;
      return ok({
        items,
        total,
        page,
        pageSize,
        hasMore: offset + items.length < total,
      });
    } catch (error) {
      return handleSupabaseError(error, "Could not load your join requests.");
    }
  }
}
