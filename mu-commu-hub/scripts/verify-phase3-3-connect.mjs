import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3461;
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

function getFutureDateTimeLocal(daysAhead = 14) {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59`;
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
  await waitForServer(`${BASE_URL}/connect`);

  const executablePaths = [
    process.execPath.includes("chrome") ? process.execPath : undefined,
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

  // 1. Load /connect — defaults to Casual tab with 9 seeded casual listings
  await page.goto(`${BASE_URL}/connect`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="listing-card-cl1"]', {
    timeout: 10000,
  });

  const casualCount = await page
    .locator('[data-testid="connect-listings-grid"] article[data-listing-mode="casual"]')
    .count();
  assert.equal(casualCount, 9, `Expected 9 seeded casual listings, got ${casualCount}`);

  // 2. Switch to Serious tab (?tab=serious) and verify 6 seeded serious listings
  await page.locator('[data-testid="connect-tab-serious"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("tab") === "serious",
  );
  await page.waitForSelector('[data-testid="listing-card-cl10"]');

  const seriousCount = await page
    .locator('[data-testid="connect-listings-grid"] article[data-listing-mode="serious"]')
    .count();
  assert.equal(seriousCount, 6, `Expected 6 seeded serious listings, got ${seriousCount}`);

  // 3. Test URL-synced filters on Serious tab: Open only, category, workMode, search
  await page.locator('[data-testid="connect-open-only-toggle"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("openOnly") === "1",
  );
  assert.equal(
    await page.locator('[data-testid="listing-card-cl15"]').count(),
    0,
    "Closed listing cl15 must be hidden when Open only is active",
  );

  await page.locator('[data-testid="connect-category-hackathon"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("category") === "hackathon",
  );
  const hackathonCards = await page
    .locator('[data-testid="connect-listings-grid"] article[data-listing-id]')
    .count();
  assert.ok(hackathonCards >= 1, "Expected at least 1 open hackathon listing");

  await page.locator('[data-testid="connect-workmode-select"]').selectOption("hybrid");
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("workMode") === "hybrid",
  );

  await page.locator('[data-testid="connect-clear-filters"]').click();
  await page.waitForFunction(() => {
    const p = new URLSearchParams(window.location.search);
    return !p.get("category") && !p.get("workMode") && !p.get("openOnly");
  });

  // Search filter test
  await page.locator('[data-testid="connect-search-input"]').fill("HealthTech");
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("q") === "HealthTech",
  );
  assert.equal(
    await page.locator('[data-testid="listing-card-cl11"]').count(),
    1,
    "Search 'HealthTech' should match cl11",
  );
  await page.locator('[data-testid="connect-clear-filters"]').click();
  await page.waitForFunction(
    () => !new URLSearchParams(window.location.search).get("q"),
  );

  // 4. Open open casual listing cl1 in ListingDetailSheet, submit Join Request, verify persistence & My Posts/Requests
  await page.locator('[data-testid="connect-tab-casual"]').click();
  await page.waitForFunction(
    () => !new URLSearchParams(window.location.search).get("tab") ||
      new URLSearchParams(window.location.search).get("tab") === "casual",
  );
  await page.locator('[data-testid="listing-card-cl1"]').click();
  await page.waitForSelector('[data-testid="listing-detail-sheet"]');
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("listing") === "cl1",
  );

  await page
    .locator('[data-testid="detail-request-message"]')
    .fill("Hi! ICT Year 1 here, bringing my racket for Salaya badminton!");
  await page.locator('[data-testid="detail-send-request-btn"]').click();
  await page.waitForSelector('[data-testid="detail-pending-request-banner"]');

  // Close sheet, reload, check My Posts & Requests tab
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="listing-detail-sheet"]', {
    state: "detached",
  });

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');
  await page.locator('[data-testid="connect-tab-mine"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("tab") === "mine",
  );
  await page.waitForSelector('[data-testid="my-request-card-cl1"]');

  // Withdraw request on cl1 & verify reload persistence
  await page.locator('[data-testid="withdraw-request-btn-cl1"]').click();
  await page.waitForSelector(
    '[data-testid="my-request-card-cl1"][data-request-status="withdrawn"]',
  );
  assert.equal(
    await page.locator('[data-testid="withdraw-request-btn-cl1"]').count(),
    0,
    "Withdraw button must hide once request is withdrawn",
  );
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="connect-mine-panel"]');
  await page.waitForSelector(
    '[data-testid="my-request-card-cl1"][data-request-status="withdrawn"]',
  );

  // 5. Edge-case guards: Full (cl9), Closed (cl15), Own (cl10)
  await page.goto(`${BASE_URL}/connect?tab=casual&listing=cl9`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="detail-unavailable-banner"]');
  assert.equal(
    await page.locator('[data-testid="detail-request-form"]').count(),
    0,
    "Full listing cl9 must not show request form",
  );

  await page.goto(`${BASE_URL}/connect?tab=serious&listing=cl15`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="detail-unavailable-banner"]');
  assert.equal(
    await page.locator('[data-testid="detail-request-form"]').count(),
    0,
    "Closed listing cl15 must not show request form",
  );

  await page.goto(`${BASE_URL}/connect?tab=serious&listing=cl10`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="detail-own-listing-banner"]');
  assert.equal(
    await page.locator('[data-testid="detail-request-form"]').count(),
    0,
    "Own listing cl10 must not show request form",
  );

  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="listing-detail-sheet"]', {
    state: "detached",
  });

  // 6. Create Connect Listing Modal — Serious conditional Zod validation + Casual & Serious creation persistence
  await page.locator('[data-testid="connect-create-listing-btn"]').click();
  await page.waitForSelector('[data-testid="create-listing-modal"]');

  // Test Serious conditional validation: missing rolesNeeded blocks submit
  await page.locator('[data-testid="create-listing-mode-serious"]').click();
  await page.waitForSelector('[data-testid="serious-mode-fields"]');
  await page
    .locator('[data-testid="create-listing-title"]')
    .fill("Phase 3.3 AI Campus Navigator Team");
  await page
    .locator('[data-testid="create-listing-location"]')
    .fill("ICT Building, Salaya");
  await page
    .locator('[data-testid="create-listing-description"]')
    .fill(
      "Building an open-source campus wayfinding app for Salaya freshmen in the Mahidol Innovation Challenge.",
    );
  await page.locator('[data-testid="create-listing-roles"]').fill("");
  await page.locator('[data-testid="create-listing-submit"]').click();
  await page.waitForSelector('[data-testid="create-listing-roles-error"]');

  // Test missing deadline blocks submit
  await page
    .locator('[data-testid="create-listing-roles"]')
    .fill("Frontend Engineer, UX Designer");
  await page.locator('[data-testid="create-listing-deadline"]').fill("");
  await page.locator('[data-testid="create-listing-submit"]').click();
  await page.waitForSelector('[data-testid="create-listing-deadline-error"]');

  // Provide valid future deadline and submit Serious listing
  await page
    .locator('[data-testid="create-listing-deadline"]')
    .fill(getFutureDateTimeLocal(14));
  await page
    .locator('[data-testid="create-listing-skills"]')
    .fill("TypeScript, Next.js, Figma");
  await page.locator('[data-testid="create-listing-submit"]').click();
  await page.waitForSelector('[data-testid="create-listing-modal"]', {
    state: "detached",
  });

  // Auto-opens detail sheet for newly published listing & renders card in grid
  await page.waitForSelector('[data-testid="listing-detail-sheet"]');
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="listing-detail-sheet"]', {
    state: "detached",
  });
  await page
    .locator("article", { hasText: "Phase 3.3 AI Campus Navigator Team" })
    .first()
    .waitFor({ timeout: 10000 });

  // Create valid Casual listing
  await page.locator('[data-testid="connect-create-listing-btn"]').click();
  await page.waitForSelector('[data-testid="create-listing-modal"]');
  await page.locator('[data-testid="create-listing-mode-casual"]').click();
  await page
    .locator('[data-testid="create-listing-title"]')
    .fill("Phase 3.3 Friday Evening Salaya Sketch & Coffee");
  await page
    .locator('[data-testid="create-listing-location"]')
    .fill("Prince Mahidol Hall Lawn");
  await page
    .locator('[data-testid="create-listing-description"]')
    .fill(
      "Low-pressure sunset sketching session and iced matcha hangout open to all Mahidol faculties!",
    );
  await page.locator('[data-testid="create-listing-submit"]').click();
  await page.waitForSelector('[data-testid="create-listing-modal"]', {
    state: "detached",
  });

  await page.waitForSelector('[data-testid="listing-detail-sheet"]');
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="listing-detail-sheet"]', {
    state: "detached",
  });
  await page
    .locator("article", {
      hasText: "Phase 3.3 Friday Evening Salaya Sketch & Coffee",
    })
    .first()
    .waitFor({ timeout: 10000 });

  // Reload and confirm BOTH Casual and Serious creations persisted in IndexedDB
  await page.reload({ waitUntil: "networkidle" });
  await page
    .locator("article", {
      hasText: "Phase 3.3 Friday Evening Salaya Sketch & Coffee",
    })
    .first()
    .waitFor({ timeout: 10000 });

  await page.locator('[data-testid="connect-tab-serious"]').click();
  await page
    .locator("article", { hasText: "Phase 3.3 AI Campus Navigator Team" })
    .first()
    .waitFor({ timeout: 10000 });

  // 7. Find People tab (?tab=people): shared interests, faculty filter, Message handoff
  await page.locator('[data-testid="connect-tab-people"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("tab") === "people",
  );
  await page.waitForSelector('[data-testid="connect-people-grid"]');
  await page.waitForSelector(
    '[data-testid="shared-interests-badge-nattapong.w"]',
  );

  await page
    .locator('[data-testid="people-faculty-select"]')
    .selectOption("Engineering");
  await page.waitForFunction(
    () =>
      new URLSearchParams(window.location.search).get("faculty") ===
      "Engineering",
  );
  await page.waitForSelector('[data-testid="person-card-nattapong.w"]');

  await page
    .locator('[data-testid="connect-message-peer-nattapong.w"]')
    .click();
  await page.waitForFunction(
    () =>
      window.location.pathname === "/messages" &&
      Boolean(new URLSearchParams(window.location.search).get("conversation")),
  );

  // 8. Bilingual TH <-> EN check
  await page.goto(`${BASE_URL}/connect`, { waitUntil: "networkidle" });
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  assert.match(await page.locator("h1").innerText(), /หาเพื่อน\s*&\s*ทีม/);

  await page.locator("header button", { hasText: "TH" }).click();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  assert.match(await page.locator("h1").innerText(), /Connect/);

  // 9. Responsive 0-horizontal-overflow check across 320px–1440px
  for (const route of [
    "/connect",
    "/connect?tab=serious",
    "/connect?tab=people",
    "/connect?tab=mine",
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
    }
  }

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    "PASS: Phase 3.3 /connect verified — dual-mode tabs, URL filters, Join/Withdraw persistence, Full/Closed/Own guards, Serious Zod conditional validation + Casual/Serious creation persistence, Find People faculty filter + shared interests + Message handoff, TH↔EN translation, and 0 overflow across 320px–1440px!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
