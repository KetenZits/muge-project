# MU Connect V7 — Architecture & Route Blueprint

> **Product Identity:** **MU Connect** is an independent student community web application for Mahidol University students (**not** an official university website or portal).
> **Phase 0 Deliverable:** This blueprint defines the V7 information architecture, deprecation decisions, strict layering rules, normalized data model boundaries, and phased migration path from the V6 prototype to a backend-ready Dual-Mode Campus Hub.

---

## 1. Strategic Pivot: Survey-Backed Dual-Mode Campus Hub

The V6 prototype expanded to 19 routes with a competition- and feed-heavy workflow. Real survey responses from **100 Mahidol University students** point to a simpler, higher-value product:

| Survey Insight | Weight | V7 Architectural Response |
|---|---|---|
| **Upcoming Campus Events Calendar** (solves posts getting buried in LINE OpenChat) | **#1 Priority (74% love)** | Promote Events & Calendar directly to `/home` as the primary landing destination inside the app. |
| **Cross-Faculty Interest Communities** (sports, gaming, art/drawing, coding, travel, etc.) | **#2 Priority (64% love)** | Elevate `/communities` and `/communities/[slug]` into primary navigation with pinned boards, group events, and faculty-filterable member rosters. |
| **Dual-Mode Participation** (~60% casual hangouts / ~38% serious collaboration) | **Core Product Axis** | Unify casual partners (sports, board games, art jams, hangouts) and serious recruitment (competitions, hackathons, projects) under a single `ActivityMode` (`'casual' \| 'serious'`) across `/home` and `/connect`. |
| **Social Familiarity** (Instagram-first mental model) | **91% use Instagram** | Redesign `/profile/[username]` around a visual-first identity card and an Instagram-style photo gallery (`GalleryItem`) for hobbies, artwork, and campus life. |
| **Bilingual Campus Reality** | **Day-One Requirement** | Architect Thai (`th`) and English (`en`) support from Phase 0 (`Locale = 'th' \| 'en'`), stable lowercase domain enum keys, and a profile-level language toggle. |

---

## 2. New Information Architecture (19 Routes → 3 Entry + 5 Core App Routes)

### 2.1 Entry Flow (No App Shell)

Routes outside `(app)` render without the persistent sidebar, topbar, or mobile bottom bar:

| Route | Purpose | Key Responsibilities |
|---|---|---|
| `/` | **Revamped Welcome Page** | Lightweight, high-performance editorial entry showcasing the Dual-Mode value proposition (Casual Campus Life + Serious Collaboration), Events Calendar preview, and independent student disclaimer. |
| `/login` | **Clean Auth UI** | Focused authentication entry designed to plug into future university email auth (`@student.mahidol.edu` / `@student.mahidol.ac.th`) while supporting instant local demo entry during Phases 1–5. |
| `/onboarding` | **2-Step Profile Setup** | **Step 1:** Faculty, Major & Academic Year. **Step 2:** Interests, Skills & `openTo` preferences. Persists via `IUserService.updateProfile` and routes to `/home`. |

### 2.2 Core App Shell (5 Primary Navigation Destinations)

All authenticated/demo app routes share a single responsive shell (Desktop collapsible sidebar + Mobile 5-tab bottom navigation) with **zero hidden "Explore" overflow menus** for core features:

| # | Route | Nav Label | Purpose & Core Capabilities |
|---|---|---|---|
| 1 | `/home` | **Home / Calendar** | **Campus Calendar & Upcoming Events.** Toggleable Month/Week Calendar and Upcoming Agenda views, Event detail sheet/drawer, one-tap RSVP (`going` / `interested` / `cancelled`), `casual`/`serious` mode toggle, category & faculty filters, and Quick Create Event flow. |
| 2 | `/communities` & `/communities/[slug]` | **Communities** | **Cross-Faculty Interest Groups.** Directory of interest communities (sports, gaming, art, coding, travel, etc.). Detail pages feature an anti-burial Discussion Board with pinned threads, linked Group Events (`communityId`), and a Members roster filterable by faculty. |
| 3 | `/connect` | **Connect** | **Dual-Mode Finder.** Unified discovery hub with two first-class tabs: **Tab 1 — Casual Hangouts** (sports, board games, hobby partners, study buddies) and **Tab 2 — Competition & Project Teams** (hackathons, competitions, startups, research), plus unified People & Listing cross-faculty/skill/work-mode filters and personal My Listings / My Requests sub-views. |
| 4 | `/messages` | **Messages** | **Direct & Activity Group Chat.** 1-on-1 Direct Messages (`direct`) alongside automatically provisioned Event Group Chats (`event_group`) and Team/Activity Group Chats (`team_group`) tied via `referenceId`. |
| 5 | `/profile/[username]` | **Profile** | **Visual Student Profile.** Identity header (displayName, `@username`, Faculty/Major/Year, bio, social links, `openTo` tags), Interests & Skills, **Instagram-style Photo Gallery** (`GalleryItem`), Joined Events, Led Teams/Listings, and (on own profile) Edit Profile + Settings & **TH / EN language toggle**. |

