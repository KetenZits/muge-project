import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3478;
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
  await waitForServer(`${BASE_URL}/home`);

  // 1. Stealth HTTP Checks: /admin must be 404; /wingardiumleviosa must emit noindex, nofollow
  const admin404Res = await fetch(`${BASE_URL}/admin`);
  assert.equal(
    admin404Res.status,
    404,
    `Expected /admin to return 404, got ${admin404Res.status}`,
  );

  const consoleHtmlRes = await fetch(`${BASE_URL}${ADMIN_PATH}`);
  assert.equal(
    consoleHtmlRes.status,
    200,
    `Expected ${ADMIN_PATH} to return 200, got ${consoleHtmlRes.status}`,
  );
  const consoleHtml = await consoleHtmlRes.text();
  assert.match(
    consoleHtml,
    /<meta[^>]*name="robots"[^>]*noindex[^>]*nofollow/i,
    `${ADMIN_PATH} HTML must include noindex, nofollow robots meta tag`,
  );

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
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error" || /hydration|mismatch/i.test(msg.text())) {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  // 2. Strict Stealth Check across all regular student routes & ⌘K Global Search
  const studentRoutes = [
    "/",
    "/login",
    "/home",
    "/communities",
    "/connect",
    "/messages",
    "/profile/tester",
  ];
  for (const route of studentRoutes) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(120);
    const leaks = await page.evaluate(() => {
      const nodes = Array.from(
        document.querySelectorAll("a, button, [role='menuitem'], [role='link']"),
      );
      return nodes
        .map((el) => ({
          tag: el.tagName,
          href: el.getAttribute("href") ?? "",
          text: (el.textContent ?? "").trim(),
          aria: el.getAttribute("aria-label") ?? "",
        }))
        .filter(
          (item) =>
            /\/wingardiumleviosa|\/admin\b/i.test(item.href) ||
            /wingardiumleviosa/i.test(item.text) ||
            /wingardiumleviosa/i.test(item.aria),
        );
    });
    assert.deepEqual(
      leaks,
      [],
      `Found stealth leak on ${route}: ${JSON.stringify(leaks)}`,
    );
  }

  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');
  await page.keyboard.press("Control+k");
  await page.waitForSelector('[data-testid="search-palette"]');
  for (const query of ["", "wingardiumleviosa", "admin"]) {
    await page.locator('[data-testid="search-palette-input"]').fill(query);
    await page.waitForTimeout(200);
    const text = await page
      .locator('[data-testid="search-palette-list"]')
      .innerText();
    assert.ok(
      !/wingardiumleviosa|\/admin\b/i.test(text),
      `Global Search leaked admin route for "${query}": ${text}`,
    );
  }
  await page.keyboard.press("Escape");

  // 3. Load /wingardiumleviosa, unlock Operations Vault (Phase A4 gate), & verify dashboard
  await page.goto(`${BASE_URL}${ADMIN_PATH}`, { waitUntil: "networkidle" });
  await page.waitForSelector(
    '[data-testid="admin-gate-password-input"], [data-testid="admin-overview-dashboard"]',
  );
  const gateInput = page.locator('[data-testid="admin-gate-password-input"]');
  if (await gateInput.isVisible().catch(() => false)) {
    await gateInput.fill("mu-ops-2026");
    await page.locator('[data-testid="admin-gate-submit"]').click();
  }
  await page.waitForSelector('[data-testid="admin-overview-dashboard"]');
  await page.waitForSelector('[data-testid="admin-kpi-grid"]');

  const requiredTestIds = [
    "admin-shell",
    "admin-urgent-reports-banner",
    "kpi-students",
    "kpi-events",
    "kpi-communities",
    "kpi-connect",
    "kpi-messages",
    "kpi-reports",
    "kpi-telemetry",
    "kpi-media",
    "admin-trend-chart",
    "admin-dual-mode-card",
    "admin-cross-faculty-card",
    "admin-top-communities",
    "admin-top-routes",
    "admin-top-searches",
    "admin-reports-summary",
    "admin-top-users",
    "admin-recent-audit-stream",
  ];
  for (const tid of requiredTestIds) {
    assert.equal(
      await page.locator(`[data-testid="${tid}"]`).count(),
      1,
      `Missing expected dashboard section [data-testid="${tid}"]`,
    );
  }

  const initialTrendColumns = await page
    .locator('[data-testid="admin-trend-chart"] svg rect[role="button"]')
    .count();
  assert.equal(
    initialTrendColumns,
    14,
    `Expected 14 daily chart points by default, got ${initialTrendColumns}`,
  );

  // Verify range switcher (7D -> 30D -> 14D) syncs ?range= and chart points
  await page.locator('[data-testid="admin-range-7"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("range") === "7",
  );
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        '[data-testid="admin-trend-chart"] svg rect[role="button"]',
      ).length === 7,
  );

  await page.locator('[data-testid="admin-range-30"]').click();
  await page.waitForFunction(
    () => new URLSearchParams(window.location.search).get("range") === "30",
  );
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        '[data-testid="admin-trend-chart"] svg rect[role="button"]',
      ).length === 30,
  );

  await page.locator('[data-testid="admin-range-14"]').click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        '[data-testid="admin-trend-chart"] svg rect[role="button"]',
      ).length === 14,
  );

  // Interactive series pill toggle
  await page.locator('[data-testid="trend-toggle-reports"]').click();
  assert.equal(
    await page
      .locator('[data-testid="trend-toggle-reports"]')
      .getAttribute("aria-pressed"),
    "true",
  );

  // 4. Export JSON & Export CSV -> valid downloads + live admin.export log entry
  const [jsonDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-testid="admin-export-json-btn"]').click(),
  ]);
  assert.match(jsonDownload.suggestedFilename(), /^mu-connect-stats-.*\.json$/);
  await page.waitForTimeout(250);

  const [csvDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-testid="admin-export-csv-btn"]').click(),
  ]);
  assert.match(csvDownload.suggestedFilename(), /^mu-connect-stats-.*\.csv$/);
  await page.waitForTimeout(300);

  const exportLogVisible = await page
    .locator('[data-testid="recent-audit-row"][data-action="admin.export"]')
    .count();
  assert.ok(
    exportLogVisible >= 1,
    "Exporting JSON/CSV must immediately append admin.export log to Live Recent Audit Stream",
  );

  // 5. Live End-to-End Telemetry Reflection: toggle RSVP on /home -> reflected on /wingardiumleviosa
  const rsvpsBefore = Number(
    (await page.locator('[data-testid="kpi-events-rsvps"]').innerText()).trim(),
  );
  assert.ok(rsvpsBefore > 0, "Expected non-zero initial RSVPs");

  await page.goto(`${BASE_URL}/home?event=ev1`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="detail-rsvp-btn"]');
  await page.locator('[data-testid="detail-rsvp-btn"]').click();
  await page.waitForTimeout(300);

  await page.goto(`${BASE_URL}${ADMIN_PATH}`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="kpi-events-rsvps"]');
  const rsvpsAfter = Number(
    (await page.locator('[data-testid="kpi-events-rsvps"]').innerText()).trim(),
  );
  assert.notEqual(
    rsvpsAfter,
    rsvpsBefore,
    `Expected RSVP KPI to update immediately after toggling RSVP (${rsvpsBefore} -> ${rsvpsAfter})`,
  );

  const liveRsvpRows = await page
    .locator(
      '[data-testid="recent-audit-row"][data-action="event.rsvp.cancel"], [data-testid="recent-audit-row"][data-action="event.rsvp.join"]',
    )
    .count();
  assert.ok(
    liveRsvpRows >= 1,
    "Live Recent Audit Stream must immediately show the new event.rsvp.* entry",
  );

  // 6. Visit all 3 Phase A3 sub-routes via Admin Sidebar
  await page.locator('[data-testid="admin-nav-reports"]').click();
  await page.waitForSelector('[data-testid="admin-reports-view"]');

  await page.locator('[data-testid="admin-nav-logs"]').click();
  await page.waitForSelector('[data-testid="admin-logs-view"]');

  await page.locator('[data-testid="admin-nav-content"]').click();
  await page.waitForSelector('[data-testid="admin-content-view"]');

  await page.locator('[data-testid="admin-nav-overview"]').click();
  await page.waitForSelector('[data-testid="admin-overview-dashboard"]');

  // 7. Bilingual TH <-> EN Live Toggle inside Admin Console
  const initialLang = await page.evaluate(() => document.documentElement.lang);
  await page.locator('[data-testid="admin-locale-toggle"]').click();
  await page.waitForTimeout(200);
  const toggledLang = await page.evaluate(() => document.documentElement.lang);
  assert.notEqual(toggledLang, initialLang, "Locale toggle must switch language");
  if (toggledLang === "en") {
    assert.match(
      await page.locator('[data-testid="admin-topbar-title"]').innerText(),
      /Overview & Analytics/,
    );
  } else {
    assert.match(
      await page.locator('[data-testid="admin-topbar-title"]').innerText(),
      /ภาพรวมและสถิติ/,
    );
  }

  // 8. Responsive 0-Horizontal-Overflow Check across 320px–1920px
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(120);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.ok(
      overflow <= 0,
      `Horizontal overflow ${overflow}px on ${ADMIN_PATH} at ${width}px`,
    );
  }

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    `PASS: Phase A2 ${ADMIN_PATH} verified — /admin returns 404, 0 stealth leaks across regular UI & ⌘K, noindex/nofollow present, all 8 KPIs + SVG charts + breakdowns + live audit stream rendered, ?range=7|14|30 + JSON/CSV downloads + live RSVP telemetry verified, all 3 Phase A3 sub-routes healthy, TH↔EN live, and 0 overflow across 320px–1920px!`,
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
