import { getV7Db } from "@/lib/db/v7-db";
import { getActiveDemoUserId } from "@/lib/db/v7-session";
import { ensureSeeded } from "@/lib/seed/v7-seed";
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
import type {
  ApiResponse,
  ConnectListing,
  ConnectRequest,
  EntityId,
  PaginatedResult,
} from "@/types";
import { recordAuditLogSafe } from "./audit-writer";
import {
  fail,
  generateId,
  handleServiceError,
  matchesAnyText,
  matchesText,
  ok,
  paginate,
  zodFail,
} from "./helpers";

export class LocalConnectService implements IConnectService {
  async listListings(
    filters?: ConnectListingFilters,
  ): Promise<ApiResponse<PaginatedResult<ConnectListing>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const [allListings, allUsers] = await Promise.all([
        db.connectListings.toArray(),
        filters?.faculty && filters.faculty.toLocaleLowerCase() !== "all"
          ? db.users.toArray()
          : Promise.resolve([]),
      ]);

      const userFacultyById = new Map(
        allUsers.map((u) => [u.id, u.faculty]),
      );

      const search = filters?.search?.trim() ?? "";
      const faculty = filters?.faculty?.trim() ?? "";
      const skill = filters?.skill?.trim() ?? "";

      const filtered = allListings.filter((listing) => {
        if (filters?.mode && listing.mode !== filters.mode) {
          return false;
        }
        if (filters?.category && listing.category !== filters.category) {
          return false;
        }
        if (filters?.workMode && listing.workMode !== filters.workMode) {
          return false;
        }
        if (filters?.status && listing.status !== filters.status) {
          return false;
        }
        if (filters?.authorId && listing.authorId !== filters.authorId) {
          return false;
        }
        if (faculty && faculty.toLocaleLowerCase() !== "all") {
          const reqFaculty = listing.facultyRequirement;
          const authorFaculty = userFacultyById.get(listing.authorId);
          const matchesReq = reqFaculty ? matchesText(reqFaculty, faculty) : false;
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

      const sortBy = filters?.sortBy ?? "newest";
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

      return ok(paginate(sorted, filters));
    } catch (error) {
      return handleServiceError(error, "Could not load Connect listings.");
    }
  }

  async getListingById(
    listingId: EntityId,
  ): Promise<ApiResponse<ConnectListing | null>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const listing = (await db.connectListings.get(listingId)) ?? null;
      return ok(listing);
    } catch (error) {
      return handleServiceError(error, "Could not load listing details.");
    }
  }

  async createListing(
    input: CreateConnectListingInput,
  ): Promise<ApiResponse<ConnectListing>> {
    try {
      await ensureSeeded();

      const parsed = createConnectListingSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const nowIso = new Date().toISOString();
      const listing: ConnectListing = {
        id: generateId("cl"),
        mode: parsed.data.mode,
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        authorId: getActiveDemoUserId(),
        ...(parsed.data.rolesNeeded
          ? { rolesNeeded: parsed.data.rolesNeeded }
          : {}),
        skillsNeeded: parsed.data.skillsNeeded,
        ...(parsed.data.facultyRequirement
          ? { facultyRequirement: parsed.data.facultyRequirement }
          : {}),
        workMode: parsed.data.workMode,
        ...(parsed.data.location ? { location: parsed.data.location } : {}),
        maxSlots: parsed.data.maxSlots,
        filledSlots: 1,
        ...(parsed.data.deadlineAt
          ? { deadlineAt: parsed.data.deadlineAt }
          : {}),
        status: parsed.data.maxSlots <= 1 ? "full" : "open",
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await db.connectListings.put(listing);
      recordAuditLogSafe({
        category: "connect",
        action: "connect.listing.create",
        severity: "info",
        actorId: listing.authorId,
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
      return handleServiceError(error, "Could not create Connect listing.");
    }
  }

  async updateListing(
    listingId: EntityId,
    input: UpdateConnectListingInput,
  ): Promise<ApiResponse<ConnectListing>> {
    try {
      await ensureSeeded();

      const parsed = updateConnectListingSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let updated: ConnectListing | null = null;
      let failure: ApiResponse<ConnectListing> | null = null;

      await db.transaction("rw", db.connectListings, async () => {
        const existing = await db.connectListings.get(listingId);
        if (!existing) {
          failure = fail("NOT_FOUND", "Listing not found.");
          return;
        }
        if (existing.authorId !== userId) {
          failure = fail(
            "FORBIDDEN",
            "Only the listing creator can edit this listing.",
          );
          return;
        }
        if (parsed.data.maxSlots < existing.filledSlots) {
          failure = fail(
            "VALIDATION_ERROR",
            `Max slots cannot be lower than filled slots (${existing.filledSlots}).`,
          );
          return;
        }

        const resolvedStatus =
          parsed.data.status === "closed"
            ? "closed"
            : parsed.data.maxSlots <= existing.filledSlots
              ? "full"
              : "open";

        const nextListing: ConnectListing = {
          ...existing,
          mode: parsed.data.mode,
          title: parsed.data.title,
          description: parsed.data.description,
          category: parsed.data.category,
          rolesNeeded:
            parsed.data.mode === "serious"
              ? parsed.data.rolesNeeded
              : undefined,
          skillsNeeded: parsed.data.skillsNeeded,
          facultyRequirement: parsed.data.facultyRequirement,
          workMode: parsed.data.workMode,
          location: parsed.data.location,
          maxSlots: parsed.data.maxSlots,
          deadlineAt:
            parsed.data.mode === "serious" ? parsed.data.deadlineAt : undefined,
          status: resolvedStatus,
          updatedAt: nowIso,
        };

        await db.connectListings.put(nextListing);
        updated = nextListing;
      });

      if (failure) return failure;
      if (!updated) {
        return fail("UNKNOWN_ERROR", "Could not update Connect listing.");
      }

      const finalListing: ConnectListing = updated;
      recordAuditLogSafe({
        category: "connect",
        action: "connect.listing.update",
        severity: "info",
        actorId: userId,
        targetType: "connect_listing",
        targetId: finalListing.id,
        targetLabel: finalListing.title,
        metadata: {
          mode: finalListing.mode,
          category: finalListing.category,
          status: finalListing.status,
          maxSlots: finalListing.maxSlots,
        },
      });

      return ok(finalListing);
    } catch (error) {
      return handleServiceError(error, "Could not update Connect listing.");
    }
  }

  async deleteListing(
    listingId: EntityId,
  ): Promise<ApiResponse<{ id: EntityId }>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      let deletedTitle = listingId;
      let failure: ApiResponse<{ id: EntityId }> | null = null;

      await db.transaction(
        "rw",
        [db.connectListings, db.connectRequests, db.conversations, db.messages],
        async () => {
          const existing = await db.connectListings.get(listingId);
          if (!existing) {
            failure = fail("NOT_FOUND", "Listing not found.");
            return;
          }
          if (existing.authorId !== userId) {
            failure = fail(
              "FORBIDDEN",
              "Only the listing creator can delete this listing.",
            );
            return;
          }

          deletedTitle = existing.title;
          await db.connectRequests
            .where("listingId")
            .equals(listingId)
            .delete();

          const linkedConvs = await db.conversations
            .where("referenceId")
            .equals(listingId)
            .filter((c) => c.type === "team_group")
            .toArray();
          for (const conv of linkedConvs) {
            await db.messages.where("conversationId").equals(conv.id).delete();
            await db.conversations.delete(conv.id);
          }

          await db.connectListings.delete(listingId);
        },
      );

      if (failure) return failure;

      recordAuditLogSafe({
        category: "connect",
        action: "connect.listing.delete",
        severity: "info",
        actorId: userId,
        targetType: "connect_listing",
        targetId: listingId,
        targetLabel: deletedTitle,
      });

      return ok({ id: listingId });
    } catch (error) {
      return handleServiceError(error, "Could not delete Connect listing.");
    }
  }

  async requestToJoin(
    input: RequestToJoinInput,
  ): Promise<ApiResponse<ConnectRequest>> {
    try {
      await ensureSeeded();

      const parsed = createConnectRequestSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const requesterId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let createdRequest: ConnectRequest | null = null;
      let failure: ApiResponse<ConnectRequest> | null = null;
      let listingTitle: string | undefined;

      await db.transaction(
        "rw",
        [db.connectListings, db.connectRequests],
        async () => {
          const listing = await db.connectListings.get(parsed.data.listingId);
          if (!listing) {
            failure = fail("NOT_FOUND", "Listing not found.");
            return;
          }
          listingTitle = listing.title;

          if (listing.authorId === requesterId) {
            failure = fail(
              "OWN_LISTING",
              "You cannot send a join request to your own listing.",
            );
            return;
          }

          if (
            listing.status !== "open" ||
            listing.filledSlots >= listing.maxSlots
          ) {
            failure = fail(
              "LISTING_UNAVAILABLE",
              "This listing is currently full or closed.",
            );
            return;
          }

          const existingRequests = await db.connectRequests
            .where("[listingId+requesterId]")
            .equals([parsed.data.listingId, requesterId])
            .toArray();

          const activeExisting = existingRequests.find(
            (r) => r.status === "pending" || r.status === "accepted",
          );
          if (activeExisting) {
            failure = fail(
              "DUPLICATE_REQUEST",
              "You already have an active request for this listing.",
            );
            return;
          }

          const request: ConnectRequest = {
            id: generateId("cr"),
            listingId: parsed.data.listingId,
            requesterId,
            ...(parsed.data.roleApplied
              ? { roleApplied: parsed.data.roleApplied }
              : {}),
            message: parsed.data.message,
            status: "pending",
            createdAt: nowIso,
            updatedAt: nowIso,
          };

          await db.connectRequests.put(request);
          createdRequest = request;
        },
      );

      if (failure) return failure;
      if (!createdRequest) {
        return fail("UNKNOWN_ERROR", "Could not submit join request.");
      }
      const finalRequest: ConnectRequest = createdRequest;
      recordAuditLogSafe({
        category: "connect",
        action: "connect.request.send",
        severity: "info",
        actorId: requesterId,
        targetType: "connect_request",
        targetId: finalRequest.id,
        targetLabel: listingTitle ?? finalRequest.listingId,
        metadata: {
          listingId: finalRequest.listingId,
          ...(finalRequest.roleApplied
            ? { roleApplied: finalRequest.roleApplied }
            : {}),
        },
      });
      return ok(finalRequest);
    } catch (error) {
      return handleServiceError(error, "Could not submit join request.");
    }
  }

  async withdrawRequest(
    requestId: EntityId,
  ): Promise<ApiResponse<ConnectRequest>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let updated: ConnectRequest | null = null;
      let failure: ApiResponse<ConnectRequest> | null = null;

      await db.transaction("rw", db.connectRequests, async () => {
        const existing = await db.connectRequests.get(requestId);
        if (!existing) {
          failure = fail("NOT_FOUND", "Join request not found.");
          return;
        }
        if (existing.requesterId !== userId) {
          failure = fail(
            "FORBIDDEN",
            "You can only withdraw your own join requests.",
          );
          return;
        }
        if (existing.status !== "pending") {
          failure = fail(
            "INVALID_STATE",
            "Only pending join requests can be withdrawn.",
          );
          return;
        }

        const next: ConnectRequest = {
          ...existing,
          status: "withdrawn",
          updatedAt: nowIso,
        };
        await db.connectRequests.put(next);
        updated = next;
      });

      if (failure) return failure;
      if (!updated) {
        return fail("UNKNOWN_ERROR", "Could not withdraw join request.");
      }
      const finalWithdrawn: ConnectRequest = updated;
      recordAuditLogSafe({
        category: "connect",
        action: "connect.request.withdraw",
        severity: "info",
        actorId: userId,
        targetType: "connect_request",
        targetId: finalWithdrawn.id,
        targetLabel: finalWithdrawn.listingId,
        metadata: { listingId: finalWithdrawn.listingId },
      });
      return ok(finalWithdrawn);
    } catch (error) {
      return handleServiceError(error, "Could not withdraw join request.");
    }
  }

  async getMyListings(
    filters?: MyListingsFilters,
  ): Promise<ApiResponse<PaginatedResult<ConnectListing>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      let rows = await db.connectListings
        .where("authorId")
        .equals(userId)
        .toArray();

      if (filters?.mode) {
        rows = rows.filter((item) => item.mode === filters.mode);
      }
      if (filters?.status) {
        rows = rows.filter((item) => item.status === filters.status);
      }

      rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return ok(paginate(rows, filters));
    } catch (error) {
      return handleServiceError(error, "Could not load your listings.");
    }
  }

  async getMyRequests(
    filters?: MyRequestsFilters,
  ): Promise<ApiResponse<PaginatedResult<ConnectRequest>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      let rows = await db.connectRequests
        .where("requesterId")
        .equals(userId)
        .toArray();

      if (filters?.status) {
        rows = rows.filter((item) => item.status === filters.status);
      }

      rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return ok(paginate(rows, filters));
    } catch (error) {
      return handleServiceError(error, "Could not load your join requests.");
    }
  }
}
