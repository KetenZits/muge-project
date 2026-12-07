"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslation } from "@/hooks/use-translation";
import { useUnreadCount } from "@/hooks/use-unread-count";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import {
  CORE_NAV_ITEMS,
  PLACEHOLDER_USER,
  isNavItemActive,
} from "./nav-config";

export function MobileBottomNav() {
  const pathname = usePathname();
  const { t, isHydrated } = useTranslation();
  const currentUser = useAuthStore((s) => s.currentUser);
  const { unreadCount } = useUnreadCount();
  const supabaseMode = isSupabaseMode();
  const profileUsername =
    (isHydrated ? currentUser?.username : null) ??
    (supabaseMode ? "" : PLACEHOLDER_USER.username);
  const profileHref = profileUsername
    ? `/profile/${profileUsername}`
    : "/profile";
  const visibleUnreadCount = isHydrated ? unreadCount : 0;
  const unreadBadgeText =
    visibleUnreadCount > 9 ? "9+" : String(visibleUnreadCount);

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md dark:bg-[#0D0D10]/95 lg:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5 px-1 py-1">
        {CORE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(pathname, item);
          const label = t.nav[item.key];
          const href = item.key === "profile" ? profileHref : item.href;
          const showUnread = item.key === "messages" && visibleUnreadCount > 0;

          return (
            <li key={item.key} className="min-w-0">
              <Link
                href={href}
                aria-label={
                  showUnread
                    ? `${label} (${visibleUnreadCount} ${t.messages.unreadBadgeLabel})`
                    : undefined
                }
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-center transition-colors",
                  active
                    ? item.accentTextClass
                    : "text-muted-ink hover:text-ink",
                )}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-0 h-0.5 w-7 rounded-full",
                      item.dotClass,
                    )}
                  />
                )}
                <span
                  className={cn(
                    "relative flex h-7 w-10 items-center justify-center rounded-full transition-colors",
                    active && item.accentBgClass,
                  )}
                >
                  <Icon className="size-[18px]" aria-hidden="true" />
                  {showUnread && (
                    <span
                      data-testid="mobile-nav-unread-badge"
                      className="absolute -top-1 -right-0.5 inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[var(--accent-messages)] px-1 text-[10px] font-bold leading-none tabular-nums text-white ring-2 ring-white dark:bg-white dark:text-zinc-950 dark:ring-[#0D0D10]"
                    >
                      {unreadBadgeText}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "max-w-full truncate text-[11px] leading-tight",
                    active ? "font-semibold" : "font-medium",
                  )}
                >
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
