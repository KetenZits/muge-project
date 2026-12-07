"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { useTranslation } from "@/hooks/use-translation";

const MARQUEE_IMAGES_TOP = [
  "/images/welcome/photo-students.webp",
  "/images/welcome/photo-marketing.webp",
  "/images/welcome/photo-programming.webp",
  "/images/welcome/photo-design.webp",
] as const;

const MARQUEE_IMAGES_BOTTOM = [
  "/images/welcome/photo-pitching.webp",
  "/images/welcome/photo-ai-data.webp",
  "/images/welcome/photo-collaboration.webp",
  "/images/welcome/photo-robotics.webp",
] as const;

interface MarqueeItem {
  label: string;
  image: string;
}

const HALF_TRACK_REPEAT_COUNT = 4; // 4 items × 4 repeats = 16 pills (>3200px per half-track)

function MarqueeHalfTrack({
  items,
  rowKey,
  copyKey,
  ariaHidden = false,
  testId,
}: {
  items: readonly MarqueeItem[];
  rowKey: string;
  copyKey: "a" | "b";
  ariaHidden?: boolean;
  testId: string;
}) {
  const repeated: MarqueeItem[] = [];
  for (let rep = 0; rep < HALF_TRACK_REPEAT_COUNT; rep += 1) {
    for (const item of items) {
      repeated.push(item);
    }
  }

  return (
    <div
      data-testid={testId}
      aria-hidden={ariaHidden || undefined}
      className="flex shrink-0 items-center"
    >
      {repeated.map((item, idx) => (
        <div
          key={`${rowKey}-${copyKey}-${idx}-${item.label}`}
          className="mr-4 flex shrink-0 items-center gap-3 rounded-[16px] border border-white/15 bg-white/8 px-3 py-2 backdrop-blur-xs dark:border-white/[0.08] dark:bg-[#141418]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.image}
            alt={ariaHidden ? "" : item.label}
            loading="lazy"
            className="size-10 shrink-0 rounded-[8px] object-cover"
          />
          <span className="whitespace-nowrap pr-2 text-sm font-bold tracking-wide text-white">
            {item.label}
          </span>
        </div>
      ))}
    </div>
  );
}

