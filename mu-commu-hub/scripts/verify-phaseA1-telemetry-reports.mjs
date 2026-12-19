import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3476;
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
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  // 1. Dexie v2 schema upgrade & seeded auditLogs + reports verification
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');
  await page.waitForTimeout(300);

  const dbCheck = await page.evaluate(async () => {
    const bridge = window.__MU_CONNECT_V7__;
    assertDefined(bridge, "__MU_CONNECT_V7__ bridge missing");
    const counts = await bridge.getDatabaseCounts();
    const idbInfo = await new Promise((resolve, reject) => {
      const req = indexedDB.open("mu-connect-v7");
      req.onsuccess = () => {
        const db = req.result;
        const result = {
          version: db.version,
          stores: Array.from(db.objectStoreNames),
        };
        db.close();
        resolve(result);
      };
      req.onerror = () => reject(req.error);
    });
    return { counts, idbInfo, seedVersion: bridge.seedVersion };

    function assertDefined(v, msg) {
      if (!v) throw new Error(msg);
    }
  });

  assert.ok(
    dbCheck.idbInfo.version >= 30,
    `IndexedDB mu-connect-v7 must be Dexie v3+ (native IDB version >= 30), got ${dbCheck.idbInfo.version}`,
  );
  assert.ok(
    dbCheck.idbInfo.stores.includes("auditLogs"),
    "mu-connect-v7 must include auditLogs store",
  );
  assert.ok(
    dbCheck.idbInfo.stores.includes("reports"),
    "mu-connect-v7 must include reports store",
  );
  assert.ok(
    dbCheck.idbInfo.stores.includes("systemSettings"),
    "mu-connect-v7 must include systemSettings store",
  );
  assert.ok(
    dbCheck.counts.auditLogs >= 70,
    `Expected >= 70 seeded auditLogs, got ${dbCheck.counts.auditLogs}`,
  );
  assert.equal(
    dbCheck.counts.reports,
    10,
    `Expected 10 seeded reports, got ${dbCheck.counts.reports}`,
  );

  // 2. Live Auto-Telemetry across real user actions:
  //    /home -> /communities -> RSVP toggle on ev1 -> chat message -> TH<->EN toggle
  await page.goto(`${BASE_URL}/communities`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');
  await page.waitForTimeout(200);

  // Open ev1 on /home and toggle RSVP (cancel -> re-join)
  await page.goto(`${BASE_URL}/home?event=ev1`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="event-detail-sheet"]');
  await page.waitForSelector('[data-testid="detail-rsvp-btn"]');
  await page.locator('[data-testid="detail-rsvp-btn"]').click();
  await page.waitForTimeout(250);
  await page.locator('[data-testid="detail-rsvp-btn"]').click();
  await page.waitForTimeout(250);

  // Send a chat message in /messages
  await page.goto(`${BASE_URL}/messages?conversation=conv_dm1`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="chat-composer-input"]');
  await page
    .locator('[data-testid="chat-composer-input"]')
    .fill("Phase A1 live telemetry ping!");
  await page.locator('[data-testid="chat-send-btn"]').click();
  await page.waitForTimeout(300);

  // Switch locale TH -> EN via sidebar language switcher
  await page.locator('aside button:has-text("English")').first().click();
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");

  // Verify live auditLogs captured all actions
  const liveLogsCheck = await page.evaluate(async () => {
    const res = await window.__MU_CONNECT_V7__.services.admin.listLogs({
      page: 1,
      pageSize: 100,
    });
    if (!res.success) throw new Error(res.error.message);
    return res.data.items;
  });

  const hasLiveLog = (predicate) =>
    liveLogsCheck.some((l) => !l.id.startsWith("log_seed_") && predicate(l));

  assert.ok(
    hasLiveLog(
      (l) =>
        l.category === "navigation" &&
        l.action === "navigation.page_view" &&
        l.route?.startsWith("/home"),
    ),
    "Missing live navigation.page_view log for /home",
  );
  assert.ok(
    hasLiveLog(
      (l) =>
        l.category === "navigation" &&
        l.action === "navigation.page_view" &&
        l.route?.startsWith("/communities"),
    ),
    "Missing live navigation.page_view log for /communities",
  );
  assert.ok(
    hasLiveLog(
      (l) =>
        l.category === "event" &&
        l.action === "event.rsvp.cancel" &&
        l.targetId === "ev1" &&
        l.actorId === "u0",
    ),
    "Missing live event.rsvp.cancel log for ev1",
  );
  assert.ok(
    hasLiveLog(
      (l) =>
        l.category === "event" &&
        l.action === "event.rsvp.join" &&
        l.targetId === "ev1" &&
        l.actorId === "u0",
    ),
    "Missing live event.rsvp.join log for ev1",
  );
  assert.ok(
    hasLiveLog(
      (l) =>
        l.category === "chat" &&
        l.action === "chat.message.send" &&
        l.actorId === "u0",
    ),
    "Missing live chat.message.send log",
  );
  assert.ok(
    hasLiveLog(
      (l) =>
        l.category === "system" &&
        l.action === "ui.locale.switch" &&
        l.metadata?.to === "en",
    ),
    "Missing live ui.locale.switch log",
  );

  // 3. Report Content Flow on Event (/home?event=ev1) + Zod Validation + Duplicate Guard
  await page.goto(`${BASE_URL}/home?event=ev1`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="detail-report-event-btn"]');
  await page.locator('[data-testid="detail-report-event-btn"]').click();
  await page.waitForSelector('[data-testid="report-content-modal"]');
  await page.waitForTimeout(220);

  // Zod validation check (< 10 chars rejected)
  await page.locator('[data-testid="report-details-input"]').fill("too short");
  await page.locator('[data-testid="report-submit-btn"]').click();
  await page.waitForSelector('[data-testid="report-details-error"]');

  // Select reason & submit valid report
  await page.locator('[data-testid="report-reason-misleading_info"]').click();
  await page
    .locator('[data-testid="report-details-input"]')
    .fill("Court booking number changed from Court 2 to Court 5 without notice.");
  await page.locator('[data-testid="report-submit-btn"]').click();
  await page.waitForSelector('[data-testid="report-content-modal"]', {
    state: "detached",
  });
  await page.waitForTimeout(200);

  const afterEventReport = await page.evaluate(async () => {
    const reportsRes = await window.__MU_CONNECT_V7__.services.reports.listReports();
    const logsRes = await window.__MU_CONNECT_V7__.services.admin.listLogs({
      category: "report",
      pageSize: 30,
    });
    return {
      reports: reportsRes.success ? reportsRes.data : [],
      reportLogs: logsRes.success ? logsRes.data.items : [],
    };
  });

  assert.equal(afterEventReport.reports.length, 11, "Reports count must be 11 after submitting event report");
  assert.ok(
    afterEventReport.reports.some(
      (r) =>
        r.targetType === "event" &&
        r.targetId === "ev1" &&
        r.reporterId === "u0" &&
        r.reason === "misleading_info",
    ),
    "Submitted event report must be persisted in IndexedDB",
  );
  assert.ok(
    afterEventReport.reportLogs.some(
      (l) =>
        !l.id.startsWith("log_seed_") &&
        l.action === "report.submit" &&
        l.metadata?.reportedTargetId === "ev1",
    ),
    "report.submit audit log must be recorded for ev1",
  );

  // Duplicate open report guard on same event (ev1)
  await page.locator('[data-testid="detail-report-event-btn"]').click();
  await page.waitForSelector('[data-testid="report-content-modal"]');
  await page
    .locator('[data-testid="report-details-input"]')
    .fill("Attempting a duplicate report on the same event.");
  await page.locator('[data-testid="report-submit-btn"]').click();
  await page.waitForSelector('[data-testid="report-content-modal"]', {
    state: "detached",
  });
  await page.waitForTimeout(200);

  const afterDuplicateAttempt = await page.evaluate(async () => {
    const res = await window.__MU_CONNECT_V7__.services.reports.listReports();
    return res.success ? res.data.length : -1;
  });
  assert.equal(
    afterDuplicateAttempt,
    11,
    "Duplicate open report on ev1 must be prevented",
  );

  // 4. Own profile hides Report button; Peer profile shows Report button & persists across reload
  await page.goto(`${BASE_URL}/profile/tester`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-header"]');
  assert.equal(
    await page.locator('[data-testid="profile-report-btn"]').count(),
    0,
    "Own profile must NEVER show a Report Profile button",
  );

  await page.goto(`${BASE_URL}/profile/nattapong.w`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-report-btn"]');
  await page.locator('[data-testid="profile-report-btn"]').click();
  await page.waitForSelector('[data-testid="report-content-modal"]');

  // Verify 0px horizontal overflow on mobile 320px & 390px while ReportContentModal is open
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(100);
    const overflow = await page.evaluate(() => {
      const dlg = document.querySelector('[data-testid="report-content-modal"]');
      return {
        doc: document.documentElement.scrollWidth - window.innerWidth,
        dlg: dlg ? dlg.scrollWidth - dlg.clientWidth : 999,
      };
    });
    assert.ok(
      overflow.doc <= 0 && overflow.dlg <= 1,
      `ReportContentModal horizontal overflow at ${width}px: ${JSON.stringify(overflow)}`,
    );
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(100);

  await page.locator('[data-testid="report-reason-impersonation"]').click();
  await page
    .locator('[data-testid="report-details-input"]')
    .fill("Testing critical priority impersonation report on peer profile.");
  await page.locator('[data-testid="report-submit-btn"]').click();
  await page.waitForSelector('[data-testid="report-content-modal"]', {
    state: "detached",
  });
  await page.waitForTimeout(200);

  // Reload to verify persistence
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');

  // 5. Verify adminService.getOverviewStats(14), updateReport moderation, and exportDataset
  const adminSuite = await page.evaluate(async () => {
    const { admin, reports, users } = window.__MU_CONNECT_V7__.services;
    const statsRes = await admin.getOverviewStats(14);
    if (!statsRes.success) throw new Error(statsRes.error.message);

    const allReportsRes = await reports.listReports();
    if (!allReportsRes.success) throw new Error(allReportsRes.error.message);

    const peerReport = allReportsRes.data.find(
      (r) => r.targetType === "user" && r.targetId === "u2" && r.reporterId === "u0",
    );
    if (!peerReport) throw new Error("Peer profile report did not persist across reload");

    // Exercise updateReport + atomic warn_user moderation action
    const modRes = await reports.updateReport(peerReport.id, {
      status: "resolved",
      resolutionAction: "warn_user",
      adminNote: "Verified warning via Phase A1 test.",
    });
    if (!modRes.success) throw new Error(modRes.error.message);

    const moderatedUserRes = await users.getByUsername("nattapong.w");
    const exportLogsRes = await admin.exportDataset("logs");
    const exportReportsRes = await admin.exportDataset("reports");
    const exportStatsRes = await admin.exportDataset("stats");

    const adminLogsRes = await admin.listLogs({ category: "admin", pageSize: 30 });

    return {
      stats: statsRes.data,
      peerReportPriority: peerReport.priority,
      moderatedUserStatus: moderatedUserRes.success
        ? moderatedUserRes.data?.moderationStatus
        : null,
      exportLogsCsvLen: exportLogsRes.success ? (exportLogsRes.data.csv?.length ?? 0) : 0,
      exportReportsCsvLen: exportReportsRes.success
        ? (exportReportsRes.data.csv?.length ?? 0)
        : 0,
      exportStatsJsonLen: exportStatsRes.success ? exportStatsRes.data.json.length : 0,
      adminActions: adminLogsRes.success
        ? adminLogsRes.data.items.map((l) => l.action)
        : [],
    };
  });

  const { stats } = adminSuite;
  assert.equal(adminSuite.peerReportPriority, "critical");
  assert.equal(adminSuite.moderatedUserStatus, "warned");
  assert.ok(adminSuite.exportLogsCsvLen > 100, "Logs CSV export must be non-empty");
  assert.ok(adminSuite.exportReportsCsvLen > 100, "Reports CSV export must be non-empty");
  assert.ok(adminSuite.exportStatsJsonLen > 200, "Stats JSON export must be non-empty");
  assert.ok(adminSuite.adminActions.includes("admin.report.update"));
  assert.ok(adminSuite.adminActions.includes("admin.content.moderate"));
  assert.ok(adminSuite.adminActions.includes("admin.export"));

  assert.ok(stats.users.total >= 18, "stats.users.total must be >= 18");
  assert.ok(stats.users.byFaculty.length >= 6, "stats.users.byFaculty must list faculties");
  assert.ok(stats.events.total >= 15, "stats.events.total must be >= 15");
  assert.ok(stats.events.totalRsvps > 0, "stats.events.totalRsvps must be > 0");
  assert.ok(stats.communities.total >= 8, "stats.communities.total must be >= 8");
  assert.ok(stats.communities.totalPosts >= 15, "stats.communities.totalPosts must be >= 15");
  assert.ok(stats.connect.totalListings >= 10, "stats.connect.totalListings must be >= 10");
  assert.ok(stats.connect.totalRequests > 0, "stats.connect.totalRequests must be > 0");
  assert.ok(stats.chat.totalConversations >= 6, "stats.chat.totalConversations must be >= 6");
  assert.ok(stats.chat.totalMessages >= 14, "stats.chat.totalMessages must be >= 14");
  assert.ok(stats.media.totalGalleryItems >= 16, "stats.media.totalGalleryItems must be >= 16");
  assert.equal(stats.reports.total, 12, "stats.reports.total must equal 12");
  assert.ok(stats.reports.highOrCriticalOpen >= 3, "stats.reports.highOrCriticalOpen must be >= 3");
  assert.ok(stats.logs.total >= 95, `Expected >= 95 logs, got ${stats.logs.total}`);
  assert.ok(stats.logs.last24h > 0, "stats.logs.last24h must be > 0");
  assert.ok(stats.logs.last7d > 0, "stats.logs.last7d must be > 0");
  assert.equal(stats.dailyTrends.length, 14, "stats.dailyTrends must have 14 daily buckets");
  assert.ok(stats.topCommunities.length > 0, "stats.topCommunities must be populated");
  assert.ok(stats.topActiveUsers.length > 0, "stats.topActiveUsers must be populated");
  assert.ok(
    stats.crossFacultyMetrics.crossFacultyEventParticipationRate > 0,
    "crossFacultyEventParticipationRate must be > 0",
  );
  assert.ok(
    stats.crossFacultyMetrics.multiFacultyCommunitiesCount > 0,
    "multiFacultyCommunitiesCount must be > 0",
  );

  // 6. Strict Direct-Link Security Check: ZERO links/buttons pointing to /wingardiumleviosa or /admin across regular UI & ⌘K
  const forbiddenRegex = /\/wingardiumleviosa|\/admin\b/i;
  const routesToAudit = [
    "/",
    "/login",
    "/home",
    "/communities",
    "/connect",
    "/messages",
    "/profile/tester",
  ];

  for (const route of routesToAudit) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(150);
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
      `Found forbidden admin link/button on ${route}: ${JSON.stringify(leaks)}`,
    );
  }

  // Check ⌘K Global Search Palette for both "wingardiumleviosa" and "admin"
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');
  await page.keyboard.press("Control+k");
  await page.waitForSelector('[data-testid="search-palette"]');

  for (const query of ["", "wingardiumleviosa", "admin"]) {
    await page.locator('[data-testid="search-palette-input"]').fill(query);
    await page.waitForTimeout(250);
    const paletteText = await page
      .locator('[data-testid="search-palette-list"]')
      .innerText();
    assert.ok(
      !forbiddenRegex.test(paletteText) && !/wingardiumleviosa/i.test(paletteText),
      `Global Search palette leaked admin route for query "${query}": ${paletteText}`,
    );
  }
  await page.keyboard.press("Escape");

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    `PASS: Phase A1 verified — Dexie v2 (${dbCheck.counts.auditLogs} seeded logs, ${dbCheck.counts.reports} seeded reports), live auto-telemetry across routes/RSVP/chat/locale/reports, ReportContentModal Zod + duplicate guard + persistence, full getOverviewStats(14) + moderation + export, and 0 /wingardiumleviosa or /admin leaks across all regular UI routes & ⌘K!`,
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
