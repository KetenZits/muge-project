"use client";

import { useState, useSyncExternalStore } from "react";
import {
  AtSign,
  Briefcase,
  Code2,
  ExternalLink,
  Flag,
  Globe,
  GraduationCap,
  LoaderCircle,
  MessageCircle,
  MessageSquare,
  Pencil,
  Settings,
  Share2,
  UserCheck,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import {
  buildSafeSocialHref,
  type SocialPlatform,
} from "@/lib/security/url-sanitizer";
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import type { GalleryItem, OpenToOption, UserProfile } from "@/types";
import type { FollowListTab } from "./follow-list-modal";
import { ProfileShowcaseSlideshow } from "./profile-showcase-slideshow";

export type ProfileTab =
  | "gallery"
  | "events"
  | "listings"
  | "communities"
  | "settings";

export interface ProfileHeaderProps {
  profile: UserProfile;
  viewer?: UserProfile | null;
  isOwnProfile: boolean;
  galleryItems: readonly GalleryItem[];
  stats: {
    photos: number;
    events: number;
    followers: number;
    following: number;
  };
  isFollowing: boolean;
  isFollowBusy: boolean;
  isMessaging: boolean;
  onSelectTab: (tab: ProfileTab) => void;
  onOpenFollowList: (tab: FollowListTab) => void;
  onToggleFollow: () => void;
  onOpenPhoto: (index: number) => void;
  onOpenEdit: () => void;
  onOpenAddPhoto: () => void;
  onMessage: () => void;
  onShare: () => void;
}

const SOCIAL_PLATFORM_ICONS: Record<SocialPlatform, LucideIcon> = {
  instagram: AtSign,
  line: MessageSquare,
  github: Code2,
  linkedin: Briefcase,
  portfolio: Globe,
};

const CASUAL_OPEN_TO: ReadonlySet<OpenToOption> = new Set([
  "hangouts",
  "sports",
  "hobbies",
  "study_groups",
]);

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function subscribeDesktopLg(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getIsDesktopLgSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(min-width: 1024px)").matches;
}

function getIsDesktopLgServerSnapshot(): null {
  return null;
}

export function ProfileHeader({
  profile,
  viewer,
  isOwnProfile,
  galleryItems,
  stats,
  isFollowing,
  isFollowBusy,
  isMessaging,
  onSelectTab,
  onOpenFollowList,
  onToggleFollow,
  onOpenPhoto,
  onOpenEdit,
  onOpenAddPhoto,
  onMessage,
  onShare,
}: ProfileHeaderProps) {
  const { t } = useTranslation();
  const openReportModal = useUiStore((s) => s.openReportModal);
  const avatarSrc = useMediaUrl(profile.avatarUrl);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [followHovered, setFollowHovered] = useState(false);

  const viewerInterests = new Set(
    (viewer?.interests ?? []).map((i) => i.toLocaleLowerCase()),
  );
  const viewerSkills = new Set(
    (viewer?.skills ?? []).map((s) => s.toLocaleLowerCase()),
  );

  const sharedInterests = !isOwnProfile
    ? profile.interests.filter((i) => viewerInterests.has(i.toLocaleLowerCase()))
    : [];
  const sharedSkills = !isOwnProfile
    ? profile.skills.filter((s) => viewerSkills.has(s.toLocaleLowerCase()))
    : [];

  const rawSocialEntries: {
    key: SocialPlatform;
    label: string;
    value: string | undefined;
  }[] = [
    { key: "instagram", label: "Instagram", value: profile.socialLinks.instagram },
    { key: "line", label: "LINE", value: profile.socialLinks.line },
    { key: "github", label: "GitHub", value: profile.socialLinks.github },
    { key: "linkedin", label: "LinkedIn", value: profile.socialLinks.linkedin },
    { key: "portfolio", label: "Portfolio", value: profile.socialLinks.portfolio },
  ];

  const socialEntries = rawSocialEntries.filter(
    (
      entry,
    ): entry is {
      key: SocialPlatform;
      label: string;
      value: string;
    } => Boolean(entry.value && entry.value.trim()),
  );

  const statItems: readonly {
    key: "gallery" | "events" | "followers" | "following";
    label: string;
    value: number;
    onClick: () => void;
  }[] = [
    {
      key: "gallery",
      label: t.profile.statPhotos,
      value: stats.photos,
      onClick: () => onSelectTab("gallery"),
    },
    {
      key: "events",
      label: t.profile.statEvents,
      value: stats.events,
      onClick: () => onSelectTab("events"),
    },
    {
      key: "followers",
      label: t.profile.statFollowers,
      value: stats.followers,
      onClick: () => onOpenFollowList("followers"),
    },
    {
      key: "following",
      label: t.profile.statFollowing,
      value: stats.following,
      onClick: () => onOpenFollowList("following"),
    },
  ];

  const isDesktopLg = useSyncExternalStore(
    subscribeDesktopLg,
    getIsDesktopLgSnapshot,
    getIsDesktopLgServerSnapshot,
  );
  const hasBio = Boolean(profile.bio && profile.bio.trim());
  const isLongBio = (profile.bio?.trim().length ?? 0) > 135;

  return (
    <section
      data-testid="profile-header"
      className="overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none"
    >
      {/* Mobile Editorial Cover Banner Slideshow (< lg) — mounted strictly on mobile viewports */}
      <div className="lg:hidden">
        {isDesktopLg === false ? (
          <ProfileShowcaseSlideshow
            variant="banner"
            items={galleryItems}
            profile={profile}
            isOwnProfile={isOwnProfile}
            onSelectPhoto={onOpenPhoto}
            onOpenAddPhoto={onOpenAddPhoto}
          />
        ) : (
          <div
            aria-hidden="true"
            className="h-44 w-full rounded-t-[16px] bg-[#F4F6F9] dark:bg-[#18181B] sm:h-48"
          />
        )}
      </div>

      {/* Main Content Container: Concentric Sheet on Mobile, 2-Column Editorial Split on Desktop */}
      <div className="relative z-10 -mt-4 rounded-t-[16px] bg-white px-4 pt-0 pb-5 dark:bg-[#111114] sm:px-6 lg:mt-0 lg:rounded-none lg:p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          {/* LEFT COLUMN (Desktop 5 cols): Editorial Student Dossier */}
          <div className="min-w-0 lg:col-span-5">
            {/* Row 1: Avatar + Display Name & Handle */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-4">
              <div className="relative w-fit shrink-0">
                <Avatar className="-mt-10 size-20 ring-4 ring-white dark:ring-[#111114] lg:mt-0 lg:size-16 lg:ring-1 lg:ring-slate-900/[0.08] dark:lg:ring-white/[0.12]">
                  {avatarSrc && (
                    <AvatarImage
                      src={avatarSrc}
                      alt={profile.displayName}
                      loading="eager"
                    />
                  )}
                  <AvatarFallback className="bg-[#EEF3FA] text-lg font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
                    {getInitials(profile.displayName)}
                  </AvatarFallback>
                </Avatar>

                {isOwnProfile && (
                  <button
                    type="button"
                    onClick={onOpenEdit}
                    aria-label={t.profile.editProfile}
                    className="absolute -right-1 -bottom-1 inline-flex size-8 items-center justify-center rounded-full border border-slate-900/[0.10] bg-white text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition-colors duration-150 hover:text-[#17468C] dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-300 dark:shadow-none dark:hover:text-[#FAFAFA] lg:hidden"
                  >
                    <Pencil
                      className="size-3.5"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h1
                  data-testid="profile-display-name"
                  className="truncate text-[26px] leading-[1.15] font-medium tracking-[-0.015em] text-slate-900 dark:text-[#FAFAFA] sm:text-[28px]"
                >
                  {profile.displayName}
                </h1>
                <p className="mt-1 truncate text-sm font-normal text-slate-500 dark:text-[#85858B]">
                  @{profile.username}
                </p>
              </div>
            </div>

            {/* Row 2: Bio */}
            {hasBio && (
              <div className="mt-3 min-w-0">
                <p
                  data-testid="profile-bio"
                  lang={getTextLang(profile.bio)}
                  className={cn(
                    THAI_SAFE_WRAP,
                    "whitespace-pre-line text-sm leading-[1.6] text-slate-600 dark:text-zinc-300",
                    !bioExpanded &&
                      isLongBio &&
                      "line-clamp-3 lg:line-clamp-none",
                  )}
                >
                  {profile.bio}
                </p>
                {isLongBio && (
                  <button
                    type="button"
                    onClick={() => setBioExpanded((prev) => !prev)}
                    className="mt-1 inline-flex items-center text-xs font-medium text-[#17468C] hover:underline dark:text-zinc-200 lg:hidden"
                  >
                    {bioExpanded ? t.profile.collapseBio : t.profile.expandBio}
                  </button>
                )}
              </div>
            )}

            {/* Row 3: Academic Index + Dual-Mode Open-To + Peer Shared Cue */}
            <div className="mt-4 space-y-3 border-t border-slate-900/[0.08] pt-3 dark:border-white/[0.08]">
              <p
                data-testid="profile-academic-badge"
                className="flex items-start gap-2 text-[13px] leading-5 text-slate-600 dark:text-zinc-300"
              >
                <GraduationCap
                  className="mt-0.5 size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span className="min-w-0 font-normal">
                  {profile.faculty} · {profile.major} ·{" "}
                  <span className="font-medium tabular-nums text-slate-900 dark:text-[#FAFAFA]">
                    {t.common.yearPrefix} {profile.year}
                  </span>
                </span>
              </p>

              {profile.openTo.length > 0 && (
                <div
                  data-testid="profile-open-to"
                  className="flex flex-wrap items-center gap-2"
                >
                  {profile.openTo.map((opt) => {
                    const isCasual = CASUAL_OPEN_TO.has(opt);
                    return (
                      <span
                        key={opt}
                        className="inline-flex items-center gap-2 rounded-[6px] border border-slate-900/[0.08] bg-[#F4F6F9] px-2 py-1 text-xs font-normal text-slate-700 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300"
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            isCasual
                              ? "bg-[#0D9488] dark:bg-emerald-400"
                              : "bg-[#17468C] dark:bg-zinc-400",
                          )}
                        />
                        <span>{t.connect.openToOptions[opt]}</span>
                      </span>
                    );
                  })}
                </div>
              )}

              {!isOwnProfile &&
                (sharedInterests.length > 0 || sharedSkills.length > 0) && (
                  <p
                    data-testid="profile-shared-cue"
                    className="inline-flex max-w-full items-center gap-2 rounded-[6px] border border-[#A5812D]/25 bg-[#FBF6E8] px-2.5 py-1 text-xs font-medium text-[#735714] dark:border-white/[0.14] dark:bg-white/[0.06] dark:text-zinc-200"
                  >
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full bg-[#A5812D] dark:bg-[#FAFAFA]"
                    />
                    <span className="truncate">
                      {t.profile.sharedWithYou}:{" "}
                      {[...sharedInterests, ...sharedSkills]
                        .slice(0, 3)
                        .join(", ")}
                    </span>
                  </p>
                )}
            </div>

            {/* Row 4: Compact Inline Social Links */}
            {socialEntries.length > 0 && (
              <div
                data-testid="profile-social-links"
                aria-label={t.profile.socialLinksHeading}
                className="mt-3 flex flex-wrap items-center gap-2"
              >
                {socialEntries.map((entry) => {
                  const href = buildSafeSocialHref(entry.key, entry.value);
                  const PlatformIcon = SOCIAL_PLATFORM_ICONS[entry.key];
                  const baseClasses =
                    "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-[6px] border border-slate-900/[0.08] bg-transparent px-2.5 py-1 text-xs font-normal text-slate-600 transition-colors duration-150 dark:border-white/[0.08] dark:text-zinc-300";

                  if (href) {
                    return (
                      <a
                        key={entry.key}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`${entry.label}: ${entry.value}`}
                        className={cn(
                          baseClasses,
                          "hover:border-slate-900/20 hover:bg-[#F4F6F9] hover:text-slate-900 dark:hover:border-white/20 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]",
                        )}
                      >
                        <PlatformIcon
                          className="size-3.5 shrink-0 text-slate-500 dark:text-[#85858B]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span className="truncate">{entry.value}</span>
                        <ExternalLink
                          className="size-3 shrink-0 text-slate-400 dark:text-zinc-500"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      </a>
                    );
                  }

                  return (
                    <span
                      key={entry.key}
                      title={`${entry.label}: ${entry.value}`}
                      className={baseClasses}
                    >
                      <PlatformIcon
                        className="size-3.5 shrink-0 text-slate-500 dark:text-[#85858B]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {entry.label}: {entry.value}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Row 5: Open Hairline-Ruled 4-Stat Ledger */}
            <div
              data-testid="profile-stats-cluster"
              className="mt-4 grid grid-cols-2 gap-px border-y border-slate-900/[0.08] bg-slate-900/[0.08] dark:border-white/[0.08] dark:bg-white/[0.08] min-[360px]:grid-cols-4"
            >
              {statItems.map((stat) => (
                <button
                  key={stat.key}
                  type="button"
                  data-testid={`profile-stat-${stat.key}`}
                  onClick={stat.onClick}
                  className="flex min-h-12 min-w-0 flex-col items-center justify-center bg-white px-1.5 py-3 text-center transition-colors duration-150 hover:bg-[#F4F6F9] dark:bg-[#111114] dark:hover:bg-[#18181B]"
                >
                  <span
                    data-testid={`profile-stat-${stat.key}-value`}
                    className="text-xl leading-none font-medium tabular-nums text-slate-900 dark:text-[#FAFAFA]"
                  >
                    {stat.value}
                  </span>
                  <span className="mt-1 max-w-full truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                    {stat.label}
                  </span>
                </button>
              ))}
            </div>

            {/* Row 6: Unified Control Actions */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {isOwnProfile ? (
                <>
                  <button
                    type="button"
                    data-testid="profile-edit-btn"
                    onClick={onOpenEdit}
                    className="inline-flex h-11 min-w-[100px] flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#17468C] px-3 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200 sm:px-4"
                  >
                    <Pencil
                      className="size-4 shrink-0"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span className="truncate">{t.profile.editProfile}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="profile-share-btn"
                    onClick={onShare}
                    className="inline-flex h-11 min-w-[100px] flex-1 items-center justify-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-sm font-medium text-slate-800 transition-[background-color,border-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#E9EEF5] active:scale-[0.98] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] sm:px-4"
                  >
                    <Share2
                      className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span className="truncate">{t.profile.shareProfile}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="profile-settings-shortcut"
                    onClick={() => onSelectTab("settings")}
                    aria-label={t.profile.settingsBtn}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-transparent text-slate-600 transition-[background-color,color,transform] duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 active:scale-[0.98] dark:border-white/[0.10] dark:text-zinc-400 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
                  >
                    <Settings
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="profile-follow-btn"
                    data-following={isFollowing ? "true" : "false"}
                    aria-pressed={isFollowing}
                    disabled={isFollowBusy}
                    onMouseEnter={() => setFollowHovered(true)}
                    onMouseLeave={() => setFollowHovered(false)}
                    onClick={onToggleFollow}
                    className={cn(
                      "inline-flex h-11 min-w-[96px] flex-1 items-center justify-center gap-2 rounded-[10px] px-3 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] disabled:opacity-60 sm:px-4",
                      isFollowing
                        ? followHovered
                          ? "border border-rose-600/25 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300"
                          : "border border-slate-900/[0.12] bg-[#F4F6F9] text-slate-900 dark:border-white/[0.14] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                        : "bg-[#17468C] text-white hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200",
                    )}
                  >
                    {isFollowBusy ? (
                      <LoaderCircle
                        className="size-4 animate-spin"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    ) : isFollowing ? (
                      <UserCheck
                        className="size-4 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    ) : (
                      <UserPlus
                        className="size-4 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">
                      {isFollowing
                        ? followHovered
                          ? t.profile.unfollow
                          : t.profile.following
                        : t.profile.follow}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="profile-message-btn"
                    disabled={isMessaging}
                    onClick={onMessage}
                    className="inline-flex h-11 min-w-[96px] flex-1 items-center justify-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-sm font-medium text-slate-800 transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#E9EEF5] active:scale-[0.98] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] sm:px-4"
                  >
                    {isMessaging ? (
                      <LoaderCircle
                        className="size-4 animate-spin"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    ) : (
                      <MessageCircle
                        className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">{t.profile.messageUser}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="profile-share-btn"
                    onClick={onShare}
                    aria-label={t.profile.shareProfile}
                    title={t.profile.shareProfile}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-transparent text-slate-600 transition-[background-color,color,transform] duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 active:scale-[0.98] dark:border-white/[0.10] dark:text-zinc-400 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
                  >
                    <Share2
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    data-testid="profile-report-btn"
                    onClick={() =>
                      openReportModal({
                        targetType: "user",
                        targetId: profile.id,
                        targetLabel: `${profile.displayName} (@${profile.username})`,
                        targetOwnerId: profile.id,
                      })
                    }
                    aria-label={t.reports.reportProfile}
                    title={t.reports.reportProfile}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-transparent text-slate-500 transition-[background-color,border-color,color,transform] duration-150 hover:border-rose-600/25 hover:bg-rose-50 hover:text-rose-600 active:scale-[0.98] dark:border-white/[0.10] dark:text-[#85858B] dark:hover:border-rose-500/35 dark:hover:bg-rose-500/12 dark:hover:text-rose-300"
                  >
                    <Flag
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN (Desktop 7 cols): Showcase Frame + Unboxed Hairline Interests & Skills */}
          <div className="min-w-0 lg:col-span-7">
            {/* Desktop Posted-Photos Showcase Slideshow (>= lg) — mounted strictly on desktop viewports */}
            <div className="hidden lg:block">
              {isDesktopLg === true ? (
                <ProfileShowcaseSlideshow
                  variant="card"
                  items={galleryItems}
                  profile={profile}
                  isOwnProfile={isOwnProfile}
                  onSelectPhoto={onOpenPhoto}
                  onOpenAddPhoto={onOpenAddPhoto}
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="aspect-[16/9] w-full rounded-[12px] border border-slate-900/[0.08] bg-[#F4F6F9] dark:border-white/[0.08] dark:bg-[#18181B]"
                />
              )}
            </div>

            {/* Unboxed Hairline-Separated Interests & Skills Dossier Rows */}
            <div
              data-testid="profile-interests-skills-grid"
              className="divide-y divide-slate-900/[0.08] border-t border-slate-900/[0.08] dark:divide-white/[0.08] dark:border-white/[0.08] lg:mt-4"
            >
              {/* Interests Row */}
              <div data-testid="profile-interests-card" className="py-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <h2 className="text-xs font-medium text-slate-500 dark:text-[#85858B]">
                      {t.profile.interestsHeading}
                    </h2>
                    <span className="text-xs font-normal tabular-nums text-slate-400 dark:text-zinc-500">
                      {profile.interests.length}
                    </span>
                  </div>

                  {isOwnProfile && (
                    <button
                      type="button"
                      onClick={onOpenEdit}
                      aria-label={t.profile.editInterestsLabel}
                      className="-my-1 inline-flex size-7 items-center justify-center rounded-[6px] text-slate-500 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
                    >
                      <Pencil
                        className="size-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>

                {profile.interests.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#85858B]">
                    {t.profile.emptyInterests}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {profile.interests.map((interest) => {
                      const isShared =
                        !isOwnProfile &&
                        viewerInterests.has(interest.toLocaleLowerCase());
                      return (
                        <span
                          key={interest}
                          data-shared={isShared ? "true" : "false"}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-xs",
                            isShared
                              ? "border-[#A5812D]/35 bg-[#FBF6E8] font-medium text-[#735714] dark:border-white/25 dark:bg-white/[0.10] dark:text-[#FAFAFA]"
                              : "border-slate-900/[0.08] bg-[#F4F6F9] font-normal text-slate-700 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200",
                          )}
                        >
                          <span>{interest}</span>
                          {isShared && (
                            <span className="text-xs font-normal text-[#A5812D] dark:text-zinc-400">
                              · {t.profile.sharedBadge}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Skills Row */}
              <div data-testid="profile-skills-card" className="pt-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <h2 className="text-xs font-medium text-slate-500 dark:text-[#85858B]">
                      {t.profile.skillsHeading}
                    </h2>
                    <span className="text-xs font-normal tabular-nums text-slate-400 dark:text-zinc-500">
                      {profile.skills.length}
                    </span>
                  </div>

                  {isOwnProfile && (
                    <button
                      type="button"
                      onClick={onOpenEdit}
                      aria-label={t.profile.editSkillsLabel}
                      className="-my-1 inline-flex size-7 items-center justify-center rounded-[6px] text-slate-500 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
                    >
                      <Pencil
                        className="size-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>

                {profile.skills.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#85858B]">
                    {t.profile.emptySkills}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {profile.skills.map((skill) => {
                      const isShared =
                        !isOwnProfile &&
                        viewerSkills.has(skill.toLocaleLowerCase());
                      return (
                        <span
                          key={skill}
                          data-shared={isShared ? "true" : "false"}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-xs",
                            isShared
                              ? "border-[#A5812D]/35 bg-[#FBF6E8] font-medium text-[#735714] dark:border-white/25 dark:bg-white/[0.10] dark:text-[#FAFAFA]"
                              : "border-slate-900/[0.08] bg-white font-normal text-slate-700 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200",
                          )}
                        >
                          <span>{skill}</span>
                          {isShared && (
                            <span className="text-xs font-normal text-[#A5812D] dark:text-zinc-400">
                              · {t.profile.sharedBadge}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
