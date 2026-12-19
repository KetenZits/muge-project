"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  CalendarPlus,
  Check,
  ChevronDown,
  Compass,
  MessageSquarePlus,
  Plus,
  Users,
} from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import {
  CORE_NAV_ITEMS,
  PLACEHOLDER_USER,
  isNavItemActive,
} from "./nav-config";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return PLACEHOLDER_USER.initials;
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function AppSidebar() {
  const pathname = usePathname();
  const { t, locale, setLocale, toggleLocale, isHydrated } = useTranslation();
  const storedCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const openCreateModal = useUiStore((s) => s.openCreateModal);
  const currentUser = useAuthStore((s) => s.currentUser);
  const { unreadCount } = useUnreadCount();

  const supabaseMode = isSupabaseMode();
  const collapsed = isHydrated ? storedCollapsed : false;
  const activeUser = isHydrated ? currentUser : null;
  const visibleUnreadCount = isHydrated ? unreadCount : 0;
  const unreadBadgeText =
    visibleUnreadCount > 9 ? "9+" : String(visibleUnreadCount);

  const displayName =
    activeUser?.displayName ??
    (supabaseMode ? t.common.loading : PLACEHOLDER_USER.displayName);
  const username =
    activeUser?.username ?? (supabaseMode ? "" : PLACEHOLDER_USER.username);
  const initials = activeUser
    ? getInitials(activeUser.displayName)
    : supabaseMode
      ? "MU"
      : PLACEHOLDER_USER.initials;
  const facultySubtitle = activeUser
    ? activeUser.faculty
      ? `${activeUser.faculty} · ${t.common.yearPrefix} ${activeUser.year}`
      : `${t.common.yearPrefix} ${activeUser.year}`
    : supabaseMode
      ? ""
      : t.common.placeholderFaculty;
  const avatarSrc = useMediaUrl(activeUser?.avatarUrl);
  const profileHref = username ? `/profile/${username}` : "/profile";

  return (
    <aside
      aria-label="Primary sidebar"
      data-collapsed={collapsed ? "true" : "false"}
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border-subtle bg-surface-card transition-[width] duration-200 ease-out dark:bg-[#0D0D10] lg:flex",
        collapsed ? "w-[76px]" : "w-[248px]",
      )}
    >
      {/* Top Brand */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-border-subtle",
          collapsed ? "justify-center px-2" : "px-4",
        )}
      >
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                href="/home"
                aria-label="MU Connect"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl transition-colors hover:bg-brand-blue-tint"
              >
                <BrandLogo size="md" showWordmark={false} />
              </Link>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={10}>
              MU Connect
            </TooltipContent>
          </Tooltip>
        ) : (
          <Link
            href="/home"
            className="flex min-h-11 w-full items-center rounded-xl px-1 transition-colors hover:bg-canvas"
          >
            <BrandLogo size="md" className="gap-3" />
          </Link>
        )}
      </div>

      {/* Primary Create Action */}
      <div className={cn("shrink-0 pt-4 pb-2", collapsed ? "px-3" : "px-3.5")}>
        <DropdownMenu.Root>
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    aria-label={t.actions.create}
                    className="mx-auto flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-brand-blue text-white transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    <Plus className="size-5" aria-hidden="true" />
                  </button>
                </DropdownMenu.Trigger>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={10}>
                {t.actions.create}
              </TooltipContent>
            </Tooltip>
          ) : (
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <span className="flex items-center gap-2 truncate">
                  <Plus className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {t.actions.create.replace(/^\+\s*/, "")}
                  </span>
                </span>
                <ChevronDown
                  className="size-4 shrink-0 opacity-85"
                  aria-hidden="true"
                />
              </button>
            </DropdownMenu.Trigger>
          )}

          <DropdownMenu.Portal>
            <DropdownMenu.Content
              side={collapsed ? "right" : "bottom"}
              align="start"
              sideOffset={8}
              className="z-50 w-56 rounded-[16px] border border-border-subtle bg-surface-card p-1.5 shadow-lg dark:bg-[#141418]"
            >
              <DropdownMenu.Item
                onSelect={() => openCreateModal("event")}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-brand-blue-tint hover:text-brand-blue focus:bg-brand-blue-tint focus:text-brand-blue dark:hover:bg-white/[0.08] dark:hover:text-white dark:focus:bg-white/[0.08] dark:focus:text-white"
              >
                <CalendarPlus className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t.actions.createEvent}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("listing")}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-[var(--tint-connect)] hover:text-[var(--accent-connect-text)] focus:bg-[var(--tint-connect)] focus:text-[var(--accent-connect-text)] dark:hover:bg-white/[0.08] dark:hover:text-white dark:focus:bg-white/[0.08] dark:focus:text-white"
              >
                <Compass className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t.actions.createListing}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("post")}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-[var(--tint-communities)] hover:text-[var(--accent-communities-text)] focus:bg-[var(--tint-communities)] focus:text-[var(--accent-communities-text)] dark:hover:bg-white/[0.08] dark:hover:text-white dark:focus:bg-white/[0.08] dark:focus:text-white"
              >
                <MessageSquarePlus
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate">{t.actions.createPost}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("community")}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-[var(--tint-communities)] hover:text-[var(--accent-communities-text)] focus:bg-[var(--tint-communities)] focus:text-[var(--accent-communities-text)] dark:hover:bg-white/[0.08] dark:hover:text-white dark:focus:bg-white/[0.08] dark:focus:text-white"
              >
                <Users className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t.actions.createCommunity}</span>
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>

      {/* 5 Core Navigation Items */}
      <nav
        aria-label="Main navigation"
        className={cn(
          "flex flex-1 flex-col gap-1 overflow-y-auto py-2",
          collapsed ? "items-center px-3" : "px-3.5",
        )}
      >
        {CORE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(pathname, item);
          const label = t.nav[item.key];
          const href = item.key === "profile" ? profileHref : item.href;
          const showUnread = item.key === "messages" && visibleUnreadCount > 0;

          if (collapsed) {
            return (
              <Tooltip key={item.key}>
                <TooltipTrigger asChild>
                  <Link
                    href={href}
                    aria-label={
                      showUnread
                        ? `${label} (${visibleUnreadCount} ${t.messages.unreadBadgeLabel})`
                        : label
                    }
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex min-h-11 min-w-11 items-center justify-center rounded-xl transition-colors",
                      active
                        ? cn(item.accentBgClass, item.accentTextClass)
                        : "text-muted-ink hover:bg-canvas hover:text-ink",
                    )}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                    {showUnread && (
                      <span
                        data-testid="sidebar-unread-badge"
                        className="absolute -top-0.5 -right-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--accent-messages)] px-1 text-[10px] font-bold leading-none tabular-nums text-white ring-2 ring-surface-card dark:bg-white dark:text-zinc-950 dark:ring-[#0D0D10]"
                      >
                        {unreadBadgeText}
                      </span>
                    )}
                    {active && !showUnread && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "absolute right-1.5 bottom-1.5 size-1.5 rounded-full",
                          item.dotClass,
                        )}
                      />
                    )}
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={10}>
                  {showUnread ? `${label} (${unreadBadgeText})` : label}
                </TooltipContent>
              </Tooltip>
            );
          }

          return (
            <Link
              key={item.key}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group flex min-h-11 items-center justify-between gap-3 rounded-xl px-3.5 text-sm transition-colors",
                active
                  ? cn(item.accentBgClass, item.accentTextClass, "font-semibold")
                  : "font-medium text-muted-ink hover:bg-canvas hover:text-ink",
              )}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </span>
              {showUnread ? (
                <span
                  data-testid="sidebar-unread-badge"
                  aria-label={`${visibleUnreadCount} ${t.messages.unreadBadgeLabel}`}
                  className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-messages)] px-1.5 text-[11px] font-bold leading-none tabular-nums text-white dark:bg-white dark:text-zinc-950"
                >
                  {unreadBadgeText}
                </span>
              ) : active ? (
                <Check
                  className="size-4 shrink-0 opacity-90"
                  aria-hidden="true"
                />
              ) : null}
            </Link>
          );
        })}
      </nav>

      {/* Bottom Footer: Language Toggle + Current Student Chip + Independent Notice */}
      <div
        className={cn(
          "shrink-0 space-y-3 border-t border-border-subtle py-3.5",
          collapsed ? "flex flex-col items-center px-3" : "px-3.5",
        )}
      >
        {/* Bilingual Toggle Pill */}
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={toggleLocale}
                aria-label={t.actions.switchLanguage}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-xs font-bold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:bg-[#18181B] dark:hover:border-white/20 dark:hover:bg-[#222227] dark:hover:text-white"
              >
                {locale.toUpperCase()}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={10}>
              {t.actions.switchLanguage}
            </TooltipContent>
          </Tooltip>
        ) : (
          <div
            role="group"
            aria-label={t.common.languageLabel}
            className="grid grid-cols-2 gap-1 rounded-[12px] border border-border-subtle bg-canvas p-1 dark:bg-[#18181B]"
          >
            <button
              type="button"
              onClick={() => setLocale("th")}
              aria-pressed={locale === "th"}
              className={cn(
                "min-h-9 rounded-[8px] text-xs font-semibold transition-colors",
                locale === "th"
                  ? "bg-surface-card text-brand-blue shadow-xs dark:bg-white dark:text-zinc-950"
                  : "text-muted-ink hover:text-ink",
              )}
            >
              ไทย (TH)
            </button>
            <button
              type="button"
              onClick={() => setLocale("en")}
              aria-pressed={locale === "en"}
              className={cn(
                "min-h-9 rounded-[8px] text-xs font-semibold transition-colors",
                locale === "en"
                  ? "bg-surface-card text-brand-blue shadow-xs dark:bg-white dark:text-zinc-950"
                  : "text-muted-ink hover:text-ink",
              )}
            >
              English (EN)
            </button>
          </div>
        )}

        {/* Live Hydrated User Chip */}
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                href={profileHref}
                aria-label={t.actions.viewProfile}
                data-testid="sidebar-user-chip"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl transition-colors hover:bg-canvas"
              >
                <Avatar size="default">
                  {avatarSrc && <AvatarImage src={avatarSrc} alt={displayName} />}
                  <AvatarFallback className="bg-brand-blue-tint font-semibold text-brand-blue dark:bg-white/[0.10] dark:text-zinc-100">
                    {initials}
                  </AvatarFallback>
                </Avatar>
              </Link>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={10}>
              {displayName} · {facultySubtitle}
            </TooltipContent>
          </Tooltip>
        ) : (
          <Link
            href={profileHref}
            data-testid="sidebar-user-chip"
            className="flex min-h-11 items-center gap-3 rounded-xl border border-border-subtle bg-canvas/70 px-2.5 py-2 transition-colors hover:bg-brand-blue-tint/50 dark:bg-[#141418] dark:hover:bg-[#1C1C22]"
          >
            <Avatar size="default">
              {avatarSrc && <AvatarImage src={avatarSrc} alt={displayName} />}
              <AvatarFallback className="bg-brand-blue-tint font-semibold text-brand-blue dark:bg-white/[0.10] dark:text-zinc-100">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold leading-tight text-ink">
                {displayName}
              </p>
              <p className="truncate text-xs leading-tight text-muted-ink">
                {facultySubtitle}
              </p>
            </div>
          </Link>
        )}

        {/* Platform Attribution Notice */}
        {!collapsed && (
          <p className="px-1 text-[11px] leading-relaxed text-muted-ink">
            {supabaseMode ? t.login.footerNote : t.common.independentDemoNotice}
          </p>
        )}
      </div>
    </aside>
  );
}
