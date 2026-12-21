"use client";

import { memo, useMemo } from "react";
import Link from "next/link";
import {
  GraduationCap,
  LoaderCircle,
  MessageCircle,
  UserRound,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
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

export const PersonCard = memo(function PersonCard({
  person,
  viewerInterests,
  isMessaging,
  onMessage,
}: PersonCardProps) {
  const { t } = useTranslation();
  const avatarSrc = useMediaUrl(person.avatarUrl);

  const sharedInterests = useMemo(() => {
    const viewerSet = new Set(
      viewerInterests.map((item) => item.toLocaleLowerCase()),
    );
    return person.interests.filter((interest) =>
      viewerSet.has(interest.toLocaleLowerCase()),
    );
  }, [viewerInterests, person.interests]);

  return (
    <article
      data-testid={`person-card-${person.username}`}
      data-person-faculty={person.faculty}
      className="flex flex-col justify-between gap-4 rounded-[16px] border border-slate-900/[0.08] bg-white p-5 transition-[border-color] duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:border-slate-900/20 dark:border-white/[0.08] dark:bg-[#111114] dark:hover:border-white/[0.18]"
    >
      <div className="space-y-3">
        {/* Identity Header */}
        <div className="flex items-start gap-3">
          <Avatar className="size-11 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
            {avatarSrc && (
              <AvatarImage
                src={avatarSrc}
                alt={person.displayName}
                loading="lazy"
              />
            )}
            <AvatarFallback className="bg-[#EEF3FA] text-sm font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
              {getInitials(person.displayName)}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base leading-snug font-medium text-slate-900 dark:text-[#FAFAFA]">
              <Link
                href={`/profile/${person.username}`}
                className="transition-colors duration-150 hover:text-[#17468C] dark:hover:text-white"
              >
                {person.displayName}
              </Link>
            </h3>
            <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
              @{person.username}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
              <GraduationCap
                className="size-3.5 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span className="truncate">
                {person.faculty} · {person.major} · {t.common.yearPrefix}{" "}
                {person.year}
              </span>
            </p>
          </div>
        </div>

        {/* 2-line Bio */}
        {person.bio && (
          <p
            lang={getTextLang(person.bio)}
            className={cn(
              THAI_SAFE_WRAP,
              "line-clamp-2 text-sm leading-relaxed font-normal text-slate-500 dark:text-[#85858B]",
            )}
          >
            {person.bio}
          </p>
        )}

        {/* Shared Interests Highlight */}
        {sharedInterests.length > 0 && (
          <div
            data-testid={`shared-interests-badge-${person.username}`}
            className="flex flex-wrap items-center gap-1.5"
          >
            <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-slate-900/[0.08] bg-[#F6F8FB] px-2.5 py-0.5 text-xs font-medium text-slate-800 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200">
              <span
                aria-hidden="true"
                className="size-1.5 shrink-0 rounded-full bg-[#0D9488] dark:bg-emerald-400"
              />
              <span className="tabular-nums">{sharedInterests.length}</span>{" "}
              {t.connect.sharedInterestsLabel}
            </span>
            {sharedInterests.slice(0, 2).map((item) => (
              <span
                key={item}
                className="rounded-[6px] border border-slate-900/[0.08] bg-white px-2 py-0.5 text-xs font-normal text-slate-600 dark:border-white/[0.08] dark:bg-[#111114] dark:text-zinc-300"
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
                  className="rounded-[6px] bg-[#F4F6F9] px-2.5 py-0.5 text-xs font-normal text-slate-700 dark:bg-[#18181B] dark:text-zinc-200"
                >
                  {sk}
                </span>
              ))}
            </div>
          )}

          {person.openTo.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                {t.connect.openToLabel}:
              </span>
              {person.openTo.slice(0, 3).map((opt) => {
                const isCasualOpt =
                  opt === "hangouts" ||
                  opt === "sports" ||
                  opt === "hobbies" ||
                  opt === "study_groups";
                return (
                  <span
                    key={opt}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-slate-900/[0.08] bg-[#F6F8FB] px-2 py-0.5 text-xs font-normal text-slate-700 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        isCasualOpt
                          ? "bg-[#0D9488] dark:bg-emerald-400"
                          : "bg-[#17468C] dark:bg-zinc-400",
                      )}
                    />
                    {t.connect.openToOptions[opt]}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-900/[0.08] pt-3.5 dark:border-white/[0.08]">
        <Link
          href={`/profile/${person.username}`}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#E9EEF5] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
        >
          <UserRound
            className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>{t.connect.viewProfile}</span>
        </Link>

        <button
          type="button"
          data-testid={`connect-message-peer-${person.username}`}
          disabled={isMessaging}
          onClick={() => onMessage(person.id)}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[8px] bg-[#17468C] px-3 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] disabled:opacity-60 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
        >
          {isMessaging ? (
            <LoaderCircle
              className="size-4 animate-spin"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          ) : (
            <MessageCircle
              className="size-4 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          )}
          <span>{t.connect.messagePeer}</span>
        </button>
      </div>
    </article>
  );
});
