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
}
