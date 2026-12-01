import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3459;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toLocalDateKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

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
  await waitForServer(`${BASE_URL}/home`);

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

  // 1. Load /home and verify seeded events + dual-mode badges
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="event-card-ev1"]', { timeout: 10000 });

  assert.ok(
    (await page.locator('[data-mode="casual"]').count()) >= 1,
    "Should render Casual ModeBadges",
  );
  assert.ok(
    (await page.locator('[data-mode="serious"]').count()) >= 1,
    "Should render Serious ModeBadges",
  );

  // 2. Verify +2d multi-event cluster (3 events) on Calendar and date filter URL sync
  const nowDate = new Date();
  const clusterDate = new Date(nowDate);
  clusterDate.setDate(clusterDate.getDate() + 2);
  const clusterKey = toLocalDateKey(clusterDate);

  const clusterBtn = page.locator(
    `[data-testid="campus-calendar"] button[data-date="${clusterKey}"]`,
  );
  if ((await clusterBtn.count()) === 0) {
    await page
      .locator('[data-testid="campus-calendar"] button')
      .last()
      .click();
  }
  assert.equal(
    await clusterBtn.getAttribute("data-event-count"),
    "3",
    `Expected 3 events on ${clusterKey} (+2d cluster)`,
  );
  await clusterBtn.click();
  await page.waitForFunction(
    (expected) => new URLSearchParams(window.location.search).get("date") === expected,
    clusterKey,
  );
  const selectedSectionCards = await page
    .locator('[data-testid="selected-date-section"] article[data-event-id]')
    .count();
  assert.equal(selectedSectionCards, 3, "Selected date section should display all 3 cluster events");

  // Deselect date back to all upcoming
  await clusterBtn.click();
  await page.waitForFunction(
    () => !new URLSearchParams(window.location.search).has("date"),
  );

  // 3. Mode switching (Casual / Serious) & Going toggle + URL param sync
  await page.locator('[data-testid="mode-filter-serious"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("mode") === "serious",
  );
  assert.equal(
    await page.locator('[data-testid="upcoming-events-section"] article[data-event-mode="casual"]').count(),
    0,
    "Serious mode filter must hide casual events",
  );
  assert.ok(
    (await page.locator('[data-testid="upcoming-events-section"] article[data-event-mode="serious"]').count()) >= 5,
    "Serious mode filter must keep serious events",
  );

  await page.locator('[data-testid="mode-filter-casual"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("mode") === "casual",
  );
  assert.equal(
    await page.locator('[data-testid="upcoming-events-section"] article[data-event-mode="serious"]').count(),
    0,
    "Casual mode filter must hide serious events",
  );

  await page.locator('[data-testid="going-only-toggle"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("mine") === "1",
  );
  assert.equal(
    await page.locator('[data-testid="upcoming-events-section"] article[data-event-id]').count(),
    2,
    "Casual + Going should match Tester's 2 upcoming casual events (ev1, ev3)",
  );

  await page.locator('[data-testid="clear-event-filters"]').click();
  await page.waitForFunction(
    () => window.location.search === "",
  );

  // 4. Verify Full event (ev4) and Ended event (ev18) block joining
  const ev4RsvpBtn = page.locator('[data-testid="event-rsvp-btn-ev4"]');
  assert.equal(await ev4RsvpBtn.isDisabled(), true, "Full event ev4 Join button must be disabled");

  await page.locator('[data-testid="toggle-past-events-btn"]').click();
  await page.waitForSelector('[data-testid="event-card-ev18"]');
  const ev18RsvpBtn = page.locator('[data-testid="event-rsvp-btn-ev18"]');
  assert.equal(await ev18RsvpBtn.isDisabled(), true, "Ended event ev18 button must be disabled");

  // 5. Open Event Detail Sheet for ev2, verify participants, Join RSVP, and verify reload persistence
  await page.locator('[data-testid="event-card-ev2"]').click();
  await page.waitForSelector('[data-testid="event-detail-sheet"]');
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("event") === "ev2",
  );
  await page.waitForSelector('[data-testid="detail-participants-list"]');
  assert.match(
    await page.locator('[data-testid="detail-capacity-text"]').innerText(),
    /4 \/ 25/,
  );

  // Join ev2 via detail sheet
  await page.locator('[data-testid="detail-rsvp-btn"]').click();
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="detail-capacity-text"]');
    return el && /5 \/ 25/.test(el.textContent || "");
  });
  // Event Chat button should appear once user is going
  await page.waitForSelector('[data-testid="detail-event-chat-btn"]');

  // Reload page (deep-link ?event=ev2 should reopen sheet AND keep 5 / 25 persisted!)
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="event-detail-sheet"]');
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="detail-capacity-text"]');
    return el && /5 \/ 25/.test(el.textContent || "");
  });

  // Cancel RSVP cleanly to verify cancel works too -> back to 4 / 25
  await page.locator('[data-testid="detail-rsvp-btn"]').click();
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="detail-capacity-text"]');
    return el && /4 \/ 25/.test(el.textContent || "");
  });
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => !new URLSearchParams(window.location.search).has("event"),
  );

  // 6. Open Create Event Modal, upload a real PNG -> blob-db://, publish, and verify reload persistence
  await page.locator('[data-testid="home-create-event-btn"]').click();
  await page.waitForSelector('[data-testid="create-event-modal"]');

  await page.locator('[data-testid="create-event-mode-serious"]').click();
  await page
    .locator('[data-testid="create-event-title"]')
    .fill("Phase 3.1 Campus Design Jam");
  await page
    .locator('[data-testid="create-event-location"]')
    .fill("ICT Building");
  await page
    .locator('[data-testid="create-event-description"]')
    .fill("Cross-faculty UI sprint for Mahidol students testing calendar creation and blob-db cover persistence.");

  // Create a valid 1x1 PNG buffer and upload via the file input
  const tinyPngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  await page.locator('[data-testid="create-event-cover-input"]').setInputFiles({
    name: "campus-jam-cover.png",
    mimeType: "image/png",
    buffer: Buffer.from(tinyPngBase64, "base64"),
  });
  await page.waitForSelector('[data-testid="create-event-cover-preview"]');

  await page.locator('[data-testid="create-event-submit"]').click();
  await page.waitForSelector('[data-testid="create-event-modal"]', {
    state: "detached",
  });
  await page.waitForSelector('[data-testid="event-detail-sheet"]');

  const createdEventId = await page.evaluate(() =>
    new URLSearchParams(window.location.search).get("event"),
  );
  assert.ok(createdEventId, "Creating event should navigate to ?event=<newId>");

  // Verify the stored coverImageUrl uses blob-db:// and persists across full page reload
  const storedCoverUri = await page.evaluate(async (id) => {
    const res = await window.__MU_CONNECT_V7__.services.events.getEventById(id);
    return res.success ? res.data?.coverImageUrl : null;
  }, createdEventId);
  assert.ok(
    typeof storedCoverUri === "string" && storedCoverUri.startsWith("blob-db://"),
    `Expected blob-db:// coverImageUrl, got ${storedCoverUri}`,
  );

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(`[data-testid="event-card-${createdEventId}"]`);
  await page.waitForSelector('[data-testid="event-detail-sheet"]');
  await page.keyboard.press("Escape");

  // 7. Verify TH <-> EN translation across calendar, filters, cards, and modal
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  assert.match(await page.locator("h1").innerText(), /ปฏิทินกิจกรรม/);

  await page.locator("header button", { hasText: "TH" }).click();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  assert.match(await page.locator("h1").innerText(), /Campus Calendar/);
  assert.match(
    await page.locator('[data-testid="mode-filter-casual"]').innerText(),
    /Casual & Fun/,
  );

  // 8. Responsive 0-horizontal-overflow check across 320px, 390px, 768px, 1024px, 1440px
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(100);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.ok(
      overflow <= 0,
      `Horizontal overflow ${overflow}px on /home at ${width}px`,
    );
  }

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    "PASS: Phase 3.1 /home verified — Calendar +2d cluster, URL-synced filters, Event Detail Sheet, Join/Cancel RSVP persistence, Full/Ended guards, Create Event + blob-db:// cover persistence, TH↔EN translation, and 0 overflow across 320px–1440px!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
