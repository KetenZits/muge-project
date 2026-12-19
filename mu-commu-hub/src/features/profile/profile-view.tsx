"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarDays,
  Camera,
  Compass,
  Globe,
  LoaderCircle,
  Lock,
  LogOut,
  Mail,
  Palette,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { CardSkeleton, PageSkeleton } from "@/components/shared/loading-skeleton";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { CommunityCard } from "@/features/communities/components/community-card";
import { ConnectListingCard } from "@/features/connect/components/listing-card";
import { EventCard } from "@/features/home/components/event-card";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import {
  chatService,
  communityService,
  connectService,
  eventService,
  userService,
} from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  CampusEvent,
  Community,
  ConnectListing,
  ConnectRequestStatus,
  EntityId,
  EventParticipationStatus,
  GalleryInteractionSummary,
  GalleryItem,
  UserProfile,
} from "@/types";
import { ActiveOnCampusRail } from "./components/active-on-campus-rail";
import { AddGalleryPhotoModal } from "./components/add-gallery-photo-modal";
import { EditProfileDialog } from "./components/edit-profile-dialog";
import {
  FollowListModal,
  type FollowListTab,
} from "./components/follow-list-modal";
import { GalleryLightbox } from "./components/gallery-lightbox";
import { ProfileGallery } from "./components/profile-gallery";
import { ProfileHeader, type ProfileTab } from "./components/profile-header";

export interface ProfileViewProps {
  username: string;
}

const PROFILE_URL_DEFAULTS = {
  tab: "gallery",
};

const VALID_TABS: ReadonlySet<string> = new Set([
  "gallery",
  "events",
  "listings",
  "communities",
  "settings",
]);

interface CommunitySocialMeta {
  sampleMembers: UserProfile[];
  facultyCount: number;
}

