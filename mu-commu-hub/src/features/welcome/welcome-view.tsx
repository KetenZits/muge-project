"use client";

import "./welcome.css";
import { DotMatrixSection } from "./components/dot-matrix-section";
import { FinalCtaFooterSection } from "./components/final-cta-footer-section";
import { HeroSection } from "./components/hero-section";
import { JourneySection } from "./components/journey-section";
import { PillarsSection } from "./components/pillars-section";
import { ShowcaseMarqueeSection } from "./components/showcase-marquee-section";
import { WelcomeNavbar } from "./components/welcome-navbar";
import { WelcomePreloader } from "./components/welcome-preloader";

export function WelcomeView() {
  return (
    <div
      data-testid="welcome-page"
      className="min-h-dvh w-full overflow-x-clip bg-[#F8FAFC] text-ink dark:bg-[#070D19]"
    >
      <WelcomePreloader />
      <WelcomeNavbar />
      <main id="main-content" tabIndex={-1} className="outline-none">
        <HeroSection />
        <div data-below-fold-sections="">
          <JourneySection />
          <PillarsSection />
          <DotMatrixSection />
          <ShowcaseMarqueeSection />
          <FinalCtaFooterSection />
        </div>
      </main>
    </div>
  );
}
