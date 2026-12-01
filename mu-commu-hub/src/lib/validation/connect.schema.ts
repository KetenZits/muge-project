import { z } from "zod";
import type {
  CreateConnectListingInput,
  RequestToJoinInput,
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

const casualCategorySet = new Set<string>([
  ...CASUAL_CONNECT_CATEGORIES,
  "other",
]);
const seriousCategorySet = new Set<string>([
  ...SERIOUS_CONNECT_CATEGORIES,
  "other",
]);

/**
 * Shared Zod schema for creating a Dual-Mode `/connect` listing.
 * Enforces conditional rules:
 * - `mode === "serious"`: requires at least 1 open role (`rolesNeeded`), a future `deadlineAt`,
 *   and a serious-compatible category.
 * - `mode === "casual"`: enforces a casual-compatible category and validates `deadlineAt` if supplied.
 * - `workMode === "onsite" | "hybrid"`: requires a meeting `location`.
 */
export const createConnectListingSchema = z
  .object({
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
      .refine(
        (skills) => !hasDuplicateStrings(skills),
        "Remove duplicate skills",
      ),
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
  })
  .superRefine((data, context) => {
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
      } else if (Date.parse(data.deadlineAt) <= Date.now()) {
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
      if (data.deadlineAt && Date.parse(data.deadlineAt) <= Date.now()) {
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
  });

export type CreateConnectListingSchemaInput = z.infer<
  typeof createConnectListingSchema
>;

// Compile-time check: schema output must satisfy the IConnectService contract input.
type _AssertCreateConnectMatchesContract =
  CreateConnectListingSchemaInput extends CreateConnectListingInput
    ? true
    : never;
const _createConnectContractCheck: _AssertCreateConnectMatchesContract = true;
void _createConnectContractCheck;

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
