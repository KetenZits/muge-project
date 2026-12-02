import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Fraunces, Inter, Kanit } from "next/font/google";
import { Toaster } from "sonner";
import { ClientProviders } from "@/components/providers";
import { LOCALE_COOKIE_NAME, parseLocale } from "@/lib/locale-cookie";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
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
  weight: ["600", "700"],
  style: ["italic"],
  variable: "--font-display-accent",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MU Connect — Dual-Mode Campus Hub",
  description:
    "Independent student community prototype for Mahidol University students — campus events calendar, cross-faculty interest communities, casual hangouts, and project teams.",
};

const PRELOADER_BOOTSTRAP_SCRIPT = `(function(){try{if(!/(?:^|;\\s*)${LOCALE_COOKIE_NAME}=/.test(document.cookie)){var raw=window.localStorage.getItem("mu-connect-v7-ui");if(raw&&raw.indexOf('"locale":"en"')!==-1){document.cookie="${LOCALE_COOKIE_NAME}=en; path=/; max-age=31536000; samesite=lax";}}}catch(e){}try{if(window.location.pathname!=="/")return;if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;var q=new URLSearchParams(window.location.search);if(q.get("preloader")==="1"||!window.sessionStorage.getItem("mu-connect-v7-preloader-seen")){document.documentElement.dataset.muPreloader="active";}}catch(e){}})();`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const initialLocale = parseLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);

  return (
    <html
      lang={initialLocale}
      suppressHydrationWarning
      className={`${inter.variable} ${kanit.variable} ${fraunces.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: PRELOADER_BOOTSTRAP_SCRIPT }}
        />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        <ClientProviders initialLocale={initialLocale}>
          {children}
        </ClientProviders>
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
