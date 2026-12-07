"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Compass, Sparkles, Target } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { usePrefersReducedMotion } from "../use-reduced-motion";

gsap.registerPlugin(ScrollTrigger);

export function PillarsSection() {
  const { t } = useTranslation();
  const prefersReducedMotion = usePrefersReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || prefersReducedMotion) return;

    const ctx = gsap.context(() => {
      const rows = gsap.utils.toArray<HTMLElement>("[data-pillar-row]");
      rows.forEach((row, index) => {
        gsap.from(row, {
          y: 28,
          opacity: 0,
          duration: 0.65,
          delay: index * 0.08,
          ease: "power3.out",
          immediateRender: false,
          scrollTrigger: {
            trigger: row,
            start: "top 88%",
            once: true,
          },
        });
      });
    }, section);

    return () => ctx.revert();
  }, [prefersReducedMotion]);

  const pillars = [
    {
      key: "casual",
      title: t.welcome.pillars.casual.title,
      subtitle: t.welcome.pillars.casual.subtitle,
      tags: t.welcome.pillars.casual.tags,
      icon: Sparkles,
      badgeBg: "bg-mode-casual dark:bg-[#18181B] dark:ring-1 dark:ring-white/15",
      badgeIconClass: "text-white",
    },
    {
      key: "serious",
      title: t.welcome.pillars.serious.title,
      subtitle: t.welcome.pillars.serious.subtitle,
      tags: t.welcome.pillars.serious.tags,
      icon: Target,
      badgeBg: "bg-mode-serious dark:bg-[#18181B] dark:ring-1 dark:ring-white/15",
      badgeIconClass: "text-white",
    },
    {
      key: "network",
      title: t.welcome.pillars.network.title,
      subtitle: t.welcome.pillars.network.subtitle,
      tags: t.welcome.pillars.network.tags,
      icon: Compass,
      badgeBg: "bg-brand-yellow dark:bg-white",
      badgeIconClass: "text-[#0B1F3A] dark:text-zinc-950",
    },
  ];

  return (
    <section
      id="pillars"
      ref={sectionRef}
      data-testid="welcome-beat-pillars"
      className="welcome-blueprint-grid pt-4"
    >
      <div className="welcome-navy-grid rounded-t-[32px] px-4 py-16 text-white sm:rounded-t-[48px] sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-semibold text-brand-yellow dark:text-zinc-400">
              {t.welcome.pillars.leadLabel}
            </p>
            <h2 className="text-balance text-3xl font-bold tracking-[-0.03em] text-white sm:text-4xl lg:text-5xl">
              {t.welcome.pillars.heading}
            </h2>
            <p className="text-base leading-relaxed text-slate-300 dark:text-zinc-400 sm:text-lg">
              {t.welcome.pillars.subheading}
            </p>
          </div>

          <div className="mt-12 divide-y divide-white/15 border-y border-white/15 dark:divide-white/[0.08] dark:border-white/[0.08] sm:mt-16">
            {pillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.key}
                  data-pillar-row=""
                  data-testid={`pillar-row-${pillar.key}`}
                  className="flex flex-col justify-between gap-6 py-8 sm:flex-row sm:items-center sm:py-10"
                >
                  <div className="max-w-2xl space-y-2.5">
                    <h3 className="text-2xl font-bold tracking-[-0.025em] text-white sm:text-3xl lg:text-[40px] lg:leading-[1.12]">
                      {pillar.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
                      {pillar.subtitle}
                    </p>
                    <p className="pt-1 text-xs font-semibold tracking-wide text-slate-200/90">
                      {pillar.tags}
                    </p>
                  </div>

                  <div
                    className={`flex size-16 shrink-0 items-center justify-center rounded-full shadow-lg sm:size-20 ${pillar.badgeBg} ${pillar.badgeIconClass}`}
                  >
                    <Icon className="size-8 sm:size-9" aria-hidden="true" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
