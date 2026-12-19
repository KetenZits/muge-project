import { deleteImage } from "@/lib/media/media-adapter";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  mapConversationToInsertRow,
  mapEventRowToDomain,
  mapEventRsvpRowToDomain,
  mapEventRsvpToInsertRow,
  mapEventToInsertRow,
  mapEventToUpdateRow,
  type ConversationRow,
  type EventRow,
  type EventRsvpRow,
} from "@/lib/supabase/mappers";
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
  CampusEvent,
  EntityId,
  EventParticipation,
  EventParticipationStatus,
  PaginatedResult,
} from "@/types";
import {
  handleSupabaseError,
  recordSupabaseUserAudit,
  requireAuthenticatedUserId,
} from "./helpers";

const EVENT_COLUMNS =
  "id, title, description, mode, category, location, faculty_scope, start_at, end_at, capacity, current_participants_count, status, cover_image_url, tags, host_id, community_id, group_conversation_id, created_at, updated_at";

const EVENT_RSVP_COLUMNS =
  "id, event_id, user_id, status, joined_at, created_at, updated_at";

const MAX_EVENT_SCAN_LIMIT = 200;

export class SupabaseEventService implements IEventService {
  async listEvents(
    filters?: EventListFilters,
  ): Promise<ApiResponse<PaginatedResult<CampusEvent>>> {
    try {
      const supabase = getSupabaseBrowserClient();
      const search = filters?.search?.trim() ?? "";
      const facultyScope = filters?.facultyScope?.trim() ?? "";
      const sortBy = filters?.sortBy ?? "startAt_asc";
      const page = Math.max(1, Math.floor(filters?.page ?? 1));
      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(filters?.pageSize ?? 24)),
      );

      const hasFuzzyClientFilter = Boolean(
        search ||
          (facultyScope && facultyScope.toLocaleLowerCase() !== "all"),
      );

      const buildQuery = (withCount: boolean) => {
        let qb = supabase
          .from("events")
          .select(EVENT_COLUMNS, withCount ? { count: "exact" } : undefined);
        if (filters?.mode) qb = qb.eq("mode", filters.mode);
        if (filters?.category) qb = qb.eq("category", filters.category);
        if (filters?.communityId) qb = qb.eq("community_id", filters.communityId);
        if (filters?.hostId) qb = qb.eq("host_id", filters.hostId);
        if (filters?.status) qb = qb.eq("status", filters.status);
        if (filters?.startFrom) qb = qb.gte("end_at", filters.startFrom);
        if (filters?.startTo) qb = qb.lte("start_at", filters.startTo);

        if (sortBy === "startAt_desc") {
          return qb.order("start_at", { ascending: false });
        }
        if (sortBy === "popular") {
          return qb
            .order("current_participants_count", { ascending: false })
            .order("start_at", { ascending: true });
        }
        if (sortBy === "newest") {
          return qb.order("created_at", { ascending: false });
        }
        return qb.order("start_at", { ascending: true });
      };

      if (!hasFuzzyClientFilter) {
        const offset = (page - 1) * pageSize;
        const { data, count, error } = await buildQuery(true)
          .range(offset, offset + pageSize - 1)
          .returns<EventRow[]>();

        if (error) {
          return handleSupabaseError(error, "Could not load campus events.");
        }

        const items = (data ?? []).map(mapEventRowToDomain);
        const total = count ?? offset + items.length;
        return ok({
          items,
          total,
          page,
          pageSize,
          hasMore: offset + items.length < total,
        });
      }

