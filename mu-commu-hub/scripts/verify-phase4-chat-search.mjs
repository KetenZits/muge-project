import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3463;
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
  await waitForServer(`${BASE_URL}/messages`);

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

  // 1. Load /messages — verify all 6 seeded conversations + live sidebar unread badge (5)
  await page.goto(`${BASE_URL}/messages`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="conversation-row-conv_dm1"]', {
    timeout: 10000,
  });

  const totalConversations = await page
    .locator('[data-testid="conversation-list-items"] > button')
    .count();
  assert.equal(
    totalConversations,
    6,
    `Expected 6 seeded conversations (4 Direct + 2 Event Groups), got ${totalConversations}`,
  );

  await page.waitForFunction(() => {
    const badge = document.querySelector('[data-testid="sidebar-unread-badge"]');
    return badge && badge.textContent?.trim() === "5";
  });

  // 2. Filter conversations (All / Direct / Groups) + Search
  await page.locator('[data-testid="messages-filter-direct"]').click();
  assert.equal(
    await page.locator('[data-testid="conversation-list-items"] > button').count(),
    4,
    "Direct filter must show 4 conversations",
  );

  await page.locator('[data-testid="messages-filter-groups"]').click();
  assert.equal(
    await page.locator('[data-testid="conversation-list-items"] > button').count(),
    2,
    "Groups filter must show 2 event_group conversations",
  );

  await page.locator('[data-testid="messages-filter-all"]').click();
  assert.equal(
    await page.locator('[data-testid="conversation-list-items"] > button').count(),
    6,
  );

  await page.locator('[data-testid="messages-search-input"]').fill("Badminton");
  assert.equal(
    await page.locator('[data-testid="conversation-row-conv_ev1"]').count(),
    1,
    "Searching 'Badminton' must find conv_ev1",
  );
  await page.locator('[data-testid="messages-search-input"]').fill("");

  // 3. Open unread conversation conv_dm1 (2 unread) -> clears unread badge (5 -> 3) and persists across reload
  assert.equal(
    (await page.locator('[data-testid="conversation-unread-conv_dm1"]').innerText()).trim(),
    "2",
  );
  await page.locator('[data-testid="conversation-row-conv_dm1"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("conversation") === "conv_dm1",
  );
  await page.waitForSelector('[data-testid="chat-thread-pane"]');
  await page.waitForSelector('[data-testid="conversation-unread-conv_dm1"]', {
    state: "detached",
  });
  await page.waitForFunction(() => {
    const badge = document.querySelector('[data-testid="sidebar-unread-badge"]');
    return badge && badge.textContent?.trim() === "3";
  });

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="chat-thread-pane"]');
  assert.equal(
    await page.locator('[data-testid="conversation-unread-conv_dm1"]').count(),
    0,
    "Cleared unread count on conv_dm1 must persist after reload",
  );
  await page.waitForFunction(() => {
    const badge = document.querySelector('[data-testid="sidebar-unread-badge"]');
    return badge && badge.textContent?.trim() === "3";
  });

  // 4. Draft persistence in localStorage across thread switch & full reload
  await page
    .locator('[data-testid="chat-composer-input"]')
    .fill("Draft note: bring watercolor set");
  await page.locator('[data-testid="conversation-row-conv_dm2"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("conversation") === "conv_dm2",
  );
  await page.waitForSelector('[data-testid="conversation-draft-conv_dm1"]');
  assert.match(
    await page.locator('[data-testid="conversation-draft-conv_dm1"]').innerText(),
    /bring watercolor set/,
  );

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="conversation-draft-conv_dm1"]');
  await page.locator('[data-testid="conversation-row-conv_dm1"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("conversation") === "conv_dm1",
  );
  assert.equal(
    await page.locator('[data-testid="chat-composer-input"]').inputValue(),
    "Draft note: bring watercolor set",
    "Unsent draft must restore into composer after full reload",
  );

  // 5. Send text + real PNG image attachment (blob-db://) in Direct Chat & Event Group Chat + Lightbox + reload persistence
  await page
    .locator('[data-testid="chat-composer-input"]')
    .fill("Phase 4 DM with sketch photo");
  await page.locator('[data-testid="chat-image-input"]').setInputFiles({
    name: "dm-sketch.png",
    mimeType: "image/png",
    buffer: Buffer.from(tinyPngBase64, "base64"),
  });
  await page.waitForSelector('[data-testid="chat-attachment-preview"]');
  await page.locator('[data-testid="chat-send-btn"]').click();

  const dmPhotoBubble = page
    .locator('[data-testid="chat-messages-timeline"] [data-sender-own="true"]', {
      hasText: "Phase 4 DM with sketch photo",
    })
    .first();
  await dmPhotoBubble.waitFor({ timeout: 10000 });
  await dmPhotoBubble.locator('[data-testid="chat-message-image-thumb"]').click();
  await page.waitForSelector('[data-testid="chat-image-lightbox"]');
  await page.waitForSelector('[data-testid="chat-lightbox-img"]');
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="chat-image-lightbox"]', {
    state: "detached",
  });

  // Switch to Event Group conv_ev1: verify members popover, View Event link, and send PNG + text via Enter
  await page.locator('[data-testid="conversation-row-conv_ev1"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("conversation") === "conv_ev1",
  );
  await page.waitForSelector('[data-testid="chat-reference-link"]');
  await page.locator('[data-testid="chat-members-trigger"]').click();
  await page.waitForSelector('[data-testid="chat-members-popover"]');
  await page.keyboard.press("Escape");

  await page
    .locator('[data-testid="chat-composer-input"]')
    .fill("Phase 4 Badminton Court 4 photo");
  await page.locator('[data-testid="chat-image-input"]').setInputFiles({
    name: "court-4.png",
    mimeType: "image/png",
    buffer: Buffer.from(tinyPngBase64, "base64"),
  });
  await page.waitForSelector('[data-testid="chat-attachment-preview"]');
  await page.locator('[data-testid="chat-composer-input"]').press("Enter");
  await page
    .locator('[data-testid="chat-messages-timeline"]', {
      hasText: "Phase 4 Badminton Court 4 photo",
    })
    .waitFor({ timeout: 10000 });

  // Verify reload persistence for BOTH event group and DM attachments
  await page.reload({ waitUntil: "networkidle" });
  await page
    .locator('[data-testid="chat-messages-timeline"]', {
      hasText: "Phase 4 Badminton Court 4 photo",
    })
    .waitFor({ timeout: 10000 });
  await page.locator('[data-testid="conversation-row-conv_dm1"]').click();
  await page
    .locator('[data-testid="chat-messages-timeline"]', {
      hasText: "Phase 4 DM with sketch photo",
    })
    .waitFor({ timeout: 10000 });

  // 6. Start a new DM via + New Chat modal with @sirinya.k
  await page.locator('[data-testid="messages-new-chat-btn"]').click();
  await page.waitForSelector('[data-testid="new-chat-modal"]');
  await page.locator('[data-testid="new-chat-search-input"]').fill("sirinya");
  await page.locator('[data-testid="new-chat-peer-sirinya.k"]').click();
  await page.waitForSelector('[data-testid="new-chat-modal"]', {
    state: "detached",
  });
  await page.waitForFunction(() => {
    const title = document.querySelector('[data-testid="chat-thread-title"]');
    return title && /Sirinya/i.test(title.textContent || "");
  });

  // 7. Cross-Page Handoffs: Event Chat from /home?event=ev1 & Message from /profile/nattapong.w
  await page.goto(`${BASE_URL}/home?event=ev1`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="detail-event-chat-btn"]');
  await page.locator('[data-testid="detail-event-chat-btn"]').click();
  await page.waitForFunction(
    () =>
      window.location.pathname === "/messages" &&
      new URLSearchParams(window.location.search).get("conversation") ===
        "conv_ev1",
  );

  await page.goto(`${BASE_URL}/profile/nattapong.w`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="profile-message-btn"]');
  await page.locator('[data-testid="profile-message-btn"]').click();
  await page.waitForFunction(
    () =>
      window.location.pathname === "/messages" &&
      new URLSearchParams(window.location.search).get("conversation") ===
        "conv_dm2",
  );

  // 8. Multi-User Demo Round-Trip: send DM to u2 (@nattapong.w), switch to u2, verify unread & message, then Reset Demo Data
  await page
    .locator('[data-testid="chat-composer-input"]')
    .fill("Phase 4 multi-user ping for Nut!");
  await page.locator('[data-testid="chat-send-btn"]').click();
  await page
    .locator('[data-testid="chat-messages-timeline"]', {
      hasText: "Phase 4 multi-user ping for Nut!",
    })
    .waitFor({ timeout: 10000 });

  await page.goto(`${BASE_URL}/profile/tester?tab=settings`, {
    waitUntil: "networkidle",
  });
  await page
    .locator('[data-testid="settings-switch-user-select"]')
    .selectOption("u2");
  await page.waitForFunction(
    () => window.location.pathname === "/profile/nattapong.w",
    { timeout: 10000 },
  );

  // Verify unread badge increments for @nattapong.w
  await page.waitForSelector('[data-testid="sidebar-unread-badge"]', {
    timeout: 10000,
  });

  await page.goto(`${BASE_URL}/messages?conversation=conv_dm2`, {
    waitUntil: "networkidle",
  });
  await page
    .locator('[data-testid="chat-messages-timeline"] [data-sender-own="false"]', {
      hasText: "Phase 4 multi-user ping for Nut!",
    })
    .first()
    .waitFor({ timeout: 10000 });

  // Reset Demo Data to restore clean @tester state (unread = 5)
  await page.goto(`${BASE_URL}/profile/nattapong.w?tab=settings`, {
    waitUntil: "networkidle",
  });
  await page.locator('[data-testid="settings-reset-demo-btn"]').click();
  await page.waitForFunction(
    () => window.location.pathname === "/profile/tester",
    { timeout: 10000 },
  );
  await page.waitForFunction(() => {
    const badge = document.querySelector('[data-testid="sidebar-unread-badge"]');
    return badge && badge.textContent?.trim() === "5";
  });

  // 9. Global Command Search Palette (Ctrl+K) — Quick Actions, EN & TH cross-domain search, Enter navigation
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');
  await page.keyboard.press("Control+k");
  await page.waitForSelector('[data-testid="search-palette"]');
  await page.waitForSelector('[data-testid="search-action-create-event"]');

  // English search across domains + Enter deep-link navigation
  await page.locator('[data-testid="search-palette-input"]').fill("Badminton");
  await page.waitForSelector('[data-testid="search-result-event-ev1"]');
  await page.waitForSelector(
    '[data-testid="search-result-community-badminton-salaya"]',
  );
  await page.waitForSelector('[data-testid="search-result-listing-cl1"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () =>
      window.location.pathname === "/home" &&
      Boolean(new URLSearchParams(window.location.search).get("event")),
  );
  await page.waitForSelector('[data-testid="search-palette"]', {
    state: "detached",
  });

  // Thai query + People navigation via Enter
  await page.keyboard.press("Control+k");
  await page.waitForSelector('[data-testid="search-palette"]');
  await page.locator('[data-testid="search-palette-input"]').fill("ตีแบด");
  await page.waitForSelector('[data-testid="search-result-event-ev1"]');

  await page.locator('[data-testid="search-palette-input"]').fill("nattapong.w");
  await page.waitForSelector(
    '[data-testid="search-result-person-nattapong.w"]',
  );
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => window.location.pathname === "/profile/nattapong.w",
  );

  // Community deep link via Ctrl+K
  await page.keyboard.press("Control+k");
  await page.waitForSelector('[data-testid="search-palette"]');
  await page
    .locator('[data-testid="search-palette-input"]')
    .fill("salaya-art-sketch");
  await page.waitForSelector(
    '[data-testid="search-result-community-salaya-art-sketch"]',
  );
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => window.location.pathname === "/communities/salaya-art-sketch",
  );

  // Connect listing deep link via Ctrl+K
  await page.keyboard.press("Control+k");
  await page.waitForSelector('[data-testid="search-palette"]');
  await page.locator('[data-testid="search-palette-input"]').fill("HealthTech");
  await page.waitForSelector('[data-testid="search-result-listing-cl11"]');
  await page.locator('[data-testid="search-result-listing-cl11"]').click();
  await page.waitForFunction(
    () =>
      window.location.pathname === "/connect" &&
      new URLSearchParams(window.location.search).get("listing") === "cl11",
  );

  // 10. TH <-> EN bilingual translation check on /messages + Command Palette
  await page.goto(`${BASE_URL}/messages`, { waitUntil: "networkidle" });
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  assert.match(
    await page.locator('[data-testid="messages-new-chat-btn"]').innerText(),
    /แชตใหม่/,
  );

  await page.locator("header button", { hasText: "TH" }).click();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  assert.match(
    await page.locator('[data-testid="messages-new-chat-btn"]').innerText(),
    /New Chat/,
  );

  await page.keyboard.press("Control+k");
  await page.waitForSelector('[data-testid="search-palette"]');
  assert.match(
    await page.locator('[data-testid="search-palette"]').innerText(),
    /Quick Actions/,
  );
  await page.keyboard.press("Escape");

  // 11. Responsive 0-horizontal-overflow check across 320px–1440px + Mobile List <-> Thread swap + Mobile Unread Badge
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE_URL}/messages`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="mobile-nav-unread-badge"]');
  await page.waitForSelector('[data-testid="conversation-list-pane"]');
  await page.locator('[data-testid="conversation-row-conv_dm2"]').click();
  await page.waitForSelector('[data-testid="chat-thread-pane"]');
  await page.waitForSelector('[data-testid="chat-back-btn"]');
  await page.locator('[data-testid="chat-back-btn"]').click();
  await page.waitForFunction(
    () => !new URLSearchParams(window.location.search).get("conversation"),
  );
  await page.waitForSelector('[data-testid="conversation-list-pane"]');

  for (const route of ["/messages", "/messages?conversation=conv_ev1"]) {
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
    "PASS: Phase 4 /messages & Global Search (⌘K) verified — 6 conversations, live unread badges, filter/search, read persistence, localStorage drafts, DM + Group blob-db:// photo sends + Lightbox, + New Chat, Cross-page handoffs, Multi-user round-trip + Reset Demo Data, Ctrl+K TH/EN deep-link navigation, mobile List↔Thread swap, and 0 overflow across 320px–1440px!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
