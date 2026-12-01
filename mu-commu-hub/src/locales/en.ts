import type { TranslationDictionary } from "./types";

export const en: TranslationDictionary = {
  nav: {
    home: "Calendar",
    communities: "Communities",
    connect: "Connect",
    messages: "Messages",
    profile: "Profile",
  },
  actions: {
    create: "+ Create",
    createEvent: "Campus event",
    createListing: "Connect post",
    createPost: "Community post",
    searchPlaceholder: "Search events, groups, people...",
    searchShort: "Search",
    toggleSidebar: "Toggle sidebar",
    expandSidebar: "Expand sidebar",
    collapseSidebar: "Collapse sidebar",
    switchLanguage: "Switch to Thai",
    signOut: "Return to login",
    viewProfile: "View profile",
    resetDemoData: "Reset demo data",
    resettingDemoData: "Resetting demo data...",
    returnToLogin: "Return to login",
    close: "Close",
    skipToContent: "Skip to main content",
    backToCommunities: "Back to communities",
    openSampleCommunity: "Preview sample community",
  },
  modes: {
    casual: "Casual & Fun",
    serious: "Teams & Projects",
    casualDescription:
      "Low-pressure sports, board games, art sessions, coffee chats, and hobby partners.",
    seriousDescription:
      "Structured competitions, hackathons, capstone projects, research, and startup teams.",
  },
  common: {
    independentDemoNotice:
      "Independent student prototype · Not an official university website",
    comingSoonInPhase3: "Interactive data and workflows arrive in Phase 3.",
    comingSoonInPhase4: "Full global search arrives in Phase 4.",
    emptyTitle: "Nothing here yet",
    emptyDescription:
      "Once local seed data is wired in Phase 2 and feature views launch in Phase 3, live items will appear here.",
    loading: "Loading...",
    languageLabel: "Language",
    accountMenuLabel: "Account menu",
    placeholderUserLabel: "Demo Student",
    placeholderFaculty: "ICT · Year 1",
    yearPrefix: "Year",
    resetDemoDataSuccess: "Demo data has been reset to fresh Mahidol sample records.",
    resetDemoDataError: "Could not reset demo data. Please try again.",
    searchDialogTitle: "Campus search",
    searchDialogDescription:
      "Search across upcoming campus events, cross-faculty communities, casual hangouts, and project teams. Full search indexing activates once Phase 2 local data and Phase 4 discovery are wired.",
    createDialogTitleEvent: "Host a campus event",
    createDialogTitleListing: "Post to Connect",
    createDialogTitlePost: "Write a community post",
    createDialogDescription:
      "This composer is connected to the V7 UI shell and Zod validation contracts. Submission persistence will be enabled in Phase 2–3.",
  },
  pages: {
    home: {
      title: "Campus Calendar",
      subtitle:
        "Upcoming events, workshops, sports nights, and club gatherings across Mahidol — kept clear and never buried.",
      placeholderTitle: "Events Calendar & Upcoming Agenda",
      placeholderDescription:
        "Phase 3 will mount the interactive monthly calendar, agenda view, mode filters, and one-tap RSVP backed by IEventService.",
      tokenPreviewHeading: "Dual-Mode Visual System",
      tokenPreviewNote:
        "Every event and activity clearly signals its pace so students can join casually or collaborate seriously.",
    },
    communities: {
      title: "Interest Communities",
      subtitle:
        "Cross-faculty clubs and interest groups for sports, gaming, art, coding, music, and campus life.",
      placeholderTitle: "Cross-Faculty Interest Directory",
      placeholderDescription:
        "Phase 3 will connect ICommunityService for browsing interest groups, joining communities, and filtering members by faculty.",
    },
    communityDetail: {
      subtitle:
        "Organized discussion board with pinned posts, group events, and cross-faculty members.",
      placeholderTitle: "Community Board, Events & Members",
      placeholderDescription:
        "Phase 3 will render pinned discussions, linked group events, and a faculty-filterable member directory for this community.",
    },
    connect: {
      title: "Connect",
      subtitle:
        "One dual-mode space to find casual hangout partners or recruit teammates for competitions and projects.",
      placeholderTitle: "Unified Dual-Mode Finder",
      placeholderDescription:
        "Phase 4 will wire IConnectService and IUserService with cross-faculty, skill, and work-mode filters across both tabs.",
      casualTabHeading: "Casual Hangouts & Hobby Partners",
      seriousTabHeading: "Competitions & Project Teams",
    },
    messages: {
      title: "Messages",
      subtitle:
        "1-on-1 direct messages alongside automatic group chats for events and project teams.",
      placeholderTitle: "Direct & Activity Group Chat",
      placeholderDescription:
        "Phase 4 will connect IChatService for direct threads, event_group rooms, and team_group rooms.",
    },
    profile: {
      title: "Student Profile",
      subtitle:
        "Faculty, interests, skills, Instagram-style photo gallery, joined events, and language preferences.",
      placeholderTitle: "Visual Student Identity & Activity",
      placeholderDescription:
        "Phase 5 will wire IUserService for profile editing, joined events, led teams, and photo gallery uploads.",
      galleryTitle: "Photo Gallery",
      galleryDescription:
        "Showcase hobbies, artwork, sports, and campus snapshots in an Instagram-style grid (Phase 5).",
      languageSettingsTitle: "Display Language",
      languageSettingsDescription:
        "Switch the interface between Thai and English at any time. Your choice is saved locally.",
    },
  },
};
