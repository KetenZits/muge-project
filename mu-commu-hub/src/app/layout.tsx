import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Fraunces, Inter, Kanit } from "next/font/google";
import { ClientProviders } from "@/components/providers";
import { LOCALE_COOKIE_NAME, parseLocale } from "@/lib/locale-cookie";
import {
  THEME_COOKIE_NAME,
  parseThemePreference,
} from "@/lib/theme-cookie";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const kanit = Kanit({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-kanit",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  style: ["italic"],
  variable: "--font-display-accent",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MU Connect — Dual-Mode Campus Hub",
  description:
    "Independent student community prototype for Mahidol University students — campus events calendar, cross-faculty interest communities, casual hangouts, and project teams.",
};

const PREPAINT_BOOTSTRAP_SCRIPT = `(function(){try{var doc=document.documentElement;var rawUi=null;try{rawUi=window.localStorage.getItem("mu-connect-v7-ui");}catch(e){}if(!/(?:^|;\\s*)${LOCALE_COOKIE_NAME}=/.test(document.cookie)){if(rawUi&&rawUi.indexOf('"locale":"en"')!==-1){document.cookie="${LOCALE_COOKIE_NAME}=en; path=/; max-age=31536000; samesite=lax";doc.lang="en";}}var themeMatch=document.cookie.match(/(?:^|;\\s*)${THEME_COOKIE_NAME}=([^;]+)/);var pref=themeMatch?decodeURIComponent(themeMatch[1]):"";if(pref!=="light"&&pref!=="dark"&&pref!=="system"){if(rawUi&&rawUi.indexOf('"theme":"dark"')!==-1){pref="dark";}else if(rawUi&&rawUi.indexOf('"theme":"system"')!==-1){pref="system";}else{pref="light";}}var sysDark=Boolean(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);var resolved=(pref==="dark"||(pref==="system"&&sysDark))?"dark":"light";if(resolved==="dark"){doc.classList.add("dark");}else{doc.classList.remove("dark");}doc.dataset.theme=resolved;doc.dataset.themePreference=pref;}catch(e){}try{if(window.location.pathname!=="/")return;if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;var q=new URLSearchParams(window.location.search);if(q.get("preloader")==="1"||!window.sessionStorage.getItem("mu-connect-v7-preloader-seen")){document.documentElement.dataset.muPreloader="active";}}catch(e){}})();`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const initialLocale = parseLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const initialTheme = parseThemePreference(
    cookieStore.get(THEME_COOKIE_NAME)?.value,
  );
  const ssrDark = initialTheme === "dark";

  return (
    <html
      lang={initialLocale}
      suppressHydrationWarning
      data-theme={ssrDark ? "dark" : "light"}
      data-theme-preference={initialTheme}
      className={`${inter.variable} ${kanit.variable} ${fraunces.variable}${ssrDark ? " dark" : ""}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: PREPAINT_BOOTSTRAP_SCRIPT }}
        />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        <ClientProviders
          initialLocale={initialLocale}
          initialTheme={initialTheme}
        >
          {children}
        </ClientProviders>
      </body>
    </html>
  );
}
