"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  ChevronRight,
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
import { BrandLogo } from "@/components/shared/brand-logo";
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
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import { adminService } from "@/services";
import type { AdminSidebarCounts } from "@/services/contracts";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeOpsRequest,
  isOpsCacheFresh,
  useOpsCacheStore,
} from "@/stores/ops-cache-store";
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
  group: "console" | "governance";
  adminOnly?: boolean;
}

const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    key: "overview",
    href: ADMIN_BASE_PATH,
    icon: BarChart3,
    testId: "admin-nav-overview",
    group: "console",
  },
  {
    key: "reports",
    href: `${ADMIN_BASE_PATH}/reports`,
    icon: ShieldAlert,
    testId: "admin-nav-reports",
    group: "console",
  },
  {
    key: "logs",
    href: `${ADMIN_BASE_PATH}/logs`,
    icon: ScrollText,
    testId: "admin-nav-logs",
    group: "console",
  },
  {
    key: "content",
    href: `${ADMIN_BASE_PATH}/content`,
    icon: Database,
    testId: "admin-nav-content",
    group: "console",
  },
  {
    key: "roles",
    href: `${ADMIN_BASE_PATH}/roles`,
    icon: ShieldCheck,
    testId: "admin-nav-roles",
    group: "governance",
    adminOnly: true,
  },
];

const EMPTY_SIDEBAR_COUNTS: AdminSidebarCounts = {
  activeReports: 0,
  urgentReports: 0,
  logs24h: 0,
};

