"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  Database,
  Globe,
  Lock,
  Menu,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { adminService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { UserRole } from "@/types";
import { useAdminGate } from "./admin-access-gate";
import { RoleBadge } from "./role-badge";

export const ADMIN_BASE_PATH = "/wingardiumleviosa";

interface AdminNavItem {
  key: "overview" | "reports" | "logs" | "content" | "roles";
  href: string;
  icon: LucideIcon;
  testId: string;
  adminOnly?: boolean;
}

const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    key: "overview",
    href: ADMIN_BASE_PATH,
    icon: BarChart3,
    testId: "admin-nav-overview",
  },
  {
    key: "reports",
    href: `${ADMIN_BASE_PATH}/reports`,
    icon: ShieldAlert,
    testId: "admin-nav-reports",
  },
  {
    key: "logs",
    href: `${ADMIN_BASE_PATH}/logs`,
    icon: ScrollText,
    testId: "admin-nav-logs",
  },
  {
    key: "content",
    href: `${ADMIN_BASE_PATH}/content`,
    icon: Database,
    testId: "admin-nav-content",
  },
  {
    key: "roles",
    href: `${ADMIN_BASE_PATH}/roles`,
    icon: ShieldCheck,
    testId: "admin-nav-roles",
    adminOnly: true,
  },
];

interface SidebarCounts {
  activeReports: number;
  urgentReports: number;
  logs24h: number;
}

function getInitials(name?: string): string {
  if (!name) return "OP";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function AdminSidebarBody({
  pathname,
  counts,
  operatorRole,
  operatorUsername,
  onLockConsole,
  onNavigate,
}: {
  pathname: string;
  counts: SidebarCounts;
  operatorRole: UserRole;
  operatorUsername?: string | null;
  onLockConsole: () => void;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const visibleNavItems = ADMIN_NAV_ITEMS.filter(
    (item) => !item.adminOnly || operatorRole === "admin",
  );

  return (
    <div className="flex h-full flex-col bg-[#0B1F3A] text-slate-100">
      {/* Brand Lockup */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-4">
        <Link
          href={ADMIN_BASE_PATH}
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5BA18]"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#17468C] text-base font-bold text-white shadow-xs ring-1 ring-white/15">
            M<span className="text-[#F5BA18]">·</span>
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold tracking-tight text-white">
              MU Connect
            </span>
            <span className="block truncate text-[11px] font-medium text-slate-300">
              {t.admin.brandSubtitle}
            </span>
          </span>
        </Link>

        {onNavigate && (
          <SheetClose asChild>
            <button
              type="button"
              aria-label={t.admin.closeMenuLabel}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetClose>
        )}
      </div>

      {/* Direct-Link Pill */}
      <div className="px-5 pt-4 pb-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/6 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
          <ShieldCheck className="size-3.5 text-[#F5BA18]" aria-hidden="true" />
          <span>{t.admin.directLinkBadge}</span>
        </span>
      </div>

      {/* Primary Operations Navigation */}
      <nav
        aria-label={t.admin.brandSubtitle}
        className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3"
      >
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === ADMIN_BASE_PATH
              ? pathname === ADMIN_BASE_PATH
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.key}
              href={item.href}
              data-testid={item.testId}
              aria-current={isActive ? "page" : undefined}
              onClick={onNavigate}
              className={cn(
                "flex min-h-11 items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "border border-white/15 bg-white/12 font-semibold text-white shadow-2xs"
                  : "border border-transparent text-slate-300 hover:bg-white/6 hover:text-white",
              )}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    isActive ? "text-[#F5BA18]" : "text-slate-400",
                  )}
                  aria-hidden="true"
                />
                <span className="truncate">{t.admin.nav[item.key]}</span>
              </span>

              {item.key === "reports" && counts.activeReports > 0 && (
                <span
                  data-testid="admin-nav-reports-badge"
                  className={cn(
                    "inline-flex shrink-0 items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                    counts.urgentReports > 0
                      ? "bg-rose-500 text-white"
                      : "bg-amber-400 text-[#0B1F3A]",
                  )}
                >
                  {counts.activeReports}
                </span>
              )}

              {item.key === "logs" && counts.logs24h > 0 && (
                <span
                  data-testid="admin-nav-logs-badge"
                  className="inline-flex shrink-0 items-center justify-center rounded-full bg-white/12 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-200"
                >
                  {counts.logs24h}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Footer: Verified Role Card, Lock Console & One-Way Exit to Campus App */}
      <div className="space-y-2.5 border-t border-white/10 p-4">
        <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-emerald-400"
              />
              <p className="truncate text-xs font-semibold text-white">
                {operatorUsername ? `@${operatorUsername}` : t.admin.localModeTitle}
              </p>
            </div>
            <RoleBadge
              role={operatorRole}
              surface="dark"
              size="sm"
              data-testid="admin-sidebar-role-badge"
            />
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300/90">
            {t.admin.localModeSubtitle}
          </p>
        </div>

        <button
          type="button"
          data-testid="admin-sidebar-lock-btn"
          onClick={() => {
            onNavigate?.();
            onLockConsole();
          }}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-amber-300/25 bg-amber-400/12 px-3 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/20"
        >
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{t.admin.rbac.lockConsole}</span>
        </button>

        <Link
          href="/home"
          data-testid="admin-exit-to-app"
          onClick={onNavigate}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/8 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/15"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{t.admin.exitToApp}</span>
        </Link>
      </div>
    </div>
  );
}

