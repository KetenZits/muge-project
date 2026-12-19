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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-900/[0.08] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md dark:border-white/[0.08] dark:bg-[#111114]/95 lg:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5 px-2 pt-0 pb-1">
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
                  "relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-[8px] px-1 pt-2 pb-1 text-center transition-colors duration-150",
                  active
                    ? "text-slate-900 dark:text-[#FAFAFA]"
                    : "text-slate-500 hover:text-slate-900 dark:text-[#85858B] dark:hover:text-[#FAFAFA]",
                )}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 top-0 h-[2px] rounded-full bg-[#17468C] dark:bg-[#FAFAFA]"
                  />
                )}
                <span className="relative flex h-6 w-8 items-center justify-center rounded-[6px]">
                  <Icon
                    className={cn(
                      "size-4",
                      active
                        ? "text-[#17468C] dark:text-[#FAFAFA]"
                        : "text-current",
                    )}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  {showUnread && (
                    <span
                      data-testid="mobile-nav-unread-badge"
                      className="absolute -top-1.5 -right-2 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[6px] bg-[#17468C] px-1 text-xs font-medium leading-none tabular-nums text-white ring-2 ring-white dark:bg-[#FAFAFA] dark:text-[#09090B] dark:ring-[#111114]"
                    >
                      {unreadBadgeText}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "max-w-full truncate text-xs leading-4",
                    active ? "font-medium" : "font-normal",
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
