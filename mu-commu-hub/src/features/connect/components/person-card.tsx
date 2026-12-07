"use client";

import Link from "next/link";
import {
  GraduationCap,
  LoaderCircle,
  MessageCircle,
  Sparkles,
  UserRound,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { EntityId, UserProfile } from "@/types";

export interface PersonCardProps {
  person: UserProfile;
  viewerInterests: readonly string[];
  isMessaging: boolean;
  onMessage: (userId: EntityId) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function PersonCard({
  person,
  viewerInterests,
  isMessaging,
  onMessage,
}: PersonCardProps) {
  const { t } = useTranslation();
  const avatarSrc = useMediaUrl(person.avatarUrl);

  const viewerSet = new Set(
    viewerInterests.map((item) => item.toLocaleLowerCase()),
  );
  const sharedInterests = person.interests.filter((interest) =>
    viewerSet.has(interest.toLocaleLowerCase()),
  );

  return (
    <article
      data-testid={`person-card-${person.username}`}
      data-person-faculty={person.faculty}
      className="flex flex-col justify-between gap-4 rounded-card border border-border-subtle bg-surface-card p-5 transition-all duration-200 hover:border-[var(--accent-connect)]/40 hover:shadow-md"
    >
      <div className="space-y-3">
        {/* Identity Header */}
        <div className="flex items-start gap-3">
          <Avatar size="lg">
            {avatarSrc && (
              <AvatarImage src={avatarSrc} alt={person.displayName} />
            )}
            <AvatarFallback className="bg-[var(--tint-connect)] font-semibold text-[var(--accent-connect-text)]">
              {getInitials(person.displayName)}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-bold tracking-tight text-ink">
              <Link
                href={`/profile/${person.username}`}
                className="transition-colors hover:text-[var(--accent-connect-text)]"
              >
                {person.displayName}
              </Link>
            </h3>
            <p className="truncate text-xs text-muted-ink">@{person.username}</p>
            <p className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full bg-canvas px-2.5 py-0.5 text-[11px] font-semibold text-muted-ink">
              <GraduationCap className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {person.faculty} · {person.major} · {t.common.yearPrefix}{" "}
                {person.year}
              </span>
            </p>
          </div>
        </div>

        {/* 2-line Bio */}
        {person.bio && (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-ink">
            {person.bio}
          </p>
        )}

        {/* Shared Interests Highlight */}
        {sharedInterests.length > 0 && (
          <div
            data-testid={`shared-interests-badge-${person.username}`}
            className="flex flex-wrap items-center gap-1.5"
          >
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-gold-tint px-2.5 py-0.5 text-xs font-semibold text-brand-gold-text">
              <Sparkles className="size-3 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">{sharedInterests.length}</span>{" "}
              {t.connect.sharedInterestsLabel}
            </span>
            {sharedInterests.slice(0, 2).map((item) => (
              <span
                key={item}
                className="rounded-full border border-brand-gold/25 bg-brand-gold-tint/50 px-2 py-0.5 text-[11px] font-medium text-brand-gold-text"
              >
                {item}
              </span>
            ))}
          </div>
        )}

        {/* Top Skills & Open To */}
        <div className="space-y-2">
          {person.skills.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {person.skills.slice(0, 3).map((sk) => (
                <span
                  key={sk}
                  className="rounded-full bg-brand-blue-tint/75 px-2.5 py-0.5 text-xs font-medium text-brand-blue dark:border dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200"
                >
                  {sk}
                </span>
              ))}
            </div>
          )}

          {person.openTo.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-muted-ink">
                {t.connect.openToLabel}:
              </span>
              {person.openTo.slice(0, 3).map((opt) => (
                <span
                  key={opt}
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-medium",
                    opt === "hangouts" ||
                      opt === "sports" ||
                      opt === "hobbies" ||
                      opt === "study_groups"
                      ? "bg-mode-casual-tint/70 text-mode-casual-text"
                      : "bg-mode-serious-tint/70 text-mode-serious-text",
                  )}
                >
                  {t.connect.openToOptions[opt]}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3.5">
        <Link
          href={`/profile/${person.username}`}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[8px] border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink transition-colors hover:border-[var(--accent-connect)]/40 hover:bg-[var(--tint-connect)]/50 hover:text-[var(--accent-connect-text)] dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25 dark:hover:bg-[#222227] sm:text-sm"
        >
          <UserRound className="size-4 shrink-0" aria-hidden="true" />
          <span>{t.connect.viewProfile}</span>
        </Link>

        <button
          type="button"
          data-testid={`connect-message-peer-${person.username}`}
          disabled={isMessaging}
          onClick={() => onMessage(person.id)}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[8px] bg-brand-blue px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-blue-hover disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 sm:text-sm"
        >
          {isMessaging ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <MessageCircle className="size-4 shrink-0" aria-hidden="true" />
          )}
          <span>{t.connect.messagePeer}</span>
        </button>
      </div>
    </article>
  );
}
