"use client";

import "./welcome.css";
import { DotMatrixSection } from "./components/dot-matrix-section";
import { FinalCtaFooterSection } from "./components/final-cta-footer-section";
import { HeroSection } from "./components/hero-section";
import { JourneySection } from "./components/journey-section";
import { PillarsSection } from "./components/pillars-section";
import { ShowcaseMarqueeSection } from "./components/showcase-marquee-section";
import { WelcomeNavbar } from "./components/welcome-navbar";

export function WelcomeView() {
  return (
    <div
      data-testid="welcome-page"
      className="min-h-dvh w-full overflow-x-clip bg-[#F8FAFC] text-ink"
    >
      <WelcomeNavbar />
      <main id="main-content" tabIndex={-1} className="outline-none">
        <HeroSection />
        <JourneySection />
        <PillarsSection />
        <DotMatrixSection />
        <ShowcaseMarqueeSection />
        <FinalCtaFooterSection />
      </main>
    </div>
  );
}
