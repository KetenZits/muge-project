"use client";

import {
  Camera,
  ExternalLink,
  GraduationCap,
  LoaderCircle,
  MessageCircle,
  Pencil,
  Settings,
  Share2,
  Sparkles,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { UserProfile } from "@/types";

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
  stats: {
    photos: number;
    events: number;
    communities: number;
    listings: number;
  };
  isMessaging: boolean;
  onSelectTab: (tab: ProfileTab) => void;
  onOpenEdit: () => void;
  onOpenAddPhoto: () => void;
  onMessage: () => void;
  onShare: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function buildSafeSocialHref(
  platform: "instagram" | "line" | "github" | "linkedin" | "portfolio",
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
  stats,
  isMessaging,
  onSelectTab,
  onOpenEdit,
  onOpenAddPhoto,
  onMessage,
  onShare,
}: ProfileHeaderProps) {
  const { t } = useTranslation();
  const avatarSrc = useMediaUrl(profile.avatarUrl);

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
    key: "instagram" | "line" | "github" | "linkedin" | "portfolio";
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
      key: "instagram" | "line" | "github" | "linkedin" | "portfolio";
      label: string;
      value: string;
    } => Boolean(entry.value && entry.value.trim()),
  );

  return (
    <section
      data-testid="profile-header"
      className="overflow-hidden rounded-card border border-border-subtle bg-surface-card"
    >
      {/* Subtle University Blue & Gold Top Accent Strip */}
      <div
        aria-hidden="true"
        className="h-2 w-full bg-gradient-to-r from-brand-blue via-brand-blue to-brand-gold"
      />

      <div className="space-y-6 p-5 sm:p-6">
        {/* Top Row: Avatar + Identity + Actions */}
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <Avatar className="size-24 shrink-0 ring-4 ring-brand-blue-tint sm:size-28">
              {avatarSrc && (
                <AvatarImage src={avatarSrc} alt={profile.displayName} />
              )}
              <AvatarFallback className="bg-brand-blue-tint text-2xl font-bold text-brand-blue">
                {getInitials(profile.displayName)}
              </AvatarFallback>
            </Avatar>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h1
                  data-testid="profile-display-name"
                  className="text-2xl font-bold tracking-[-0.025em] text-ink sm:text-[28px]"
                >
                  {profile.displayName}
                </h1>
                <span className="text-sm font-medium text-muted-ink">
                  @{profile.username}
                </span>
              </div>

              <p className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-brand-gold-tint px-3 py-1 text-xs font-semibold text-brand-gold-text">
                <GraduationCap className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {profile.faculty} · {profile.major} · {t.common.yearPrefix}{" "}
                  {profile.year}
                </span>
              </p>

              {!isOwnProfile &&
                (sharedInterests.length > 0 || sharedSkills.length > 0) && (
                  <p
                    data-testid="profile-shared-cue"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-gold-text"
                  >
                    <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {t.profile.sharedWithYou}:{" "}
                      {[...sharedInterests, ...sharedSkills]
                        .slice(0, 3)
                        .join(", ")}
                    </span>
                  </p>
                )}
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {isOwnProfile ? (
              <>
                <button
                  type="button"
                  data-testid="profile-edit-btn"
                  onClick={onOpenEdit}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover"
                >
                  <Pencil className="size-4 shrink-0" aria-hidden="true" />
                  <span>{t.profile.editProfile}</span>
                </button>
                <button
                  type="button"
                  data-testid="profile-add-photo-btn"
                  onClick={onOpenAddPhoto}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-gold/50 hover:bg-brand-gold-tint hover:text-brand-gold-text"
                >
                  <Camera className="size-4 shrink-0" aria-hidden="true" />
                  <span>{t.profile.addPhoto}</span>
                </button>
                <button
                  type="button"
                  data-testid="profile-settings-shortcut"
                  onClick={() => onSelectTab("settings")}
                  aria-label={t.profile.settingsBtn}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-subtle bg-surface-card text-muted-ink transition-colors hover:bg-canvas hover:text-ink"
                >
                  <Settings className="size-4" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="profile-message-btn"
                  disabled={isMessaging}
                  onClick={onMessage}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover disabled:opacity-60"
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
                  <span>{t.profile.messageUser}</span>
                </button>
                <button
                  type="button"
                  data-testid="profile-share-btn"
                  onClick={onShare}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-card"
                >
                  <Share2 className="size-4 shrink-0" aria-hidden="true" />
                  <span>{t.profile.shareProfile}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 4-Metric Clickable Stats Strip */}
        <div className="grid grid-cols-2 gap-2 border-y border-border-subtle py-3 sm:grid-cols-4">
          {(
            [
              {
                tab: "gallery",
                label: t.profile.statPhotos,
                value: stats.photos,
              },
              {
                tab: "events",
                label: t.profile.statEvents,
                value: stats.events,
              },
              {
                tab: "communities",
                label: t.profile.statCommunities,
                value: stats.communities,
              },
              {
                tab: "listings",
                label: t.profile.statListings,
                value: stats.listings,
              },
            ] as const
          ).map((stat) => (
            <button
              key={stat.tab}
              type="button"
              onClick={() => onSelectTab(stat.tab)}
              className="flex min-h-11 flex-col items-start rounded-xl px-3 py-1.5 text-left transition-colors hover:bg-canvas"
            >
              <span className="text-lg font-bold tabular-nums text-ink">
                {stat.value}
              </span>
              <span className="text-xs font-medium text-muted-ink">
                {stat.label}
              </span>
            </button>
          ))}
        </div>

        {/* Bio + Social Links + Open To + Interests & Skills */}
        <div className="space-y-4">
          {profile.bio && (
            <p
              data-testid="profile-bio"
              className="max-w-[70ch] whitespace-pre-line text-sm leading-relaxed text-ink/90 sm:text-[15px]"
            >
              {profile.bio}
            </p>
          )}

          {/* Open To */}
          {profile.openTo.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-muted-ink">
                {t.profile.openToHeading}:
              </span>
              {profile.openTo.map((opt) => (
                <span
                  key={opt}
                  className="rounded-full border border-mode-casual-border bg-mode-casual-tint/70 px-2.5 py-0.5 text-xs font-semibold text-mode-casual-text"
                >
                  {t.connect.openToOptions[opt]}
                </span>
              ))}
            </div>
          )}

          {/* Interests & Skills */}
          <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-2">
            {profile.interests.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-ink">
                  {t.profile.interestsHeading}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {profile.interests.map((interest) => {
                    const isShared =
                      !isOwnProfile &&
                      viewerInterests.has(interest.toLocaleLowerCase());
                    return (
                      <span
                        key={interest}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold",
                          isShared
                            ? "border border-brand-gold/40 bg-brand-gold-tint text-brand-gold-text"
                            : "bg-canvas text-ink",
                        )}
                      >
                        {isShared && (
                          <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                        )}
                        {interest}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {profile.skills.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-ink">
                  {t.profile.skillsHeading}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {profile.skills.map((skill) => {
                    const isShared =
                      !isOwnProfile &&
                      viewerSkills.has(skill.toLocaleLowerCase());
                    return (
                      <span
                        key={skill}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold",
                          isShared
                            ? "border border-brand-gold/40 bg-brand-gold-tint text-brand-gold-text"
                            : "bg-brand-blue-tint/80 text-brand-blue",
                        )}
                      >
                        {isShared && (
                          <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                        )}
                        {skill}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Social Links */}
          {socialEntries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-semibold text-muted-ink">
                {t.profile.socialLinksHeading}:
              </span>
              {socialEntries.map((entry) => {
                const href = buildSafeSocialHref(entry.key, entry.value);
                if (href) {
                  return (
                    <a
                      key={entry.key}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue"
                    >
                      <span>
                        {entry.label}: {entry.value}
                      </span>
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                  );
                }
                return (
                  <span
                    key={entry.key}
                    className="inline-flex min-h-9 items-center rounded-full border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink"
                  >
                    {entry.label}: {entry.value}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
