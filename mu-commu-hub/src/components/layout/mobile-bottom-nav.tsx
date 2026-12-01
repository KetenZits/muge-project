"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { CORE_NAV_ITEMS, isNavItemActive } from "./nav-config";

export function MobileBottomNav() {
  const pathname = usePathname();
  const { t } = useTranslation();

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5 px-1 py-1">
        {CORE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(pathname, item);
          const label = t.nav[item.key];

          return (
            <li key={item.key} className="min-w-0">
              <Link
                href={item.href}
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
                    "flex h-7 w-10 items-center justify-center rounded-full transition-colors",
                    active && item.accentBgClass,
                  )}
                >
                  <Icon className="size-[18px]" aria-hidden="true" />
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