/**
 * Isolated Operations Console Layout mounted exclusively under `/wingardiumleviosa`.
 * Never mounts student `AppShell`, never exposes admin links inside the student app,
 * and strictly consumes `adminService` via the Service Layer.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t, locale, toggleLocale } = useTranslation();
  const gate = useAdminGate();
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const currentUser = useAuthStore((s) => s.currentUser);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const avatarSrc = useMediaUrl(currentUser?.avatarUrl);

  const operatorRole: UserRole =
    gate?.gateStatus.role ?? currentUser?.role ?? "user";

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [counts, setCounts] = useState<SidebarCounts>({
    activeReports: 0,
    urgentReports: 0,
    logs24h: 0,
  });

  useEffect(() => {
    if (!isInitialized) return;
    let cancelled = false;
    void (async () => {
      const res = await adminService.getOverviewStats(7);
      if (cancelled || !res.success) return;
      setCounts({
        activeReports: res.data.reports.open + res.data.reports.investigating,
        urgentReports: res.data.reports.highOrCriticalOpen,
        logs24h: res.data.logs.last24h,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [isInitialized, dataRevision]);

  const activeNavKey = pathname.startsWith(`${ADMIN_BASE_PATH}/reports`)
    ? "reports"
    : pathname.startsWith(`${ADMIN_BASE_PATH}/logs`)
      ? "logs"
      : pathname.startsWith(`${ADMIN_BASE_PATH}/content`)
        ? "content"
        : pathname.startsWith(`${ADMIN_BASE_PATH}/roles`)
          ? "roles"
          : "overview";

  const handleRefresh = () => {
    setRefreshing(true);
    bumpDataRevision();
    window.setTimeout(() => setRefreshing(false), 450);
  };

  const handleLock = () => {
    if (gate) {
      void gate.lockConsole();
    } else {
      void adminService.lockConsole().then(() => bumpDataRevision());
    }
  };

  return (
    <div
      data-testid="admin-shell"
      className="flex min-h-dvh w-full bg-[#F4F7FB] text-slate-900 dark:bg-[#070D19] dark:text-slate-100"
    >
      {/* Desktop Deep Navy Sidebar (>= 1024px) */}
      <aside className="sticky top-0 hidden h-dvh w-[252px] shrink-0 dark:border-r dark:border-[#1E2D45] lg:block">
        <AdminSidebarBody
          pathname={pathname}
          counts={counts}
          operatorRole={operatorRole}
          operatorUsername={currentUser?.username}
          onLockConsole={handleLock}
        />
      </aside>

      {/* Mobile Slide-Over Drawer (< 1024px) */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="w-[272px] max-w-[85vw] border-r border-white/10 bg-[#0B1F3A] p-0"
        >
          <SheetTitle className="sr-only">{t.admin.brandSubtitle}</SheetTitle>
          <SheetDescription className="sr-only">
            {t.admin.directLinkBadge}
          </SheetDescription>
          <AdminSidebarBody
            pathname={pathname}
            counts={counts}
            operatorRole={operatorRole}
            operatorUsername={currentUser?.username}
            onLockConsole={handleLock}
            onNavigate={() => setMobileMenuOpen(false)}
          />
        </SheetContent>
      </Sheet>

      {/* Main Content Area */}
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col overflow-x-clip">
        {/* Sticky Admin Topbar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white/95 px-4 backdrop-blur-xs dark:border-[#1F2E4A] dark:bg-[#0F172A]/95 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              data-testid="admin-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t.admin.openMenuLabel}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-200 dark:hover:bg-[#1E2D4D] lg:hidden"
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>

            <div className="min-w-0">
              <h1
                data-testid="admin-topbar-title"
                className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-lg"
              >
                {t.admin.nav[activeNavKey]}
              </h1>
              <p className="hidden items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 sm:flex">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-emerald-500"
                />
                <span>{t.admin.liveTelemetryBadge}</span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-testid="admin-refresh-btn"
              onClick={handleRefresh}
              aria-label={t.admin.refreshData}
              title={t.admin.refreshData}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-[#17468C]/35 hover:bg-[#EEF4FC] hover:text-[#17468C] dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-200 dark:hover:border-[#60A5FA]/45 dark:hover:bg-[#17468C]/35 dark:hover:text-[#93C5FD]"
            >
              <RefreshCw
                className={cn(
                  "size-4 shrink-0",
                  refreshing && "animate-spin motion-reduce:animate-none",
                )}
                aria-hidden="true"
              />
              <span className="hidden xl:inline">
                {refreshing ? t.admin.refreshing : t.admin.refreshData}
              </span>
            </button>

            <button
              type="button"
              data-testid="admin-lock-console-btn"
              onClick={handleLock}
              aria-label={t.admin.rbac.lockConsole}
              title={t.admin.rbac.lockConsole}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-900 transition-colors hover:border-amber-300 hover:bg-amber-100 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:border-amber-400/50 dark:hover:bg-amber-500/25"
            >
              <Lock className="size-4 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">
                {t.admin.rbac.lockConsole}
              </span>
            </button>

            <ThemeToggle
              variant="icon"
              data-testid="admin-theme-toggle"
            />

            <button
              type="button"
              data-testid="admin-locale-toggle"
              onClick={toggleLocale}
              aria-label={t.actions.switchLanguage}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-[#17468C]/35 hover:bg-[#EEF4FC] hover:text-[#17468C] dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-200 dark:hover:border-[#60A5FA]/45 dark:hover:bg-[#17468C]/35 dark:hover:text-[#93C5FD]"
            >
              <Globe className="size-4 shrink-0" aria-hidden="true" />
              <span className="uppercase">{locale}</span>
            </button>

            {currentUser && (
              <div className="hidden items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-1 pr-2.5 pl-1.5 dark:border-[#1F2E4A] dark:bg-[#17223B] sm:flex">
                <Avatar className="size-8 ring-1 ring-slate-200 dark:ring-[#2A3B5C]">
                  {avatarSrc && (
                    <AvatarImage
                      src={avatarSrc}
                      alt={currentUser.displayName}
                    />
                  )}
                  <AvatarFallback className="bg-[#EEF4FC] text-[11px] font-bold text-[#17468C] dark:bg-[#17468C]/40 dark:text-[#93C5FD]">
                    {getInitials(currentUser.displayName)}
                  </AvatarFallback>
                </Avatar>
                <span className="max-w-[100px] truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                  @{currentUser.username}
                </span>
                <RoleBadge
                  role={operatorRole}
                  surface="light"
                  size="sm"
                  data-testid="admin-topbar-role-badge"
                />
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main
          id="admin-main"
          className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