const TOPBAR_CTRL_CLASS =
  "border-zinc-200/90 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/[0.08] dark:bg-[#141419] dark:text-zinc-300 dark:hover:border-white/15 dark:hover:bg-[#1C1C23] dark:hover:text-white";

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
  operatorName,
  operatorUsername,
  avatarSrc,
  onLockConsole,
  onNavigate,
}: {
  pathname: string;
  counts: AdminSidebarCounts;
  operatorRole: UserRole;
  operatorName?: string | null;
  operatorUsername?: string | null;
  avatarSrc?: string | null;
  onLockConsole: () => void;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const consoleNav = ADMIN_NAV_ITEMS.filter((i) => i.group === "console");
  const governanceNav = ADMIN_NAV_ITEMS.filter(
    (i) => i.group === "governance" && (!i.adminOnly || operatorRole === "admin"),
  );

  const renderNavItem = (item: AdminNavItem) => {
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
          "flex min-h-11 items-center justify-between gap-2.5 rounded-[10px] border px-3 py-2 text-[13px] font-medium transition-all duration-200",
          isActive
            ? "border-zinc-900 bg-zinc-950 text-white dark:border-white/[0.09] dark:bg-white/[0.08] dark:text-white dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
            : "border-transparent text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-zinc-100",
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Icon
            className={cn(
              "size-4 shrink-0",
              isActive
                ? "text-white"
                : "text-zinc-400 dark:text-zinc-500",
            )}
            aria-hidden="true"
          />
          <span className="truncate">{t.admin.nav[item.key]}</span>
        </span>

        {item.key === "reports" && counts.activeReports > 0 && (
          <span
            data-testid="admin-nav-reports-badge"
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
              counts.urgentReports > 0
                ? "bg-rose-500/15 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300"
                : isActive
                  ? "bg-white/15 text-white"
                  : "bg-zinc-200/80 text-zinc-700 dark:bg-white/10 dark:text-zinc-200",
            )}
          >
            {counts.urgentReports > 0 && (
              <span className="size-1.5 rounded-full bg-rose-500" aria-hidden="true" />
            )}
            {counts.activeReports}
          </span>
        )}

        {item.key === "logs" && counts.logs24h > 0 && (
          <span
            data-testid="admin-nav-logs-badge"
            className={cn(
              "inline-flex shrink-0 items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
              isActive
                ? "bg-white/15 text-white dark:bg-white dark:text-zinc-950"
                : "bg-zinc-200/80 text-zinc-700 dark:bg-white/[0.08] dark:text-zinc-300",
            )}
          >
            {counts.logs24h}
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="flex h-full flex-col bg-white text-zinc-950 dark:bg-[#0D0D10] dark:text-zinc-100">
      {/* Brand Lockup */}
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-zinc-200/80 px-4 dark:border-white/[0.07]">
        <Link
          href={ADMIN_BASE_PATH}
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400"
        >
          <BrandLogo
            size="sm"
            showWordmark={false}
            wordmark="MU Ops"
            markClassName="size-8.5 rounded-[9px]"
          />
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              MU Ops
            </span>
            {t.admin.brandSubtitle ? (
              <span className="block truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                {t.admin.brandSubtitle}
              </span>
            ) : null}
          </span>
        </Link>

        {onNavigate ? (
          <SheetClose asChild>
            <button
              type="button"
              aria-label={t.admin.closeMenuLabel}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetClose>
        ) : (
          <RoleBadge role={operatorRole} size="sm" />
        )}
      </div>

      {/* Grouped Operations Navigation */}
      <nav
        aria-label={t.admin.brandSubtitle ?? "MU Ops"}
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        <div className="space-y-1">
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-400 dark:text-zinc-500">
            {t.admin.consoleGroupLabel}
          </p>
          {consoleNav.map(renderNavItem)}
        </div>

        {governanceNav.length > 0 && (
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-400 dark:text-zinc-500">
              {t.admin.governanceGroupLabel}
            </p>
            {governanceNav.map(renderNavItem)}
          </div>
        )}
      </nav>

      {/* Bottom Compact Utility Card */}
      <div className="border-t border-zinc-200/80 p-3.5 dark:border-white/[0.07]">
        <div className="rounded-[20px] border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[#141419]">
          <div className="flex items-center gap-2.5">
            <Avatar className="size-8 shrink-0 ring-1 ring-zinc-200 dark:ring-white/10">
              {avatarSrc && (
                <AvatarImage
                  src={avatarSrc}
                  alt={operatorName ?? operatorUsername ?? "Staff"}
                />
              )}
              <AvatarFallback className="bg-zinc-200 text-[11px] font-bold text-zinc-900 dark:bg-white/10 dark:text-zinc-100">
                {getInitials(operatorName ?? operatorUsername ?? "OP")}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <p className="truncate text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  {operatorUsername ? `@${operatorUsername}` : t.admin.localModeTitle}
                </p>
                <RoleBadge
                  role={operatorRole}
                  size="sm"
                  data-testid="admin-sidebar-role-badge"
                />
              </div>
              {t.admin.localModeSubtitle ? (
                <p className="mt-0.5 flex items-center gap-1.5 truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                  <span
                    aria-hidden="true"
                    className="relative flex size-2 shrink-0"
                  >
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/75 opacity-75 motion-reduce:animate-none" />
                    <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                  </span>
                  <span className="truncate">{t.admin.localModeSubtitle}</span>
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-1.5">
            <button
              type="button"
              data-testid="admin-sidebar-lock-btn"
              onClick={() => {
                onNavigate?.();
                onLockConsole();
              }}
              className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[8px] border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/[0.09] dark:bg-[#1C1C23] dark:text-zinc-200 dark:hover:border-white/15 dark:hover:bg-[#24242D] dark:hover:text-white"
            >
              <Lock className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t.admin.rbac.lockConsole}</span>
            </button>

            <Link
              href="/home"
              data-testid="admin-exit-to-app"
              onClick={onNavigate}
              className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[8px] px-3 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-zinc-100"
            >
              <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t.admin.exitToApp}</span>
            </Link>
          </div>
        </div>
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
  const operatorName =
    currentUser?.displayName ?? gate?.gateStatus.displayName ?? null;
  const operatorUsername =
    currentUser?.username ?? gate?.gateStatus.username ?? null;
  const opsUserId = gate?.gateStatus.userId ?? currentUser?.id ?? "u0";
  const canFetchOps =
    isInitialized || (isSupabaseMode() && Boolean(gate?.gateStatus.isUnlocked));

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const cachedSidebarCounts = useOpsCacheStore((s) => s.sidebarCounts);
  const counts: AdminSidebarCounts =
    cachedSidebarCounts && cachedSidebarCounts.userId === opsUserId
      ? cachedSidebarCounts.data
      : EMPTY_SIDEBAR_COUNTS;

  const activeNavKey = pathname.startsWith(`${ADMIN_BASE_PATH}/reports`)
    ? "reports"
    : pathname.startsWith(`${ADMIN_BASE_PATH}/logs`)
      ? "logs"
      : pathname.startsWith(`${ADMIN_BASE_PATH}/content`)
        ? "content"
        : pathname.startsWith(`${ADMIN_BASE_PATH}/roles`)
          ? "roles"
          : "overview";

  useEffect(() => {
    if (!canFetchOps) return;
    // On Overview, `AdminOverviewView` fetches overview stats and populates
    // `sidebarCounts` directly in `useOpsCacheStore`, eliminating duplicate stats calls.
    if (activeNavKey === "overview") return;

    const cached = useOpsCacheStore.getState().sidebarCounts;
    if (isOpsCacheFresh(cached, opsUserId, dataRevision)) return;

    let cancelled = false;
    void (async () => {
      const res = await dedupeOpsRequest(
        `sidebar-counts:${opsUserId}:${dataRevision}`,
        () => adminService.getSidebarCounts(),
      );
      if (cancelled || !res.success) return;
      useOpsCacheStore
        .getState()
        .setSidebarCounts(res.data, opsUserId, dataRevision);
    })();
    return () => {
      cancelled = true;
    };
  }, [canFetchOps, activeNavKey, opsUserId, dataRevision]);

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
      className="ops-console flex min-h-dvh w-full bg-[#F7F7F8] text-zinc-950 dark:bg-[#09090B] dark:text-[#FAFAFA]"
    >
      {/* Desktop Obsidian Carbon Sidebar (>= 1024px) */}
      <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 border-r border-zinc-200/80 dark:border-white/[0.07] lg:block">
        <AdminSidebarBody
          pathname={pathname}
          counts={counts}
          operatorRole={operatorRole}
          operatorName={operatorName}
          operatorUsername={operatorUsername}
          avatarSrc={avatarSrc}
          onLockConsole={handleLock}
        />
      </aside>

      {/* Mobile Slide-Over Drawer (< 1024px) */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="ops-console w-[272px] max-w-[85vw] border-r border-zinc-200/80 bg-white p-0 dark:border-white/[0.08] dark:bg-[#0D0D10]"
        >
          <SheetTitle className="sr-only">
            {t.admin.brandSubtitle ?? "MU Ops"}
          </SheetTitle>
          <SheetDescription className="sr-only">
            {t.admin.directLinkBadge ?? t.admin.breadcrumbRoot}
          </SheetDescription>
          <AdminSidebarBody
            pathname={pathname}
            counts={counts}
            operatorRole={operatorRole}
            operatorName={operatorName}
            operatorUsername={operatorUsername}
            avatarSrc={avatarSrc}
            onLockConsole={handleLock}
            onNavigate={() => setMobileMenuOpen(false)}
          />
        </SheetContent>
      </Sheet>

      {/* Main Workspace */}
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col overflow-x-clip">
        {/* Minimal Breadcrumb Topbar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-zinc-200/80 bg-[#F7F7F8]/90 px-3 backdrop-blur-md dark:border-white/[0.06] dark:bg-[#09090B]/90 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              data-testid="admin-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t.admin.openMenuLabel}
              className={cn(
                "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[10px] border transition-colors lg:hidden",
                TOPBAR_CTRL_CLASS,
              )}
            >
              <Menu className="size-4.5" aria-hidden="true" />
            </button>

            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-1.5 text-sm"
            >
              <Link
                href={ADMIN_BASE_PATH}
                className="hidden shrink-0 font-medium text-zinc-500 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 sm:inline"
              >
                {t.admin.breadcrumbRoot}
              </Link>
              <ChevronRight
                className="hidden size-3.5 shrink-0 text-zinc-400 dark:text-zinc-600 sm:inline"
                aria-hidden="true"
              />
              <span
                aria-hidden="true"
                className="relative flex size-2 shrink-0"
              >
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/75 opacity-75 motion-reduce:animate-none" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
              <h1
                data-testid="admin-topbar-title"
                className="truncate text-sm font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA] sm:text-[15px]"
              >
                {t.admin.nav[activeNavKey]}
              </h1>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              data-testid="admin-refresh-btn"
              onClick={handleRefresh}
              aria-label={t.admin.refreshData}
              title={t.admin.refreshData}
              className={cn(
                "hidden min-h-11 min-w-11 items-center justify-center rounded-[10px] border transition-colors sm:inline-flex",
                TOPBAR_CTRL_CLASS,
              )}
            >
              <RefreshCw
                className={cn(
                  "size-4 shrink-0",
                  refreshing && "animate-spin motion-reduce:animate-none",
                )}
                aria-hidden="true"
              />
            </button>

            <ThemeToggle
              variant="icon"
              data-testid="admin-theme-toggle"
              className={cn("rounded-[10px]", TOPBAR_CTRL_CLASS)}
            />

            <button
              type="button"
              data-testid="admin-locale-toggle"
              onClick={toggleLocale}
              aria-label={t.actions.switchLanguage}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors",
                TOPBAR_CTRL_CLASS,
              )}
            >
              <Globe className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="uppercase">{locale}</span>
            </button>

            <button
              type="button"
              data-testid="admin-lock-console-btn"
              onClick={handleLock}
              aria-label={t.admin.rbac.lockConsole}
              title={t.admin.rbac.lockConsole}
              className={cn(
                "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors",
                TOPBAR_CTRL_CLASS,
              )}
            >
              <Lock className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden xl:inline">{t.admin.rbac.lockConsole}</span>
            </button>

            {operatorUsername && (
              <div className="hidden items-center gap-2 rounded-[10px] border border-zinc-200/90 bg-white py-1 pr-2.5 pl-1.5 dark:border-white/[0.08] dark:bg-[#141419] md:flex">
                <Avatar className="size-7 ring-1 ring-zinc-200 dark:ring-white/10">
                  {avatarSrc && (
                    <AvatarImage
                      src={avatarSrc}
                      alt={operatorName ?? operatorUsername}
                    />
                  )}
                  <AvatarFallback className="bg-zinc-200 text-[10px] font-bold text-zinc-900 dark:bg-white/10 dark:text-zinc-100">
                    {getInitials(operatorName ?? operatorUsername)}
                  </AvatarFallback>
                </Avatar>
                <span className="max-w-[92px] truncate text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  @{operatorUsername}
                </span>
                <RoleBadge
                  role={operatorRole}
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