### 2.3 V6 → V7 Route Consolidation Map

| V6 Route | V7 Disposition | Target / Rationale |
|---|---|---|
| `/` | **Overhauled** | `/` (lightweight dual-mode Welcome Page) |
| `/login` | **Overhauled** | `/login` (clean auth UI, preview role switcher removed) |
| `/onboarding` | **Overhauled** | `/onboarding` (Step 1: Faculty/Year, Step 2: Interests/Skills) |
| `/home` (6-tile dashboard) | **Replaced** | `/home` becomes Campus Calendar & Upcoming Events |
| `/home?view=feed` | **Removed** | Global unstructured feed replaced by `/communities/[slug]` boards and `/connect` listings |
| `/events` | **Promoted** | Merged into `/home` as the #1 campus experience |
| `/communities`, `/communities/[slug]` | **Promoted** | Elevated to Primary Nav #2 with structured boards & group events |
| `/discover` | **Merged** | Absorbed into `/connect` unified discovery |
| `/people` | **Merged** | Absorbed into `/connect` People & cross-faculty filters |
| `/teams`, `/teams/[id]` | **Merged** | Absorbed into `/connect` (Tab 2: Serious Collaboration + listing detail) |
| `/competitions`, `/competitions/[id]` | **Merged** | Absorbed into `/connect` (`mode: 'serious'`, `category: 'competition'`) & `/home` calendar deadlines |
| `/messages` | **Enhanced** | `/messages` adds `event_group` & `team_group` chats alongside DMs |
| `/profile/[username]` | **Enhanced** | `/profile/[username]` adds Instagram-style Photo Gallery, Joined Events, Led Listings, & TH/EN Settings |
| `/posts/[id]` | **Removed** | Replaced by scoped `CommunityPost` threads inside `/communities/[slug]` |
| `/me` | **Merged** | Activity summary (Joined Events, Led Listings) moves into `/profile/[username]` |
| `/saved` | **Removed** | Simplified to RSVP `interested`/`going` on `/home` and requests/listings on `/connect` |
| `/notifications` | **Removed (Route)** | Unread counts live on `/messages`; lightweight header popover can be added later without a dedicated route |

---

## 3. Feature Deprecation List (V6 Bloat Intentionally Removed)

1. **Fragmented Discovery Surfaces:** Eliminates the overlap between `/discover`, `/people`, `/teams`, and `/competitions`. Students no longer guess which of four directories to open — `/connect` is the single entry point for finding people, casual partners, and serious teammates.
2. **15 Fragmented Post Categories:** Removes V6's catch-all `PostCategory` union (`General`, `Friends`, `Team`, `Competition`, `Project`, `Question`, `Study`, `Research`, `Startup`, `Technology`, `Design`, `Gaming`, `Sports`, `Activity`, `Event`) and monolithic `CreatePostModal`. Replaced by purpose-built domain entities (`CampusEvent`, `CommunityPost`, `ConnectListing`) structured around `mode: 'casual' | 'serious'` + clean domain categories.
3. **Global Unstructured Feed & 6-Tile Launcher:** Replaces the passive 60-post feed and redundant dashboard tiles with immediately actionable Campus Events Calendar content on `/home`.
4. **Secondary Navigation Sprawl:** Removes the "Explore Campus" slide-out drawer and standalone `/me`, `/saved`, and `/notifications` routes.
5. **Simulated Organizer/Admin Role Switcher:** Removes preview-only `organizer` / `admin` role toggles from `/login` to keep product semantics honest as an independent student community.
6. **Heavy Welcome Page Rendering Loops:** Replaces complex WebGL / scroll-scrubbing overhead on `/` with a crisp, fast-loading landing page (implemented in later phases).

---

## 4. Architecture Rules & Strict Layer Separation

V7 enforces a strict four-layer unidirectional architecture so Phase 2 (Local IndexedDB/Dexie) can be swapped for Phase 6 (Supabase / Prisma / REST Backend) **without rewriting any UI component, page, or form**:

```mermaid
flowchart LR
  UI["UI Layer<br/>(App Router Pages, Components, RHF Forms)"]
  STATE["Client State Layer<br/>(Zustand Stores + URL Search Params)"]
  CONTRACT["Service Layer Contracts<br/>(src/services/contracts/*)"]
  LOCAL["Phase 2 Adapter<br/>(Dexie / IndexedDB Local Services)"]
  BACKEND["Phase 6 Adapter<br/>(Supabase / Prisma / REST API)"]

  UI --> STATE
  STATE --> CONTRACT
  UI -. "Shared Zod Validation<br/>(src/lib/validation/*)" .-> CONTRACT
  CONTRACT --> LOCAL
  CONTRACT -. "Drop-in Swap" .-> BACKEND
```

