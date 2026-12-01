import {
  CalendarDays,
  Compass,
  MessageCircle,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { TranslationDictionary } from "@/locales";

export type AppSectionKey =
  | "home"
  | "communities"
  | "connect"
  | "messages"
  | "profile";

export interface NavDestination {
  key: AppSectionKey;
  href: string;
  matchPrefix: string;
  icon: LucideIcon;
  accentBgClass: string;
  accentTextClass: string;
  dotClass: string;
}

export const PLACEHOLDER_USER = {
  username: "tester",
  displayName: "Tester",
  initials: "T",
} as const;

export const SECTION_STYLES: Record<
  AppSectionKey,
  {
    accentBgClass: string;
    accentTextClass: string;
    dotClass: string;
  }
> = {
  home: {
    accentBgClass: "bg-[var(--tint-home)]",
    accentTextClass: "text-[var(--accent-home-text)]",
    dotClass: "bg-[var(--accent-home)]",
  },
  communities: {
    accentBgClass: "bg-[var(--tint-communities)]",
    accentTextClass: "text-[var(--accent-communities-text)]",
    dotClass: "bg-[var(--accent-communities)]",
  },
  connect: {
    accentBgClass: "bg-[var(--tint-connect)]",
    accentTextClass: "text-[var(--accent-connect-text)]",
    dotClass: "bg-[var(--accent-connect)]",
  },
  messages: {
    accentBgClass: "bg-[var(--tint-messages)]",
    accentTextClass: "text-[var(--accent-messages-text)]",
    dotClass: "bg-[var(--accent-messages)]",
  },
  profile: {
    accentBgClass: "bg-[var(--tint-profile)]",
    accentTextClass: "text-[var(--accent-profile-text)]",
    dotClass: "bg-[var(--accent-profile)]",
  },
};

export const CORE_NAV_ITEMS: readonly NavDestination[] = [
  {
    key: "home",
    href: "/home",
    matchPrefix: "/home",
    icon: CalendarDays,
    ...SECTION_STYLES.home,
  },
  {
    key: "communities",
    href: "/communities",
    matchPrefix: "/communities",
    icon: Users,
    ...SECTION_STYLES.communities,
  },
  {
    key: "connect",
    href: "/connect",
    matchPrefix: "/connect",
    icon: Compass,
    ...SECTION_STYLES.connect,
  },
  {
    key: "messages",
    href: "/messages",
    matchPrefix: "/messages",
    icon: MessageCircle,
    ...SECTION_STYLES.messages,
  },
  {
    key: "profile",
    href: `/profile/${PLACEHOLDER_USER.username}`,
    matchPrefix: "/profile",
    icon: UserRound,
    ...SECTION_STYLES.profile,
  },
] as const;

export function isNavItemActive(
  pathname: string,
  item: NavDestination,
): boolean {
  return (
    pathname === item.matchPrefix ||
    pathname.startsWith(`${item.matchPrefix}/`)
  );
}

export function getActiveSection(pathname: string): AppSectionKey {
  const matched = CORE_NAV_ITEMS.find((item) =>
    isNavItemActive(pathname, item),
  );
  return matched?.key ?? "home";
}

export function getTopbarTitle(
  pathname: string,
  t: TranslationDictionary,
): string {
  const section = getActiveSection(pathname);
  return t.pages[section].title;
}
