import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3489;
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

  // =========================================================================
  // 1. Direct Event Chat Shortcut beside "Going" + stopPropagation
  // =========================================================================
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="event-card-ev1"]', { timeout: 10000 });

  // Joined event ev1 MUST show Chat button beside Going
  await page.waitForSelector('[data-testid="event-chat-btn-ev1"]');
  // Non-joined event ev2 MUST NOT show Chat button yet
  assert.equal(
    await page.locator('[data-testid="event-chat-btn-ev2"]').count(),
    0,
    "Non-joined event ev2 must NOT render the Event Chat shortcut button",
  );

  // Join ev2 -> Chat shortcut appears immediately without opening detail sheet
  await page.locator('[data-testid="event-rsvp-btn-ev2"]').click();
  await page.waitForSelector('[data-testid="event-chat-btn-ev2"]');
  assert.equal(
    await page.locator('[data-testid="event-detail-sheet"]').count(),
    0,
    "Clicking RSVP button must not open Event Detail sheet",
  );

  // Click direct Chat button on ev1 -> must NOT open detail sheet & must open /messages?conversation=...
  await page.locator('[data-testid="event-chat-btn-ev1"]').click();
  await page.waitForFunction(
    () =>
      window.location.pathname === "/messages" &&
      Boolean(new URLSearchParams(window.location.search).get("conversation")),
    { timeout: 10000 },
  );

  // =========================================================================
  // 2. Events: Creator-Only Visibility, Stop Propagation, Edit & Delete
  // =========================================================================
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="event-card-ev2"]', { timeout: 10000 });

  // Non-owned event ev2 (host != u0) must NOT show creator action menu
  assert.equal(
    await page.locator('[data-testid="event-actions-ev2-trigger"]').count(),
    0,
    "Non-owned event ev2 must NOT show creator Edit/Delete menu",
  );

  // Create a new event as @tester
  await page.locator('[data-testid="home-create-event-btn"]').click();
  await page.waitForSelector('[data-testid="create-event-modal"]');
  await page
    .locator('[data-testid="create-event-title"]')
    .fill("Phase 7.1 Original Campus Meetup");
  await page.locator('[data-testid="create-event-location"]').fill("ICT Building");
  await page
    .locator('[data-testid="create-event-description"]')
    .fill("Testing creator-only Edit and Delete on campus events in Phase 7.1.");
  await page.locator('[data-testid="create-event-submit"]').click();
  await page.waitForSelector('[data-testid="create-event-modal"]', {
    state: "detached",
  });
  await page.waitForSelector('[data-testid="event-detail-sheet"]');

  const createdEventId = await page.evaluate(() =>
    new URLSearchParams(window.location.search).get("event"),
  );
  assert.ok(createdEventId, "Created event must set ?event=<id>");

  // Close sheet so we test card-level `...` menu stopPropagation
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="event-detail-sheet"]', {
    state: "detached",
  });

  // Open `...` menu on card -> detail sheet must NOT open
  await page.locator(`[data-testid="event-actions-${createdEventId}-trigger"]`).click();
  await page.waitForSelector(`[data-testid="event-actions-${createdEventId}-edit"]`);
  assert.equal(
    await page.locator('[data-testid="event-detail-sheet"]').count(),
    0,
    "Opening creator action menu on EventCard must not trigger card click",
  );

  // Edit event
  await page.locator(`[data-testid="event-actions-${createdEventId}-edit"]`).click();
  await page.waitForSelector('[data-testid="create-event-modal"]');
  assert.equal(
    await page.locator('[data-testid="create-event-title"]').inputValue(),
    "Phase 7.1 Original Campus Meetup",
    "Edit Event modal must pre-fill current title",
  );
  await page
    .locator('[data-testid="create-event-title"]')
    .fill("Phase 7.1 Updated Campus Meetup");
  await page.locator('[data-testid="create-event-submit"]').click();
  await page.waitForSelector('[data-testid="create-event-modal"]', {
    state: "detached",
  });

  await page.waitForFunction(
    (id) => {
      const card = document.querySelector(`[data-testid="event-card-${id}"]`);
      return card && /Phase 7\.1 Updated Campus Meetup/.test(card.textContent || "");
    },
    createdEventId,
  );

  // Reload to confirm Edit persisted
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(`[data-testid="event-card-${createdEventId}"]`);
  assert.match(
    await page.locator(`[data-testid="event-card-${createdEventId}"]`).innerText(),
    /Phase 7\.1 Updated Campus Meetup/,
  );

  // Delete event with Confirmation Dialog
  await page.locator(`[data-testid="event-actions-${createdEventId}-trigger"]`).click();
  await page.locator(`[data-testid="event-actions-${createdEventId}-delete"]`).click();
  await page.waitForSelector('[data-testid="confirm-delete-dialog"]');
  await page.locator('[data-testid="confirm-delete-submit"]').click();
  await page.waitForSelector('[data-testid="confirm-delete-dialog"]', {
    state: "detached",
  });
  await page.waitForSelector(`[data-testid="event-card-${createdEventId}"]`, {
    state: "detached",
  });

  // Reload to confirm Delete persisted
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(
    await page.locator(`[data-testid="event-card-${createdEventId}"]`).count(),
    0,
    "Deleted event must remain removed after reload",
  );

  // =========================================================================
  // 3. Connect Listings: Creator-Only Visibility, Edit & Delete
  // =========================================================================
  await page.goto(`${BASE_URL}/connect?tab=casual`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="listing-card-cl1"]', { timeout: 10000 });

  // Non-owned listing cl1 must NOT show creator actions
  assert.equal(
    await page.locator('[data-testid="listing-actions-cl1-trigger"]').count(),
    0,
    "Non-owned Connect listing cl1 must NOT show creator menu",
  );

  // Owned listing cl10 on Serious tab MUST show creator actions
  await page.goto(`${BASE_URL}/connect?tab=serious`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="listing-card-cl10"]', { timeout: 10000 });
  await page.locator('[data-testid="listing-actions-cl10-trigger"]').click();
  await page.waitForSelector('[data-testid="listing-actions-cl10-edit"]');
  assert.equal(
    await page.locator('[data-testid="listing-detail-sheet"]').count(),
    0,
    "Clicking Connect listing creator menu must not open ListingDetailSheet",
  );
  await page.locator('[data-testid="listing-actions-cl10-edit"]').click();
  await page.waitForSelector('[data-testid="create-listing-modal"]');
  await page
    .locator('[data-testid="create-listing-title"]')
    .fill("Phase 7.1 Updated Serious Squad");
  await page.locator('[data-testid="create-listing-submit"]').click();
  await page.waitForSelector('[data-testid="create-listing-modal"]', {
    state: "detached",
  });
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="listing-card-cl10"]');
    return el && /Phase 7\.1 Updated Serious Squad/.test(el.textContent || "");
  });

  // Delete owned listing cl10 via confirmation dialog
  await page.locator('[data-testid="listing-actions-cl10-trigger"]').click();
  await page.locator('[data-testid="listing-actions-cl10-delete"]').click();
  await page.waitForSelector('[data-testid="confirm-delete-dialog"]');
  await page.locator('[data-testid="confirm-delete-submit"]').click();
  await page.waitForSelector('[data-testid="confirm-delete-dialog"]', {
    state: "detached",
  });
  await page.waitForSelector('[data-testid="listing-card-cl10"]', {
    state: "detached",
  });

  // =========================================================================
  // 4. Communities & Community Posts: Create, Creator-Only Edit & Delete
  // =========================================================================
  await page.goto(`${BASE_URL}/communities`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="community-card-badminton-salaya"]');

  // Official seeded community must NOT show creator menu
  assert.equal(
    await page
      .locator('[data-testid="community-card-badminton-salaya"] [data-testid^="community-actions-"]')
      .count(),
    0,
    "Seeded official community must NOT show creator Edit/Delete menu",
  );

  // Create a new user-owned community
  await page.locator('[data-testid="communities-create-btn"]').click();
  await page.waitForSelector('[data-testid="create-community-modal"]');
  await page
    .locator('[data-testid="create-community-name"]')
    .fill("Phase 7.1 Salaya Film Club");
  await page
    .locator('[data-testid="create-community-description"]')
    .fill("Cross-faculty analog photography and weekend film walks around Salaya.");
  await page.locator('[data-testid="create-community-tags"]').fill("Film, Analog");
  await page.locator('[data-testid="create-community-submit"]').click();
  await page.waitForSelector('[data-testid="create-community-modal"]', {
    state: "detached",
  });
  await page.waitForSelector('[data-testid="community-detail-edit-btn"]', {
    timeout: 10000,
  });

  // Edit community name from Community Detail Hero
  await page.locator('[data-testid="community-detail-edit-btn"]').click();
  await page.waitForSelector('[data-testid="create-community-modal"]');
  await page
    .locator('[data-testid="create-community-name"]')
    .fill("Phase 7.1 Salaya Film Society");
  await page.locator('[data-testid="create-community-submit"]').click();
  await page.waitForSelector('[data-testid="create-community-modal"]', {
    state: "detached",
  });
  await page.waitForFunction(() =>
    /Phase 7\.1 Salaya Film Society/.test(
      document.querySelector("h1")?.textContent || "",
    ),
  );

  // Create a post inside the community, edit it, and delete it
  await page.locator('[data-testid="community-detail-new-post-btn"]').click();
  await page.waitForSelector('[data-testid="create-post-modal"]');
  await page
    .locator('[data-testid="create-post-title"]')
    .fill("Phase 7.1 First Walk Post");
  await page
    .locator('[data-testid="create-post-content"]')
    .fill("Meet at Prince Mahidol Hall Lawn this Saturday at 16:30 with 35mm film!");
  await page.locator('[data-testid="create-post-submit"]').click();
  await page.waitForSelector('[data-testid="create-post-modal"]', {
    state: "detached",
  });

  const postTrigger = page.locator('[data-testid^="post-actions-"][data-testid$="-trigger"]').first();
  await postTrigger.waitFor({ timeout: 10000 });
  const triggerTestId = await postTrigger.getAttribute("data-testid");
  const postPrefix = triggerTestId.replace(/-trigger$/, "");

  await postTrigger.click();
  await page.locator(`[data-testid="${postPrefix}-edit"]`).click();
  await page.waitForSelector('[data-testid="create-post-modal"]');
  await page
    .locator('[data-testid="create-post-title"]')
    .fill("Phase 7.1 Updated Walk Post");
  await page.locator('[data-testid="create-post-submit"]').click();
  await page.waitForSelector('[data-testid="create-post-modal"]', {
    state: "detached",
  });
  await page.waitForFunction(() =>
    /Phase 7\.1 Updated Walk Post/.test(document.body.innerText),
  );

  // Delete the post via confirmation dialog
  await page.locator(`[data-testid="${postPrefix}-trigger"]`).click();
  await page.locator(`[data-testid="${postPrefix}-delete"]`).click();
  await page.waitForSelector('[data-testid="confirm-delete-dialog"]');
  await page.locator('[data-testid="confirm-delete-submit"]').click();
  await page.waitForSelector('[data-testid="confirm-delete-dialog"]', {
    state: "detached",
  });
  await page.waitForFunction(
    () => !/Phase 7\.1 Updated Walk Post/.test(document.body.innerText),
  );

  // Delete the created community from its detail page -> must redirect cleanly to /communities
  await page.locator('[data-testid="community-detail-delete-btn"]').click();
  await page.waitForSelector('[data-testid="confirm-delete-dialog"]');
  await page.locator('[data-testid="confirm-delete-submit"]').click();
  await page.waitForFunction(
    () => window.location.pathname === "/communities",
    { timeout: 10000 },
  );
  await page.waitForSelector('[data-testid="communities-grid"]');
  assert.ok(
    !/Phase 7\.1 Salaya Film Society/.test(
      await page.locator('[data-testid="communities-grid"]').innerText(),
    ),
    "Deleted community must be removed from /communities",
  );

  // =========================================================================
  // 5. Profile Gallery: Owner-Only Edit Caption/Tags
  // =========================================================================
  await page.goto(`${BASE_URL}/profile/tester`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-gallery-grid"]');
  await page
    .locator('[data-testid="profile-gallery-grid"] button[data-testid^="gallery-tile-"]')
    .first()
    .click();
  await page.waitForSelector('[data-testid="gallery-lightbox"]');
  await page.locator('[data-testid="gallery-edit-btn"]').click();
  await page.waitForSelector('[data-testid="add-gallery-modal"]');
  await page
    .locator('[data-testid="add-gallery-caption"]')
    .fill("Phase 7.1 Edited Gallery Caption");
  await page.locator('[data-testid="add-gallery-submit"]').click();
  await page.waitForSelector('[data-testid="add-gallery-modal"]', {
    state: "detached",
  });

  // Reopen first photo and confirm edited caption persisted
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-gallery-grid"]');
  await page
    .locator('[data-testid="profile-gallery-grid"] button[data-testid^="gallery-tile-"]')
    .first()
    .click();
  await page.waitForSelector('[data-testid="gallery-lightbox-caption"]');
  assert.match(
    await page.locator('[data-testid="gallery-lightbox-caption"]').innerText(),
    /Phase 7\.1 Edited Gallery Caption/,
  );
  await page.keyboard.press("Escape");

  // Peer profile lightbox must NOT show gallery-edit-btn
  await page.goto(`${BASE_URL}/profile/nattapong.w`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-gallery-grid"]');
  await page
    .locator('[data-testid="profile-gallery-grid"] button[data-testid^="gallery-tile-"]')
    .first()
    .click();
  await page.waitForSelector('[data-testid="gallery-lightbox"]');
  assert.equal(
    await page.locator('[data-testid="gallery-edit-btn"]').count(),
    0,
    "Peer profile lightbox must NOT show Edit button",
  );
  await page.keyboard.press("Escape");

  // =========================================================================
  // 6. Responsive 0-Horizontal-Overflow Check (320px, 390px, 1440px)
  // =========================================================================
  for (const route of ["/home", "/connect", "/communities"]) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(80);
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
    "PASS: Phase 7.1 Creator-Only Edit/Delete & Direct Event Chat Shortcut verified across Events, Listings, Communities, Community Posts, and Profile Gallery (0 console/hydration errors, 0 overflow across 320px-1440px)!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
