import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3464;
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function waitForServer(url, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry until server listens
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(PORT),
  ],
  { stdio: ["ignore", "pipe", "pipe"] },
);

let browser;
try {
  await waitForServer(`${BASE_URL}/`);

  const executablePaths = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  ].filter(Boolean);

  let launchError;
  for (const executablePath of [undefined, ...executablePaths]) {
    try {
      browser = await chromium.launch(
        executablePath ? { executablePath, headless: true } : { headless: true },
      );
      break;
    } catch (err) {
      launchError = err;
    }
  }
  if (!browser) throw launchError;

  const consoleErrors = [];
  const pageErrors = [];

  const attachErrorListeners = (p) => {
    p.on("console", (msg) => {
      if (msg.type() === "error" || /hydration|mismatch/i.test(msg.text())) {
        consoleErrors.push(`[${msg.type()}] ${msg.text()}`);
      }
    });
    p.on("pageerror", (err) => pageErrors.push(err.message));
  };

  // =========================================================================
  // 1. Zero-Flash First-Visit Check (/ on fresh context)
  // =========================================================================
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  attachErrorListeners(page);

  // Capture exact Frame-0 pre-paint DOM state right as DOMContentLoaded fires (before JS effects finish)
  await page.addInitScript(() => {
    window.__MU_FRAME0__ = null;
    document.addEventListener(
      "DOMContentLoaded",
      () => {
        const preloaderEl = document.querySelector("[data-welcome-preloader]");
        const contentEl = document.querySelector("[data-welcome-page-content]");
        window.__MU_FRAME0__ = {
          attr: document.documentElement.dataset.muPreloader ?? null,
          preloaderDisplay: preloaderEl
            ? window.getComputedStyle(preloaderEl).display
            : null,
          contentVisibility: contentEl
            ? window.getComputedStyle(contentEl).visibility
            : null,
        };
      },
      { once: true },
    );
  });

  await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });

  const frame0 = await page.evaluate(() => window.__MU_FRAME0__);
  assert.equal(
    frame0?.attr,
    "active",
    `Expected html[data-mu-preloader="active"] on Frame 0, got ${JSON.stringify(frame0)}`,
  );
  assert.notEqual(
    frame0?.preloaderDisplay,
    "none",
    `Expected [data-welcome-preloader] visibly displayed on Frame 0, got ${frame0?.preloaderDisplay}`,
  );
  assert.equal(
    frame0?.contentVisibility,
    "hidden",
    `Expected [data-welcome-page-content] hidden on Frame 0 to prevent Hero flash, got ${frame0?.contentVisibility}`,
  );

  // Confirm deconstructed blueprint pieces exist and NO Skip button / NO % counter / NO progress bar exist
  await page.waitForSelector('[data-testid="preloader-piece-nav"]');
  await page.waitForSelector('[data-testid="preloader-piece-calendar"]');
  await page.waitForSelector('[data-testid="preloader-piece-casual"]');
  await page.waitForSelector('[data-testid="preloader-piece-serious"]');

  assert.equal(
    await page.locator('[data-welcome-preloader] button').count(),
    0,
    "Preloader must NOT render any Skip or interactive buttons",
  );
  assert.equal(
    await page.locator('[data-welcome-preloader] [role="progressbar"]').count(),
    0,
    "Preloader must NOT render any progress bar",
  );
  assert.equal(
    await page.locator('[data-testid="preloader-percent"]').count(),
    0,
    "Preloader must NOT render any percentage counter",
  );
  const preloaderText = await page
    .locator('[data-welcome-preloader]')
    .innerText();
  assert.ok(
    !/\d+%|\bSkip\b/i.test(preloaderText),
    `Preloader must not contain any % counter or Skip text, got: ${preloaderText}`,
  );

  // 0 horizontal overflow while preloader is active at 1440px
  const preloaderOverflowDesktop = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(
    preloaderOverflowDesktop <= 0,
    `Horizontal overflow ${preloaderOverflowDesktop}px during preloader at 1440px`,
  );

  // Wait for 3-act magnetic assembly + seamless reveal handoff to finish cleanly
  await page.waitForSelector('[data-welcome-preloader]', {
    state: "detached",
    timeout: 6000,
  });

  // Verify data-mu-preloader cleaned up, scroll unlocked, page content visible, and sessionStorage set
  const postState = await page.evaluate(() => {
    const contentEl = document.querySelector("[data-welcome-page-content]");
    return {
      attr: document.documentElement.dataset.muPreloader ?? null,
      bodyOverflow: window.getComputedStyle(document.body).overflowY,
      contentVisibility: contentEl
        ? window.getComputedStyle(contentEl).visibility
        : null,
      seen: window.sessionStorage.getItem("mu-connect-v7-preloader-seen"),
    };
  });
  assert.equal(
    postState.attr,
    null,
    "data-mu-preloader must be deleted once assembly completes",
  );
  assert.notEqual(
    postState.bodyOverflow,
    "hidden",
    `body scroll must be unlocked after preloader, got ${postState.bodyOverflow}`,
  );
  assert.equal(
    postState.contentVisibility,
    "visible",
    "Welcome page content must be visible after preloader handoff",
  );
  assert.equal(
    postState.seen,
    "1",
    "sessionStorage mu-connect-v7-preloader-seen must be '1'",
  );

  // =========================================================================
  // 2. Repeat Visit / Reload Check (same session -> Hero visible on Frame 0)
  // =========================================================================
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  const repeatFrame0 = await page.evaluate(() => window.__MU_FRAME0__);
  assert.equal(
    repeatFrame0?.attr,
    null,
    "Repeat visit within same session must NOT set data-mu-preloader='active'",
  );
  assert.equal(
    repeatFrame0?.contentVisibility,
    "visible",
    "Repeat visit must paint Welcome page content visible immediately on Frame 0",
  );
  assert.equal(
    await page.locator('[data-welcome-preloader]').count(),
    0,
    "Repeat visit must not keep preloader mounted",
  );

  // =========================================================================
  // 3. Forced Replay (/?preloader=1) + Mobile Active Overflow Check (320px)
  // =========================================================================
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`${BASE_URL}/?preloader=1`, { waitUntil: "domcontentloaded" });
  const replayFrame0 = await page.evaluate(() => window.__MU_FRAME0__);
  assert.equal(
    replayFrame0?.attr,
    "active",
    "/?preloader=1 must force-activate preloader synchronously on Frame 0",
  );
  await page.waitForSelector('[data-welcome-preloader]', { timeout: 5000 });

  const preloaderOverflowMobile = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(
    preloaderOverflowMobile <= 0,
    `Horizontal overflow ${preloaderOverflowMobile}px during preloader at 320px`,
  );

  // Wait for forced replay animation to finish naturally (no Skip button)
  await page.waitForSelector('[data-welcome-preloader]', {
    state: "detached",
    timeout: 6000,
  });

  // Return to desktop 1440px on clean / (session already marked seen -> instant Hero)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="welcome-page"]');

  // Verify old Student Voices section is completely gone
  const fullBodyText = await page.evaluate(() => document.body.innerText);
  assert.ok(
    !/Why students asked for MU Connect|เสียงจากเพื่อนนักศึกษา/.test(fullBodyText),
    "Old Student Voices section must be completely removed",
  );

  for (const beat of [
    "welcome-beat-hero",
    "welcome-beat-journey",
    "welcome-beat-pillars",
    "welcome-beat-dot-matrix",
    "welcome-beat-showcase",
    "welcome-beat-final-cta",
  ]) {
    assert.equal(
      await page.locator(`[data-testid="${beat}"]`).count(),
      1,
      `Expected welcome beat ${beat} to be rendered`,
    );
  }

  // Hero interactive preview tabs + Play/Pulse cycle button
  await page.waitForSelector('[data-testid="hero-preview-panel-calendar"]');
  await page.locator('[data-testid="hero-preview-tab-casual"]').click();
  await page.waitForSelector('[data-testid="hero-preview-panel-casual"]');
  await page.locator('[data-testid="hero-preview-tab-teams"]').click();
  await page.waitForSelector('[data-testid="hero-preview-panel-teams"]');
  await page.locator('[data-testid="hero-preview-cycle-btn"]').click();
  await page.waitForSelector('[data-testid="hero-preview-panel-calendar"]');

  // =========================================================================
  // 4. Sequential 3D Scroll-Connected Journey (1440px)
  // =========================================================================
  const initialCard01Opacity = await page
    .locator('[data-testid="journey-stop-calendar"]')
    .evaluate((el) => Number(window.getComputedStyle(el).opacity));
  const initialCard05Opacity = await page
    .locator('[data-testid="journey-stop-profile"]')
    .evaluate((el) => Number(window.getComputedStyle(el).opacity));

  assert.ok(
    initialCard01Opacity > 0.9,
    `Expected Journey Card 01 opacity > 0.9 initially, got ${initialCard01Opacity}`,
  );
  assert.ok(
    initialCard05Opacity < 0.2,
    `Expected Journey Card 05 opacity < 0.2 initially before scroll, got ${initialCard05Opacity}`,
  );

  const totalHeight = await page.evaluate(() => document.body.scrollHeight);
  const scrollSteps = 22;
  for (let i = 1; i <= scrollSteps; i += 1) {
    await page.evaluate(
      (y) => window.scrollTo({ top: y, behavior: "instant" }),
      Math.round((totalHeight * i) / scrollSteps),
    );
    await page.waitForTimeout(140);
  }
  await page.waitForTimeout(1200);

  for (const key of [
    "calendar",
    "communities",
    "connect",
    "chat",
    "profile",
  ]) {
    const op = await page
      .locator(`[data-testid="journey-stop-${key}"]`)
      .evaluate((el) => Number(window.getComputedStyle(el).opacity));
    assert.ok(
      op > 0.85,
      `Expected Journey card '${key}' opacity > 0.85 after scrolling through scrub, got ${op}`,
    );
  }

  const dotCanvasBox = await page
    .locator('[data-testid="dot-matrix-canvas"]')
    .boundingBox();
  assert.ok(
    dotCanvasBox && dotCanvasBox.width > 100 && dotCanvasBox.height > 100,
    "Dot-matrix M canvas must have visible non-zero size",
  );

  // =========================================================================
  // 5. Seamless Ultrawide Marquee (1440px & 1920px)
  // =========================================================================
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(120);
    for (const halfId of [
      "marquee-row-1-half-a",
      "marquee-row-1-half-b",
      "marquee-row-2-half-a",
      "marquee-row-2-half-b",
    ]) {
      const box = await page
        .locator(`[data-testid="${halfId}"]`)
        .boundingBox();
      assert.ok(
        box && box.width >= width,
        `Marquee ${halfId} width (${box?.width}) must be >= viewport width (${width}px) to prevent cut-off`,
      );
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.ok(
      overflow <= 0,
      `Horizontal overflow ${overflow}px on / at ${width}px`,
    );
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(150);

  // =========================================================================
  // 6. Rising-Circle Final CTA + Wave Underline + TH <-> EN + Start -> /login
  // =========================================================================
  await page.evaluate(() =>
    window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }),
  );
  await page.waitForTimeout(1200);

  const finalCtaOpacity = await page
    .locator('[data-testid="final-cta-content"]')
    .evaluate((el) => Number(window.getComputedStyle(el).opacity));
  assert.ok(
    finalCtaOpacity > 0.9,
    `Final CTA content must be fully visible at bottom of scroll (got opacity ${finalCtaOpacity})`,
  );

  const waveBox = await page
    .locator('[data-testid="final-cta-wave"]')
    .boundingBox();
  assert.ok(
    waveBox && waveBox.width > 80 && waveBox.height >= 10,
    "NEW FRIEND animated SVG wave underline must render visibly",
  );

  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  assert.match(
    await page.locator('[data-testid="final-cta-heading"]').innerText(),
    /เริ่มต้นเส้นทางใหม่กับ[\s\S]*NEW FRIEND/,
  );

  await page.locator('[data-testid="welcome-locale-toggle"]').click();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  assert.match(
    await page.locator('[data-testid="final-cta-heading"]').innerText(),
    /Start your journey with your[\s\S]*NEW FRIEND/,
  );
  assert.match(
    await page.locator('[data-testid="final-cta-start-btn"]').innerText(),
    /Start/,
  );

  await page.locator('[data-testid="final-cta-start-btn"]').click();
  await page.waitForFunction(() => window.location.pathname === "/login", {
    timeout: 10000,
  });
  await page.waitForSelector('[data-testid="login-page"]');

  // =========================================================================
  // 7. Full Entry Flow: /login -> /onboarding -> /home -> /profile/tester -> repeat /login skip
  // =========================================================================
  assert.match(await page.locator("h1").innerText(), /Sign in to MU Connect/);

  await page.locator('[data-testid="login-submit-btn"]').click();
  await page.waitForFunction(() => window.location.pathname === "/onboarding", {
    timeout: 10000,
  });
  await page.waitForSelector('[data-testid="onboarding-step-1"]');

  await page.locator('[data-testid="onboarding-locale-toggle"]').click();
  await page.waitForTimeout(120);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  await page.locator('[data-testid="onboarding-locale-toggle"]').click();
  await page.waitForTimeout(120);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");

  await page
    .locator('[data-testid="onboarding-display-name"]')
    .fill("Tester Mahidol V7");
  await page
    .locator('[data-testid="onboarding-faculty"]')
    .selectOption("Engineering");
  await page.locator('[data-testid="onboarding-open-to-competitions"]').click();
  await page.locator('[data-testid="onboarding-next-btn"]').click();
  await page.waitForSelector('[data-testid="onboarding-step-2"]');

  await page.locator('[data-testid="onboarding-interest-gaming"]').click();
  await page.locator('[data-testid="onboarding-skill-pitching"]').click();
  await page.locator('[data-testid="onboarding-finish-btn"]').click();

  await page.waitForFunction(() => window.location.pathname === "/home", {
    timeout: 10000,
  });

  await page.goto(`${BASE_URL}/profile/tester`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-display-name"]');
  assert.equal(
    await page.locator('[data-testid="profile-display-name"]').innerText(),
    "Tester Mahidol V7",
  );
  assert.match(
    await page.locator('[data-testid="profile-header"]').innerText(),
    /Engineering/,
  );

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-display-name"]');
  assert.equal(
    await page.locator('[data-testid="profile-display-name"]').innerText(),
    "Tester Mahidol V7",
    "Onboarding edits must persist in mu-connect-v7 across full reload",
  );

  await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="login-submit-btn"]');
  await page.locator('[data-testid="login-submit-btn"]').click();
  await page.waitForFunction(() => window.location.pathname === "/home", {
    timeout: 10000,
  });

  // =========================================================================
  // 8. prefers-reduced-motion: reduce (bypasses preloader on Frame 0 + all sections opacity: 1)
  // =========================================================================
  const reducedCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const reducedPage = await reducedCtx.newPage();
  attachErrorListeners(reducedPage);
  await reducedPage.addInitScript(() => {
    window.__MU_FRAME0__ = null;
    document.addEventListener(
      "DOMContentLoaded",
      () => {
        const contentEl = document.querySelector("[data-welcome-page-content]");
        window.__MU_FRAME0__ = {
          attr: document.documentElement.dataset.muPreloader ?? null,
          contentVisibility: contentEl
            ? window.getComputedStyle(contentEl).visibility
            : null,
        };
      },
      { once: true },
    );
  });

  await reducedPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await reducedPage.waitForSelector('[data-testid="welcome-page"]');
  const reducedFrame0 = await reducedPage.evaluate(() => window.__MU_FRAME0__);
  assert.equal(
    reducedFrame0?.attr,
    null,
    "Under prefers-reduced-motion, pre-paint script must bypass data-mu-preloader='active'",
  );
  assert.equal(
    reducedFrame0?.contentVisibility,
    "visible",
    "Under prefers-reduced-motion, Hero must paint visible immediately on Frame 0",
  );
  assert.equal(
    await reducedPage.locator('[data-welcome-preloader]').count(),
    0,
    "Under prefers-reduced-motion, preloader must unmount immediately",
  );

  for (const selector of [
    '[data-testid="welcome-beat-hero"]',
    '[data-testid="journey-stop-calendar"]',
    '[data-testid="journey-stop-communities"]',
    '[data-testid="journey-stop-connect"]',
    '[data-testid="journey-stop-chat"]',
    '[data-testid="journey-stop-profile"]',
    '[data-testid="pillar-row-casual"]',
    '[data-testid="pillar-row-serious"]',
    '[data-testid="pillar-row-network"]',
    '[data-testid="welcome-beat-dot-matrix"]',
    '[data-testid="welcome-beat-showcase"]',
    '[data-testid="final-cta-content"]',
  ]) {
    const opacity = await reducedPage
      .locator(selector)
      .evaluate((el) => window.getComputedStyle(el).opacity);
    assert.equal(
      opacity,
      "1",
      `Under prefers-reduced-motion, ${selector} must render at opacity 1 (got ${opacity})`,
    );
  }
  await reducedCtx.close();

  // =========================================================================
  // 9. Responsive 0-horizontal-overflow check on /, /login, /onboarding (320px–1920px)
  // =========================================================================
  for (const route of ["/", "/login", "/onboarding"]) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(100);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.ok(
        overflow <= 0,
        `Horizontal overflow ${overflow}px on ${route} at ${width}px`,
      );
    }
  }

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    "PASS: Phase 5.2 Zero-Flash Deconstructed-to-Assembled Preloader & Entry Flow verified — Frame-0 pre-paint gate (0ms Hero flash, 0 hydration warnings), no Skip/progress bar, 3-act magnetic Hero assembly, seamless handoff + sessionStorage, instant repeat bypass, /?preloader=1 replay, reduced-motion 0ms bypass, ultrawide marquee, 3D Journey, Rising-Circle Final CTA, TH↔EN, onboarding persistence, and 0 overflow across 320px–1920px!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