export function ShowcaseMarqueeSection() {
  const { t } = useTranslation();

  const spotlights = [
    {
      key: "badminton",
      image: "/images/welcome/photo-students.webp",
      tagClass:
        "bg-mode-casual text-white dark:bg-[#18181B]/90 dark:text-zinc-100 dark:ring-1 dark:ring-white/15",
      data: t.welcome.showcase.spotlights.badminton,
    },
    {
      key: "artJam",
      image: "/images/welcome/photo-design.webp",
      tagClass:
        "bg-brand-yellow text-[#0B1F3A] dark:bg-white dark:text-zinc-950",
      data: t.welcome.showcase.spotlights.artJam,
    },
    {
      key: "hackathon",
      image: "/images/welcome/photo-collaboration.webp",
      tagClass:
        "bg-mode-serious text-white dark:bg-[#18181B]/90 dark:text-zinc-100 dark:ring-1 dark:ring-white/15",
      data: t.welcome.showcase.spotlights.hackathon,
    },
  ];

  const topItems: MarqueeItem[] = t.welcome.showcase.marqueeTop.map(
    (label, idx) => ({
      label,
      image: MARQUEE_IMAGES_TOP[idx],
    }),
  );

  const bottomItems: MarqueeItem[] = t.welcome.showcase.marqueeBottom.map(
    (label, idx) => ({
      label,
      image: MARQUEE_IMAGES_BOTTOM[idx],
    }),
  );

  return (
    <section
      data-testid="welcome-beat-showcase"
      className="welcome-blueprint-grid w-full overflow-x-clip"
    >
      {/* Centered Brand Lockup Transition on Grid Canvas */}
      <div className="mx-auto flex max-w-4xl flex-col items-center px-4 py-16 text-center sm:px-6 sm:py-20">
        <BrandLogo
          size="lg"
          showWordmark={false}
          markClassName="size-16 rounded-2xl shadow-[0_16px_36px_-14px_rgba(23,70,140,0.65)] dark:shadow-[0_16px_36px_-14px_rgba(0,0,0,0.85)]"
        />
        <h2 className="mt-5 text-3xl font-bold tracking-[-0.03em] text-brand-blue dark:text-[#FAFAFA] sm:text-5xl">
          MU <span className="text-[#0B1F3A] dark:text-zinc-400">Connect</span>
        </h2>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-zinc-400 sm:text-base">
          {t.welcome.showcase.lockupSubtitle}
        </p>
      </div>

      {/* Deep Navy / Obsidian Showcase Stage: 3 Spotlights + Full-Bleed Dual-Row Seamless Marquee */}
      <div className="welcome-navy-grid w-full rounded-t-[32px] pt-16 pb-16 text-white sm:rounded-t-[48px] sm:pt-20 sm:pb-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <h3 className="text-center text-xl font-bold tracking-tight text-white sm:text-2xl">
            {t.welcome.showcase.featuredHeading}
          </h3>

          {/* 3 Highlighted Activity Spotlight Cards */}
          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            {spotlights.map((item) => (
              <article
                key={item.key}
                data-testid={`showcase-spotlight-${item.key}`}
                className="group relative overflow-hidden rounded-[20px] border border-white/15 bg-slate-900 dark:border-white/[0.09] dark:bg-[#121216]"
              >
                <div className="aspect-[16/10] w-full overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.image}
                    alt={item.data.label}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-[#0B1F3A]/95 via-[#0B1F3A]/45 to-transparent p-5 dark:from-black/95 dark:via-black/50">
                  <div>
                    <span
                      className={`inline-flex rounded-full px-3 py-1 text-[11px] font-bold ${item.tagClass}`}
                    >
                      {item.data.tag}
                    </span>
                  </div>
                  <div>
                    <p className="text-lg font-bold tracking-tight text-white">
                      {item.data.label}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-200 dark:text-zinc-300">
                      {item.data.subtitle}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>

        {/* Full-Bleed Edge-to-Edge Dual-Row Seamless Infinite Marquee */}
        <div
          data-testid="showcase-marquee-rows"
          className="welcome-marquee-wrapper relative mt-12 w-full space-y-4 overflow-hidden py-1"
        >
          {/* Left & Right Edge-Fade Masks */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-[#0B1F3A] to-transparent dark:from-[#0D0D10] sm:w-24 lg:w-32"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-[#0B1F3A] to-transparent dark:from-[#0D0D10] sm:w-24 lg:w-32"
          />

          {/* Row 1: Continuous Leftward Strip */}
          <div className="w-full overflow-hidden">
            <div
              data-testid="marquee-strip-top"
              className="welcome-marquee-strip-left"
            >
              <MarqueeHalfTrack
                items={topItems}
                rowKey="top"
                copyKey="a"
                testId="marquee-row-1-half-a"
              />
              <MarqueeHalfTrack
                items={topItems}
                rowKey="top"
                copyKey="b"
                ariaHidden
                testId="marquee-row-1-half-b"
              />
            </div>
          </div>

          {/* Row 2: Continuous Rightward Strip */}
          <div className="w-full overflow-hidden">
            <div
              data-testid="marquee-strip-bottom"
              className="welcome-marquee-strip-right"
            >
              <MarqueeHalfTrack
                items={bottomItems}
                rowKey="bottom"
                copyKey="a"
                testId="marquee-row-2-half-a"
              />
              <MarqueeHalfTrack
                items={bottomItems}
                rowKey="bottom"
                copyKey="b"
                ariaHidden
                testId="marquee-row-2-half-b"
              />
            </div>
          </div>
        </div>

        {/* Centered Pill CTA */}
        <div className="mt-12 flex justify-center px-4">
          <Link
            href="/login"
            data-testid="showcase-cta-explore"
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-yellow px-7 text-sm font-bold text-[#0B1F3A] shadow-lg transition-colors hover:bg-[#fbcc4d] dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 sm:text-base"
          >
            <span>{t.welcome.showcase.ctaButton}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
