import type {
  ActivityMode,
  ApiResponse,
  CampusEvent,
  EntityId,
  EventCategory,
  EventParticipation,
  EventParticipationStatus,
  EventStatus,
  ISODateString,
  PaginatedResult,
  PaginationParams,
} from "@/types";

/** Query parameters powering `/home` Calendar view, Agenda view, and Community group events. */
export interface EventListFilters extends PaginationParams {
  /** Inclusive ISO-8601 range start (e.g. first day of visible calendar month). */
  startFrom?: ISODateString;
  /** Inclusive ISO-8601 range end (e.g. last day of visible calendar month). */
  startTo?: ISODateString;
  mode?: ActivityMode;
  category?: EventCategory;
  facultyScope?: string;
  communityId?: EntityId;
  hostId?: EntityId;
  status?: EventStatus;
  search?: string;
  sortBy?: "startAt_asc" | "startAt_desc" | "popular" | "newest";
}

/** Query parameters for listing an event's RSVP records. */
export interface EventParticipantsFilters extends PaginationParams {
  status?: EventParticipationStatus;
}

/** Payload for hosting a new campus event, validated by `createEventSchema`. */
export interface CreateEventInput {
  title: string;
  description: string;
  mode: ActivityMode;
  category: EventCategory;
  coverImageUrl?: string | null;
  startAt: ISODateString;
  endAt: ISODateString;
  location: string;
  facultyScope: string;
  maxParticipants?: number | null;
  communityId?: EntityId;
}

/** Payload for editing an existing campus event hosted by the current student. */
export interface UpdateEventInput extends CreateEventInput {
  status?: EventStatus;
}

/**
 * Service contract for Campus Events Calendar & RSVPs (`/home` and `/communities/[slug]`).
 */
export interface IEventService {
  /** List campus events with date-range, dual-mode, category, faculty, and search filters. */
  listEvents(
    filters?: EventListFilters,
  ): Promise<ApiResponse<PaginatedResult<CampusEvent>>>;

  /** Retrieve a single campus event by ID. */
  getEventById(eventId: EntityId): Promise<ApiResponse<CampusEvent | null>>;

  /** Publish a new campus event hosted by the current student. */
  createEvent(input: CreateEventInput): Promise<ApiResponse<CampusEvent>>;

  /** Update an existing campus event (strictly restricted to the event host). */
  updateEvent(
    eventId: EntityId,
    input: UpdateEventInput,
  ): Promise<ApiResponse<CampusEvent>>;

  /** Permanently delete a campus event and its linked RSVPs/chat (strictly restricted to the host). */
  deleteEvent(eventId: EntityId): Promise<ApiResponse<{ id: EntityId }>>;

  /** Create or update the current student's RSVP status for an event. */
  toggleRsvp(
    eventId: EntityId,
    status: EventParticipationStatus,
  ): Promise<ApiResponse<EventParticipation>>;

  /** List normalized participation records for an event. */
  getParticipants(
    eventId: EntityId,
    filters?: EventParticipantsFilters,
  ): Promise<ApiResponse<PaginatedResult<EventParticipation>>>;

  /** List events a student has RSVPed to (powers the Profile "Joined Events" section). */
  listUserEvents(
    userId: EntityId,
    status?: EventParticipationStatus,
  ): Promise<ApiResponse<CampusEvent[]>>;
}
