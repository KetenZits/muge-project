import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3460;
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
  await waitForServer(`${BASE_URL}/communities`);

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

  // 1. Load /communities and verify all 8 seeded communities render
  await page.goto(`${BASE_URL}/communities`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="community-card-badminton-salaya"]', {
    timeout: 10000,
  });

  const totalCards = await page
    .locator('[data-testid="communities-grid"] article[data-community-id]')
    .count();
  assert.equal(totalCards, 8, "Expected all 8 seeded communities");

  // 2. Test URL-synced filters: category, joined toggle, search
  await page.locator('[data-testid="community-category-sports"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("category") === "sports",
  );
  assert.equal(
    await page.locator('[data-testid="communities-grid"] article[data-community-id]').count(),
    2,
    "Sports category should match badminton-salaya and salaya-runners",
  );

  await page.locator('[data-testid="community-joined-toggle"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("joined") === "1",
  );
  assert.equal(
    await page.locator('[data-testid="communities-grid"] article[data-community-id]').count(),
    1,
    "Sports + Joined should match only badminton-salaya for @tester",
  );

  await page.locator('[data-testid="clear-community-filters"]').click();
  await page.waitForFunction(() => window.location.search === "");

  await page.locator('[data-testid="community-search-input"]').fill("Board");
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("q") === "Board",
  );
  assert.equal(
    await page.locator('[data-testid="community-card-mu-boardgames-chill"]').count(),
    1,
    "Search 'Board' should find mu-boardgames-chill",
  );
  await page.locator('[data-testid="clear-community-filters"]').click();
  await page.waitForFunction(() => window.location.search === "");

  // 3. Test 1-click Join on mu-boardgames-chill & persistence across reload
  const beforeBoardGamesCount = await page
    .locator('[data-testid="community-member-count-mu-boardgames-chill"]')
    .innerText();
  assert.match(beforeBoardGamesCount, /^6 /);

  await page.locator('[data-testid="community-join-btn-mu-boardgames-chill"]').click();
  await page.waitForFunction(() => {
    const el = document.querySelector(
      '[data-testid="community-member-count-mu-boardgames-chill"]',
    );
    return el && /^7 /.test((el.textContent || "").trim());
  });

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="community-member-count-mu-boardgames-chill"]');
  assert.match(
    await page
      .locator('[data-testid="community-member-count-mu-boardgames-chill"]')
      .innerText(),
    /^7 /,
    "Joined member count (7) must persist across full page reload",
  );

  // 4. Navigate to /communities/badminton-salaya and verify Hero + Pinned + Regular posts
  await page.goto(`${BASE_URL}/communities/badminton-salaya`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="community-hero"]');
  await page.waitForSelector('[data-testid="pinned-posts-section"]');
  await page.waitForSelector('[data-testid="regular-posts-section"]');

  const pinnedCount = await page
    .locator('[data-testid="pinned-posts-section"] article[data-pinned="true"]')
    .count();
  assert.ok(pinnedCount >= 1, "badminton-salaya must display pinned announcement at top");

  // 5. Open + New Post modal, upload real PNG (blob-db://), publish, open Lightbox, verify reload persistence
  await page.locator('[data-testid="community-detail-new-post-btn"]').click();
  await page.waitForSelector('[data-testid="create-post-modal"]');

  await page
    .locator('[data-testid="create-post-title"]')
    .fill("Phase 3.2 Court 4 Shuttlecock Share");
  await page
    .locator('[data-testid="create-post-content"]')
    .fill("Bringing 2 fresh tubes of shuttlecocks this Thursday evening at Salaya Sports Complex!");

  const tinyPngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  await page.locator('[data-testid="create-post-image-input"]').setInputFiles({
    name: "court-4-photo.png",
    mimeType: "image/png",
    buffer: Buffer.from(tinyPngBase64, "base64"),
  });
  await page.waitForSelector('[data-testid="create-post-image-preview"]');

  await page.locator('[data-testid="create-post-submit"]').click();
  await page.waitForSelector('[data-testid="create-post-modal"]', {
    state: "detached",
  });

  const newPostCard = page
    .locator("article", { hasText: "Phase 3.2 Court 4 Shuttlecock Share" })
    .first();
  await newPostCard.waitFor({ timeout: 10000 });

  // Open Lightbox on the uploaded blob-db:// image
  await newPostCard.locator('[data-testid="post-image-thumb"]').first().click();
  await page.waitForSelector('[data-testid="image-lightbox-dialog"]');
  await page.waitForSelector('[data-testid="lightbox-active-image"]');
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="image-lightbox-dialog"]', {
    state: "detached",
  });

  // Verify persistence across full page reload
  await page.reload({ waitUntil: "networkidle" });
  await page
    .locator("article", { hasText: "Phase 3.2 Court 4 Shuttlecock Share" })
    .first()
    .waitFor({ timeout: 10000 });

  // 6. Switch to Events tab (?tab=events) and verify linked group events + RSVP
  await page.locator('[data-testid="community-tab-events"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("tab") === "events",
  );
  await page.waitForSelector('[data-testid="community-events-panel"]');
  assert.ok(
    (await page
      .locator('[data-testid="community-events-panel"] article[data-event-id]')
      .count()) >= 2,
    "badminton-salaya should show linked group events",
  );

  // 7. Switch to Members tab (?tab=members), verify faculty filter pills & Message handoff
  await page.locator('[data-testid="community-tab-members"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("tab") === "members",
  );
  await page.waitForSelector('[data-testid="member-faculty-filters"]');
  const initialMemberCards = await page
    .locator('[data-testid="community-members-panel"] article[data-member-faculty]')
    .count();
  assert.equal(initialMemberCards, 7, "badminton-salaya should show 7 members");

  await page.locator('[data-testid="member-faculty-pill-Engineering"]').click();
  await page.waitForFunction(
    () =>
      new URLSearchParams(window.location.search).get("faculty") ===
      "Engineering",
  );
  const engCards = await page
    .locator('[data-testid="community-members-panel"] article[data-member-faculty]')
    .count();
  assert.equal(engCards, 2, "Filtering by Engineering should show 2 badminton members");

  // Click Message on nattapong.w and verify navigation to /messages?conversation=...
  await page.locator('[data-testid="message-member-btn-nattapong.w"]').click();
  await page.waitForFunction(
    () =>
      window.location.pathname === "/messages" &&
      Boolean(new URLSearchParams(window.location.search).get("conversation")),
  );

  // 8. Invalid slug renders friendly Not Found empty state without crashing
  await page.goto(`${BASE_URL}/communities/does-not-exist`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="community-not-found"]');

  // 9. TH <-> EN bilingual translation check
  await page.goto(`${BASE_URL}/communities`, { waitUntil: "networkidle" });
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  assert.match(await page.locator("h1").innerText(), /กลุ่มความสนใจ/);

  await page.locator("header button", { hasText: "TH" }).click();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  assert.match(await page.locator("h1").innerText(), /Interest Communities/);

  // 10. Responsive 0-horizontal-overflow check on /communities and /communities/badminton-salaya
  for (const route of ["/communities", "/communities/badminton-salaya"]) {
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
    }
  }

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    "PASS: Phase 3.2 /communities & /communities/[slug] verified — 8 groups, URL filters, Join persistence, Pinned board, New Post + blob-db:// Lightbox persistence, Events tab, cross-faculty Members filter + Message handoff, Not Found guard, TH↔EN translation, and 0 overflow across 320px–1440px!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
