import { deleteImageBlob, isBlobDbUri } from "@/lib/db/media-store";
import { getV7Db } from "@/lib/db/v7-db";
import { getActiveDemoUserId } from "@/lib/db/v7-session";
import { ensureSeeded } from "@/lib/seed/v7-seed";
import {
  createEventSchema,
  toggleRsvpSchema,
  updateEventSchema,
} from "@/lib/validation";
import type {
  CreateEventInput,
  EventListFilters,
  EventParticipantsFilters,
  IEventService,
  UpdateEventInput,
} from "@/services/contracts";
import type {
  ApiResponse,
  CampusEvent,
  Conversation,
  EntityId,
  EventParticipation,
  EventParticipationStatus,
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

export class LocalEventService implements IEventService {
  async listEvents(
    filters?: EventListFilters,
  ): Promise<ApiResponse<PaginatedResult<CampusEvent>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const all = await db.events.toArray();

      const startFromMs = filters?.startFrom
        ? Date.parse(filters.startFrom)
        : null;
      const startToMs = filters?.startTo ? Date.parse(filters.startTo) : null;
      const search = filters?.search?.trim() ?? "";
      const facultyScope = filters?.facultyScope?.trim() ?? "";

      const filtered = all.filter((event) => {
        if (
          startFromMs !== null &&
          !Number.isNaN(startFromMs) &&
          Date.parse(event.endAt) < startFromMs
        ) {
          return false;
        }
        if (
          startToMs !== null &&
          !Number.isNaN(startToMs) &&
          Date.parse(event.startAt) > startToMs
        ) {
          return false;
        }
        if (filters?.mode && event.mode !== filters.mode) {
          return false;
        }
        if (filters?.category && event.category !== filters.category) {
          return false;
        }
        if (filters?.communityId && event.communityId !== filters.communityId) {
          return false;
        }
        if (filters?.hostId && event.hostId !== filters.hostId) {
          return false;
        }
        if (filters?.status && event.status !== filters.status) {
          return false;
        }
        if (
          facultyScope &&
          facultyScope.toLocaleLowerCase() !== "all" &&
          event.facultyScope.toLocaleLowerCase() !== "all" &&
          !matchesText(event.facultyScope, facultyScope)
        ) {
          return false;
        }
        if (
          search &&
          !matchesAnyText(
            [
              event.title,
              event.description,
              event.location,
              event.category,
              event.facultyScope,
            ],
            search,
          )
        ) {
          return false;
        }
        return true;
      });

      const sortBy = filters?.sortBy ?? "startAt_asc";
      const sorted = [...filtered].sort((a, b) => {
        if (sortBy === "startAt_desc") {
          return Date.parse(b.startAt) - Date.parse(a.startAt);
        }
        if (sortBy === "popular") {
          return (
            b.currentParticipantsCount - a.currentParticipantsCount ||
            Date.parse(a.startAt) - Date.parse(b.startAt)
          );
        }
        if (sortBy === "newest") {
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        }
        return Date.parse(a.startAt) - Date.parse(b.startAt);
      });

      return ok(paginate(sorted, filters));
    } catch (error) {
      return handleServiceError(error, "Could not load campus events.");
    }
  }

  async getEventById(
    eventId: EntityId,
  ): Promise<ApiResponse<CampusEvent | null>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const event = (await db.events.get(eventId)) ?? null;
      return ok(event);
    } catch (error) {
      return handleServiceError(error, "Could not load event details.");
    }
  }

  async createEvent(
    input: CreateEventInput,
  ): Promise<ApiResponse<CampusEvent>> {
    try {
      await ensureSeeded();

      const parsed = createEventSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const hostId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();
      const eventId = generateId("ev");

      const event: CampusEvent = {
        id: eventId,
        title: parsed.data.title,
        description: parsed.data.description,
        mode: parsed.data.mode,
        category: parsed.data.category,
        coverImageUrl: parsed.data.coverImageUrl ?? null,
        startAt: parsed.data.startAt,
        endAt: parsed.data.endAt,
        location: parsed.data.location,
        facultyScope: parsed.data.facultyScope,
        maxParticipants: parsed.data.maxParticipants ?? null,
        currentParticipantsCount: 1,
        hostId,
        ...(parsed.data.communityId
          ? { communityId: parsed.data.communityId }
          : {}),
        status: "upcoming",
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const hostParticipation: EventParticipation = {
        id: generateId("ep"),
        eventId,
        userId: hostId,
        status: "going",
        joinedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const eventConversation: Conversation = {
        id: generateId("conv"),
        type: "event_group",
        title: event.title,
        referenceId: eventId,
        participantIds: [hostId],
        lastMessageAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await db.transaction(
        "rw",
        [db.events, db.eventParticipations, db.conversations],
        async () => {
          await db.events.put(event);
          await db.eventParticipations.put(hostParticipation);
          await db.conversations.put(eventConversation);
        },
      );

      recordAuditLogSafe({
        category: "event",
        action: "event.create",
        severity: "info",
        actorId: hostId,
        targetType: "event",
        targetId: event.id,
        targetLabel: event.title,
        metadata: {
          mode: event.mode,
          category: event.category,
          maxParticipants: event.maxParticipants,
        },
      });

      return ok(event);
    } catch (error) {
      return handleServiceError(error, "Could not create this campus event.");
    }
  }

  async updateEvent(
    eventId: EntityId,
    input: UpdateEventInput,
  ): Promise<ApiResponse<CampusEvent>> {
    try {
      await ensureSeeded();

      const parsed = updateEventSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let updatedEvent: CampusEvent | null = null;
      let previousCoverToDelete: string | null = null;
      let failure: ApiResponse<CampusEvent> | null = null;

      await db.transaction("rw", [db.events, db.conversations], async () => {
        const existing = await db.events.get(eventId);
        if (!existing) {
          failure = fail("NOT_FOUND", "Event not found.");
          return;
        }
        if (existing.hostId !== userId) {
          failure = fail(
            "FORBIDDEN",
            "Only the event creator can edit this event.",
          );
          return;
        }

        const nextMax = parsed.data.maxParticipants ?? null;
        if (nextMax !== null && nextMax < existing.currentParticipantsCount) {
          failure = fail(
            "VALIDATION_ERROR",
            `Capacity cannot be lower than current participants (${existing.currentParticipantsCount}).`,
          );
          return;
        }

        const nextCover = parsed.data.coverImageUrl ?? null;
        if (
          existing.coverImageUrl &&
          existing.coverImageUrl !== nextCover &&
          isBlobDbUri(existing.coverImageUrl)
        ) {
          previousCoverToDelete = existing.coverImageUrl;
        }

        const nextEvent: CampusEvent = {
          ...existing,
          title: parsed.data.title,
          description: parsed.data.description,
          mode: parsed.data.mode,
          category: parsed.data.category,
          coverImageUrl: nextCover,
          startAt: parsed.data.startAt,
          endAt: parsed.data.endAt,
          location: parsed.data.location,
          facultyScope: parsed.data.facultyScope,
          maxParticipants: nextMax,
          ...(parsed.data.communityId
            ? { communityId: parsed.data.communityId }
            : { communityId: undefined }),
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          updatedAt: nowIso,
        };

        await db.events.put(nextEvent);

        // Keep linked event group conversation title synced when renamed
        if (existing.title !== nextEvent.title) {
          const linkedConv = await db.conversations
            .where("referenceId")
            .equals(eventId)
            .filter((c) => c.type === "event_group")
            .first();
          if (linkedConv) {
            await db.conversations.update(linkedConv.id, {
              title: nextEvent.title,
              updatedAt: nowIso,
            });
          }
        }

        updatedEvent = nextEvent;
      });

      if (failure) return failure;
      if (!updatedEvent) {
        return fail("UNKNOWN_ERROR", "Could not update this campus event.");
      }

      if (previousCoverToDelete) {
        await deleteImageBlob(previousCoverToDelete);
      }

      const finalEvent: CampusEvent = updatedEvent;
      recordAuditLogSafe({
        category: "event",
        action: "event.update",
        severity: "info",
        actorId: userId,
        targetType: "event",
        targetId: finalEvent.id,
        targetLabel: finalEvent.title,
        metadata: {
          mode: finalEvent.mode,
          category: finalEvent.category,
          maxParticipants: finalEvent.maxParticipants,
        },
      });

      return ok(finalEvent);
    } catch (error) {
      return handleServiceError(error, "Could not update this campus event.");
    }
  }

  async deleteEvent(eventId: EntityId): Promise<ApiResponse<{ id: EntityId }>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      let deletedTitle = eventId;
      let coverToDelete: string | null = null;
      let failure: ApiResponse<{ id: EntityId }> | null = null;

      await db.transaction(
        "rw",
        [db.events, db.eventParticipations, db.conversations, db.messages],
        async () => {
          const existing = await db.events.get(eventId);
          if (!existing) {
            failure = fail("NOT_FOUND", "Event not found.");
            return;
          }
          if (existing.hostId !== userId) {
            failure = fail(
              "FORBIDDEN",
              "Only the event creator can delete this event.",
            );
            return;
          }

          deletedTitle = existing.title;
          if (existing.coverImageUrl && isBlobDbUri(existing.coverImageUrl)) {
            coverToDelete = existing.coverImageUrl;
          }

          await db.eventParticipations
            .where("eventId")
            .equals(eventId)
            .delete();

          const linkedConvs = await db.conversations
            .where("referenceId")
            .equals(eventId)
            .filter((c) => c.type === "event_group")
            .toArray();
          for (const conv of linkedConvs) {
            await db.messages.where("conversationId").equals(conv.id).delete();
            await db.conversations.delete(conv.id);
          }

          await db.events.delete(eventId);
        },
      );

      if (failure) return failure;

      if (coverToDelete) {
        await deleteImageBlob(coverToDelete);
      }

      recordAuditLogSafe({
        category: "event",
        action: "event.delete",
        severity: "info",
        actorId: userId,
        targetType: "event",
        targetId: eventId,
        targetLabel: deletedTitle,
      });

      return ok({ id: eventId });
    } catch (error) {
      return handleServiceError(error, "Could not delete this campus event.");
    }
  }

  async toggleRsvp(
    eventId: EntityId,
    status: EventParticipationStatus,
  ): Promise<ApiResponse<EventParticipation>> {
    try {
      await ensureSeeded();

      const parsed = toggleRsvpSchema.safeParse({ eventId, status });
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let resultParticipation: EventParticipation | null = null;
      let failure: ApiResponse<EventParticipation> | null = null;
      let eventTitle: string | undefined;
      let rejectedCode: "EVENT_FULL" | "EVENT_CLOSED" | null = null;

      await db.transaction(
        "rw",
        [db.events, db.eventParticipations, db.conversations],
        async () => {
          const event = await db.events.get(eventId);
          if (!event) {
            failure = fail("NOT_FOUND", "Event not found.");
            return;
          }
          eventTitle = event.title;

          if (
            (status === "going" || status === "interested") &&
            (event.status === "ended" || event.status === "cancelled")
          ) {
            rejectedCode = "EVENT_CLOSED";
            failure = fail(
              "EVENT_CLOSED",
              "You can no longer join an ended or cancelled event.",
            );
            return;
          }

          const existing = await db.eventParticipations
            .where("[eventId+userId]")
            .equals([eventId, userId])
            .first();

          const allForEvent = await db.eventParticipations
            .where("eventId")
            .equals(eventId)
            .toArray();
          const currentGoingCount = allForEvent.filter(
            (p) => p.status === "going",
          ).length;

          if (
            status === "going" &&
            existing?.status !== "going" &&
            event.maxParticipants !== null &&
            currentGoingCount >= event.maxParticipants
          ) {
            rejectedCode = "EVENT_FULL";
            failure = fail(
              "EVENT_FULL",
              "This event has reached its maximum participant limit.",
            );
            return;
          }

          const nextParticipation: EventParticipation = existing
            ? {
                ...existing,
                status,
                joinedAt:
                  status === "going" && existing.status !== "going"
                    ? nowIso
                    : existing.joinedAt,
                updatedAt: nowIso,
              }
            : {
                id: generateId("ep"),
                eventId,
                userId,
                status,
                joinedAt: nowIso,
                createdAt: nowIso,
                updatedAt: nowIso,
              };

          await db.eventParticipations.put(nextParticipation);

          // Atomically recalculate participant count from canonical `going` records
          const updatedParticipations = await db.eventParticipations
            .where("eventId")
            .equals(eventId)
            .toArray();
          const nextGoingCount = updatedParticipations.filter(
            (p) => p.status === "going",
          ).length;

          await db.events.update(eventId, {
            currentParticipantsCount: nextGoingCount,
            updatedAt: nowIso,
          });

          // Auto-sync user into the event's group chat when joining
          if (status === "going") {
            const existingGroup = await db.conversations
              .where("referenceId")
              .equals(eventId)
              .filter((c) => c.type === "event_group")
              .first();

            if (existingGroup) {
              if (!existingGroup.participantIds.includes(userId)) {
                await db.conversations.update(existingGroup.id, {
                  participantIds: [...existingGroup.participantIds, userId],
                  updatedAt: nowIso,
                });
              }
            } else {
              const participants = [...new Set([event.hostId, userId])];
              await db.conversations.put({
                id: generateId("conv"),
                type: "event_group",
                title: event.title,
                referenceId: eventId,
                participantIds: participants,
                lastMessageAt: nowIso,
                createdAt: nowIso,
                updatedAt: nowIso,
              });
            }
          }

          resultParticipation = nextParticipation;
        },
      );

      if (failure) {
        if (rejectedCode) {
          recordAuditLogSafe({
            category: "event",
            action: "event.rsvp.rejected",
            severity: "warn",
            actorId: userId,
            targetType: "event",
            targetId: eventId,
            targetLabel: eventTitle ?? eventId,
            metadata: { errorCode: rejectedCode, requestedStatus: status },
          });
        }
        return failure;
      }
      if (!resultParticipation) {
        return fail("UNKNOWN_ERROR", "Could not update RSVP status.");
      }

      recordAuditLogSafe({
        category: "event",
        action: status === "cancelled" ? "event.rsvp.cancel" : "event.rsvp.join",
        severity: "info",
        actorId: userId,
        targetType: "event",
        targetId: eventId,
        targetLabel: eventTitle ?? eventId,
        metadata: { status },
      });

      return ok(resultParticipation);
    } catch (error) {
      return handleServiceError(error, "Could not update your RSVP.");
    }
  }

  async getParticipants(
    eventId: EntityId,
    filters?: EventParticipantsFilters,
  ): Promise<ApiResponse<PaginatedResult<EventParticipation>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      let rows = await db.eventParticipations
        .where("eventId")
        .equals(eventId)
        .toArray();

      if (filters?.status) {
        rows = rows.filter((p) => p.status === filters.status);
      }

      rows.sort((a, b) => Date.parse(a.joinedAt) - Date.parse(b.joinedAt));
      return ok(paginate(rows, filters));
    } catch (error) {
      return handleServiceError(error, "Could not load event participants.");
    }
  }

  async listUserEvents(
    userId: EntityId,
    status?: EventParticipationStatus,
  ): Promise<ApiResponse<CampusEvent[]>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const participations = await db.eventParticipations
        .where("userId")
        .equals(userId)
        .toArray();

      const matching = participations.filter((p) =>
        status ? p.status === status : p.status !== "cancelled",
      );

      const eventIds = [...new Set(matching.map((p) => p.eventId))];
      if (eventIds.length === 0) return ok([]);

      const events = await db.events.where("id").anyOf(eventIds).toArray();
      events.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
      return ok(events);
    } catch (error) {
      return handleServiceError(error, "Could not load user's joined events.");
    }
  }
}