      const { data, error } = await buildQuery(false)
        .limit(MAX_EVENT_SCAN_LIMIT)
        .returns<EventRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load campus events.");
      }

      const all = (data ?? []).map(mapEventRowToDomain);
      const filtered = all.filter((event) => {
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

      return ok(paginate(filtered, { page, pageSize }));
    } catch (error) {
      return handleSupabaseError(error, "Could not load campus events.");
    }
  }

  async getEventById(
    eventId: EntityId,
  ): Promise<ApiResponse<CampusEvent | null>> {
    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("events")
        .select(EVENT_COLUMNS)
        .eq("id", eventId)
        .maybeSingle<EventRow>();

      if (error) {
        return handleSupabaseError(error, "Could not load event details.");
      }
      return ok(data ? mapEventRowToDomain(data) : null);
    } catch (error) {
      return handleSupabaseError(error, "Could not load event details.");
    }
  }

  async createEvent(
    input: CreateEventInput,
  ): Promise<ApiResponse<CampusEvent>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = createEventSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();

      // 1. Provision linked event_group conversation first so events.group_conversation_id links cleanly
      let groupConversationId: string | undefined;
      const { data: createdConv } = await supabase
        .from("conversations")
        .insert(
          mapConversationToInsertRow({
            type: "event_group",
            title: parsed.data.title,
            participantIds: [auth.userId],
          }),
        )
        .select("id")
        .single<Pick<ConversationRow, "id">>();

      if (createdConv?.id) {
        groupConversationId = createdConv.id;
      }

      // 2. Insert campus event row
      const { data: createdRow, error: createError } = await supabase
        .from("events")
        .insert(
          mapEventToInsertRow({
            title: parsed.data.title,
            description: parsed.data.description,
            mode: parsed.data.mode,
            category: parsed.data.category,
            location: parsed.data.location,
            facultyScope: parsed.data.facultyScope,
            startAt: parsed.data.startAt,
            endAt: parsed.data.endAt,
            maxParticipants: parsed.data.maxParticipants ?? null,
            coverImageUrl: parsed.data.coverImageUrl ?? null,
            hostId: auth.userId,
            communityId: parsed.data.communityId,
            groupConversationId,
          }),
        )
        .select(EVENT_COLUMNS)
        .single<EventRow>();

      if (createError) {
        return handleSupabaseError(
          createError,
          "Could not create this campus event.",
        );
      }

      // 3. Back-link conversation reference_id to the new event ID
      if (groupConversationId) {
        await supabase
          .from("conversations")
          .update({ reference_id: createdRow.id })
          .eq("id", groupConversationId);
      }

      // 4. Enroll host as 'going' via atomic RPC (trigger updates current_participants_count to 1)
      await supabase.rpc("rpc_rsvp_event", { p_event_id: createdRow.id });

      const { data: refreshed } = await supabase
        .from("events")
        .select(EVENT_COLUMNS)
        .eq("id", createdRow.id)
        .maybeSingle<EventRow>();

      const event = mapEventRowToDomain(refreshed ?? {
        ...createdRow,
        current_participants_count: Math.max(
          1,
          createdRow.current_participants_count,
        ),
      });

      recordSupabaseUserAudit({
        category: "event",
        action: "event.create",
        severity: "info",
        actorId: auth.userId,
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
      return handleSupabaseError(error, "Could not create this campus event.");
    }
  }

  async updateEvent(
    eventId: EntityId,
    input: UpdateEventInput,
  ): Promise<ApiResponse<CampusEvent>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = updateEventSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("events")
        .select(
          "id, title, host_id, current_participants_count, group_conversation_id, cover_image_url",
        )
        .eq("id", eventId)
        .maybeSingle<
          Pick<
            EventRow,
            | "id"
            | "title"
            | "host_id"
            | "current_participants_count"
            | "group_conversation_id"
            | "cover_image_url"
          >
        >();

      if (fetchError) {
        return handleSupabaseError(fetchError, "Could not find this event.");
      }
      if (!existing) {
        return fail("NOT_FOUND", "Event not found.");
      }
      if (existing.host_id !== auth.userId) {
        return fail(
          "FORBIDDEN",
          "Only the event creator can edit this event.",
        );
      }

      const nextMax = parsed.data.maxParticipants ?? null;
      if (nextMax !== null && nextMax < existing.current_participants_count) {
        return fail(
          "VALIDATION_ERROR",
          `Capacity cannot be lower than current participants (${existing.current_participants_count}).`,
        );
      }

      const { data: updatedRow, error: updateError } = await supabase
        .from("events")
        .update(
          mapEventToUpdateRow({
            title: parsed.data.title,
            description: parsed.data.description,
            mode: parsed.data.mode,
            category: parsed.data.category,
            location: parsed.data.location,
            facultyScope: parsed.data.facultyScope,
            startAt: parsed.data.startAt,
            endAt: parsed.data.endAt,
            maxParticipants: nextMax,
            coverImageUrl: parsed.data.coverImageUrl ?? null,
            communityId: parsed.data.communityId,
            status: parsed.data.status,
          }),
        )
        .eq("id", eventId)
        .eq("host_id", auth.userId)
        .select(EVENT_COLUMNS)
        .single<EventRow>();

      if (updateError) {
        return handleSupabaseError(
          updateError,
          "Could not update this campus event.",
        );
      }

      // Best-effort sync of linked event group conversation title
      if (existing.title !== updatedRow.title) {
        if (existing.group_conversation_id) {
          void supabase
            .from("conversations")
            .update({ title: updatedRow.title })
            .eq("id", existing.group_conversation_id);
        } else {
          void supabase
            .from("conversations")
            .update({ title: updatedRow.title })
            .eq("type", "event_group")
            .eq("reference_id", eventId);
        }
      }

      if (
        existing.cover_image_url &&
        existing.cover_image_url !== updatedRow.cover_image_url
      ) {
        void deleteImage(existing.cover_image_url);
      }

      const event = mapEventRowToDomain(updatedRow);
      recordSupabaseUserAudit({
        category: "event",
        action: "event.update",
        severity: "info",
        actorId: auth.userId,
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
      return handleSupabaseError(error, "Could not update this campus event.");
    }
  }

  async deleteEvent(eventId: EntityId): Promise<ApiResponse<{ id: EntityId }>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("events")
        .select("id, title, host_id, cover_image_url")
        .eq("id", eventId)
        .maybeSingle<Pick<EventRow, "id" | "title" | "host_id" | "cover_image_url">>();

      if (fetchError) {
        return handleSupabaseError(fetchError, "Could not find this event.");
      }
      if (!existing) {
        return fail("NOT_FOUND", "Event not found.");
      }
      if (existing.host_id !== auth.userId) {
        return fail(
          "FORBIDDEN",
          "Only the event creator can delete this event.",
        );
      }

      const { error: deleteError } = await supabase
        .from("events")
        .delete()
        .eq("id", eventId)
        .eq("host_id", auth.userId);

      if (deleteError) {
        return handleSupabaseError(
          deleteError,
          "Could not delete this campus event.",
        );
      }

      if (existing.cover_image_url) {
        void deleteImage(existing.cover_image_url);
      }

      recordSupabaseUserAudit({
        category: "event",
        action: "event.delete",
        severity: "info",
        actorId: auth.userId,
        targetType: "event",
        targetId: eventId,
        targetLabel: existing.title,
      });

      return ok({ id: eventId });
    } catch (error) {
      return handleSupabaseError(error, "Could not delete this campus event.");
    }
  }

  async toggleRsvp(
    eventId: EntityId,
    status: EventParticipationStatus,
  ): Promise<ApiResponse<EventParticipation>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = toggleRsvpSchema.safeParse({ eventId, status });
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();

      if (status === "going") {
        const { data, error } = await supabase
          .rpc("rpc_rsvp_event", { p_event_id: eventId })
          .single<EventRsvpRow>();

        if (error) {
          const mappedErr = handleSupabaseError<EventParticipation>(
            error,
            "Could not join this event.",
          );
          if (
            !mappedErr.success &&
            (mappedErr.error.code === "EVENT_FULL" ||
              mappedErr.error.code === "EVENT_CLOSED")
          ) {
            recordSupabaseUserAudit({
              category: "event",
              action: "event.rsvp.rejected",
              severity: "warn",
              actorId: auth.userId,
              targetType: "event",
              targetId: eventId,
              targetLabel: eventId,
              metadata: {
                errorCode: mappedErr.error.code,
                requestedStatus: status,
              },
            });
          }
          return mappedErr;
        }

        const participation = mapEventRsvpRowToDomain(data);
        recordSupabaseUserAudit({
          category: "event",
          action: "event.rsvp.join",
          severity: "info",
          actorId: auth.userId,
          targetType: "event",
          targetId: eventId,
          targetLabel: eventId,
          metadata: { status: "going" },
        });
        return ok(participation);
      }

      if (status === "cancelled") {
        const { data, error } = await supabase
          .rpc("rpc_cancel_rsvp", { p_event_id: eventId })
          .single<EventRsvpRow>();

        if (error) {
          return handleSupabaseError(error, "Could not cancel your RSVP.");
        }

        const participation = mapEventRsvpRowToDomain(data);
        recordSupabaseUserAudit({
          category: "event",
          action: "event.rsvp.cancel",
          severity: "info",
          actorId: auth.userId,
          targetType: "event",
          targetId: eventId,
          targetLabel: eventId,
          metadata: { status: "cancelled" },
        });
        return ok(participation);
      }

      // `interested` status: verify event is not closed, then upsert cleanly
      const { data: eventRow, error: eventError } = await supabase
        .from("events")
        .select("id, title, status")
        .eq("id", eventId)
        .maybeSingle<{ id: string; title: string; status: string }>();

      if (eventError) {
        return handleSupabaseError(eventError, "Could not update your RSVP.");
      }
      if (!eventRow) {
        return fail("NOT_FOUND", "Event not found.");
      }
      if (eventRow.status === "ended" || eventRow.status === "cancelled") {
        return fail(
          "EVENT_CLOSED",
          "You can no longer join an ended or cancelled event.",
        );
      }

      const { data: upserted, error: upsertError } = await supabase
        .from("event_rsvps")
        .upsert(
          mapEventRsvpToInsertRow({
            eventId,
            userId: auth.userId,
            status: "interested",
          }),
          { onConflict: "event_id,user_id" },
        )
        .select(EVENT_RSVP_COLUMNS)
        .single<EventRsvpRow>();

      if (upsertError) {
        return handleSupabaseError(upsertError, "Could not update your RSVP.");
      }

      const participation = mapEventRsvpRowToDomain(upserted);
      recordSupabaseUserAudit({
        category: "event",
        action: "event.rsvp.join",
        severity: "info",
        actorId: auth.userId,
        targetType: "event",
        targetId: eventId,
        targetLabel: eventRow.title,
        metadata: { status: "interested" },
      });
      return ok(participation);
    } catch (error) {
      return handleSupabaseError(error, "Could not update your RSVP.");
    }
  }

  async getParticipants(
    eventId: EntityId,
    filters?: EventParticipantsFilters,
  ): Promise<ApiResponse<PaginatedResult<EventParticipation>>> {
    try {
      const page = Math.max(1, Math.floor(filters?.page ?? 1));
      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(filters?.pageSize ?? 50)),
      );
      const offset = (page - 1) * pageSize;

      const supabase = getSupabaseBrowserClient();
      let queryBuilder = supabase
        .from("event_rsvps")
        .select(EVENT_RSVP_COLUMNS, { count: "exact" })
        .eq("event_id", eventId)
        .order("joined_at", { ascending: true });

      if (filters?.status) {
        queryBuilder = queryBuilder.eq("status", filters.status);
      }

      const { data, count, error } = await queryBuilder
        .range(offset, offset + pageSize - 1)
        .returns<EventRsvpRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load event participants.");
      }

      const items = (data ?? []).map(mapEventRsvpRowToDomain);
      const total = count ?? offset + items.length;
      return ok({
        items,
        total,
        page,
        pageSize,
        hasMore: offset + items.length < total,
      });
    } catch (error) {
      return handleSupabaseError(error, "Could not load event participants.");
    }
  }

  async listUserEvents(
    userId: EntityId,
    status?: EventParticipationStatus,
  ): Promise<ApiResponse<CampusEvent[]>> {
    try {
      const supabase = getSupabaseBrowserClient();
      let rsvpQuery = supabase
        .from("event_rsvps")
        .select("event_id, status")
        .eq("user_id", userId);

      if (status) {
        rsvpQuery = rsvpQuery.eq("status", status);
      } else {
        rsvpQuery = rsvpQuery.neq("status", "cancelled");
      }

      const { data: rsvps, error: rsvpError } = await rsvpQuery.returns<
        { event_id: string; status: string }[]
      >();

      if (rsvpError) {
        return handleSupabaseError(
          rsvpError,
          "Could not load user's joined events.",
        );
      }

      const eventIds = [...new Set((rsvps ?? []).map((r) => r.event_id))];
      if (eventIds.length === 0) return ok([]);

      const { data: eventRows, error: eventError } = await supabase
        .from("events")
        .select(EVENT_COLUMNS)
        .in("id", eventIds)
        .order("start_at", { ascending: true })
        .returns<EventRow[]>();

      if (eventError) {
        return handleSupabaseError(
          eventError,
          "Could not load user's joined events.",
        );
      }

      return ok((eventRows ?? []).map(mapEventRowToDomain));
    } catch (error) {
      return handleSupabaseError(error, "Could not load user's joined events.");
    }
  }
}