export function ProfileView({ username }: ProfileViewProps) {
  const router = useRouter();
  const { t, locale, setLocale } = useTranslation();
  const [urlState, setUrlState] = useUrlState(PROFILE_URL_DEFAULTS);

  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const refreshCurrentUser = useAuthStore((s) => s.refreshCurrentUser);
  const switchDemoUser = useAuthStore((s) => s.switchDemoUser);
  const resetDemoData = useAuthStore((s) => s.resetDemoData);
  const signOut = useAuthStore((s) => s.signOut);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const supabaseMode = isSupabaseMode();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [galleryInteractionCounts, setGalleryInteractionCounts] = useState<
    Record<EntityId, GalleryInteractionSummary>
  >({});
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [eventHostsById, setEventHostsById] = useState<Map<EntityId, UserProfile>>(
    () => new Map(),
  );
  const [viewerGoingEventIds, setViewerGoingEventIds] = useState<Set<EntityId>>(
    () => new Set(),
  );
  const [listings, setListings] = useState<ConnectListing[]>([]);
  const [viewerRequestStatusByListingId, setViewerRequestStatusByListingId] =
    useState<Map<EntityId, ConnectRequestStatus>>(() => new Map());
  const [communities, setCommunities] = useState<Community[]>([]);
  const [viewerJoinedCommunityIds, setViewerJoinedCommunityIds] = useState<
    Set<EntityId>
  >(() => new Set());
  const [communitySocialMeta, setCommunitySocialMeta] = useState<
    Map<EntityId, CommunitySocialMeta>
  >(() => new Map());
  const [allDemoUsers, setAllDemoUsers] = useState<UserProfile[]>([]);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [isFollowingProfile, setIsFollowingProfile] = useState(false);
  const [viewerFollowingIds, setViewerFollowingIds] = useState<Set<EntityId>>(
    () => new Set(),
  );
  const [followBusyIds, setFollowBusyIds] = useState<Set<EntityId>>(
    () => new Set(),
  );
  const [followModalOpen, setFollowModalOpen] = useState(false);
  const [followModalTab, setFollowModalTab] =
    useState<FollowListTab>("followers");
  const [privacyBusy, setPrivacyBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const [editOpen, setEditOpen] = useState(false);
  const [addPhotoOpen, setAddPhotoOpen] = useState(false);
  const [editingGalleryItem, setEditingGalleryItem] =
    useState<GalleryItem | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [messagingBusy, setMessagingBusy] = useState(false);
  const [rsvpBusyIds, setRsvpBusyIds] = useState<Set<EntityId>>(() => new Set());
  const [communityBusyIds, setCommunityBusyIds] = useState<Set<EntityId>>(
    () => new Set(),
  );
  const [switchingDemo, setSwitchingDemo] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const isOwnProfile = Boolean(
    profile && currentUser && profile.id === currentUser.id,
  );

  const activeTab: ProfileTab = useMemo(() => {
    const raw = VALID_TABS.has(urlState.tab)
      ? (urlState.tab as ProfileTab)
      : "gallery";
    if (raw === "settings" && !isOwnProfile) {
      return "gallery";
    }
    return raw;
  }, [urlState.tab, isOwnProfile]);

  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    void (async () => {
      setLoadError(null);
      const userRes = await userService.getByUsername(username);
      if (cancelled) return;

      if (!userRes.success) {
        setLoadError(userRes.error.message);
        setLoading(false);
        return;
      }

      const loadedProfile = userRes.data;
      if (!loadedProfile) {
        setProfile(null);
        setLoading(false);
        return;
      }

      setProfile(loadedProfile);
      const viewerId = currentUser?.id ?? (supabaseMode ? "" : "u0");
      const viewingSelf = Boolean(currentUser && currentUser.id === loadedProfile.id);

      const [
        galleryRes,
        joinedEventsRes,
        hostedEventsRes,
        viewerGoingRes,
        listingsRes,
        viewerRequestsRes,
        joinedCommunitiesRes,
        viewerCommunitiesRes,
        allUsersRes,
        followCountsRes,
        isFollowingRes,
        viewerFollowingRes,
      ] = await Promise.all([
        userService.getGallery(loadedProfile.id, { pageSize: 60 }),
        eventService.listUserEvents(loadedProfile.id, "going"),
        eventService.listEvents({ hostId: loadedProfile.id, pageSize: 50 }),
        viewerId
          ? eventService.listUserEvents(viewerId, "going")
          : Promise.resolve(null),
        connectService.listListings({
          authorId: loadedProfile.id,
          pageSize: 50,
          sortBy: "newest",
        }),
        connectService.getMyRequests({ pageSize: 50 }),
        communityService.listCommunities({
          memberId: loadedProfile.id,
          pageSize: 50,
        }),
        viewerId
          ? communityService.listCommunities({
              memberId: viewerId,
              pageSize: 50,
            })
          : Promise.resolve(null),
        viewingSelf
          ? userService.searchUsers({ pageSize: 50, sortBy: "name_asc" })
          : Promise.resolve(null),
        userService.getFollowCounts(loadedProfile.id),
        viewingSelf || !viewerId
          ? Promise.resolve(null)
          : userService.isFollowing(loadedProfile.id),
        viewerId
          ? userService.getFollowingIds(viewerId)
          : Promise.resolve(null),
      ]);

      if (cancelled) return;

      const loadedGallery = galleryRes.success ? galleryRes.data.items : [];
      setGalleryItems(loadedGallery);
      setFollowersCount(
        followCountsRes.success ? followCountsRes.data.followersCount : 0,
      );
      setFollowingCount(
        followCountsRes.success ? followCountsRes.data.followingCount : 0,
      );
      setIsFollowingProfile(
        Boolean(isFollowingRes && isFollowingRes.success && isFollowingRes.data),
      );
      setViewerFollowingIds(
        new Set(
          viewerFollowingRes && viewerFollowingRes.success
            ? viewerFollowingRes.data
            : [],
        ),
      );

      // Merge joined + hosted events without duplicates
      const mergedEventsMap = new Map<EntityId, CampusEvent>();
      if (joinedEventsRes.success) {
        joinedEventsRes.data.forEach((ev) => mergedEventsMap.set(ev.id, ev));
      }
      if (hostedEventsRes.success) {
        hostedEventsRes.data.items.forEach((ev) =>
          mergedEventsMap.set(ev.id, ev),
        );
      }
      const mergedEvents = Array.from(mergedEventsMap.values()).sort((a, b) =>
        a.startAt.localeCompare(b.startAt),
      );
      setEvents(mergedEvents);

      setViewerGoingEventIds(
        new Set(
          viewerGoingRes && viewerGoingRes.success
            ? viewerGoingRes.data.map((ev) => ev.id)
            : [],
        ),
      );

      setListings(listingsRes.success ? listingsRes.data.items : []);

      const reqMap = new Map<EntityId, ConnectRequestStatus>();
      if (viewerRequestsRes.success) {
        for (const req of viewerRequestsRes.data.items) {
          if (req.status !== "withdrawn") {
            reqMap.set(req.listingId, req.status);
          }
        }
      }
      setViewerRequestStatusByListingId(reqMap);

      const loadedCommunities = joinedCommunitiesRes.success
        ? joinedCommunitiesRes.data.items
        : [];
      setCommunities(loadedCommunities);
      setViewerJoinedCommunityIds(
        new Set(
          viewerCommunitiesRes && viewerCommunitiesRes.success
            ? viewerCommunitiesRes.data.items.map((c) => c.id)
            : [],
        ),
      );

      if (allUsersRes && allUsersRes.success) {
        setAllDemoUsers(allUsersRes.data.items);
      }

      // Resolve event hosts, batched community members, and gallery like/comment counts in parallel (zero N+1)
      const [membersMapRes, galleryCountsRes] = await Promise.all([
        loadedCommunities.length > 0
          ? communityService.listMembersByCommunityIds(
              loadedCommunities.map((comm) => comm.id),
            )
          : Promise.resolve(null),
        loadedGallery.length > 0
          ? userService.getGalleryInteractionCounts(
              loadedGallery.map((item) => item.id),
            )
          : Promise.resolve(null),
      ]);
      if (cancelled) return;

      setGalleryInteractionCounts(
        galleryCountsRes && galleryCountsRes.success
          ? galleryCountsRes.data
          : {},
      );

      const membersByCommunityId =
        membersMapRes && membersMapRes.success ? membersMapRes.data : {};

      const userIdsToFetch = new Set<EntityId>();
      mergedEvents.forEach((ev) => userIdsToFetch.add(ev.hostId));
      for (const comm of loadedCommunities) {
        for (const m of membersByCommunityId[comm.id] ?? []) {
          userIdsToFetch.add(m.userId);
        }
      }

      const fetchedUsersRes =
        userIdsToFetch.size > 0
          ? await userService.getByIds(Array.from(userIdsToFetch))
          : null;
      if (cancelled) return;

      const usersById = new Map<EntityId, UserProfile>();
      usersById.set(loadedProfile.id, loadedProfile);
      if (fetchedUsersRes && fetchedUsersRes.success) {
        fetchedUsersRes.data.forEach((u) => usersById.set(u.id, u));
      }
      setEventHostsById(usersById);

      const socialMap = new Map<EntityId, CommunitySocialMeta>();
      for (const comm of loadedCommunities) {
        const memberUsers = (membersByCommunityId[comm.id] ?? [])
          .map((m) => usersById.get(m.userId))
          .filter((u): u is UserProfile => Boolean(u));
        const facultySet = new Set(memberUsers.map((u) => u.faculty));
        socialMap.set(comm.id, {
          sampleMembers: memberUsers.slice(0, 4),
          facultyCount: Math.max(1, facultySet.size),
        });
      }
      setCommunitySocialMeta(socialMap);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [username, authInitialized, currentUser, supabaseMode, dataRevision, retryCount]);

  const handleSelectTab = useCallback(
    (tab: ProfileTab) => {
      setUrlState({ tab });
    },
    [setUrlState],
  );

  const handleInteractionSummaryChange = useCallback(
    (photoId: EntityId, summary: GalleryInteractionSummary) => {
      setGalleryInteractionCounts((prev) => ({
        ...prev,
        [photoId]: summary,
      }));
    },
    [],
  );

  const handleOpenFollowList = useCallback((tab: FollowListTab) => {
    setFollowModalTab(tab);
    setFollowModalOpen(true);
  }, []);

  const handleToggleFollowUser = useCallback(
    async (targetUser: UserProfile) => {
      if (!profile) return;
      const viewerId = currentUser?.id ?? null;
      if (viewerId && targetUser.id === viewerId) return;
      if (followBusyIds.has(targetUser.id)) return;

      const isTargetCurrentProfile =
        targetUser.id === profile.id && !isOwnProfile;
      const currentlyFollowing = isTargetCurrentProfile
        ? isFollowingProfile
        : viewerFollowingIds.has(targetUser.id);
      const delta = currentlyFollowing ? -1 : 1;

      setFollowBusyIds((prev) => new Set(prev).add(targetUser.id));

      // Optimistic UI update (Zero Realtime overhead)
      setViewerFollowingIds((prev) => {
        const next = new Set(prev);
        if (currentlyFollowing) next.delete(targetUser.id);
        else next.add(targetUser.id);
        return next;
      });
      if (isTargetCurrentProfile) {
        setIsFollowingProfile(!currentlyFollowing);
        setFollowersCount((prev) => Math.max(0, prev + delta));
      } else if (isOwnProfile) {
        setFollowingCount((prev) => Math.max(0, prev + delta));
      }

      try {
        const res = currentlyFollowing
          ? await userService.unfollowUser(targetUser.id)
          : await userService.followUser(targetUser.id);

        if (!res.success) {
          // Roll back optimistic state on error
          setViewerFollowingIds((prev) => {
            const next = new Set(prev);
            if (currentlyFollowing) next.add(targetUser.id);
            else next.delete(targetUser.id);
            return next;
          });
          if (isTargetCurrentProfile) {
            setIsFollowingProfile(currentlyFollowing);
            setFollowersCount((prev) => Math.max(0, prev - delta));
          } else if (isOwnProfile) {
            setFollowingCount((prev) => Math.max(0, prev - delta));
          }
          toast.error(res.error.message || t.profile.followErrorToast);
          return;
        }

        toast.success(
          currentlyFollowing
            ? t.profile.unfollowSuccessToast
            : t.profile.followSuccessToast,
        );
      } finally {
        setFollowBusyIds((prev) => {
          const next = new Set(prev);
          next.delete(targetUser.id);
          return next;
        });
      }
    },
    [
      profile,
      currentUser?.id,
      followBusyIds,
      isOwnProfile,
      isFollowingProfile,
      viewerFollowingIds,
      t.profile,
    ],
  );

  const handleToggleShowFollowLists = useCallback(async () => {
    if (!profile || !isOwnProfile || privacyBusy) return;
    const prevValue = profile.showFollowLists ?? true;
    const nextValue = !prevValue;

    setPrivacyBusy(true);
    setProfile((prev) =>
      prev ? { ...prev, showFollowLists: nextValue } : prev,
    );

    try {
      const res = await userService.updateProfile({
        showFollowLists: nextValue,
      });
      if (!res.success) {
        setProfile((prev) =>
          prev ? { ...prev, showFollowLists: prevValue } : prev,
        );
        toast.error(
          res.error.message || t.profileSettings.privacyUpdateErrorToast,
        );
        return;
      }

      setProfile(res.data);
      await refreshCurrentUser();
      toast.success(
        nextValue
          ? t.profileSettings.privacyUpdatedPublicToast
          : t.profileSettings.privacyUpdatedPrivateToast,
      );
    } finally {
      setPrivacyBusy(false);
    }
  }, [profile, isOwnProfile, privacyBusy, refreshCurrentUser, t.profileSettings]);

  const handleMessagePeer = useCallback(async () => {
    if (!profile || messagingBusy) return;
    setMessagingBusy(true);
    try {
      const res = await chatService.getOrCreateDirectConversation(profile.id);
      if (!res.success) {
        toast.error(res.error.message || t.connect.chatErrorToast);
        return;
      }
      toast.success(t.connect.openingChatToast);
      router.push(`/messages?conversation=${encodeURIComponent(res.data.id)}`);
    } finally {
      setMessagingBusy(false);
    }
  }, [profile, messagingBusy, router, t.connect]);

  const handleShareProfile = useCallback(async () => {
    try {
      const url = window.location.href;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
      toast.success(t.profile.shareCopiedToast);
    } catch {
      toast.error(t.profile.shareErrorToast);
    }
  }, [t.profile]);

  const handleToggleEventRsvp = useCallback(
    async (event: CampusEvent, nextStatus: EventParticipationStatus) => {
      setRsvpBusyIds((prev) => new Set(prev).add(event.id));
      try {
        const res = await eventService.toggleRsvp(event.id, nextStatus);
        if (!res.success) {
          toast.error(res.error.message || t.events.rsvpErrorToast);
          return;
        }
        const nowGoing = nextStatus === "going";
        setViewerGoingEventIds((prev) => {
          const next = new Set(prev);
          if (nowGoing) next.add(event.id);
          else next.delete(event.id);
          return next;
        });
        setEvents((prev) =>
          prev.map((ev) =>
            ev.id === event.id
              ? {
                  ...ev,
                  currentParticipantsCount: Math.max(
                    0,
                    ev.currentParticipantsCount + (nowGoing ? 1 : -1),
                  ),
                }
              : ev,
          ),
        );
        toast.success(
          nowGoing ? t.events.rsvpJoinedToast : t.events.rsvpCancelledToast,
        );
        bumpDataRevision();
      } finally {
        setRsvpBusyIds((prev) => {
          const next = new Set(prev);
          next.delete(event.id);
          return next;
        });
      }
    },
    [bumpDataRevision, t.events],
  );

  const handleToggleCommunityJoin = useCallback(
    async (community: Community) => {
      setCommunityBusyIds((prev) => new Set(prev).add(community.id));
      try {
        const res = await communityService.toggleJoin(community.id);
        if (!res.success) {
          toast.error(res.error.message || t.communities.membershipErrorToast);
          return;
        }
        const { joined, memberCount } = res.data;
        setViewerJoinedCommunityIds((prev) => {
          const next = new Set(prev);
          if (joined) next.add(community.id);
          else next.delete(community.id);
          return next;
        });
        setCommunities((prev) =>
          prev.map((c) => (c.id === community.id ? { ...c, memberCount } : c)),
        );
        toast.success(
          joined ? t.communities.joinedToast : t.communities.leftToast,
        );
        bumpDataRevision();
      } finally {
        setCommunityBusyIds((prev) => {
          const next = new Set(prev);
          next.delete(community.id);
          return next;
        });
      }
    },
    [bumpDataRevision, t.communities],
  );

  const handleSwitchDemoStudent = useCallback(
    async (userId: EntityId) => {
      if (!userId || userId === currentUser?.id || switchingDemo) return;
      setSwitchingDemo(true);
      try {
        const switched = await switchDemoUser(userId);
        if (switched) {
          toast.success(t.profileSettings.switchedToast);
          router.push(`/profile/${encodeURIComponent(switched.username)}`);
        }
      } finally {
        setSwitchingDemo(false);
      }
    },
    [currentUser?.id, switchingDemo, switchDemoUser, router, t.profileSettings],
  );

  const handleResetDemo = useCallback(async () => {
    if (resettingDemo) return;
    setResettingDemo(true);
    try {
      const ok = await resetDemoData();
      if (ok && profile?.username !== "tester") {
        router.push("/profile/tester");
      }
    } finally {
      setResettingDemo(false);
    }
  }, [resettingDemo, resetDemoData, profile?.username, router]);

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      toast.success(t.profileSettings.signedOutToast);
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }, [signingOut, signOut, router, t.profileSettings.signedOutToast]);

  if (loading) {
    return <PageSkeleton />;
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <EmptyState
          icon={AlertCircle}
          title={t.connect.loadErrorTitle}
          description={loadError}
          action={
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setRetryCount((c) => c + 1);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              <RotateCcw
                className="size-4"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>{t.connect.retry}</span>
            </button>
          }
        />
      </div>
    );
  }

  if (!profile) {
    return (
      <div data-testid="profile-not-found" className="py-6">
        <EmptyState
          icon={UserX}
          title={t.profile.notFoundTitle}
          description={t.profile.notFoundDescription}
          action={
            <Link
              href="/connect?tab=people"
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              <Users className="size-4" strokeWidth={1.5} aria-hidden="true" />
              <span>{t.profile.backToPeople}</span>
            </Link>
          }
        />
      </div>
    );
  }

  const tabs: {
    id: ProfileTab;
    label: string;
    icon: typeof Camera;
    count?: number;
  }[] = [
    {
      id: "gallery",
      label: t.profile.tabGallery,
      icon: Camera,
      count: galleryItems.length,
    },
    {
      id: "events",
      label: t.profile.tabEvents,
      icon: CalendarDays,
      count: events.length,
    },
    {
      id: "listings",
      label: t.profile.tabListings,
      icon: Compass,
      count: listings.length,
    },
    {
      id: "communities",
      label: t.profile.tabCommunities,
      icon: Users,
      count: communities.length,
    },
    ...(isOwnProfile
      ? [
          {
            id: "settings" as const,
            label: t.profile.tabSettings,
            icon: Settings,
          },
        ]
      : []),
  ];

  return (
    <div data-testid="profile-view" className="space-y-6">
      <ProfileHeader
        profile={profile}
        viewer={currentUser}
        isOwnProfile={isOwnProfile}
        galleryItems={galleryItems}
        stats={{
          photos: galleryItems.length,
          events: events.length,
          followers: followersCount,
          following: followingCount,
        }}
        isFollowing={isFollowingProfile}
        isFollowBusy={followBusyIds.has(profile.id)}
        isMessaging={messagingBusy}
        onSelectTab={handleSelectTab}
        onOpenFollowList={handleOpenFollowList}
        onToggleFollow={() => {
          void handleToggleFollowUser(profile);
        }}
        onOpenPhoto={setLightboxIndex}
        onOpenEdit={() => setEditOpen(true)}
        onOpenAddPhoto={() => setAddPhotoOpen(true)}
        onMessage={() => {
          void handleMessagePeer();
        }}
        onShare={() => {
          void handleShareProfile();
        }}
      />

      {/* Editorial Hairline Tab Bar + Quiet Secondary Add Photo Control */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:border-b sm:border-slate-900/[0.08] dark:sm:border-white/[0.08]">
        <nav
          aria-label={t.nav.profile}
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto border-b border-slate-900/[0.08] pb-px [scrollbar-width:none] dark:border-white/[0.08] sm:border-b-0 [&::-webkit-scrollbar]:hidden"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`profile-tab-${tab.id}`}
                aria-current={active ? "page" : undefined}
                onClick={() => handleSelectTab(tab.id)}
                className={cn(
                  "relative inline-flex h-11 shrink-0 items-center gap-2 px-3 text-sm transition-colors duration-150 sm:px-4",
                  active
                    ? "font-medium text-slate-900 dark:text-[#FAFAFA]"
                    : "font-normal text-slate-500 hover:text-slate-900 dark:text-[#85858B] dark:hover:text-[#FAFAFA]",
                )}
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    active
                      ? "text-[#17468C] dark:text-[#FAFAFA]"
                      : "text-slate-400 dark:text-zinc-500",
                  )}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span
                    className={cn(
                      "text-xs font-normal tabular-nums",
                      active
                        ? "text-slate-600 dark:text-zinc-300"
                        : "text-slate-400 dark:text-zinc-500",
                    )}
                  >
                    {tab.count}
                  </span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0 h-[2px] bg-[#17468C] dark:bg-[#FAFAFA]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {isOwnProfile && (
          <div className="flex shrink-0 justify-end sm:pb-2">
            <button
              type="button"
              data-testid="profile-add-photo-btn"
              onClick={() => setAddPhotoOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-white px-3 text-xs font-medium text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-[background-color,border-color,transform] duration-150 hover:border-slate-900/20 hover:bg-[#F4F6F9] active:scale-[0.98] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:shadow-none dark:hover:border-white/20 dark:hover:bg-[#222226] sm:px-4 sm:text-sm"
            >
              <Plus
                className="size-4 shrink-0 text-[#17468C] dark:text-[#FAFAFA]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>{t.profile.addPhoto}</span>
            </button>
          </div>
        )}
      </div>

      {/* Active Tab Panel */}
      {activeTab === "gallery" && (
        <section
          data-testid="profile-panel-gallery"
          className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8"
        >
          {/* Left Main Column (Desktop 8 cols): Editorial Gallery Grid */}
          <div className="min-w-0 lg:col-span-8">
            <ProfileGallery
              items={galleryItems}
              interactionCounts={galleryInteractionCounts}
              isOwnProfile={isOwnProfile}
              onOpenPhoto={setLightboxIndex}
              onOpenAddPhoto={() => setAddPhotoOpen(true)}
            />
          </div>

          {/* Right Rail (Desktop 4 cols Sticky) / Horizontal Snap Carousel Above Gallery on Mobile */}
          <div className="order-first min-w-0 lg:sticky lg:top-20 lg:order-last lg:col-span-4">
            <ActiveOnCampusRail
              variant="sidebar"
              events={events}
              listings={listings}
              maxItems={4}
              onSelectTab={handleSelectTab}
            />
          </div>
        </section>
      )}

      {activeTab === "events" && (
        <section data-testid="profile-panel-events" className="space-y-3">
          {events.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title={t.profile.emptyEventsTitle}
              description={t.profile.emptyEventsDescription}
              action={
                <Link
                  href="/home"
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  <span>{t.profile.exploreCalendar}</span>
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {events.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  host={eventHostsById.get(event.hostId)}
                  isGoing={viewerGoingEventIds.has(event.id)}
                  isBusy={rsvpBusyIds.has(event.id)}
                  onOpenDetail={(eventId) =>
                    router.push(`/home?event=${encodeURIComponent(eventId)}`)
                  }
                  onToggleRsvp={(ev, status) => {
                    void handleToggleEventRsvp(ev, status);
                  }}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "listings" && (
        <section data-testid="profile-panel-listings">
          {listings.length === 0 ? (
            <EmptyState
              icon={Compass}
              title={t.profile.emptyListingsTitle}
              description={t.profile.emptyListingsDescription}
              action={
                <Link
                  href="/connect"
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  <span>{t.profile.exploreConnect}</span>
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {listings.map((listing) => (
                <ConnectListingCard
                  key={listing.id}
                  listing={listing}
                  author={profile}
                  isOwnListing={Boolean(
                    currentUser && listing.authorId === currentUser.id,
                  )}
                  myRequestStatus={
                    viewerRequestStatusByListingId.get(listing.id) ?? null
                  }
                  onOpenDetail={(listingId) =>
                    router.push(
                      `/connect?listing=${encodeURIComponent(listingId)}`,
                    )
                  }
                />
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "communities" && (
        <section data-testid="profile-panel-communities">
          {communities.length === 0 ? (
            <EmptyState
              icon={Users}
              title={t.profile.emptyCommunitiesTitle}
              description={t.profile.emptyCommunitiesDescription}
              action={
                <Link
                  href="/communities"
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  <span>{t.profile.exploreCommunities}</span>
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {communities.map((comm) => {
                const meta = communitySocialMeta.get(comm.id);
                return (
                  <CommunityCard
                    key={comm.id}
                    community={comm}
                    sampleMembers={meta?.sampleMembers ?? []}
                    facultyCount={meta?.facultyCount ?? 1}
                    isJoined={viewerJoinedCommunityIds.has(comm.id)}
                    isBusy={communityBusyIds.has(comm.id)}
                    onToggleJoin={(c) => {
                      void handleToggleCommunityJoin(c);
                    }}
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === "settings" && isOwnProfile && (
        <section
          data-testid="profile-settings-panel"
          className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start"
        >
          {/* Appearance & Language Card */}
          <div className="space-y-6 rounded-[16px] border border-slate-900/[0.08] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none sm:p-6">
            {/* Appearance / Theme Mode */}
            <div
              data-testid="settings-appearance-section"
              className="space-y-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Palette
                    className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <h2 className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
                    {t.theme.appearanceTitle}
                  </h2>
                </div>
                <p className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
                  {t.theme.appearanceDescription}
                </p>
              </div>

              <ThemeToggle
                variant="segmented"
                data-testid="settings-theme-segmented"
              />
            </div>

            {/* Language */}
            <div className="space-y-4 border-t border-slate-900/[0.08] pt-6 dark:border-white/[0.08]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Globe
                    className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <h2 className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
                    {t.profileSettings.languageCardTitle}
                  </h2>
                </div>
                <p className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
                  {t.profileSettings.languageCardDescription}
                </p>
              </div>

              <div className="inline-flex rounded-[12px] border border-slate-900/[0.08] bg-[#F4F6F9] p-1 dark:border-white/[0.08] dark:bg-[#18181B]">
                <button
                  type="button"
                  data-testid="settings-locale-th"
                  aria-pressed={locale === "th"}
                  onClick={() => setLocale("th")}
                  className={cn(
                    "h-10 rounded-[8px] px-4 text-sm font-medium transition-colors duration-150",
                    locale === "th"
                      ? "bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:shadow-none"
                      : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-[#FAFAFA]",
                  )}
                >
                  ไทย (TH)
                </button>
                <button
                  type="button"
                  data-testid="settings-locale-en"
                  aria-pressed={locale === "en"}
                  onClick={() => setLocale("en")}
                  className={cn(
                    "h-10 rounded-[8px] px-4 text-sm font-medium transition-colors duration-150",
                    locale === "en"
                      ? "bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:shadow-none"
                      : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-[#FAFAFA]",
                  )}
                >
                  English (EN)
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {/* Privacy Settings Card */}
            <div
              data-testid="profile-privacy-card"
              className="space-y-4 rounded-[16px] border border-slate-900/[0.08] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none sm:p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Lock
                      className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <h2 className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
                      {t.profileSettings.privacyCardTitle}
                    </h2>
                  </div>
                  <p className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
                    {t.profileSettings.privacyCardDescription}
                  </p>
                </div>
                <span
                  data-testid="settings-follow-privacy-badge"
                  className="inline-flex shrink-0 items-center gap-2 pt-0.5 text-xs font-normal text-slate-600 dark:text-zinc-300"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      (profile.showFollowLists ?? true)
                        ? "bg-[#17468C] dark:bg-[#FAFAFA]"
                        : "bg-amber-600 dark:bg-zinc-500",
                    )}
                  />
                  <span>
                    {(profile.showFollowLists ?? true)
                      ? t.profileSettings.privacyVisibleBadge
                      : t.profileSettings.privacyPrivateBadge}
                  </span>
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9]/60 px-4 py-3 dark:border-white/[0.08] dark:bg-[#18181B]">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                    {t.profileSettings.showFollowListsLabel}
                  </p>
                  <p className="text-xs leading-relaxed font-normal text-slate-500 dark:text-[#85858B]">
                    {t.profileSettings.showFollowListsDescription}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={profile.showFollowLists ?? true}
                  aria-label={t.profileSettings.showFollowListsLabel}
                  data-testid="settings-show-follow-lists-toggle"
                  disabled={privacyBusy}
                  onClick={() => {
                    void handleToggleShowFollowLists();
                  }}
                  className="inline-flex h-11 shrink-0 items-center justify-center rounded-full px-1 disabled:opacity-60"
                >
                  <span
                    className={cn(
                      "relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-150",
                      (profile.showFollowLists ?? true)
                        ? "bg-[#17468C] dark:bg-[#FAFAFA]"
                        : "bg-slate-300 dark:bg-zinc-700",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-block size-4 rounded-full bg-white transition-transform duration-150 dark:bg-[#09090B]",
                        (profile.showFollowLists ?? true)
                          ? "translate-x-6"
                          : "translate-x-1 dark:bg-zinc-300",
                      )}
                    />
                  </span>
                </button>
              </div>
            </div>

            {supabaseMode ? (
              /* Authenticated Account & Session Card (Supabase Mode) */
              <div
                data-testid="settings-account-session-card"
                className="flex flex-col justify-between space-y-5 rounded-[16px] border border-slate-900/[0.08] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none sm:p-6"
              >
                <div className="space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <ShieldCheck
                        className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <h2 className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
                        {t.profileSettings.accountSessionTitle}
                      </h2>
                    </div>
                    <p className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
                      {t.profileSettings.accountSessionDescription}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9]/60 px-4 py-3 dark:border-white/[0.08] dark:bg-[#18181B]">
                    <div className="flex min-w-0 items-center gap-3">
                      <Mail
                        className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                          {t.profileSettings.signedInEmailLabel}
                        </p>
                        <p
                          data-testid="settings-account-email"
                          className="truncate text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
                        >
                          {profile.email}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-2 text-xs font-normal text-slate-600 dark:text-zinc-300">
                      <span
                        className="size-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                        aria-hidden="true"
                      />
                      {t.profileSettings.activeSessionBadge}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08] sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                      {t.profileSettings.signOutLabel}
                    </p>
                    <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                      {t.profileSettings.signOutDescription}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-sign-out-btn"
                    disabled={signingOut}
                    onClick={() => {
                      void handleSignOut();
                    }}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[10px] border border-rose-600/25 bg-rose-50/60 px-4 text-sm font-medium text-rose-700 transition-colors duration-150 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/15"
                  >
                    {signingOut ? (
                      <LoaderCircle
                        className="size-4 animate-spin"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    ) : (
                      <LogOut
                        className="size-4"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {signingOut
                        ? t.profileSettings.signingOutCta
                        : t.profileSettings.signOutCta}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              /* Local Demo Controls Card */
              <div className="space-y-4 rounded-[16px] border border-slate-900/[0.08] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none sm:p-6">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <UserCheck
                      className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <h2 className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
                      {t.profileSettings.demoCardTitle}
                    </h2>
                  </div>
                  <p className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
                    {t.profileSettings.demoCardDescription}
                  </p>
                </div>

                {/* Switch Demo Student */}
                <div className="space-y-2">
                  <label
                    htmlFor="settings-switch-user-select"
                    className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
                  >
                    {t.profileSettings.switchStudentLabel}
                  </label>
                  <select
                    id="settings-switch-user-select"
                    data-testid="settings-switch-user-select"
                    disabled={switchingDemo || allDemoUsers.length === 0}
                    value={currentUser?.id ?? profile.id}
                    onChange={(e) => {
                      void handleSwitchDemoStudent(e.target.value);
                    }}
                    className="h-11 w-full rounded-[8px] border border-slate-900/[0.12] bg-[#F4F6F9]/60 px-3 text-sm text-slate-900 transition-colors duration-150 focus:border-[#17468C] focus:bg-white focus:outline-none disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:focus:border-white/35"
                  >
                    {allDemoUsers.length === 0 ? (
                      <option value={profile.id}>
                        {profile.displayName} (@{profile.username})
                      </option>
                    ) : (
                      allDemoUsers.map((student) => (
                        <option key={student.id} value={student.id}>
                          {student.displayName} (@{student.username}) —{" "}
                          {student.faculty}
                        </option>
                      ))
                    )}
                  </select>
                  <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                    {t.profileSettings.switchStudentHint}
                  </p>
                </div>

                {/* Reset Demo Data */}
                <div className="flex flex-col gap-3 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08] sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                      {t.profileSettings.resetCardLabel}
                    </p>
                    <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                      {t.profileSettings.resetCardDescription}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-reset-demo-btn"
                    disabled={resettingDemo}
                    onClick={() => {
                      void handleResetDemo();
                    }}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[10px] border border-rose-600/25 bg-rose-50/60 px-4 text-sm font-medium text-rose-700 transition-colors duration-150 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/15"
                  >
                    {resettingDemo ? (
                      <LoaderCircle
                        className="size-4 animate-spin"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    ) : (
                      <RotateCcw
                        className="size-4"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {resettingDemo
                        ? t.actions.resettingDemoData
                        : t.actions.resetDemoData}
                    </span>
                  </button>
                </div>

                <p className="rounded-[8px] bg-[#F4F6F9] px-3 py-2 text-xs leading-relaxed font-normal text-slate-500 dark:bg-[#18181B] dark:text-[#85858B]">
                  {t.common.independentDemoNotice}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Followers / Following Modal */}
      <FollowListModal
        open={followModalOpen}
        activeTab={followModalTab}
        profile={profile}
        viewerId={currentUser?.id ?? null}
        isOwnProfile={isOwnProfile}
        followersCount={followersCount}
        followingCount={followingCount}
        viewerFollowingIds={viewerFollowingIds}
        busyUserIds={followBusyIds}
        onTabChange={setFollowModalTab}
        onOpenChange={setFollowModalOpen}
        onToggleFollowUser={(targetUser) => {
          void handleToggleFollowUser(targetUser);
        }}
      />

      {/* Split-Screen Editorial Lightbox (Shared by Showcase Slideshow & Gallery Grid) */}
      <GalleryLightbox
        items={galleryItems}
        activeIndex={lightboxIndex}
        author={profile}
        viewerId={currentUser?.id ?? (supabaseMode ? null : "u0")}
        isOwnProfile={isOwnProfile}
        events={events}
        listings={listings}
        interactionCounts={galleryInteractionCounts}
        onInteractionSummaryChange={handleInteractionSummaryChange}
        onIndexChange={setLightboxIndex}
        onEdit={
          isOwnProfile
            ? (item) => {
                setEditingGalleryItem(item);
                setAddPhotoOpen(true);
              }
            : undefined
        }
        onDeleted={(deletedId) => {
          setGalleryItems((prev) =>
            prev.filter((item) => item.id !== deletedId),
          );
          setGalleryInteractionCounts((prev) => {
            const next = { ...prev };
            delete next[deletedId];
            return next;
          });
        }}
      />

      {/* Own-Profile Dialogs */}
      {isOwnProfile && (
        <>
          <EditProfileDialog
            open={editOpen}
            profile={profile}
            onOpenChange={setEditOpen}
            onSaved={(updated) => setProfile(updated)}
          />
          <AddGalleryPhotoModal
            open={addPhotoOpen}
            editingItem={editingGalleryItem}
            onOpenChange={(open) => {
              setAddPhotoOpen(open);
              if (!open) setEditingGalleryItem(null);
            }}
            onAdded={(newItem) => {
              setGalleryItems((prev) => [newItem, ...prev]);
              setGalleryInteractionCounts((prev) => ({
                ...prev,
                [newItem.id]: {
                  photoId: newItem.id,
                  likeCount: 0,
                  commentCount: 0,
                  isLikedByMe: false,
                },
              }));
            }}
            onUpdated={(updatedItem) =>
              setGalleryItems((prev) =>
                prev.map((item) =>
                  item.id === updatedItem.id ? updatedItem : item,
                ),
              )
            }
          />
        </>
      )}
    </div>
  );
}

export function ProfileViewSkeleton() {
  return (
    <div className="space-y-4">
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}
