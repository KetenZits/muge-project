import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3480;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ADMIN_PATH = "/wingardiumleviosa";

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
  await waitForServer(`${BASE_URL}${ADMIN_PATH}/reports`);

  // 1. Stealth check: /admin must remain 404
  const admin404 = await fetch(`${BASE_URL}/admin`);
  assert.equal(admin404.status, 404, "/admin must return 404");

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
    acceptDownloads: true,
  });
  await context.addCookies([
    {
      name: "mu-connect-locale",
      value: "en",
      url: BASE_URL,
    },
  ]);
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error" || /hydration|mismatch/i.test(msg.text())) {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  // =========================================================================
  // 2. Reports & Moderation Queue (/wingardiumleviosa/reports)
  // =========================================================================
  await page.goto(`${BASE_URL}${ADMIN_PATH}/reports`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector(
    '[data-testid="admin-gate-password-input"], [data-testid="admin-reports-view"]',
  );
  const gateInput = page.locator('[data-testid="admin-gate-password-input"]');
  if (await gateInput.isVisible().catch(() => false)) {
    await gateInput.fill("mu-ops-2026");
    await page.locator('[data-testid="admin-gate-submit"]').click();
  }
  await page.waitForSelector('[data-testid="admin-reports-view"]');
  await page.waitForSelector('[data-testid="admin-nav-reports-badge"]');

  const initialBadge = Number(
    (await page.locator('[data-testid="admin-nav-reports-badge"]').innerText()).trim(),
  );
  assert.equal(initialBadge, 6, `Expected 6 open/investigating reports, got ${initialBadge}`);

  // URL-synced multi-facet filtering
  await page.locator('[data-testid="reports-filter-status"]').selectOption("open");
  await page.locator('[data-testid="reports-filter-priority"]').selectOption("medium");
  await page.locator('[data-testid="reports-filter-target"]').selectOption("event");
  await page.locator('[data-testid="reports-search-input"]').fill("Badminton");
  await page.waitForFunction(() => {
    const p = new URLSearchParams(window.location.search);
    return (
      p.get("status") === "open" &&
      p.get("priority") === "medium" &&
      p.get("targetType") === "event" &&
      p.get("q") === "Badminton"
    );
  });

  // Open rep_seed_2 (event ev9) in ReportDetailDrawer
  await page.locator('[data-testid="report-row-rep_seed_2"]').click();
  await page.waitForSelector('[data-testid="report-detail-drawer"]');
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("report") === "rep_seed_2",
  );
  await page.waitForSelector('[data-testid="report-preview-live-status"]');

  const previewText = await page
    .locator('[data-testid="report-live-target-preview"]')
    .innerText();
  assert.match(
    previewText,
    /Mid-Month Salaya Badminton Mixed Doubles/,
    "Live Target Preview must resolve actual ev9 event from IndexedDB",
  );

  // Select resolved + destructive cancel_event -> verify 2-step checkbox guards submit button
  await page.locator('[data-testid="report-decision-status"]').selectOption("resolved");
  await page
    .locator('[data-testid="report-decision-action"]')
    .selectOption("cancel_event");
  await page
    .locator('[data-testid="report-decision-note"]')
    .fill("Confirmed Sports Complex maintenance conflict; event cancelled.");

  assert.equal(
    await page.locator('[data-testid="report-decision-submit"]').isDisabled(),
    true,
    "Submit must stay disabled until 2-step destructive confirmation checkbox is checked",
  );
  await page.locator('[data-testid="report-destructive-confirm"]').check();
  assert.equal(
    await page.locator('[data-testid="report-decision-submit"]').isDisabled(),
    false,
  );
  await page.locator('[data-testid="report-decision-submit"]').click();

  // Verify live preview status flips to cancelled & sidebar badge decrements 6 -> 5
  await page.waitForFunction(() => {
    const badge = document.querySelector('[data-testid="admin-nav-reports-badge"]');
    const status = document.querySelector('[data-testid="report-preview-live-status"]');
    return (
      badge?.textContent?.trim() === "5" &&
      /cancelled/i.test(status?.textContent ?? "")
    );
  });

  // Reload to verify persistence across full page reload
  await page.goto(`${BASE_URL}${ADMIN_PATH}/reports`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="report-row-rep_seed_2"]');
  assert.equal(
    await page
      .locator('[data-testid="report-row-rep_seed_2"]')
      .getAttribute("data-status"),
    "resolved",
  );
  assert.equal(
    (await page.locator('[data-testid="admin-nav-reports-badge"]').innerText()).trim(),
    "5",
  );

  // Export Reports JSON & CSV
  const [repJsonDl] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-testid="reports-export-json-btn"]').click(),
  ]);
  assert.match(repJsonDl.suggestedFilename(), /^mu-connect-reports-.*\.json$/);
  await page.waitForTimeout(200);

  const [repCsvDl] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-testid="reports-export-csv-btn"]').click(),
  ]);
  assert.match(repCsvDl.suggestedFilename(), /^mu-connect-reports-.*\.csv$/);
  await page.waitForTimeout(200);

  // Confirm moderated event ev9 reflects cancelled state in student Campus App too!
  await page.goto(`${BASE_URL}/home?event=ev9`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="event-detail-sheet"]');
  assert.match(
    await page.locator('[data-testid="event-detail-sheet"]').innerText(),
    /Cancelled/i,
    "Cancelled event ev9 must show Cancelled status in the student app",
  );

  // =========================================================================
  // 3. Full Audit Log Explorer (/wingardiumleviosa/logs)
  // =========================================================================
  await page.goto(`${BASE_URL}${ADMIN_PATH}/logs`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="admin-logs-view"]');

  // Verify newly created admin.report.update & admin.content.moderate logs exist
  await page.locator('[data-testid="logs-filter-category"]').selectOption("admin");
  await page.locator('[data-testid="logs-filter-severity"]').selectOption("warn");
  await page.locator('[data-testid="logs-search-input"]').fill("Mid-Month");
  await page.waitForFunction(() => {
    const p = new URLSearchParams(window.location.search);
    return (
      p.get("category") === "admin" &&
      p.get("severity") === "warn" &&
      p.get("q") === "Mid-Month"
    );
  });
  await page.waitForSelector(
    '[data-testid="log-table-row"][data-action="admin.content.moderate"]',
  );

  // Open LogDetailDrawer & verify formatted JSON + Copy JSON
  await page
    .locator('[data-testid="log-table-row"][data-action="admin.content.moderate"]')
    .first()
    .click();
  await page.waitForSelector('[data-testid="log-detail-drawer"]');
  const jsonText = await page
    .locator('[data-testid="log-json-payload"]')
    .innerText();
  assert.match(jsonText, /"cancel_event"/);
  await page.locator('[data-testid="log-copy-json-btn"]').click();
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="log-detail-drawer"]', {
    state: "detached",
  });

  // Clear filters and verify pagination (Next -> page=2 -> Prev -> page=1)
  await page.locator('[data-testid="logs-clear-filters"]').click();
  await page.waitForSelector('[data-testid="logs-next-page"]');
  await page.locator('[data-testid="logs-next-page"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("page") === "2",
  );
  await page.locator('[data-testid="logs-prev-page"]').click();
  await page.waitForFunction(
    () => !new URLSearchParams(window.location.search).get("page"),
  );

  // Export Logs JSON & CSV
  const [logJsonDl] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-testid="logs-export-json-btn"]').click(),
  ]);
  assert.match(logJsonDl.suggestedFilename(), /^mu-connect-logs-.*\.json$/);
  await page.waitForTimeout(200);

  const [logCsvDl] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-testid="logs-export-csv-btn"]').click(),
  ]);
  assert.match(logCsvDl.suggestedFilename(), /^mu-connect-logs-.*\.csv$/);
  await page.waitForTimeout(200);

  // =========================================================================
  // 4. Users & Campus Content Console (/wingardiumleviosa/content)
  // =========================================================================
  await page.goto(`${BASE_URL}${ADMIN_PATH}/content`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="content-panel-users"]');

  // Warn -> Suspend -> Restore non-current user u12 (@danai.v)
  await page.locator('[data-testid="user-action-warn-u12"]').click();
  await page.waitForSelector('[data-testid="content-confirm-modal"]');
  await page
    .locator('[data-testid="content-confirm-note"]')
    .fill("Phase A3 test warning");
  await page.locator('[data-testid="content-confirm-submit"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="content-user-row-u12"]')
        ?.getAttribute("data-standing") === "warned",
  );

  await page.locator('[data-testid="user-action-suspend-u12"]').click();
  await page.waitForSelector('[data-testid="content-confirm-modal"]');
  await page.locator('[data-testid="content-confirm-submit"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="content-user-row-u12"]')
        ?.getAttribute("data-standing") === "suspended",
  );

  await page.locator('[data-testid="user-action-active-u12"]').click();
  await page.waitForSelector('[data-testid="content-confirm-modal"]');
  await page.locator('[data-testid="content-confirm-submit"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="content-user-row-u12"]')
        ?.getAttribute("data-standing") === "active",
  );

  // Tab 2: Events -> confirm ev9 is cancelled
  await page.locator('[data-testid="content-tab-events"]').click();
  await page.waitForSelector('[data-testid="content-panel-events"]');
  assert.equal(
    await page
      .locator('[data-testid="content-event-row-ev9"]')
      .getAttribute("data-status"),
    "cancelled",
  );

  // Tab 3: Community Posts -> delete post cp3 & verify persistence across reload
  await page.locator('[data-testid="content-tab-posts"]').click();
  await page.waitForSelector('[data-testid="content-post-row-cp3"]');
  await page.locator('[data-testid="post-delete-cp3"]').click();
  await page.waitForSelector('[data-testid="content-confirm-modal"]');
  await page
    .locator('[data-testid="content-confirm-note"]')
    .fill("Removing test post in Phase A3 verification.");
  await page.locator('[data-testid="content-confirm-submit"]').click();
  await page.waitForSelector('[data-testid="content-post-row-cp3"]', {
    state: "detached",
  });

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="content-panel-posts"]');
  assert.equal(
    await page.locator('[data-testid="content-post-row-cp3"]').count(),
    0,
    "Deleted community post cp3 must stay deleted across reload",
  );

  // Tab 4: Connect Listings -> close listing cl8 & verify persistence
  await page.locator('[data-testid="content-tab-connect"]').click();
  await page.waitForSelector('[data-testid="content-listing-row-cl8"]');
  await page.locator('[data-testid="listing-close-cl8"]').click();
  await page.waitForSelector('[data-testid="content-confirm-modal"]');
  await page.locator('[data-testid="content-confirm-submit"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="content-listing-row-cl8"]')
        ?.getAttribute("data-status") === "closed",
  );

  // Tab 5: Gallery Media -> renders real gallery photos
  await page.locator('[data-testid="content-tab-gallery"]').click();
  await page.waitForSelector('[data-testid="content-panel-gallery"]');
  assert.ok(
    (await page
      .locator('[data-testid="content-panel-gallery"] article')
      .count()) >= 16,
    "Gallery Media tab must display seeded gallery photos",
  );

  // =========================================================================
  // 5. Bilingual TH <-> EN Toggle + Responsive 0-Overflow Check (320px–1920px)
  // =========================================================================
  await page.locator('[data-testid="admin-locale-toggle"]').click();
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  assert.match(
    await page.locator('[data-testid="admin-topbar-title"]').innerText(),
    /ผู้ใช้และเนื้อหา/,
  );

  for (const subroute of [
    `${ADMIN_PATH}/reports`,
    `${ADMIN_PATH}/logs`,
    `${ADMIN_PATH}/content`,
  ]) {
    await page.goto(`${BASE_URL}${subroute}`, { waitUntil: "networkidle" });
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(100);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.ok(
        overflow <= 0,
        `Horizontal overflow ${overflow}px on ${subroute} at ${width}px`,
      );
    }
  }

  // Final stealth check on /home
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  const homeLeaks = await page.evaluate(() =>
    Array.from(document.querySelectorAll("a, button")).filter((el) =>
      /wingardiumleviosa|\/admin\b/i.test(
        `${el.getAttribute("href") ?? ""} ${el.textContent ?? ""}`,
      ),
    ).length,
  );
  assert.equal(homeLeaks, 0, "Student /home page must have 0 stealth leaks");

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    "PASS: Phase A3 /wingardiumleviosa/{reports,logs,content} verified — full Report -> 2-Step Moderation -> DB & Student App sync -> Reload persistence, Audit Log Explorer filters/pagination/JSON Inspector/Copy/Exports, 5-tab Users & Content Governance (Warn/Suspend/Restore, Cancel Event, Delete Post, Close Listing, Gallery Media), TH↔EN toggle, /admin 404 + 0 stealth leaks, and 0 overflow across 320px–1920px!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
