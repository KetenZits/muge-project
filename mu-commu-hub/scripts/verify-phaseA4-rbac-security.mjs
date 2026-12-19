import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3482;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ADMIN_PATH = "/wingardiumleviosa";
const DEFAULT_PASSCODE = "mu-ops-2026";
const ROTATED_PASSCODE = "salaya-ops-999";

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

  // =========================================================================
  // 1. Layer 1 Stealth & Robots Meta Verification
  // =========================================================================
  const admin404 = await fetch(`${BASE_URL}/admin`);
  assert.equal(admin404.status, 404, "/admin must remain HTTP 404");

  for (const route of [ADMIN_PATH, `${ADMIN_PATH}/roles`]) {
    const res = await fetch(`${BASE_URL}${route}`);
    assert.equal(res.status, 200, `Expected ${route} to return 200`);
    const html = await res.text();
    assert.match(
      html,
      /<meta[^>]*name="robots"[^>]*noindex[^>]*nofollow/i,
      `${route} must include noindex, nofollow`,
    );
  }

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
  await context.addCookies([
    { name: "mu-connect-locale", value: "en", url: BASE_URL },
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
  // 2. Dexie v3 Schema, Seed Roles & SHA-256 Hash Integrity Check
  // =========================================================================
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');

  const expectedDefaultHash = createHash("sha256")
    .update(DEFAULT_PASSCODE)
    .digest("hex");

  const seedAudit = await page.evaluate(async () => {
    const bridge = window.__MU_CONNECT_V7__;
    const counts = await bridge.getDatabaseCounts();
    const u0 = await bridge.services.users.getByUsername("tester");
    const u1 = await bridge.services.users.getByUsername("pimchanok.s");
    const u2 = await bridge.services.users.getByUsername("nattapong.w");
    const u3 = await bridge.services.users.getByUsername("sirinya.k");
    const idbCheck = await new Promise((resolve, reject) => {
      const req = indexedDB.open("mu-connect-v7");
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("systemSettings", "readonly");
        const getReq = tx.objectStore("systemSettings").get("console_security");
        getReq.onsuccess = () => {
          const val = getReq.result;
          const out = {
            version: db.version,
            stores: Array.from(db.objectStoreNames),
            securitySetting: val,
          };
          db.close();
          resolve(out);
        };
        getReq.onerror = () => reject(getReq.error);
      };
      req.onerror = () => reject(req.error);
    });
    return {
      counts,
      roles: {
        u0: u0.success ? u0.data?.role : null,
        u1: u1.success ? u1.data?.role : null,
        u2: u2.success ? u2.data?.role : null,
        u3: u3.success ? u3.data?.role : null,
      },
      idbCheck,
    };
  });

  assert.ok(
    seedAudit.idbCheck.version >= 30,
    `Dexie v3+ must be native IDB >= 30, got ${seedAudit.idbCheck.version}`,
  );
  assert.ok(seedAudit.idbCheck.stores.includes("systemSettings"));
  assert.equal(seedAudit.counts.systemSettings, 1);
  assert.equal(seedAudit.roles.u0, "admin");
  assert.equal(seedAudit.roles.u1, "user");
  assert.equal(seedAudit.roles.u2, "personnel");
  assert.equal(seedAudit.roles.u3, "personnel");
  assert.equal(
    seedAudit.idbCheck.securitySetting?.value?.passwordHash,
    expectedDefaultHash,
    "Stored console passcode must be a valid SHA-256 hex hash of mu-ops-2026",
  );

  // =========================================================================
  // 3. Layer 2 RBAC Gate + Service-Layer Penetration as Regular `user` (u1)
  // =========================================================================
  await page.evaluate(async () => {
    await window.__MU_CONNECT_V7__.getAuthState().switchDemoUser("u1");
  });

  await page.goto(`${BASE_URL}${ADMIN_PATH}`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="admin-access-denied-wall"]');
  assert.equal(
    await page.locator('[data-testid="admin-shell"]').count(),
    0,
    "AdminShell must NEVER mount for regular user",
  );
  assert.equal(
    await page.locator('[data-testid="admin-overview-dashboard"]').count(),
    0,
    "Overview KPIs must NEVER mount for regular user",
  );
  assert.match(
    await page.locator('[data-testid="admin-denied-identity"]').innerText(),
    /@pimchanok\.s/i,
  );

  // Check 0 overflow on 403 wall at 320px
  await page.setViewportSize({ width: 320, height: 700 });
  await page.waitForTimeout(100);
  const deniedOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(deniedOverflow <= 0, `403 wall overflow ${deniedOverflow}px at 320px`);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Direct Service-Layer RBAC penetration check as regular `user` (u1)
  const userPenetration = await page.evaluate(async () => {
    const svc = window.__MU_CONNECT_V7__.services;
    const stats = await svc.admin.getOverviewStats(14);
    const logs = await svc.admin.listLogs();
    const content = await svc.admin.listModerationContent();
    const reports = await svc.reports.listReports();
    const promote = await svc.admin.changeUserRole("u1", "admin", "self escalate");
    const rotate = await svc.admin.updateConsoleSecurity({
      sessionTimeoutMinutes: 15,
    });
    const myReports = await svc.reports.getMyReports();
    return {
      stats: !stats.success ? stats.error.code : "ALLOWED",
      logs: !logs.success ? logs.error.code : "ALLOWED",
      content: !content.success ? content.error.code : "ALLOWED",
      reports: !reports.success ? reports.error.code : "ALLOWED",
      promote: !promote.success ? promote.error.code : "ALLOWED",
      rotate: !rotate.success ? rotate.error.code : "ALLOWED",
      myReportsSuccess: myReports.success,
    };
  });
  assert.equal(userPenetration.stats, "FORBIDDEN");
  assert.equal(userPenetration.logs, "FORBIDDEN");
  assert.equal(userPenetration.content, "FORBIDDEN");
  assert.equal(userPenetration.reports, "FORBIDDEN");
  assert.equal(userPenetration.promote, "FORBIDDEN");
  assert.equal(userPenetration.rotate, "FORBIDDEN");
  assert.equal(
    userPenetration.myReportsSuccess,
    true,
    "Regular users must still be able to read their own submitted reports",
  );

  // =========================================================================
  // 4. Layer 3 Operations Vault Password Gate + 5-Strike Lockout (`u0` Admin)
  // =========================================================================
  await page.evaluate(async () => {
    await window.__MU_CONNECT_V7__.getAuthState().switchDemoUser("u0");
  });
  await page.goto(`${BASE_URL}${ADMIN_PATH}`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="admin-password-gate"]');
  assert.equal(
    await page.locator('[data-testid="admin-shell"]').count(),
    0,
    "AdminShell must NOT mount while Vault is locked",
  );
  assert.equal(
    await page
      .locator('[data-testid="admin-gate-role-badge"]')
      .getAttribute("data-role"),
    "admin",
  );

  // Check 0 overflow on Vault Gate at 320px
  await page.setViewportSize({ width: 320, height: 740 });
  await page.waitForTimeout(100);
  const gateOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(gateOverflow <= 0, `Password gate overflow ${gateOverflow}px at 320px`);
  await page.setViewportSize({ width: 1440, height: 900 });

  // 4 wrong attempts -> remaining count decrements 4 -> 3 -> 2 -> 1
  for (const expectedRemaining of [4, 3, 2, 1]) {
    await page
      .locator('[data-testid="admin-gate-password-input"]')
      .fill(`wrong-pass-${expectedRemaining}`);
    await page.locator('[data-testid="admin-gate-submit"]').click();
    await page.waitForSelector('[data-testid="admin-gate-error"]');
    const errText = await page
      .locator('[data-testid="admin-gate-error"]')
      .innerText();
    assert.ok(
      errText.includes(String(expectedRemaining)),
      `Expected remaining attempts "${expectedRemaining}" in "${errText}"`,
    );
  }

  // 5th wrong attempt -> 60s lockout with live countdown & disabled submit button
  await page
    .locator('[data-testid="admin-gate-password-input"]')
    .fill("wrong-pass-5");
  await page.locator('[data-testid="admin-gate-submit"]').click();
  await page.waitForSelector('[data-testid="admin-gate-lockout-alert"]');
  const initialCountdown = Number(
    (
      await page
        .locator('[data-testid="admin-gate-lockout-countdown"]')
        .innerText()
    ).trim(),
  );
  assert.ok(
    initialCountdown >= 55 && initialCountdown <= 60,
    `Expected ~60s lockout countdown, got ${initialCountdown}`,
  );
  assert.equal(
    await page.locator('[data-testid="admin-gate-submit"]').isDisabled(),
    true,
    "Unlock button must be disabled during lockout",
  );

  // Confirm live countdown ticks down
  await page.waitForTimeout(1200);
  const tickedCountdown = Number(
    (
      await page
        .locator('[data-testid="admin-gate-lockout-countdown"]')
        .innerText()
    ).trim(),
  );
  assert.ok(
    tickedCountdown < initialCountdown,
    `Expected lockout countdown to decrement (${initialCountdown} -> ${tickedCountdown})`,
  );

  // Fast-forward expired lockout timestamp directly in IDB for test velocity, then unlock
  await page.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open("mu-connect-v7");
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("systemSettings", "readwrite");
        const store = tx.objectStore("systemSettings");
        const g = store.get("console_security");
        g.onsuccess = () => {
          const rec = g.result;
          rec.value.lockedUntil = new Date(Date.now() - 2000).toISOString();
          store.put(rec);
        };
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  });

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="admin-gate-password-input"]');
  await page
    .locator('[data-testid="admin-gate-password-input"]')
    .fill(DEFAULT_PASSCODE);
  await page.locator('[data-testid="admin-gate-submit"]').click();

  await page.waitForSelector('[data-testid="admin-overview-dashboard"]');
  assert.equal(
    await page
      .locator('[data-testid="admin-topbar-role-badge"]')
      .getAttribute("data-role"),
    "admin",
  );
  assert.equal(
    await page.locator('[data-testid="admin-nav-roles"]').count(),
    1,
    "Admin must see Roles & Access in sidebar",
  );
  assert.match(
    await page
      .locator('[data-testid="kpi-students-staff-breakdown"]')
      .innerText(),
    /1\s+Admin\s*·\s*2\s+Personnel/i,
  );

  // =========================================================================
  // 5. Account Switch Session Invalidation & Personnel Restrictions (`u2`)
  // =========================================================================
  const sessionClearedOnSwitch = await page.evaluate(async () => {
    await window.__MU_CONNECT_V7__.getAuthState().switchDemoUser("u2");
    return window.sessionStorage.getItem("mu-connect-v7-ops-session");
  });
  assert.equal(
    sessionClearedOnSwitch,
    null,
    "Switching demo account must immediately clear console unlock sessionStorage token",
  );

  await page.goto(`${BASE_URL}${ADMIN_PATH}`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="admin-password-gate"]');
  assert.equal(
    await page
      .locator('[data-testid="admin-gate-role-badge"]')
      .getAttribute("data-role"),
    "personnel",
  );

  // Unlock as Personnel
  await page
    .locator('[data-testid="admin-gate-password-input"]')
    .fill(DEFAULT_PASSCODE);
  await page.locator('[data-testid="admin-gate-submit"]').click();
  await page.waitForSelector('[data-testid="admin-overview-dashboard"]');

  assert.equal(
    await page
      .locator('[data-testid="admin-topbar-role-badge"]')
      .getAttribute("data-role"),
    "personnel",
  );
  assert.equal(
    await page.locator('[data-testid="admin-nav-roles"]').count(),
    0,
    "Personnel must NOT see Roles & Access sidebar link",
  );

  // Direct URL navigation to /wingardiumleviosa/roles as Personnel -> blocked!
  await page.goto(`${BASE_URL}${ADMIN_PATH}/roles`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="admin-roles-forbidden"]');
  assert.equal(
    await page.locator('[data-testid="admin-roles-view"]').count(),
    0,
    "AdminRolesView must NOT mount for Personnel",
  );

  // Personnel Service-Layer penetration checks
  const personnelPenetration = await page.evaluate(async () => {
    const svc = window.__MU_CONNECT_V7__.services;
    const roleMut = await svc.admin.changeUserRole(
      "u1",
      "admin",
      "unauthorized role change",
    );
    const secMut = await svc.admin.updateConsoleSecurity({
      sessionTimeoutMinutes: 15,
    });
    const modAdmin = await svc.admin.moderateUser("u0", "suspended", "takeover");
    return {
      roleMut: !roleMut.success ? roleMut.error.code : "ALLOWED",
      secMut: !secMut.success ? secMut.error.code : "ALLOWED",
      modAdmin: !modAdmin.success ? modAdmin.error.code : "ALLOWED",
    };
  });
  assert.equal(personnelPenetration.roleMut, "FORBIDDEN");
  assert.equal(personnelPenetration.secMut, "FORBIDDEN");
  assert.equal(personnelPenetration.modAdmin, "ROLE_HIERARCHY_FORBIDDEN");

  // Personnel in /wingardiumleviosa/content -> Admin row u0 protected & disabled
  await page.goto(`${BASE_URL}${ADMIN_PATH}/content`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="content-user-row-u0"]');
  await page.waitForSelector('[data-testid="content-user-protected-u0"]');
  assert.equal(
    await page.locator('[data-testid="user-action-warn-u0"]').isDisabled(),
    true,
    "Personnel must not be able to warn an Admin in Content Governance",
  );
  assert.equal(
    await page.locator('[data-testid="user-action-suspend-u0"]').isDisabled(),
    true,
    "Personnel must not be able to suspend an Admin in Content Governance",
  );
  assert.equal(
    await page.locator('[data-testid="content-manage-roles-link"]').count(),
    0,
    "Personnel must not see Manage Roles shortcut",
  );

  // =========================================================================
  // 6. Admin Role Management, Self-Protection, Passcode Rotation & Lock Console
  // =========================================================================
  await page.evaluate(async () => {
    await window.__MU_CONNECT_V7__.getAuthState().switchDemoUser("u0");
  });
  await page.goto(`${BASE_URL}${ADMIN_PATH}/roles`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="admin-gate-password-input"]');
  await page
    .locator('[data-testid="admin-gate-password-input"]')
    .fill(DEFAULT_PASSCODE);
  await page.locator('[data-testid="admin-gate-submit"]').click();
  await page.waitForSelector('[data-testid="admin-roles-view"]');

  // Self-role-change protection (UI button disabled + service returns SELF_ROLE_CHANGE_FORBIDDEN)
  assert.equal(
    await page.locator('[data-testid="roles-change-btn-u0"]').isDisabled(),
    true,
    "Current Admin's own Change Role button must be disabled",
  );
  const selfDemoteCode = await page.evaluate(async () => {
    const res = await window.__MU_CONNECT_V7__.services.admin.changeUserRole(
      "u0",
      "user",
      "trying to demote myself",
    );
    return !res.success ? res.error.code : "ALLOWED";
  });
  assert.equal(selfDemoteCode, "SELF_ROLE_CHANGE_FORBIDDEN");

  // Promote u1 (@pimchanok.s) from user -> personnel via ChangeRoleDialog
  await page.locator('[data-testid="roles-change-btn-u1"]').click();
  await page.waitForSelector('[data-testid="change-role-dialog"]');
  await page.locator('[data-testid="role-option-personnel"]').click();
  assert.equal(
    await page.locator('[data-testid="role-change-submit"]').isDisabled(),
    true,
    "Save Role Change must remain disabled until audit reason >= 5 chars",
  );
  await page
    .locator('[data-testid="role-change-note-input"]')
    .fill("Appointed Semester 2 community moderator for MUIC.");
  await page.locator('[data-testid="role-change-submit"]').click();
  await page.waitForSelector('[data-testid="change-role-dialog"]', {
    state: "detached",
  });

  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="roles-user-row-u1"]')
        ?.getAttribute("data-role") === "personnel",
  );

  // Persist across full reload
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="admin-roles-view"]');
  assert.equal(
    await page
      .locator('[data-testid="roles-user-row-u1"]')
      .getAttribute("data-role"),
    "personnel",
    "Promoted personnel role for u1 must persist across reload",
  );

  // Verify Manage Roles shortcut is visible for Admin in /content
  await page.locator('[data-testid="admin-nav-content"]').click();
  await page.waitForSelector('[data-testid="content-manage-roles-link"]');
  await page.locator('[data-testid="content-manage-roles-link"]').click();
  await page.waitForSelector('[data-testid="admin-roles-view"]');

  // Update Auto-Lock Timeout (30 -> 15 min)
  await page.locator('[data-testid="security-timeout-15"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="security-timeout-15"]')
        ?.getAttribute("aria-pressed") === "true",
  );

  // Rotate Console Passcode (mu-ops-2026 -> salaya-ops-999)
  await page
    .locator('[data-testid="security-current-passcode"]')
    .fill(DEFAULT_PASSCODE);
  await page
    .locator('[data-testid="security-new-passcode"]')
    .fill(ROTATED_PASSCODE);
  await page
    .locator('[data-testid="security-confirm-passcode"]')
    .fill(ROTATED_PASSCODE);
  await page.locator('[data-testid="security-rotate-submit"]').click();
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="security-current-passcode"]')
        ?.value === "",
  );

  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="roles-security-logs-list"]');
    return Boolean(el && /admin\.security\.password_rotate/.test(el.textContent ?? ""));
  });

  // Verify security audit feed includes admin.role.change & admin.security.password_rotate
  const securityLogsText = await page
    .locator('[data-testid="roles-security-logs-list"]')
    .innerText();
  assert.match(securityLogsText, /admin\.role\.change/);
  assert.match(securityLogsText, /admin\.security\.password_rotate/);
  assert.match(securityLogsText, /admin\.security\.config_update/);

  // Bilingual TH <-> EN Live Toggle & 0-Overflow Check (320px–1920px) on /roles
  await page.locator('[data-testid="admin-locale-toggle"]').click();
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  assert.match(
    await page.locator('[data-testid="admin-topbar-title"]').innerText(),
    /สิทธิ์และบทบาท/,
  );

  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(100);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.ok(
      overflow <= 0,
      `Horizontal overflow ${overflow}px on ${ADMIN_PATH}/roles at ${width}px`,
    );
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // Click Lock Console -> immediate return to Vault Gate
  await page.locator('[data-testid="admin-lock-console-btn"]').click();
  await page.waitForSelector('[data-testid="admin-password-gate"]');

  // Old passcode MUST fail now!
  await page
    .locator('[data-testid="admin-gate-password-input"]')
    .fill(DEFAULT_PASSCODE);
  await page.locator('[data-testid="admin-gate-submit"]').click();
  await page.waitForSelector('[data-testid="admin-gate-error"]');

  // New rotated passcode MUST unlock cleanly!
  await page
    .locator('[data-testid="admin-gate-password-input"]')
    .fill(ROTATED_PASSCODE);
  await page.locator('[data-testid="admin-gate-submit"]').click();
  await page.waitForSelector('[data-testid="admin-roles-view"]');

  // Verify audit logs recorded gate.lock, gate.lockout, access.denied, role.change, security.password_rotate
  const auditActions = await page.evaluate(async () => {
    const res = await window.__MU_CONNECT_V7__.services.admin.listLogs({
      category: "admin",
      page: 1,
      pageSize: 100,
    });
    return res.success ? res.data.items.map((l) => l.action) : [];
  });
  for (const expectedAction of [
    "admin.access.denied",
    "admin.gate.unlock_failed",
    "admin.gate.lockout",
    "admin.gate.unlock_success",
    "admin.gate.lock",
    "admin.role.change",
    "admin.security.password_rotate",
    "admin.security.config_update",
  ]) {
    assert.ok(
      auditActions.includes(expectedAction),
      `Missing expected security audit action "${expectedAction}" in [${auditActions.join(", ")}]`,
    );
  }

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    "PASS: Phase A4 Multi-Layer RBAC & Operations Vault Security verified — /admin 404 + noindex/nofollow, Dexie v3 + SHA-256 hash, Layer 2 403 wall + Service-Layer FORBIDDEN guards for user, Layer 3 Vault Password Gate + 5-strike 60s lockout + live countdown, account-switch session invalidation, Personnel /roles block + Admin protection in /content, Admin role promotion + self-demotion protection + timeout policy + passcode rotation (old rejected, new accepted) + Lock Console, all 8 security audit actions logged, TH↔EN live, and 0 overflow across 320px–1920px!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
