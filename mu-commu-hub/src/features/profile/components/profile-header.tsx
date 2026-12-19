"use client";

import { useState } from "react";
import {
  AtSign,
  Briefcase,
  Code2,
  ExternalLink,
  Flag,
  Globe,
  GraduationCap,
  Heart,
  LoaderCircle,
  MessageCircle,
  MessageSquare,
  Pencil,
  Settings,
  Share2,
  Sparkles,
  UserCheck,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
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

type SocialPlatform = "instagram" | "line" | "github" | "linkedin" | "portfolio";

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

function buildSafeSocialHref(
  platform: SocialPlatform,
  raw: string,
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const cleanHandle = trimmed.replace(/^@/, "");
  if (platform === "instagram") {
    return `https://instagram.com/${encodeURIComponent(cleanHandle)}`;
  }
  if (platform === "github") {
    return `https://github.com/${encodeURIComponent(cleanHandle)}`;
  }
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

  const hasBio = Boolean(profile.bio && profile.bio.trim());
  const isLongBio = (profile.bio?.trim().length ?? 0) > 135;

  return (
    <section
      data-testid="profile-header"
      className="overflow-hidden rounded-[20px] border border-[#E5EBF2] bg-white shadow-[0_10px_34px_-18px_rgba(15,23,42,0.08)] dark:border-white/[0.08] dark:bg-[#121216] dark:shadow-none"
    >
      {/* Mobile Editorial Cover Banner Slideshow (< lg) */}
      <div className="lg:hidden">
        <ProfileShowcaseSlideshow
          variant="banner"
          items={galleryItems}
          profile={profile}
          isOwnProfile={isOwnProfile}
          onSelectPhoto={onOpenPhoto}
          onOpenAddPhoto={onOpenAddPhoto}
        />
      </div>

      {/* Main Content Container: Overlapping Rounded Sheet on Mobile, 2-Col Split on Desktop */}
      <div className="relative z-10 -mt-5 rounded-t-3xl bg-white px-4 pt-0 pb-5 dark:bg-[#121216] sm:px-6 lg:mt-0 lg:rounded-none lg:p-6 xl:p-7">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          {/* LEFT COLUMN (Desktop 5 cols): Clean Vertical Identity Stack */}
          <div className="min-w-0 lg:col-span-5">
            {/* Row 1: Circular Avatar + Display Name & Handle */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-3.5">
              <div className="relative w-fit shrink-0">
                <Avatar className="-mt-10 size-20 ring-4 ring-white shadow-sm dark:ring-[#121216] lg:mt-0 lg:size-16 lg:ring-2 lg:ring-brand-blue-tint dark:lg:ring-white/[0.12]">
                  {avatarSrc && (
                    <AvatarImage
                      src={avatarSrc}
                      alt={profile.displayName}
                      loading="eager"
                    />
                  )}
                  <AvatarFallback className="bg-brand-blue-tint text-lg font-bold text-brand-blue dark:text-zinc-200">
                    {getInitials(profile.displayName)}
                  </AvatarFallback>
                </Avatar>

                {isOwnProfile && (
                  <button
                    type="button"
                    onClick={onOpenEdit}
                    aria-label={t.profile.editProfile}
                    className="absolute -right-1 -bottom-1 inline-flex size-8 items-center justify-center rounded-full border border-[#E5EBF2] bg-white text-slate-700 shadow-xs transition-colors hover:border-brand-blue/40 hover:text-brand-blue dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:text-white lg:hidden"
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h1
                  data-testid="profile-display-name"
                  className="truncate text-2xl font-bold tracking-tight text-slate-900 dark:text-zinc-50"
                >
                  {profile.displayName}
                </h1>
                <p className="truncate text-sm font-medium text-slate-500 dark:text-zinc-400">
                  @{profile.username}
                </p>
              </div>
            </div>

            {/* Row 2: Bio Directly Under Display Name */}
            {hasBio && (
              <div className="mt-3">
                <p
                  data-testid="profile-bio"
                  className={cn(
                    "whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-zinc-300",
                    !bioExpanded && isLongBio && "line-clamp-3 lg:line-clamp-none",
                  )}
                >
                  {profile.bio}
                </p>
                {isLongBio && (
                  <button
                    type="button"
                    onClick={() => setBioExpanded((prev) => !prev)}
                    className="mt-1 inline-flex items-center text-xs font-semibold text-brand-blue hover:underline dark:text-zinc-200 lg:hidden"
                  >
                    {bioExpanded ? t.profile.collapseBio : t.profile.expandBio}
                  </button>
                )}
              </div>
            )}

            {/* Row 3: Compact Campus Metadata Lines (Academic Year + Open To + Peer Shared Cue) */}
            <div className="mt-3 space-y-2">
              <p
                data-testid="profile-academic-badge"
                className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-zinc-300"
              >
                <GraduationCap
                  className="mt-0.5 size-4 shrink-0 text-[#A5812D] dark:text-zinc-400"
                  aria-hidden="true"
                />
                <span className="min-w-0 font-medium">
                  {profile.faculty} · {profile.major} ·{" "}
                  <strong className="font-semibold tabular-nums text-slate-900 dark:text-zinc-50">
                    {t.common.yearPrefix} {profile.year}
                  </strong>
                </span>
              </p>

              {profile.openTo.length > 0 && (
                <div
                  data-testid="profile-open-to"
                  className="flex items-start gap-2"
                >
                  <Sparkles
                    className="mt-1 size-3.5 shrink-0 text-[#0D9488] dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {profile.openTo.map((opt) => {
                      const isCasual = CASUAL_OPEN_TO.has(opt);
                      return (
                        <span
                          key={opt}
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                            isCasual
                              ? "border-[#99F6E4] bg-[#CCFBF1]/65 text-[#115E59] dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300"
                              : "border-[#C7D2FE] bg-[#E0E7FF]/70 text-[#312E81] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-zinc-200",
                          )}
                        >
                          {t.connect.openToOptions[opt]}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {!isOwnProfile &&
                (sharedInterests.length > 0 || sharedSkills.length > 0) && (
                  <p
                    data-testid="profile-shared-cue"
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#EADAB3] bg-[#FFF4D4] px-3 py-1 text-xs font-semibold text-[#735714] dark:border-white/[0.16] dark:bg-white/[0.08] dark:text-zinc-100"
                  >
                    <Sparkles
                      className="size-3.5 shrink-0 text-[#A5812D] dark:text-zinc-300"
                      aria-hidden="true"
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

            {/* Row 4: Contact / Social Icon Pills Directly Above Stats */}
            {socialEntries.length > 0 && (
              <div
                data-testid="profile-social-links"
                aria-label={t.profile.socialLinksHeading}
                className="mt-3.5 flex flex-wrap items-center gap-2"
              >
                {socialEntries.map((entry) => {
                  const href = buildSafeSocialHref(entry.key, entry.value);
                  const PlatformIcon = SOCIAL_PLATFORM_ICONS[entry.key];
                  const pillClasses =
                    "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-[#E5EBF2] bg-[#F8FAFC] px-3 text-xs font-medium text-slate-700 transition-colors dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200";

                  if (href) {
                    return (
                      <a
                        key={entry.key}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`${entry.label}: ${entry.value}`}
                        className={cn(
                          pillClasses,
                          "hover:border-[#17468C]/35 hover:bg-[#EAF1FC]/60 hover:text-[#17468C] dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white",
                        )}
                      >
                        <PlatformIcon
                          className="size-3.5 shrink-0 opacity-80"
                          aria-hidden="true"
                        />
                        <span className="truncate">{entry.value}</span>
                        <ExternalLink
                          className="size-3 shrink-0 opacity-60"
                          aria-hidden="true"
                        />
                      </a>
                    );
                  }

                  return (
                    <span
                      key={entry.key}
                      title={`${entry.label}: ${entry.value}`}
                      className={pillClasses}
                    >
                      <PlatformIcon
                        className="size-3.5 shrink-0 opacity-80"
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

            {/* Row 5: Compact Boxed 4-Stat Strip Directly Below Contact/Year */}
            <div
              data-testid="profile-stats-cluster"
              className="mt-4 grid grid-cols-4 divide-x divide-[#E5EBF2] overflow-hidden rounded-[12px] border border-[#E5EBF2] bg-white dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#18181B]"
            >
              {statItems.map((stat) => (
                <button
                  key={stat.key}
                  type="button"
                  data-testid={`profile-stat-${stat.key}`}
                  onClick={stat.onClick}
                  className="flex min-h-11 min-w-0 flex-col items-center justify-center px-1.5 py-2.5 text-center transition-colors hover:bg-slate-50 dark:hover:bg-[#222227]"
                >
                  <span
                    data-testid={`profile-stat-${stat.key}-value`}
                    className="text-base leading-tight font-bold tabular-nums text-slate-900 dark:text-zinc-50"
                  >
                    {stat.value}
                  </span>
                  <span className="mt-0.5 max-w-full truncate text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                    {stat.label}
                  </span>
                </button>
              ))}
            </div>

            {/* Row 6: Dual Pill Action Buttons */}
            <div className="mt-4 flex items-center gap-2">
              {isOwnProfile ? (
                <>
                  <button
                    type="button"
                    data-testid="profile-edit-btn"
                    onClick={onOpenEdit}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-[#17468C] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0F3672] dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    <Pencil className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t.profile.editProfile}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="profile-share-btn"
                    onClick={onShare}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-slate-100 px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-200/80 dark:border dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222227]"
                  >
                    <Share2 className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t.profile.shareProfile}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="profile-settings-shortcut"
                    onClick={() => onSelectTab("settings")}
                    aria-label={t.profile.settingsBtn}
                    className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E5EBF2] bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222227] dark:hover:text-white"
                  >
                    <Settings className="size-4" aria-hidden="true" />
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
                      "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-60",
                      isFollowing
                        ? followHovered
                          ? "border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300"
                          : "border border-[#D4E2F4] bg-[#F8FBFF] text-[#17468C] dark:border-white/[0.14] dark:bg-[#18181B] dark:text-zinc-100"
                        : "bg-[#17468C] text-white hover:bg-[#0F3672] dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200",
                    )}
                  >
                    {isFollowBusy ? (
                      <LoaderCircle
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : isFollowing ? (
                      <UserCheck
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <UserPlus
                        className="size-4 shrink-0"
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
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-[#D4E2F4] bg-[#EEF4FC] px-4 text-sm font-semibold text-[#17468C] transition-colors hover:bg-[#E1ECFA] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:bg-[#222227]"
                  >
                    {isMessaging ? (
                      <LoaderCircle
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <MessageCircle
                        className="size-4 shrink-0"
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
                    className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E5EBF2] bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222227] dark:hover:text-white"
                  >
                    <Share2 className="size-4" aria-hidden="true" />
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
                    className="inline-flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E5EBF2] bg-white text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-400 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    <Flag className="size-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN (Desktop 7 cols): Slideshow Showcase + Separated Interests & Skills */}
          <div className="min-w-0 lg:col-span-7">
            {/* Desktop Posted-Photos Showcase Slideshow */}
            <div className="hidden lg:block">
              <ProfileShowcaseSlideshow
                variant="card"
                items={galleryItems}
                profile={profile}
                isOwnProfile={isOwnProfile}
                onSelectPhoto={onOpenPhoto}
                onOpenAddPhoto={onOpenAddPhoto}
              />
            </div>

            {/* Clearly Separated Interests & Skills Strips */}
            <div
              data-testid="profile-interests-skills-grid"
              className="space-y-3 border-t border-[#E5EBF2] pt-4 dark:border-white/[0.08] lg:mt-4 lg:border-t-0 lg:pt-0"
            >
              {/* Interests Strip (Warm Gold in Light, Matte Carbon in Dark) */}
              <div
                data-testid="profile-interests-card"
                className="rounded-[12px] border border-[#F2E4C2] bg-[#FFFDF7] px-4 py-3 dark:border-white/[0.08] dark:bg-[#18181B]"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#FBF3DA] text-[#A5812D] dark:bg-white/[0.08] dark:text-zinc-200"
                    >
                      <Heart className="size-3.5" />
                    </span>
                    <h2 className="text-xs font-bold tracking-tight text-slate-900 dark:text-zinc-100">
                      {t.profile.interestsHeading}
                    </h2>
                    <span className="rounded-full border border-[#EADAB3] bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#735714] dark:border-white/[0.10] dark:bg-[#121216] dark:text-zinc-300">
                      {profile.interests.length}
                    </span>
                  </div>
                </div>

                {profile.interests.length === 0 ? (
                  <p className="text-xs text-muted-ink">
                    {t.profile.emptyInterests}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {profile.interests.map((interest) => {
                      const isShared =
                        !isOwnProfile &&
                        viewerInterests.has(interest.toLocaleLowerCase());
                      return (
                        <span
                          key={interest}
                          data-shared={isShared ? "true" : "false"}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors",
                            isShared
                              ? "border-[#A5812D] bg-[#FFF4D4] font-semibold text-[#735714] dark:border-white/30 dark:bg-white/[0.12] dark:text-white"
                              : "border-[#EADAB3] bg-white font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#121216] dark:text-zinc-200",
                          )}
                        >
                          <Sparkles
                            className={cn(
                              "size-3 shrink-0",
                              isShared
                                ? "text-[#A5812D] dark:text-white"
                                : "text-[#A5812D]/70 dark:text-zinc-400",
                            )}
                            aria-hidden="true"
                          />
                          <span>{interest}</span>
                          {isShared && (
                            <span className="ml-0.5 rounded-full bg-[#A5812D]/15 px-1.5 py-0.2 text-[10px] font-bold text-[#735714] dark:bg-white/15 dark:text-white">
                              {t.profile.sharedBadge}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Skills Strip (Cool Navy in Light, Elevated Monochrome in Dark) */}
              <div
                data-testid="profile-skills-card"
                className="rounded-[12px] border border-[#D8E5F8] bg-[#F8FBFF] px-4 py-3 dark:border-white/[0.12] dark:bg-white/[0.04]"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#EAF1FC] text-[#17468C] dark:bg-white/[0.10] dark:text-white"
                    >
                      <Code2 className="size-3.5" />
                    </span>
                    <h2 className="text-xs font-bold tracking-tight text-slate-900 dark:text-zinc-100">
                      {t.profile.skillsHeading}
                    </h2>
                    <span className="rounded-full border border-[#CFE0FA] bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#17468C] dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-200">
                      {profile.skills.length}
                    </span>
                  </div>

                  {isOwnProfile && (
                    <button
                      type="button"
                      onClick={onOpenEdit}
                      aria-label={t.profile.editSkillsLabel}
                      className="inline-flex size-8 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-white hover:text-[#17468C] dark:text-zinc-400 dark:hover:bg-[#18181B] dark:hover:text-white"
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {profile.skills.length === 0 ? (
                  <p className="text-xs text-muted-ink">
                    {t.profile.emptySkills}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {profile.skills.map((skill) => {
                      const isShared =
                        !isOwnProfile &&
                        viewerSkills.has(skill.toLocaleLowerCase());
                      return (
                        <span
                          key={skill}
                          data-shared={isShared ? "true" : "false"}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors",
                            isShared
                              ? "border-[#A5812D] bg-[#FFF4D4] font-semibold text-[#735714] dark:border-white/30 dark:bg-white/[0.12] dark:text-white"
                              : "border-[#CFE0FA] bg-white font-medium text-[#17468C] dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-100",
                          )}
                        >
                          {isShared ? (
                            <Sparkles
                              className="size-3 shrink-0 text-[#A5812D] dark:text-white"
                              aria-hidden="true"
                            />
                          ) : (
                            <Code2
                              className="size-3 shrink-0 text-[#17468C]/70 dark:text-zinc-400"
                              aria-hidden="true"
                            />
                          )}
                          <span>{skill}</span>
                          {isShared && (
                            <span className="ml-0.5 rounded-full bg-[#A5812D]/15 px-1.5 py-0.2 text-[10px] font-bold text-[#735714] dark:bg-white/15 dark:text-white">
                              {t.profile.sharedBadge}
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
