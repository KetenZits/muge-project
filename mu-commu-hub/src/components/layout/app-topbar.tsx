"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  CalendarPlus,
  Compass,
  Globe,
  LoaderCircle,
  LogOut,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Search,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/shared/brand-logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { isLocalMode, isSupabaseMode } from "@/lib/config/data-mode";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import { PLACEHOLDER_USER, getTopbarTitle } from "./nav-config";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return PLACEHOLDER_USER.initials;
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

const MENU_CONTENT_CLASS =
  "z-50 rounded-[16px] border border-slate-900/[0.08] bg-white p-2 shadow-[0_8px_24px_rgba(15,23,42,0.08)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none";

const MENU_ITEM_CLASS =
  "flex h-10 cursor-pointer items-center gap-3 rounded-[8px] px-3 text-sm font-normal text-slate-800 outline-none transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 focus:bg-[#F4F6F9] focus:text-slate-900 dark:text-zinc-200 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA] dark:focus:bg-[#18181B] dark:focus:text-[#FAFAFA]";

export function AppTopbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { t, locale, toggleLocale, isHydrated } = useTranslation();
  const storedCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const openCreateModal = useUiStore((s) => s.openCreateModal);
  const setSearchPaletteOpen = useUiStore((s) => s.setSearchPaletteOpen);

  const currentUser = useAuthStore((s) => s.currentUser);
  const isLoading = useAuthStore((s) => s.isLoading);
  const resetDemoData = useAuthStore((s) => s.resetDemoData);
  const signOut = useAuthStore((s) => s.signOut);

  const [signingOut, setSigningOut] = useState(false);

  const supabaseMode = isSupabaseMode();
  const localMode = isLocalMode();

  const collapsed = isHydrated ? storedCollapsed : false;
  const activeUser = isHydrated ? currentUser : null;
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

  const handleSignOut = async () => {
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
  };

  const pageTitle = getTopbarTitle(pathname, t);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-1.5 border-b border-slate-900/[0.08] bg-white/95 px-2.5 backdrop-blur-sm dark:border-white/[0.08] dark:bg-[#111114]/95 min-[375px]:gap-2 min-[375px]:px-4 sm:px-6 lg:px-8">
      {/* Left: Desktop Sidebar Toggle / Mobile Emblem + Calm Page Title */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={
                collapsed
                  ? t.actions.expandSidebar
                  : t.actions.collapseSidebar
              }
              aria-expanded={!collapsed}
              className="hidden size-10 shrink-0 items-center justify-center rounded-[10px] text-slate-500 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA] lg:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen
                  className="size-4"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              ) : (
                <PanelLeftClose
                  className="size-4"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={8}>
            {t.actions.toggleSidebar} (⌘B)
          </TooltipContent>
        </Tooltip>

        <Link
          href="/home"
          aria-label="MU Connect"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] min-[375px]:size-10 lg:hidden"
        >
          <BrandLogo size="md" showWordmark={false} />
        </Link>

        <span className="hidden truncate text-base font-medium text-slate-900 dark:text-[#FAFAFA] sm:inline">
          {pageTitle}
        </span>
      </div>

      {/* Right: Search, Theme, Language, Mobile Quick +, User Account Menu */}
      <div className="flex shrink-0 items-center gap-1 min-[375px]:gap-2">
        {/* Desktop Search Trigger */}
        <button
          type="button"
          onClick={() => setSearchPaletteOpen(true)}
          aria-label={t.actions.searchPlaceholder}
          className="hidden h-10 items-center gap-2 rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9] px-3 text-sm font-normal text-slate-500 transition-[background-color,border-color,color] duration-150 hover:border-slate-900/15 hover:bg-white hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B] dark:hover:border-white/[0.16] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA] sm:inline-flex md:min-w-[220px] lg:min-w-[260px]"
        >
          <Search
            className="size-4 shrink-0"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span className="flex-1 truncate text-left">
            {t.actions.searchPlaceholder}
          </span>
          <kbd className="hidden rounded-[6px] border border-slate-900/[0.08] bg-white px-1.5 py-0.5 font-sans text-xs font-medium text-slate-500 dark:border-white/[0.08] dark:bg-[#111114] dark:text-[#85858B] md:inline-block">
            ⌘K
          </kbd>
        </button>

        {/* Mobile Search Icon */}
        <button
          type="button"
          onClick={() => setSearchPaletteOpen(true)}
          aria-label={t.actions.searchPlaceholder}
          className="inline-flex size-9 items-center justify-center rounded-[10px] text-slate-600 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA] min-[375px]:size-10 sm:hidden"
        >
          <Search className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </button>

        {/* Theme Toggle (Light ↔ Obsidian Dark) */}
        <ThemeToggle
          variant="icon"
          data-testid="topbar-theme-toggle"
          className="min-h-9 min-w-9 size-9 rounded-[10px] border-slate-900/[0.08] bg-white text-slate-600 hover:border-slate-900/15 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA] min-[375px]:min-h-10 min-[375px]:min-w-10 min-[375px]:size-10 [&_svg]:size-4 [&_svg]:stroke-[1.5]"
        />

        {/* Language Switcher (TH / EN) */}
        <button
          type="button"
          onClick={toggleLocale}
          aria-label={t.actions.switchLanguage}
          className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-slate-900/[0.08] bg-white px-2 text-xs font-medium text-slate-700 transition-colors duration-150 hover:border-slate-900/15 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/[0.16] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA] min-[375px]:h-10 min-[375px]:gap-2 min-[375px]:px-3"
        >
          <Globe
            className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>{locale.toUpperCase()}</span>
        </button>

        {/* Mobile Quick + Button (< 1024px) */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label={t.actions.create}
              className="inline-flex size-9 items-center justify-center rounded-[10px] bg-[#17468C] text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200 min-[375px]:size-10 lg:hidden"
            >
              <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              className={`w-56 ${MENU_CONTENT_CLASS}`}
            >
              <DropdownMenu.Item
                onSelect={() => openCreateModal("event")}
                className={MENU_ITEM_CLASS}
              >
                <CalendarPlus
                  className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{t.actions.createEvent}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("listing")}
                className={MENU_ITEM_CLASS}
              >
                <Compass
                  className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{t.actions.createListing}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("post")}
                className={MENU_ITEM_CLASS}
              >
                <MessageSquarePlus
                  className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{t.actions.createPost}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("community")}
                className={MENU_ITEM_CLASS}
              >
                <Users
                  className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{t.actions.createCommunity}</span>
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        {/* User Avatar Dropdown Menu */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label={t.common.accountMenuLabel}
              data-testid="topbar-account-trigger"
              className="inline-flex size-9 items-center justify-center rounded-[10px] transition-colors duration-150 hover:bg-[#F4F6F9] dark:hover:bg-[#18181B] min-[375px]:size-10"
            >
              <Avatar className="size-8 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
                {avatarSrc && <AvatarImage src={avatarSrc} alt={displayName} />}
                <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
                  {initials}
                </AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              className={`w-64 ${MENU_CONTENT_CLASS}`}
            >
              <div className="border-b border-slate-900/[0.08] px-3 py-2 dark:border-white/[0.08]">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                  {displayName}
                </p>
                {(username || facultySubtitle) && (
                  <p className="mt-0.5 truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                    {username ? `@${username}` : ""}
                    {username && facultySubtitle ? " · " : ""}
                    {facultySubtitle}
                  </p>
                )}
              </div>
              <div className="py-1">
                <DropdownMenu.Item asChild>
                  <Link href={profileHref} className={MENU_ITEM_CLASS}>
                    <UserRound
                      className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{t.actions.viewProfile}</span>
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={toggleLocale}
                  className={MENU_ITEM_CLASS}
                >
                  <Globe
                    className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{t.actions.switchLanguage}</span>
                </DropdownMenu.Item>
                {localMode && (
                  <DropdownMenu.Item
                    disabled={isLoading}
                    onSelect={() => {
                      void resetDemoData();
                    }}
                    data-testid="reset-demo-data-item"
                    className={`${MENU_ITEM_CLASS} data-[disabled]:pointer-events-none data-[disabled]:opacity-50`}
                  >
                    <RotateCcw
                      className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>
                      {isLoading
                        ? t.actions.resettingDemoData
                        : t.actions.resetDemoData}
                    </span>
                  </DropdownMenu.Item>
                )}
              </div>
              <DropdownMenu.Separator className="my-1 h-px bg-slate-900/[0.08] dark:bg-white/[0.08]" />
              {supabaseMode ? (
                <DropdownMenu.Item
                  disabled={signingOut}
                  onSelect={(event) => {
                    event.preventDefault();
                    void handleSignOut();
                  }}
                  data-testid="topbar-sign-out-item"
                  className="flex h-10 cursor-pointer items-center gap-3 rounded-[8px] px-3 text-sm font-normal text-slate-600 outline-none transition-colors duration-150 hover:bg-rose-50 hover:text-rose-700 focus:bg-rose-50 focus:text-rose-700 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 dark:text-zinc-300 dark:hover:bg-rose-500/12 dark:hover:text-rose-300 dark:focus:bg-rose-500/12 dark:focus:text-rose-300"
                >
                  {signingOut ? (
                    <LoaderCircle
                      className="size-4 shrink-0 animate-spin"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  ) : (
                    <LogOut
                      className="size-4 shrink-0"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {signingOut ? t.actions.signingOut : t.actions.signOut}
                  </span>
                </DropdownMenu.Item>
              ) : (
                <DropdownMenu.Item asChild>
                  <Link
                    href="/login"
                    data-testid="topbar-return-login-item"
                    className={MENU_ITEM_CLASS}
                  >
                    <LogOut
                      className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{t.actions.returnToLogin}</span>
                  </Link>
                </DropdownMenu.Item>
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </header>
  );
}
