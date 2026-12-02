import type { Metadata } from "next";
import { Fraunces, Inter, Kanit } from "next/font/google";
import { Toaster } from "sonner";
import { ClientProviders } from "@/components/providers";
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

const PRELOADER_BOOTSTRAP_SCRIPT = `(function(){try{if(window.location.pathname!=="/")return;if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;var q=new URLSearchParams(window.location.search);if(q.get("preloader")==="1"||!window.sessionStorage.getItem("mu-connect-v7-preloader-seen")){document.documentElement.dataset.muPreloader="active";}}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="th"
      suppressHydrationWarning
      className={`${inter.variable} ${kanit.variable} ${fraunces.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: PRELOADER_BOOTSTRAP_SCRIPT }}
        />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        <ClientProviders>{children}</ClientProviders>
        <Toaster position="bottom-right" richColors />
      </body>
    </html>
  );
}