### Mandatory Engineering Guardrails

1. **Zero UI-to-Storage Coupling**
   - Pages, components, hooks, and Zustand stores **MUST ONLY** interact with data through the async interfaces in `src/services/contracts/` (`IUserService`, `IEventService`, `ICommunityService`, `IConnectService`, `IChatService`) via a single service registry (`IServiceRegistry`).
   - Direct imports of Dexie, `localStorage`, MSW handlers, `fetch('/api/...')`, or database SDKs inside `src/app/`, `src/components/`, or `src/features/` are forbidden.

2. **Normalized, Relational-Ready Data Models (`src/types/`)**
   - All entities are modeled as flat relational tables with explicit foreign keys (`authorId`, `hostId`, `communityId`, `eventId`, `listingId`, `requesterId`, `conversationId`, `senderId`) — never deeply nested duplicated user/event snapshots.
   - Every entity carries a string `id` and ISO-8601 UTC `createdAt` / `updatedAt` timestamps.
   - Strict TypeScript across all models, contracts, and schemas (**zero `any`**).
   - Batch lookups (`IUserService.getByIds`) prevent N+1 hydration patterns when resolving foreign keys in UI cards and chat threads.

3. **Consistent Async Envelopes (`ApiResponse<T>` & `PaginatedResult<T>`)**
   - Every service contract method returns `Promise<ApiResponse<T>>` (using a discriminated union on `success`) so callers handle loading, validation errors (`fieldErrors`), authorization errors, and offline/storage failures identically across Local DB and Real API implementations.
   - All list/search methods accept typed filter objects and return `PaginatedResult<T>` (`items`, `total`, `page`, `pageSize`, `hasMore`, `nextCursor`).

4. **Shared Zod Validation as Single Source of Truth (`src/lib/validation/`)**
   - Validation schemas (`createEventSchema`, `createConnectListingSchema`, `createCommunityPostSchema`, `updateProfileSchema`, `sendMessageSchema`) are pure, framework-agnostic Zod schemas.
   - Frontend forms (React Hook Form via `@hookform/resolvers/zod`) and service adapters / future backend route handlers validate against the exact same schemas.

5. **URL-First UI State vs. Ephemeral Zustand State**
   - Navigation-defining state (active `/connect` tab `casual`/`serious`, selected calendar month/day, search query, faculty/category/workMode filters, active conversation ID) lives in **URL Search Params** so browser Back/Forward and deep links work cleanly.
   - Cross-page client cache, authenticated user session snapshot, locale preference, and optimistic UI state live in **Zustand**, hydrated exclusively through service contracts.

6. **Bilingual Architecture (TH / EN) From Day One**
   - Domain enums (`ActivityMode`, `WorkMode`, `EventCategory`, `CommunityCategory`, `ConnectCategory`, `OpenToOption`, statuses) use **stable lowercase English keys** — never translated strings stored in the database.
   - UI components map enum keys to localized Thai/English strings through the i18n dictionary (Phase 1) and respect `UserProfile.preferredLocale`.

---

## 5. Phased Execution Roadmap

| Phase | Scope | Key Boundary |
|---|---|---|
| **Phase 0 (Current)** | Blueprint (`docs/V7_BLUEPRINT.md`), Normalized Types (`src/types/`), Service Contracts (`src/services/contracts/`), Shared Zod Schemas (`src/lib/validation/`). | **No UI pages, React components, CSS, or backend routes.** Zero TypeScript errors. |
| **Phase 1** | Design System tokens ("The Campus Commons"), TH/EN i18n setup, 5-destination App Shell, Entry routes shell. | Consumes Phase 0 types & contracts only. |
| **Phase 2** | Dexie/IndexedDB schema v4 + seeded Mahidol dual-mode dataset implementing `IServiceRegistry` (`LocalUserService`, `LocalEventService`, etc.). | Implements `src/services/contracts/` with zero UI coupling. |
| **Phase 3** | `/home` (Campus Calendar & Upcoming Events) + `/communities` & `/communities/[slug]`. | Uses `IEventService` & `ICommunityService`. |
| **Phase 4** | `/connect` (Dual-Mode Casual/Serious Finder) + `/messages` (DMs + Event/Team Group Chats). | Uses `IConnectService` & `IChatService`. |
| **Phase 5** | `/profile/[username]` (Instagram-style Gallery + Settings/i18n) + revamped `/`, `/login`, `/onboarding` + removal of legacy V6 routes & types. | Uses `IUserService`; cleans up `src/types/legacy-v6.ts`. |
| **Phase 6** | Production Backend & Auth (Supabase / Prisma / University Email Auth). | **Swaps only the `IServiceRegistry` implementation** — zero UI rewrites. |
