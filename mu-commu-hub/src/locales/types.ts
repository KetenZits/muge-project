/**
 * Strict structural contract shared by both `en.ts` and `th.ts`.
 * TypeScript enforces at compile time that both locales define the exact same keys.
 */
export interface TranslationDictionary {
  nav: {
    home: string;
    communities: string;
    connect: string;
    messages: string;
    profile: string;
  };
  actions: {
    create: string;
    createEvent: string;
    createListing: string;
    createPost: string;
    searchPlaceholder: string;
    searchShort: string;
    toggleSidebar: string;
    expandSidebar: string;
    collapseSidebar: string;
    switchLanguage: string;
    signOut: string;
    viewProfile: string;
    resetDemoData: string;
    resettingDemoData: string;
    returnToLogin: string;
    close: string;
    skipToContent: string;
    backToCommunities: string;
    openSampleCommunity: string;
  };
  modes: {
    casual: string;
    serious: string;
    casualDescription: string;
    seriousDescription: string;
  };
  common: {
    independentDemoNotice: string;
    comingSoonInPhase3: string;
    comingSoonInPhase4: string;
    emptyTitle: string;
    emptyDescription: string;
    loading: string;
    languageLabel: string;
    accountMenuLabel: string;
    placeholderUserLabel: string;
    placeholderFaculty: string;
    yearPrefix: string;
    resetDemoDataSuccess: string;
    resetDemoDataError: string;
    searchDialogTitle: string;
    searchDialogDescription: string;
    createDialogTitleEvent: string;
    createDialogTitleListing: string;
    createDialogTitlePost: string;
    createDialogDescription: string;
  };
  pages: {
    home: {
      title: string;
      subtitle: string;
      placeholderTitle: string;
      placeholderDescription: string;
      tokenPreviewHeading: string;
      tokenPreviewNote: string;
    };
    communities: {
      title: string;
      subtitle: string;
      placeholderTitle: string;
      placeholderDescription: string;
    };
    communityDetail: {
      subtitle: string;
      placeholderTitle: string;
      placeholderDescription: string;
    };
    connect: {
      title: string;
      subtitle: string;
      placeholderTitle: string;
      placeholderDescription: string;
      casualTabHeading: string;
      seriousTabHeading: string;
    };
    messages: {
      title: string;
      subtitle: string;
      placeholderTitle: string;
      placeholderDescription: string;
    };
    profile: {
      title: string;
      subtitle: string;
      placeholderTitle: string;
      placeholderDescription: string;
      galleryTitle: string;
      galleryDescription: string;
      languageSettingsTitle: string;
      languageSettingsDescription: string;
    };
  };
  home: {
    upcomingHeading: string;
    moreUpcomingHeading: string;
    eventsOnDateHeading: string;
    pastEventsHeading: string;
    showPastEvents: string;
    hidePastEvents: string;
    noEventsOnDateTitle: string;
    noEventsOnDateDescription: string;
    createOnThisDay: string;
    noMatchingTitle: string;
    noMatchingDescription: string;
    clearFilters: string;
    loadErrorTitle: string;
    retry: string;
    resultsCount: string;
  };
  calendar: {
    previousMonth: string;
    nextMonth: string;
    today: string;
    clearDate: string;
    monthEventsLabel: string;
    monthGoingLabel: string;
    selectedDateLabel: string;
    legendCasual: string;
    legendSerious: string;
    moreEventsSr: string;
  };
  events: {
    modeAll: string;
    categoryAll: string;
    goingOnly: string;
    searchPlaceholder: string;
    allFaculties: string;
    unlimitedSpots: string;
    spotsGoing: string;
    statusUpcoming: string;
    statusOngoing: string;
    statusFull: string;
    statusEnded: string;
    statusCancelled: string;
    rsvpGoing: string;
    rsvpJoin: string;
    rsvpCancel: string;
    rsvpUpdating: string;
    rsvpJoinedToast: string;
    rsvpCancelledToast: string;
    rsvpFullToast: string;
    rsvpClosedToast: string;
    rsvpErrorToast: string;
    openEventChat: string;
    eventChatReadyToast: string;
    eventChatErrorToast: string;
    shareEvent: string;
    shareCopiedToast: string;
    shareErrorToast: string;
    detailDateTimeLabel: string;
    detailLocationLabel: string;
    detailFacultyLabel: string;
    detailCapacityLabel: string;
    detailAboutHeading: string;
    detailHostedBy: string;
    detailCommunityLabel: string;
    detailParticipantsHeading: string;
    detailNoParticipants: string;
    detailCloseLabel: string;
    detailNotFound: string;
    categories: {
      sports: string;
      social: string;
      arts_music: string;
      gaming: string;
      club_activity: string;
      workshop: string;
      hackathon: string;
      competition: string;
      talk_seminar: string;
      career: string;
      study_session: string;
      volunteer: string;
      other: string;
    };
  };
  createEvent: {
    modalTitle: string;
    modalDescription: string;
    modeLabel: string;
    titleLabel: string;
    titlePlaceholder: string;
    descriptionLabel: string;
    descriptionPlaceholder: string;
    categoryLabel: string;
    startLabel: string;
    endLabel: string;
    locationLabel: string;
    locationPlaceholder: string;
    quickLocationsLabel: string;
    facultyScopeLabel: string;
    maxParticipantsLabel: string;
    maxParticipantsHint: string;
    coverImageLabel: string;
    coverImageHint: string;
    uploadImage: string;
    uploadingImage: string;
    removeImage: string;
    submit: string;
    submitting: string;
    cancel: string;
    createdToast: string;
    createErrorToast: string;
    imageErrorToast: string;
    errors: {
      titleShort: string;
      descriptionShort: string;
      startFuture: string;
      endAfterStart: string;
      endMaxDuration: string;
      invalidDate: string;
      locationRequired: string;
      capacityInvalid: string;
    };
  };
}
