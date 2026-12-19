import { z } from "zod";
import type { CreateEventInput, UpdateEventInput } from "@/services/contracts";
import {
  ACTIVITY_MODES,
  EVENT_CATEGORIES,
  EVENT_PARTICIPATION_STATUSES,
  entityIdSchema,
  safeImageUrlSchema,
} from "./shared";

const MAX_EVENT_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

const EVENT_STATUSES = ["upcoming", "ongoing", "ended", "cancelled"] as const;

const baseEventObjectSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Event title must be at least 3 characters")
    .max(120, "Event title must be 120 characters or fewer"),
  description: z
    .string()
    .trim()
    .min(10, "Tell students a bit more about this event (at least 10 characters)")
    .max(2000, "Description must be 2,000 characters or fewer"),
  mode: z.enum(ACTIVITY_MODES),
  category: z.enum(EVENT_CATEGORIES),
  coverImageUrl: safeImageUrlSchema.nullable().optional(),
  startAt: z.iso.datetime({ message: "Choose a valid event start date and time" }),
  endAt: z.iso.datetime({ message: "Choose a valid event end date and time" }),
  location: z
    .string()
    .trim()
    .min(2, "Add a campus or online location")
    .max(160, "Location must be 160 characters or fewer"),
  facultyScope: z
    .string()
    .trim()
    .min(1, "Select a faculty scope (or 'all' for all faculties)")
    .max(120, "Faculty scope must be 120 characters or fewer"),
  maxParticipants: z
    .number()
    .int("Participant limit must be a whole number")
    .min(2, "Event capacity must allow at least 2 participants")
    .max(5000, "Event capacity cannot exceed 5,000")
    .nullable()
    .optional(),
  communityId: entityIdSchema.optional(),
});

/**
 * Shared Zod schema for creating a CampusEvent (`/home` calendar & community events).
 * Validates date ordering, future start date, and participant capacity bounds.
 */
export const createEventSchema = baseEventObjectSchema.superRefine(
  (data, context) => {
    const startMs = Date.parse(data.startAt);
    const endMs = Date.parse(data.endAt);

    if (startMs <= Date.now()) {
      context.addIssue({
        code: "custom",
        path: ["startAt"],
        message: "Event start time must be in the future",
      });
    }

    if (endMs <= startMs) {
      context.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "Event end time must be after the start time",
      });
    } else if (endMs - startMs > MAX_EVENT_DURATION_MS) {
      context.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "Event duration cannot exceed 30 days",
      });
    }
  },
);

export type CreateEventSchemaInput = z.infer<typeof createEventSchema>;

/**
 * Shared Zod schema for editing an existing CampusEvent.
 * Validates end-after-start and duration bounds without blocking edits on
 * already-started events.
 */
export const updateEventSchema = baseEventObjectSchema
  .extend({
    status: z.enum(EVENT_STATUSES).optional(),
  })
  .superRefine((data, context) => {
    const startMs = Date.parse(data.startAt);
    const endMs = Date.parse(data.endAt);

    if (endMs <= startMs) {
      context.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "Event end time must be after the start time",
      });
    } else if (endMs - startMs > MAX_EVENT_DURATION_MS) {
      context.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "Event duration cannot exceed 30 days",
      });
    }
  });

export type UpdateEventSchemaInput = z.infer<typeof updateEventSchema>;

// Compile-time check: schema outputs must satisfy the IEventService contract inputs.
type _AssertCreateEventMatchesContract =
  CreateEventSchemaInput extends CreateEventInput ? true : never;
const _createEventContractCheck: _AssertCreateEventMatchesContract = true;
void _createEventContractCheck;

type _AssertUpdateEventMatchesContract =
  UpdateEventSchemaInput extends UpdateEventInput ? true : never;
const _updateEventContractCheck: _AssertUpdateEventMatchesContract = true;
void _updateEventContractCheck;

/** Shared validation schema for toggling a student's event RSVP status. */
export const toggleRsvpSchema = z.object({
  eventId: entityIdSchema,
  status: z.enum(EVENT_PARTICIPATION_STATUSES),
});

export type ToggleRsvpSchemaInput = z.infer<typeof toggleRsvpSchema>;
