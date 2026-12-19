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
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import {
  PLACEHOLDER_USER,
  SECTION_STYLES,
  getActiveSection,
  getTopbarTitle,
} from "./nav-config";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return PLACEHOLDER_USER.initials;
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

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

  const activeSection = getActiveSection(pathname);
  const sectionStyle = SECTION_STYLES[activeSection];
  const pageTitle = getTopbarTitle(pathname, t);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-white/95 px-2.5 backdrop-blur-sm dark:bg-[#0D0D10]/95 sm:px-6 lg:px-8">
      {/* Left: Desktop Sidebar Toggle / Mobile Monogram + Dynamic Page Title */}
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
              className="hidden min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted-ink transition-colors hover:bg-canvas hover:text-ink lg:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="size-5" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="size-5" aria-hidden="true" />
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
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl lg:hidden"
        >
          <BrandLogo size="md" showWordmark={false} />
        </Link>

        <div className="hidden min-w-0 items-center gap-2 sm:flex">
          <span
            aria-hidden="true"
            className={cn(
              "size-2.5 shrink-0 rounded-full",
              sectionStyle.dotClass,
            )}
          />
          <span className="truncate text-base font-semibold tracking-tight text-ink sm:text-lg">
            {pageTitle}
          </span>
        </div>
      </div>

      {/* Right: Search, Language Toggle, Mobile Quick +, User Account Menu */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {/* Desktop Search Pill */}
        <button
          type="button"
          onClick={() => setSearchPaletteOpen(true)}
          aria-label={t.actions.searchPlaceholder}
          className="hidden min-h-11 items-center gap-2.5 rounded-xl border border-border-subtle bg-canvas px-3.5 text-sm text-muted-ink transition-colors hover:border-brand-blue/35 hover:bg-surface-card hover:text-ink sm:inline-flex md:min-w-[230px] lg:min-w-[260px]"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate text-left">
            {t.actions.searchPlaceholder}
          </span>
          <kbd className="hidden rounded-md border border-border-subtle bg-surface-card px-1.5 py-0.5 font-sans text-[11px] font-semibold text-muted-ink md:inline-block">
            ⌘K
          </kbd>
        </button>

        {/* Mobile Search Icon */}
        <button
          type="button"
          onClick={() => setSearchPaletteOpen(true)}
          aria-label={t.actions.searchPlaceholder}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-muted-ink transition-colors hover:bg-canvas hover:text-ink sm:hidden"
        >
          <Search className="size-5" aria-hidden="true" />
        </button>

        {/* Theme Toggle (Light ↔ Dark) */}
        <ThemeToggle variant="icon" data-testid="topbar-theme-toggle" />

        {/* Language Switcher (TH / EN) */}
        <button
          type="button"
          onClick={toggleLocale}
          aria-label={t.actions.switchLanguage}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-card px-2.5 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/35 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-white/[0.09] dark:bg-[#141418] dark:text-zinc-200 dark:hover:border-white/20 dark:hover:bg-[#1E1E24] dark:hover:text-white sm:px-3"
        >
          <Globe className="size-4 shrink-0" aria-hidden="true" />
          <span>{locale.toUpperCase()}</span>
        </button>

        {/* Mobile Quick + Button (< 1024px) */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label={t.actions.create}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-brand-blue text-white transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 lg:hidden"
            >
              <Plus className="size-5" aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              className="z-50 w-56 rounded-[16px] border border-border-subtle bg-surface-card p-1.5 shadow-lg dark:bg-[#141418]"
            >
              <DropdownMenu.Item
                onSelect={() => openCreateModal("event")}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-brand-blue-tint hover:text-brand-blue focus:bg-brand-blue-tint focus:text-brand-blue dark:hover:bg-white/[0.08] dark:hover:text-white dark:focus:bg-white/[0.08] dark:focus:text-white"
              >
                <CalendarPlus className="size-4 shrink-0" aria-hidden="true" />
                <span>{t.actions.createEvent}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("listing")}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-[var(--tint-connect)] hover:text-[var(--accent-connect-text)] focus:bg-[var(--tint-connect)] focus:text-[var(--accent-connect-text)] dark:hover:bg-white/[0.08] dark:hover:text-white dark:focus:bg-white/[0.08] dark:focus:text-white"
              >
                <Compass className="size-4 shrink-0" aria-hidden="true" />
                <span>{t.actions.createListing}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("post")}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-[var(--tint-communities)] hover:text-[var(--accent-communities-text)] focus:bg-[var(--tint-communities)] focus:text-[var(--accent-communities-text)] dark:hover:bg-white/[0.08] dark:hover:text-white dark:focus:bg-white/[0.08] dark:focus:text-white"
              >
                <MessageSquarePlus
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{t.actions.createPost}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => openCreateModal("community")}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-[var(--tint-communities)] hover:text-[var(--accent-communities-text)] focus:bg-[var(--tint-communities)] focus:text-[var(--accent-communities-text)] dark:hover:bg-white/[0.08] dark:hover:text-white dark:focus:bg-white/[0.08] dark:focus:text-white"
              >
                <Users className="size-4 shrink-0" aria-hidden="true" />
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
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl transition-colors hover:bg-canvas"
            >
              <Avatar size="default">
                {avatarSrc && <AvatarImage src={avatarSrc} alt={displayName} />}
                <AvatarFallback className="bg-brand-blue-tint font-semibold text-brand-blue dark:bg-white/[0.10] dark:text-zinc-100">
                  {initials}
                </AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              className="z-50 w-64 rounded-[16px] border border-border-subtle bg-surface-card p-1.5 shadow-lg dark:bg-[#141418]"
            >
              <div className="border-b border-border-subtle px-3 py-2.5">
                <p className="truncate text-sm font-semibold text-ink">
                  {displayName}
                </p>
                {(username || facultySubtitle) && (
                  <p className="truncate text-xs text-muted-ink">
                    {username ? `@${username}` : ""}
                    {username && facultySubtitle ? " · " : ""}
                    {facultySubtitle}
                  </p>
                )}
              </div>
              <div className="py-1">
                <DropdownMenu.Item asChild>
                  <Link
                    href={profileHref}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-canvas focus:bg-canvas"
                  >
                    <UserRound
                      className="size-4 shrink-0 text-muted-ink"
                      aria-hidden="true"
                    />
                    <span>{t.actions.viewProfile}</span>
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={toggleLocale}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-canvas focus:bg-canvas"
                >
                  <Globe
                    className="size-4 shrink-0 text-muted-ink"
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
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-ink outline-none hover:bg-canvas focus:bg-canvas data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
                  >
                    <RotateCcw
                      className="size-4 shrink-0 text-muted-ink"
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
              <DropdownMenu.Separator className="my-1 h-px bg-border-subtle" />
              {supabaseMode ? (
                <DropdownMenu.Item
                  disabled={signingOut}
                  onSelect={(event) => {
                    event.preventDefault();
                    void handleSignOut();
                  }}
                  data-testid="topbar-sign-out-item"
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-muted-ink outline-none hover:bg-destructive/8 hover:text-destructive focus:bg-destructive/8 focus:text-destructive data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
                >
                  {signingOut ? (
                    <LoaderCircle
                      className="size-4 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <LogOut className="size-4 shrink-0" aria-hidden="true" />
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
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-sm font-medium text-muted-ink outline-none hover:bg-canvas hover:text-ink focus:bg-canvas focus:text-ink"
                  >
                    <LogOut className="size-4 shrink-0" aria-hidden="true" />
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
