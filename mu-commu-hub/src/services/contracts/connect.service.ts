import type {
  ActivityMode,
  ApiResponse,
  ConnectCategory,
  ConnectListing,
  ConnectListingStatus,
  ConnectRequest,
  ConnectRequestStatus,
  EntityId,
  ISODateString,
  PaginatedResult,
  PaginationParams,
  WorkMode,
} from "@/types";

/** Query parameters for the unified Dual-Mode Finder on `/connect`. */
export interface ConnectListingFilters extends PaginationParams {
  mode?: ActivityMode;
  category?: ConnectCategory;
  faculty?: string;
  skill?: string;
  workMode?: WorkMode;
  status?: ConnectListingStatus;
  authorId?: EntityId;
  search?: string;
  sortBy?: "newest" | "deadline_soon" | "slots_remaining";
}

/** Query parameters for the current student's authored listings. */
export interface MyListingsFilters extends PaginationParams {
  mode?: ActivityMode;
  status?: ConnectListingStatus;
}

/** Query parameters for the current student's submitted join requests. */
export interface MyRequestsFilters extends PaginationParams {
  status?: ConnectRequestStatus;
}

/** Payload for publishing a casual hangout or serious team recruitment listing. */
export interface CreateConnectListingInput {
  mode: ActivityMode;
  title: string;
  description: string;
  category: ConnectCategory;
  rolesNeeded?: string[];
  skillsNeeded: string[];
  facultyRequirement?: string;
  workMode: WorkMode;
  location?: string;
  maxSlots: number;
  deadlineAt?: ISODateString;
}

/** Payload for editing an existing Connect listing authored by the current student. */
export interface UpdateConnectListingInput extends CreateConnectListingInput {
  status?: ConnectListingStatus;
}

/** Payload for requesting to join a Connect listing. */
export interface RequestToJoinInput {
  listingId: EntityId;
  roleApplied?: string;
  message: string;
}

/**
 * Service contract for the Dual-Mode Finder (`/connect`):
 * Casual Hangouts / Hobby Partners AND Serious Competition / Project Teams.
 */
export interface IConnectService {
  /** Browse open/active listings filtered by mode, category, faculty, skill, and work mode. */
  listListings(
    filters?: ConnectListingFilters,
  ): Promise<ApiResponse<PaginatedResult<ConnectListing>>>;

  /** Retrieve a single Connect listing by ID. */
  getListingById(
    listingId: EntityId,
  ): Promise<ApiResponse<ConnectListing | null>>;

  /** Publish a new casual or serious Connect listing authored by the current student. */
  createListing(
    input: CreateConnectListingInput,
  ): Promise<ApiResponse<ConnectListing>>;

  /** Update an existing Connect listing (strictly restricted to the listing author). */
  updateListing(
    listingId: EntityId,
    input: UpdateConnectListingInput,
  ): Promise<ApiResponse<ConnectListing>>;

  /** Permanently delete a Connect listing and its join requests (strictly restricted to the author). */
  deleteListing(listingId: EntityId): Promise<ApiResponse<{ id: EntityId }>>;

  /** Submit a join request to a listing on behalf of the current student. */
  requestToJoin(
    input: RequestToJoinInput,
  ): Promise<ApiResponse<ConnectRequest>>;

  /** Withdraw a pending join request created by the current student. */
  withdrawRequest(requestId: EntityId): Promise<ApiResponse<ConnectRequest>>;

  /** List Connect listings authored/led by the current student. */
  getMyListings(
    filters?: MyListingsFilters,
  ): Promise<ApiResponse<PaginatedResult<ConnectListing>>>;

  /** List join requests submitted by the current student. */
  getMyRequests(
    filters?: MyRequestsFilters,
  ): Promise<ApiResponse<PaginatedResult<ConnectRequest>>>;
}
