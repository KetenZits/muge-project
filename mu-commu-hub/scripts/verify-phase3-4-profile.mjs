import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3462;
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
  await waitForServer(`${BASE_URL}/profile/tester`);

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

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error" || /hydration|mismatch/i.test(msg.text())) {
      consoleErrors.push(`[${msg.type()}] ${msg.text()}`);
    }
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const tinyPngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  // 1. /profile redirects to /profile/tester and renders header + 4 seeded gallery photos
  await page.goto(`${BASE_URL}/profile`, { waitUntil: "networkidle" });
  await page.waitForFunction(
    () => window.location.pathname === "/profile/tester",
    { timeout: 10000 },
  );
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="profile-header"]', {
    timeout: 10000,
  });
  await page.waitForSelector('[data-testid="profile-gallery-grid"]');

  // 1b. Phase 5.7 Editorial Split Profile Geometry & Active on Campus Audit (1440px)
  const headerRects = await page.evaluate(() => {
    const rect = (id) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      };
    };
    return {
      name: rect("profile-display-name"),
      bio: rect("profile-bio"),
      academic: rect("profile-academic-badge"),
      social: rect("profile-social-links"),
      stats: rect("profile-stats-cluster"),
      actions: rect("profile-edit-btn"),
      slideshow: rect("profile-showcase-slideshow"),
      interests: rect("profile-interests-card"),
      skills: rect("profile-skills-card"),
      gallery: rect("profile-gallery-grid"),
      campusRail: rect("active-on-campus-rail"),
    };
  });
  assert.ok(
    headerRects.name &&
      headerRects.bio &&
      headerRects.academic &&
      headerRects.social &&
      headerRects.stats &&
      headerRects.actions &&
      headerRects.slideshow &&
      headerRects.interests &&
      headerRects.skills &&
      headerRects.gallery &&
      headerRects.campusRail,
    `All Phase 5.7 Profile sections must render with valid bounding boxes: ${JSON.stringify(headerRects)}`,
  );
  // Left Identity Stack vertical order
  assert.ok(
    headerRects.name.top < headerRects.bio.top &&
      headerRects.bio.top < headerRects.academic.top &&
      headerRects.academic.top < headerRects.social.top &&
      headerRects.social.top < headerRects.stats.top &&
      headerRects.stats.top < headerRects.actions.top,
    `Left identity stack must order Name < Bio < Academic < Social < Stats < Actions, got ${JSON.stringify(headerRects)}`,
  );
  // Right Column (Slideshow + Interests + Skills) sits to the right of Left Identity Stack
  assert.ok(
    headerRects.slideshow.left >= headerRects.stats.right - 1 &&
      headerRects.slideshow.top < headerRects.interests.top &&
      headerRects.interests.top < headerRects.skills.top,
    `Desktop split must place Slideshow -> Interests -> Skills to the right of Identity stack: ${JSON.stringify(headerRects)}`,
  );
  // Active on Campus right rail sits to the right of Gallery Grid on desktop 1440px
  assert.ok(
    headerRects.campusRail.left >= headerRects.gallery.right - 1,
    `Active on Campus rail must sit right of Gallery grid on desktop 1440px: ${JSON.stringify({ gallery: headerRects.gallery, campusRail: headerRects.campusRail })}`,
  );
  const railItemCount = await page
    .locator('[data-testid="active-on-campus-rail"] a[data-testid^="active-campus-item-"]')
    .count();
  assert.ok(
    railItemCount >= 2,
    `Active on Campus rail must show real joined events/listings, got ${railItemCount}`,
  );

  // Verify clicking compact stat buttons switches profile tabs cleanly
  await page.locator('[data-testid="profile-stat-events"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("tab") === "events",
  );
  await page.locator('[data-testid="profile-stat-gallery"]').click();
  await page.waitForFunction(
    () =>
      !new URLSearchParams(window.location.search).get("tab") ||
      new URLSearchParams(window.location.search).get("tab") === "gallery",
  );
  await page.waitForSelector('[data-testid="profile-gallery-grid"]');

  const initialTiles = await page
    .locator('[data-testid="profile-gallery-grid"] button[data-testid^="gallery-tile-"]')
    .count();
  assert.equal(initialTiles, 4, `Expected 4 seeded gallery tiles for @tester, got ${initialTiles}`);
  assert.match(
    await page.locator('[data-testid="slideshow-counter"]').innerText(),
    /1\s*\/\s*4/,
    "Showcase slideshow must initially show 1 / 4",
  );

  // 2. Click Showcase Slideshow -> Split-Screen Lightbox + Zoom (+/-/Reset) + Next/Prev + Escape
  await page.locator('[data-testid="slideshow-open-lightbox"]').click();
  await page.waitForSelector('[data-testid="gallery-lightbox"]');
  await page.waitForSelector('[data-testid="lightbox-active-on-campus"]');
  const firstCaption = await page
    .locator('[data-testid="gallery-lightbox-caption"]')
    .innerText();

  // Verify Zoom In (1 -> 1.5 -> 2), Zoom Out (2 -> 1.5), Reset (1)
  await page.locator('[data-testid="gallery-zoom-in"]').click();
  assert.equal(
    await page.locator('[data-testid="gallery-lightbox-img"]').getAttribute("data-zoom"),
    "1.5",
    "Zoom In must scale image to 1.5x",
  );
  await page.locator('[data-testid="gallery-zoom-in"]').click();
  assert.equal(
    await page.locator('[data-testid="gallery-lightbox-img"]').getAttribute("data-zoom"),
    "2",
    "Second Zoom In must scale image to 2x",
  );
  await page.locator('[data-testid="gallery-zoom-out"]').click();
  assert.equal(
    await page.locator('[data-testid="gallery-lightbox-img"]').getAttribute("data-zoom"),
    "1.5",
    "Zoom Out must step back to 1.5x",
  );
  await page.locator('[data-testid="gallery-zoom-reset"]').click();
  assert.equal(
    await page.locator('[data-testid="gallery-lightbox-img"]').getAttribute("data-zoom"),
    "1",
    "Zoom Reset must return to 1x",
  );

  await page.locator('[data-testid="gallery-lightbox-next"]').click();
  await page.waitForTimeout(100);
  const secondCaption = await page
    .locator('[data-testid="gallery-lightbox-caption"]')
    .innerText();
  assert.notEqual(
    secondCaption,
    firstCaption,
    "Lightbox Next button must advance to the next photo",
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="gallery-lightbox"]', {
    state: "detached",
  });

  // 3. Add Photo modal (blob-db:// PNG upload) -> appears in grid & persists across reload
  await page.locator('[data-testid="profile-add-photo-btn"]').click();
  await page.waitForSelector('[data-testid="add-gallery-modal"]');

  await page.locator('[data-testid="add-gallery-file-input"]').setInputFiles({
    name: "salaya-sunset.png",
    mimeType: "image/png",
    buffer: Buffer.from(tinyPngBase64, "base64"),
  });
  await page.waitForSelector('[data-testid="add-gallery-preview"]');
  await page
    .locator('[data-testid="add-gallery-caption"]')
    .fill("Phase 3.4 Sunset sketch behind Prince Mahidol Hall");
  await page
    .locator('[data-testid="add-gallery-tags"]')
    .fill("Salaya, Sketching");
  await page.locator('[data-testid="add-gallery-submit"]').click();
  await page.waitForSelector('[data-testid="add-gallery-modal"]', {
    state: "detached",
  });

  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        '[data-testid="profile-gallery-grid"] button[data-testid^="gallery-tile-"]',
      ).length === 5,
  );

  // Reload to verify blob-db:// persistence in both Gallery Grid AND Showcase Slideshow
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-gallery-grid"]');
  assert.equal(
    await page
      .locator('[data-testid="profile-gallery-grid"] button[data-testid^="gallery-tile-"]')
      .count(),
    5,
    "Uploaded gallery photo must persist across reload",
  );
  assert.match(
    await page.locator('[data-testid="slideshow-counter"]').innerText(),
    /\d+\s*\/\s*5/,
    "Showcase slideshow must also reflect 5 photos after upload & reload",
  );

  // 4. Open newly added photo in Lightbox and 2-step Delete it -> persists across reload
  await page
    .locator('[data-testid="profile-gallery-grid"] button[data-testid^="gallery-tile-"]')
    .first()
    .click();
  await page.waitForSelector('[data-testid="gallery-lightbox"]');
  assert.match(
    await page.locator('[data-testid="gallery-lightbox-caption"]').innerText(),
    /Phase 3\.4 Sunset sketch/,
  );

  await page.locator('[data-testid="gallery-delete-btn"]').click();
  await page.waitForSelector('[data-testid="gallery-confirm-delete-btn"]');
  await page.locator('[data-testid="gallery-confirm-delete-btn"]').click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        '[data-testid="profile-gallery-grid"] button[data-testid^="gallery-tile-"]',
      ).length === 4,
  );
  // Close lightbox if still open on remaining photo
  if ((await page.locator('[data-testid="gallery-lightbox"]').count()) > 0) {
    await page.keyboard.press("Escape");
    await page.waitForSelector('[data-testid="gallery-lightbox"]', {
      state: "detached",
    });
  }

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-gallery-grid"]');
  assert.equal(
    await page
      .locator('[data-testid="profile-gallery-grid"] button[data-testid^="gallery-tile-"]')
      .count(),
    4,
    "Deleted photo must remain deleted across reload",
  );
  assert.match(
    await page.locator('[data-testid="slideshow-counter"]').innerText(),
    /\d+\s*\/\s*4/,
    "Showcase slideshow must return to 4 photos after delete & reload",
  );

  // 5. Phase 5.9 Sectioned Edit Profile Dialog — 3 cards, 0px Faculty/Major alignment, Year pills, TagChipInput (Interests & Skills), Dual-Mode Open To, Avatar (blob-db://) & persistence
  await page.locator('[data-testid="profile-edit-btn"]').click();
  await page.waitForSelector('[data-testid="edit-profile-dialog"]');
  await page.waitForSelector('[data-testid="edit-section-identity"]');
  await page.waitForSelector('[data-testid="edit-section-vibe"]');
  await page.waitForSelector('[data-testid="edit-section-social"]');

  // Verify 0px vertical misalignment between Faculty & Major inputs (after dialog open animation settles)
  await page.waitForTimeout(260);
  const { editFacultyBox, editMajorBox } = await page.evaluate(() => {
    const f = document
      .querySelector('[data-testid="edit-profile-faculty"]')
      ?.getBoundingClientRect();
    const m = document
      .querySelector('[data-testid="edit-profile-major"]')
      ?.getBoundingClientRect();
    return {
      editFacultyBox: f
        ? { x: f.x, y: f.y, width: f.width, height: f.height }
        : null,
      editMajorBox: m
        ? { x: m.x, y: m.y, width: m.width, height: m.height }
        : null,
    };
  });
  assert.ok(
    editFacultyBox &&
      editMajorBox &&
      Math.abs(editFacultyBox.y - editMajorBox.y) < 0.5 &&
      Math.abs(editFacultyBox.height - editMajorBox.height) < 0.5,
    `EditProfileDialog Faculty & Major must align with 0px delta: ${JSON.stringify({ editFacultyBox, editMajorBox })}`,
  );

  // Verify grouped Dual-Mode Open To sections (4 Casual + 4 Serious)
  assert.equal(
    await page.locator('[data-testid="edit-open-to-casual"] button').count(),
    4,
  );
  assert.equal(
    await page.locator('[data-testid="edit-open-to-serious"] button').count(),
    4,
  );

  await page.locator('[data-testid="edit-profile-avatar-input"]').setInputFiles({
    name: "new-avatar.png",
    mimeType: "image/png",
    buffer: Buffer.from(tinyPngBase64, "base64"),
  });
  await page.waitForTimeout(150);

  await page
    .locator('[data-testid="edit-profile-display-name"]')
    .fill("Tester Salaya V7");
  await page
    .locator('[data-testid="edit-profile-bio"]')
    .fill("Updated bio for Phase 3.4 verification — Salaya ICT student.");

  // Click Year 3 segmented pill
  await page.locator('[data-testid="edit-profile-year-3"]').click();
  assert.equal(
    await page
      .locator('[data-testid="edit-profile-year-3"]')
      .getAttribute("aria-checked"),
    "true",
  );

  // Interactive Interests TagChipInput: remove Hackathons, add Photography via Enter
  await page.locator('[data-testid="edit-profile-interests-remove-hackathons"]').click();
  await page
    .locator('[data-testid="edit-profile-interests-input"]')
    .fill("Photography");
  await page
    .locator('[data-testid="edit-profile-interests-input"]')
    .press("Enter");

  // Interactive Skills TagChipInput: toggle Pitching suggestion + add Blender via + Add
  await page
    .locator('[data-testid="edit-profile-skills-suggestion-pitching"]')
    .click();
  await page
    .locator('[data-testid="edit-profile-skills-input"]')
    .fill("Blender");
  await page.locator('[data-testid="edit-profile-skills-add-btn"]').click();

  // Toggle both Casual Teal (study_groups) & Serious Indigo (research) Open To chips
  await page.locator('[data-testid="edit-profile-open-to-study_groups"]').click();
  await page.locator('[data-testid="edit-profile-open-to-research"]').click();

  // Confirm live dirty-state indicator switched to Unsaved changes
  assert.match(
    await page.locator('[data-testid="edit-profile-dirty-status"]').innerText(),
    /Unsaved changes|มีการเปลี่ยนแปลงที่ยังไม่บันทึก/,
  );

  await page.locator('[data-testid="edit-profile-submit"]').click();
  await page.waitForSelector('[data-testid="edit-profile-dialog"]', {
    state: "detached",
  });

  assert.equal(
    await page.locator('[data-testid="profile-display-name"]').innerText(),
    "Tester Salaya V7",
  );
  assert.match(
    await page.locator('[data-testid="profile-bio"]').innerText(),
    /Updated bio for Phase 3\.4/,
  );
  assert.match(
    await page.locator('[data-testid="profile-academic-badge"]').innerText(),
    /3/,
  );
  assert.match(
    await page.locator('[data-testid="profile-interests-card"]').innerText(),
    /Photography/,
  );
  assert.match(
    await page.locator('[data-testid="profile-skills-card"]').innerText(),
    /Blender/,
  );

  // Sidebar must also reflect updated display name immediately
  assert.match(
    await page.locator("aside").innerText(),
    /Tester Salaya V7/,
    "App Sidebar must reflect updated display name immediately",
  );

  // Reload to verify persistence across reload
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-display-name"]');
  assert.equal(
    await page.locator('[data-testid="profile-display-name"]').innerText(),
    "Tester Salaya V7",
  );
  assert.match(
    await page.locator('[data-testid="profile-interests-card"]').innerText(),
    /Photography/,
  );
  assert.match(
    await page.locator('[data-testid="profile-skills-card"]').innerText(),
    /Blender/,
  );

  // 6. URL-synced Profile Tabs: events, listings, communities
  await page.locator('[data-testid="profile-tab-events"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("tab") === "events",
  );
  await page.waitForSelector('[data-testid="profile-panel-events"]');
  assert.ok(
    (await page
      .locator('[data-testid="profile-panel-events"] article[data-event-id]')
      .count()) >= 3,
    "@tester should show joined/hosted events",
  );

  await page.locator('[data-testid="profile-tab-listings"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("tab") === "listings",
  );
  await page.waitForSelector('[data-testid="profile-panel-listings"]');
  assert.ok(
    (await page
      .locator('[data-testid="profile-panel-listings"] article[data-listing-id]')
      .count()) >= 1,
    "@tester should show authored listing cl10",
  );

  await page.locator('[data-testid="profile-tab-communities"]').click();
  await page.waitForFunction(
    () =>
      new URLSearchParams(window.location.search).get("tab") === "communities",
  );
  await page.waitForSelector('[data-testid="profile-panel-communities"]');
  assert.ok(
    (await page
      .locator('[data-testid="profile-panel-communities"] article[data-community-id]')
      .count()) >= 3,
    "@tester should show joined communities",
  );

  // 7. Peer profile (/profile/nattapong.w?tab=settings): hides own-profile actions & Settings, shows shared cue + Message handoff
  await page.goto(`${BASE_URL}/profile/nattapong.w?tab=settings`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="profile-header"]');
  assert.equal(
    await page.locator('[data-testid="profile-edit-btn"]').count(),
    0,
    "Peer profile must hide Edit Profile button",
  );
  assert.equal(
    await page.locator('[data-testid="profile-add-photo-btn"]').count(),
    0,
    "Peer profile must hide Add Photo button",
  );
  assert.equal(
    await page.locator('[data-testid="profile-tab-settings"]').count(),
    0,
    "Peer profile must hide Settings tab",
  );
  assert.equal(
    await page.locator('[data-testid="profile-settings-panel"]').count(),
    0,
    "Peer profile must not render Settings panel even when ?tab=settings",
  );
  await page.waitForSelector('[data-testid="profile-shared-cue"]');

  await page.locator('[data-testid="profile-message-btn"]').click();
  await page.waitForFunction(
    () =>
      window.location.pathname === "/messages" &&
      Boolean(new URLSearchParams(window.location.search).get("conversation")),
  );

  // 8. Unknown username renders friendly Not Found state
  await page.goto(`${BASE_URL}/profile/does-not-exist`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="profile-not-found"]');

  // 9. Own Profile Settings tab: TH <-> EN toggle, Switch Demo Student, Reset Demo Data
  await page.goto(`${BASE_URL}/profile/tester?tab=settings`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="profile-settings-panel"]');
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");

  await page.locator('[data-testid="settings-locale-en"]').click();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  assert.match(
    await page.locator('[data-testid="profile-tab-gallery"]').innerText(),
    /Gallery/,
  );

  // Verify EditProfileDialog bilingual EN copy (Quick-Jump pills & Dual-Mode headings)
  await page.locator('[data-testid="profile-edit-btn"]').click();
  await page.waitForSelector('[data-testid="edit-profile-dialog"]');
  assert.match(
    await page.locator('[data-testid="edit-profile-quick-jump"]').innerText(),
    /Identity/,
  );
  assert.match(
    await page.locator('[data-testid="edit-profile-quick-jump"]').innerText(),
    /Interests & Vibe/,
  );
  assert.match(
    await page.locator('[data-testid="edit-profile-quick-jump"]').innerText(),
    /Social Links/,
  );
  assert.match(
    await page.locator('[data-testid="edit-open-to-casual"]').innerText(),
    /Casual & Fun/,
  );
  assert.match(
    await page.locator('[data-testid="edit-open-to-serious"]').innerText(),
    /Teams & Projects/,
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="edit-profile-dialog"]', {
    state: "detached",
  });

  await page.locator('[data-testid="settings-locale-th"]').click();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  assert.match(
    await page.locator('[data-testid="profile-tab-gallery"]').innerText(),
    /แกลเลอรี/,
  );

  // Switch Demo Student to u1 (@pimchanok.s)
  await page
    .locator('[data-testid="settings-switch-user-select"]')
    .selectOption("u1");
  await page.waitForFunction(
    () => window.location.pathname === "/profile/pimchanok.s",
    { timeout: 10000 },
  );
  await page.waitForSelector('[data-testid="profile-edit-btn"]');

  // Open Settings on @pimchanok.s and Reset Demo Data -> restores @tester
  await page.locator('[data-testid="profile-tab-settings"]').click();
  await page.waitForSelector('[data-testid="settings-reset-demo-btn"]');
  await page.locator('[data-testid="settings-reset-demo-btn"]').click();
  await page.waitForFunction(
    () => window.location.pathname === "/profile/tester",
    { timeout: 10000 },
  );
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="profile-display-name"]');
    return el && el.textContent?.trim() === "Tester";
  });

  // 10. Responsive 0-horizontal-overflow check across 320px–1440px
  for (const route of [
    "/profile/tester",
    "/profile/tester?tab=settings",
    "/profile/nattapong.w",
  ]) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(100);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.ok(
        overflow <= 0,
        `Horizontal overflow ${overflow}px on ${route} at ${width}px`,
      );
      if (route === "/profile/tester" && (width === 320 || width === 390 || width === 768)) {
        const mobileChecks = await page.evaluate(() => {
          const banner = document
            .querySelector('[data-testid="profile-mobile-banner"]')
            ?.getBoundingClientRect();
          const i = document
            .querySelector('[data-testid="profile-interests-card"]')
            ?.getBoundingClientRect();
          const s = document
            .querySelector('[data-testid="profile-skills-card"]')
            ?.getBoundingClientRect();
          const rail = document
            .querySelector('[data-testid="active-on-campus-rail"]')
            ?.getBoundingClientRect();
          const grid = document
            .querySelector('[data-testid="profile-gallery-grid"]')
            ?.getBoundingClientRect();
          return {
            bannerH: banner?.height ?? 0,
            iBottom: i?.bottom ?? 0,
            sTop: s?.top ?? 0,
            railTop: rail?.top ?? 0,
            gridTop: grid?.top ?? 0,
          };
        });
        assert.ok(
          mobileChecks.bannerH > 100,
          `Mobile/tablet (${width}px) must show top Slideshow cover banner, got height=${mobileChecks.bannerH}`,
        );
        assert.ok(
          mobileChecks.sTop >= mobileChecks.iBottom - 1,
          `Interests & Skills strips must stack vertically on mobile/tablet (${width}px), got ${JSON.stringify(mobileChecks)}`,
        );
        assert.ok(
          mobileChecks.railTop < mobileChecks.gridTop,
          `Active on Campus carousel must sit above Gallery grid on mobile/tablet (${width}px), got ${JSON.stringify(mobileChecks)}`,
        );

        if (width === 320 || width === 390) {
          await page.locator('[data-testid="profile-edit-btn"]').click();
          await page.waitForSelector('[data-testid="edit-profile-dialog"]');
          await page.waitForTimeout(100);
          const dialogOverflow = await page.evaluate(() => {
            const dlg = document.querySelector(
              '[data-testid="edit-profile-dialog"]',
            );
            const docOverflow =
              document.documentElement.scrollWidth - window.innerWidth;
            const dlgOverflow = dlg ? dlg.scrollWidth - dlg.clientWidth : 999;
            return { docOverflow, dlgOverflow };
          });
          assert.ok(
            dialogOverflow.docOverflow <= 0 && dialogOverflow.dlgOverflow <= 1,
            `EditProfileDialog horizontal overflow at ${width}px: ${JSON.stringify(dialogOverflow)}`,
          );
          await page.keyboard.press("Escape");
          await page.waitForSelector('[data-testid="edit-profile-dialog"]', {
            state: "detached",
          });
        }
      }
    }
  }

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    "PASS: Phase 3.4 /profile/[username] verified — /profile redirect, IG Gallery Lightbox, Add/Delete blob-db:// persistence, Edit Profile + Avatar live Sidebar sync, Events/Listings/Communities tabs, Peer view guards + Shared Interests + Message handoff, Not Found guard, Settings TH↔EN + Switch Demo Student + Reset Demo Data, and 0 overflow across 320px–1440px!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
