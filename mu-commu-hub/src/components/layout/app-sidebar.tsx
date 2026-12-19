"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  CalendarPlus,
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

const CREATE_MENU_ITEM_CLASS =
  "flex h-10 cursor-pointer items-center gap-3 rounded-[8px] px-3 text-sm font-normal text-slate-800 outline-none transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 focus:bg-[#F4F6F9] focus:text-slate-900 dark:text-zinc-200 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA] dark:focus:bg-[#18181B] dark:focus:text-[#FAFAFA]";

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
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-slate-900/[0.08] bg-white transition-[width] duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] dark:border-white/[0.08] dark:bg-[#111114] lg:flex",
        collapsed ? "w-[72px]" : "w-[248px]",
      )}
    >
      {/* Top Brand */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-slate-900/[0.08] dark:border-white/[0.08]",
          collapsed ? "justify-center px-2" : "px-4",
        )}
      >
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                href="/home"
                aria-label="MU Connect"
                className="inline-flex size-10 items-center justify-center rounded-[10px] transition-colors duration-150 hover:bg-[#F4F6F9] dark:hover:bg-[#18181B]"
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
            className="flex h-11 w-full items-center rounded-[10px] px-1 transition-colors duration-150 hover:bg-[#F4F6F9] dark:hover:bg-[#18181B]"
          >
            <BrandLogo size="md" className="gap-3" />
          </Link>
        )}
      </div>

      {/* Primary Create Action */}
      <div className={cn("shrink-0 pt-4 pb-2", collapsed ? "px-3" : "px-4")}>
        <DropdownMenu.Root>
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    aria-label={t.actions.create}
                    className="mx-auto flex size-10 items-center justify-center rounded-[10px] bg-[#17468C] text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    <Plus
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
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
                className="flex h-10 w-full items-center justify-between gap-2 rounded-[10px] bg-[#17468C] px-3 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
              >
                <span className="flex items-center gap-2 truncate">
                  <Plus
                    className="size-4 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {t.actions.create.replace(/^\+\s*/, "")}
                  </span>
                </span>
                <ChevronDown
                  className="size-4 shrink-0 opacity-80"
                  strokeWidth={1.5}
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
              className="z-50 w-56 rounded-[16px] border border-slate-900/[0.08] bg-white p-2 shadow-[0_8px_24px_rgba(15,23,42,0.08)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none"
            >
              <DropdownMenu.Item
                onSelect={() => openCreateModal("event")}
                className={CREATE_MENU_ITEM_CLASS}
              >
                <CalendarPlus
                  className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span className="truncate">{t.actions.createEvent}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("listing")}
                className={CREATE_MENU_ITEM_CLASS}
              >
                <Compass
                  className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span className="truncate">{t.actions.createListing}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("post")}
                className={CREATE_MENU_ITEM_CLASS}
              >
                <MessageSquarePlus
                  className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span className="truncate">{t.actions.createPost}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("community")}
                className={CREATE_MENU_ITEM_CLASS}
              >
                <Users
                  className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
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
          collapsed ? "items-center px-3" : "px-4",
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
                      "relative flex size-10 items-center justify-center rounded-[8px] transition-colors duration-150",
                      active
                        ? "bg-[#F4F6F9] text-[#17468C] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                        : "text-slate-500 hover:bg-[#F4F6F9]/70 hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#18181B]/70 dark:hover:text-[#FAFAFA]",
                    )}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1/2 left-0 h-5 w-[2px] -translate-y-1/2 rounded-full bg-[#17468C] dark:bg-[#FAFAFA]"
                      />
                    )}
                    <Icon
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    {showUnread && (
                      <span
                        data-testid="sidebar-unread-badge"
                        className="absolute -top-1 -right-1 inline-flex h-5 min-w-5 items-center justify-center rounded-[6px] bg-[#17468C] px-1 text-xs font-medium leading-none tabular-nums text-white ring-2 ring-white dark:bg-[#FAFAFA] dark:text-[#09090B] dark:ring-[#111114]"
                      >
                        {unreadBadgeText}
                      </span>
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
                "group relative flex h-10 items-center justify-between gap-3 rounded-[8px] px-3 text-sm transition-colors duration-150",
                active
                  ? "bg-[#F4F6F9] font-medium text-slate-900 dark:bg-[#18181B] dark:text-[#FAFAFA]"
                  : "font-normal text-slate-600 hover:bg-[#F4F6F9]/70 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-[#18181B]/70 dark:hover:text-[#FAFAFA]",
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 left-0 h-5 w-[2px] -translate-y-1/2 rounded-full bg-[#17468C] dark:bg-[#FAFAFA]"
                />
              )}
              <span className="flex min-w-0 items-center gap-3">
                <Icon
                  className={cn(
                    "size-4 shrink-0 transition-colors duration-150",
                    active
                      ? "text-[#17468C] dark:text-[#FAFAFA]"
                      : "text-slate-500 group-hover:text-slate-900 dark:text-[#85858B] dark:group-hover:text-[#FAFAFA]",
                  )}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span className="truncate">{label}</span>
              </span>
              {showUnread && (
                <span
                  data-testid="sidebar-unread-badge"
                  aria-label={`${visibleUnreadCount} ${t.messages.unreadBadgeLabel}`}
                  className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-[6px] bg-[#17468C] px-1.5 text-xs font-medium leading-none tabular-nums text-white dark:bg-[#FAFAFA] dark:text-[#09090B]"
                >
                  {unreadBadgeText}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Bottom Footer: Language Switcher + Current Student Chip + Attribution */}
      <div
        className={cn(
          "shrink-0 space-y-3 border-t border-slate-900/[0.08] py-4 dark:border-white/[0.08]",
          collapsed ? "flex flex-col items-center px-3" : "px-4",
        )}
      >
        {/* Bilingual Segmented Control (R_outer 10px, P 4px -> R_inner 6px) */}
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={toggleLocale}
                aria-label={t.actions.switchLanguage}
                className="flex size-10 items-center justify-center rounded-[8px] border border-slate-900/[0.08] bg-[#F4F6F9] text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-[#E9EEF5] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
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
            className="grid grid-cols-2 gap-1 rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9] p-1 dark:border-white/[0.08] dark:bg-[#18181B]"
          >
            <button
              type="button"
              onClick={() => setLocale("th")}
              aria-pressed={locale === "th"}
              className={cn(
                "h-8 rounded-[6px] text-xs font-medium transition-colors duration-150",
                locale === "th"
                  ? "bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:shadow-none"
                  : "text-slate-500 hover:text-slate-900 dark:text-[#85858B] dark:hover:text-[#FAFAFA]",
              )}
            >
              ไทย (TH)
            </button>
            <button
              type="button"
              onClick={() => setLocale("en")}
              aria-pressed={locale === "en"}
              className={cn(
                "h-8 rounded-[6px] text-xs font-medium transition-colors duration-150",
                locale === "en"
                  ? "bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:shadow-none"
                  : "text-slate-500 hover:text-slate-900 dark:text-[#85858B] dark:hover:text-[#FAFAFA]",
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
                className="flex size-10 items-center justify-center rounded-[10px] transition-colors duration-150 hover:bg-[#F4F6F9] dark:hover:bg-[#18181B]"
              >
                <Avatar className="size-8 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
                  {avatarSrc && (
                    <AvatarImage src={avatarSrc} alt={displayName} />
                  )}
                  <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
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
            className="flex items-center gap-3 rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9]/60 px-3 py-2 transition-colors duration-150 hover:bg-[#F4F6F9] dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:bg-[#222226]"
          >
            <Avatar className="size-8 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
              {avatarSrc && <AvatarImage src={avatarSrc} alt={displayName} />}
              <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#111114] dark:text-zinc-200">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm leading-5 font-medium text-slate-900 dark:text-[#FAFAFA]">
                {displayName}
              </p>
              <p className="truncate text-xs leading-4 font-normal text-slate-500 dark:text-[#85858B]">
                {facultySubtitle}
              </p>
            </div>
          </Link>
        )}

        {/* Platform Attribution Notice */}
        {!collapsed && (
          <p className="px-1 text-xs leading-4 font-normal text-slate-500 dark:text-[#85858B]">
            {supabaseMode ? t.login.footerNote : t.common.independentDemoNotice}
          </p>
        )}
      </div>
    </aside>
  );
}
