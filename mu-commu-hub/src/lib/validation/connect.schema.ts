import { z } from "zod";
import type {
  CreateConnectListingInput,
  RequestToJoinInput,
  UpdateConnectListingInput,
} from "@/services/contracts";
import {
  ACTIVITY_MODES,
  CASUAL_CONNECT_CATEGORIES,
  CONNECT_CATEGORIES,
  SERIOUS_CONNECT_CATEGORIES,
  WORK_MODES,
  entityIdSchema,
  hasDuplicateStrings,
} from "./shared";

const CONNECT_LISTING_STATUSES = ["open", "full", "closed"] as const;

const casualCategorySet = new Set<string>([
  ...CASUAL_CONNECT_CATEGORIES,
  "other",
]);
const seriousCategorySet = new Set<string>([
  ...SERIOUS_CONNECT_CATEGORIES,
  "other",
]);

const baseConnectListingObjectSchema = z.object({
  mode: z.enum(ACTIVITY_MODES),
  title: z
    .string()
    .trim()
    .min(4, "Title must be at least 4 characters")
    .max(120, "Title must be 120 characters or fewer"),
  description: z
    .string()
    .trim()
    .min(10, "Add a short description (at least 10 characters)")
    .max(2000, "Description must be 2,000 characters or fewer"),
  category: z.enum(CONNECT_CATEGORIES),
  rolesNeeded: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Role name cannot be empty")
        .max(60, "Role name must be 60 characters or fewer"),
    )
    .max(10, "List at most 10 roles")
    .optional(),
  skillsNeeded: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Skill cannot be empty")
        .max(50, "Skill must be 50 characters or fewer"),
    )
    .max(15, "List at most 15 skills")
    .refine((skills) => !hasDuplicateStrings(skills), "Remove duplicate skills"),
  facultyRequirement: z
    .string()
    .trim()
    .min(1, "Faculty requirement cannot be blank")
    .max(120, "Faculty requirement must be 120 characters or fewer")
    .optional(),
  workMode: z.enum(WORK_MODES),
  location: z
    .string()
    .trim()
    .max(160, "Location must be 160 characters or fewer")
    .optional(),
  maxSlots: z
    .number()
    .int("Max slots must be a whole number")
    .min(1, "At least 1 open slot is required")
    .max(50, "Max slots cannot exceed 50"),
  deadlineAt: z.iso
    .datetime({ message: "Choose a valid ISO deadline date and time" })
    .optional(),
});

function refineConnectListing(
  data: z.infer<typeof baseConnectListingObjectSchema>,
  context: z.RefinementCtx,
  requireFutureDeadline: boolean,
) {
  if (data.mode === "serious") {
    if (!data.rolesNeeded || data.rolesNeeded.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["rolesNeeded"],
        message: "Serious team listings must specify at least one open role",
      });
    } else if (hasDuplicateStrings(data.rolesNeeded)) {
      context.addIssue({
        code: "custom",
        path: ["rolesNeeded"],
        message: "Remove duplicate role titles",
      });
    }

    if (!data.deadlineAt) {
      context.addIssue({
        code: "custom",
        path: ["deadlineAt"],
        message: "Serious team listings require an application deadline",
      });
    } else if (
      requireFutureDeadline &&
      Date.parse(data.deadlineAt) <= Date.now()
    ) {
      context.addIssue({
        code: "custom",
        path: ["deadlineAt"],
        message: "Application deadline must be in the future",
      });
    }

    if (!seriousCategorySet.has(data.category)) {
      context.addIssue({
        code: "custom",
        path: ["category"],
        message:
          "Choose a competition, hackathon, project, research, startup, or other category for serious listings",
      });
    }
  } else {
    if (
      requireFutureDeadline &&
      data.deadlineAt &&
      Date.parse(data.deadlineAt) <= Date.now()
    ) {
      context.addIssue({
        code: "custom",
        path: ["deadlineAt"],
        message: "Deadline must be in the future",
      });
    }

    if (!casualCategorySet.has(data.category)) {
      context.addIssue({
        code: "custom",
        path: ["category"],
        message: "Choose a casual hangout/hobby category for casual listings",
      });
    }
  }

  if (
    (data.workMode === "onsite" || data.workMode === "hybrid") &&
    (!data.location || data.location.trim().length < 2)
  ) {
    context.addIssue({
      code: "custom",
      path: ["location"],
      message: "Specify a meeting location for onsite or hybrid activities",
    });
  }
}

/**
 * Shared Zod schema for creating a Dual-Mode `/connect` listing.
 */
export const createConnectListingSchema =
  baseConnectListingObjectSchema.superRefine((data, context) =>
    refineConnectListing(data, context, true),
  );

export type CreateConnectListingSchemaInput = z.infer<
  typeof createConnectListingSchema
>;

/**
 * Shared Zod schema for editing an existing Dual-Mode `/connect` listing.
 * Allows editing copy/status/slots without falsely failing if a previously set deadline passed.
 */
export const updateConnectListingSchema = baseConnectListingObjectSchema
  .extend({
    status: z.enum(CONNECT_LISTING_STATUSES).optional(),
  })
  .superRefine((data, context) => refineConnectListing(data, context, false));

export type UpdateConnectListingSchemaInput = z.infer<
  typeof updateConnectListingSchema
>;

// Compile-time check: schema outputs must satisfy IConnectService contract inputs.
type _AssertCreateConnectMatchesContract =
  CreateConnectListingSchemaInput extends CreateConnectListingInput
    ? true
    : never;
const _createConnectContractCheck: _AssertCreateConnectMatchesContract = true;
void _createConnectContractCheck;

type _AssertUpdateConnectMatchesContract =
  UpdateConnectListingSchemaInput extends UpdateConnectListingInput
    ? true
    : never;
const _updateConnectContractCheck: _AssertUpdateConnectMatchesContract = true;
void _updateConnectContractCheck;

/** Shared validation schema for requesting to join a Connect listing. */
export const createConnectRequestSchema = z.object({
  listingId: entityIdSchema,
  roleApplied: z
    .string()
    .trim()
    .min(1, "Role cannot be blank")
    .max(60, "Role must be 60 characters or fewer")
    .optional(),
  message: z
    .string()
    .trim()
    .min(5, "Write a brief introduction (at least 5 characters)")
    .max(500, "Message must be 500 characters or fewer"),
});

export type CreateConnectRequestSchemaInput = z.infer<
  typeof createConnectRequestSchema
>;

type _AssertConnectRequestMatchesContract =
  CreateConnectRequestSchemaInput extends RequestToJoinInput ? true : never;
const _connectRequestContractCheck: _AssertConnectRequestMatchesContract = true;
void _connectRequestContractCheck;
