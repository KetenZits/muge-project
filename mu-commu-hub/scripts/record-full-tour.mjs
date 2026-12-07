import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_ROOT = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(`${APP_ROOT}/package.json`);
const { chromium } = require("playwright-core");

const DEMO_DIR = path.join(APP_ROOT, "demo-videos");
const RAW_DIR = path.join(DEMO_DIR, "raw");
const PROFILE_DIR = path.join(RAW_DIR, "chromium-profile");

const FALLBACK_PORT = 3490;
const DESKTOP_SIZE = { width: 1440, height: 810 };
const MOBILE_SIZE = { width: 390, height: 844 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function safeRmDir(dirPath) {
  try {
    fs.rmSync(dirPath, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 250,
    });
  } catch (err) {
    console.warn(`  ! Could not fully remove ${dirPath}: ${err.message}`);
  }
}

function resolveChromiumExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  ].filter(Boolean);
  for (const exe of candidates) {
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}

async function isServerAlive(url, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res.status >= 200 && res.status < 400;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await isServerAlive(url, 1500)) return;
    await sleep(300);
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

function killProcessTree(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } else {
      child.kill("SIGTERM");
    }
  } catch {
    // process already exited
  }
}

async function ensureServer() {
  if (await isServerAlive("http://localhost:3000/home", 2000)) {
    console.log("• Detected live Next.js server at http://localhost:3000");
    return { baseUrl: "http://localhost:3000", spawnedServer: null };
  }

  const buildIdPath = path.join(APP_ROOT, ".next", "BUILD_ID");
  if (!fs.existsSync(buildIdPath)) {
    console.log("• No production build found; running `npm run build`...");
    const buildRes = spawnSync(
      process.platform === "win32" ? "npm.cmd" : "npm",
      ["run", "build"],
      { cwd: APP_ROOT, stdio: "inherit" },
    );
    if (buildRes.status !== 0) {
      throw new Error("`npm run build` failed before recording.");
    }
  }

  const baseUrl = `http://127.0.0.1:${FALLBACK_PORT}`;
  console.log(`• Booting production Next.js server at ${baseUrl}...`);
  const server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(FALLBACK_PORT),
    ],
    { cwd: APP_ROOT, stdio: ["ignore", "pipe", "pipe"] },
  );

  await waitForServer(`${baseUrl}/home`, 30000);
  console.log(`• Production server ready at ${baseUrl}`);
  return { baseUrl, spawnedServer: server };
}

async function gotoReady(page, url, waitSelector, timeoutMs = 25000) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
  if (waitSelector) {
    await page.waitForSelector(waitSelector, {
      state: "visible",
      timeout: timeoutMs,
    });
  }
  await sleep(300);
}

async function smoothScrollTo(page, targetY, durationMs = 1100) {
  await page.evaluate(
    ({ targetY: y, durationMs: dur }) =>
      new Promise((resolve) => {
        const startY = window.scrollY;
        const maxY = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight,
        );
        const finalY = Math.min(Math.max(0, y), maxY);
        const delta = finalY - startY;
        if (Math.abs(delta) < 2 || dur <= 0) {
          window.scrollTo(0, finalY);
          resolve();
          return;
        }
        const start = performance.now();
        const easeInOutCubic = (t) =>
          t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        function step(now) {
          const progress = Math.min(1, (now - start) / dur);
          window.scrollTo(0, startY + delta * easeInOutCubic(progress));
          if (progress < 1) {
            requestAnimationFrame(step);
          } else {
            resolve();
          }
        }
        requestAnimationFrame(step);
      }),
    { targetY, durationMs },
  );
}

async function smoothScrollRatio(page, ratio, durationMs = 1100) {
  const targetY = await page.evaluate((r) => {
    const maxY = Math.max(
      0,
      document.documentElement.scrollHeight - window.innerHeight,
    );
    return Math.round(maxY * r);
  }, ratio);
  await smoothScrollTo(page, targetY, durationMs);
}

async function smoothScrollContainer(page, selector, ratio, durationMs = 950) {
  await page.evaluate(
    ({ sel, r, dur }) =>
      new Promise((resolve) => {
        const root = document.querySelector(sel);
        if (!root) {
          resolve();
          return;
        }
        const candidates = [root, ...root.querySelectorAll("*")];
        const el = candidates.find(
          (node) => node.scrollHeight - node.clientHeight > 40,
        );
        if (!el) {
          resolve();
          return;
        }
        const startTop = el.scrollTop;
        const maxTop = el.scrollHeight - el.clientHeight;
        const finalTop = Math.round(maxTop * r);
        const delta = finalTop - startTop;
        const start = performance.now();
        const ease = (t) =>
          t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        function step(now) {
          const p = Math.min(1, (now - start) / dur);
          el.scrollTop = startTop + delta * ease(p);
          if (p < 1) requestAnimationFrame(step);
          else resolve();
        }
        requestAnimationFrame(step);
      }),
    { sel: selector, r: ratio, dur: durationMs },
  );
}

async function humanType(page, selector, text, delayMs = 60) {
  const loc = page.locator(selector);
  await loc.waitFor({ state: "visible", timeout: 15000 });
  await loc.click();
  await loc.fill("");
  await loc.pressSequentially(text, { delay: delayMs });
}

async function finalizeVideo(video, destWebmPath) {
  const rawPath = await video.path();
  fs.mkdirSync(path.dirname(destWebmPath), { recursive: true });
  if (fs.existsSync(destWebmPath)) {
    fs.rmSync(destWebmPath, { force: true });
  }
  try {
    fs.renameSync(rawPath, destWebmPath);
  } catch {
    fs.copyFileSync(rawPath, destWebmPath);
    fs.rmSync(rawPath, { force: true });
  }
}

function hasFfmpeg() {
  const probe = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
  return probe.status === 0;
}

function transcodeToMp4(webmPath) {
  const mp4Path = webmPath.replace(/\.webm$/i, ".mp4");
  const res = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      webmPath,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "20",
      "-movflags",
      "+faststart",
      mp4Path,
    ],
    { stdio: "pipe" },
  );
  if (res.status !== 0) {
    console.warn(
      `  ! ffmpeg transcode failed for ${path.basename(webmPath)}: ${res.stderr?.toString().slice(-300)}`,
    );
    return null;
  }
  return mp4Path;
}

function probeDurationSec(filePath, fallbackSec) {
  const res = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ],
    { encoding: "utf8" },
  );
  const parsed = Number.parseFloat((res.stdout || "").trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackSec;
}

async function recordClip1StudentTour(baseUrl, executablePath, pageErrors) {
  const startedAt = Date.now();
  console.log("\n[Clip 1/3] Recording Student Experience Full Tour...");

  const clipRawDir = path.join(RAW_DIR, "clip1");
  fs.mkdirSync(clipRawDir, { recursive: true });

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    viewport: DESKTOP_SIZE,
    colorScheme: "light",
    recordVideo: { dir: clipRawDir, size: DESKTOP_SIZE },
  });

  let video;
  try {
    await context.addCookies([
      { name: "mu-connect-locale", value: "en", url: baseUrl },
      { name: "mu-connect-theme", value: "light", url: baseUrl },
    ]);

    const page = context.pages()[0] ?? (await context.newPage());
    video = page.video();
    page.on("pageerror", (err) => pageErrors.push(`Clip 1: ${err.message}`));

    // 1. Welcome Landing Page + Kinetic Preloader + Interactive Hero + Full Scroll
    console.log("  → 1. Welcome Landing + Preloader + Scroll");
    await page.goto(`${baseUrl}/?preloader=1`, {
      waitUntil: "domcontentloaded",
      timeout: 25000,
    });
    await sleep(3400);
    await page.waitForSelector('[data-testid="welcome-hero-heading"]', {
      state: "visible",
      timeout: 20000,
    });
    await sleep(800);

    await page.locator('[data-testid="hero-preview-tab-casual"]').click();
    await sleep(700);
    await page.locator('[data-testid="hero-preview-tab-teams"]').click();
    await sleep(700);

    await smoothScrollRatio(page, 0.25, 1100);
    await sleep(550);
    await smoothScrollRatio(page, 0.52, 1200);
    await sleep(550);
    await smoothScrollRatio(page, 0.78, 1100);
    await sleep(550);
    await smoothScrollRatio(page, 1.0, 1000);
    await sleep(700);

    // 2. Demo Login -> 3. Interactive 2-Step Onboarding
    console.log("  → 2. Demo Login & 2-Step Onboarding");
    await page.locator('[data-testid="final-cta-start-btn"]').click();
    await page.waitForSelector('[data-testid="login-submit-btn"]', {
      state: "visible",
      timeout: 25000,
    });
    await sleep(1000);
    await page.locator('[data-testid="login-submit-btn"]').click();

    await page.waitForSelector('[data-testid="onboarding-step-1"]', {
      state: "visible",
      timeout: 25000,
    });
    await sleep(850);
    await page.locator('[data-testid="onboarding-year-3"]').click();
    await sleep(450);
    await page.locator('[data-testid="onboarding-open-to-study_groups"]').click();
    await sleep(650);
    await page.locator('[data-testid="onboarding-next-btn"]').click();
    await page.waitForSelector('[data-testid="onboarding-step-2"]', {
      state: "visible",
      timeout: 15000,
    });
    await sleep(850);
    await page.locator('[data-testid="onboarding-finish-btn"]').click();

    // 4. Home — Campus Calendar & Event Detail Sheet
    console.log("  → 3. Home Campus Calendar & Live RSVP");
    await page.waitForSelector('[data-testid="campus-calendar"]', {
      state: "visible",
      timeout: 25000,
    });
    await page.waitForSelector('[data-testid="event-card-ev2"]', {
      state: "visible",
      timeout: 15000,
    });
    await sleep(1000);

    await page.locator('[data-testid="mode-filter-casual"]').click();
    await sleep(700);
    await page.locator('[data-testid="mode-filter-serious"]').click();
    await sleep(700);
    await page.locator('[data-testid="mode-filter-all"]').click();
    await page.waitForSelector('[data-testid="event-card-ev2"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(550);

    await page.locator('[data-testid="event-card-ev2"]').click();
    await page.waitForSelector('[data-testid="event-detail-sheet"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(900);
    await page.locator('[data-testid="detail-rsvp-btn"]').click();
    await sleep(850);
    await page.keyboard.press("Escape");
    await sleep(450);

    // 5. Communities Directory, Category Filter & Detail Page
    console.log("  → 4. Communities Directory & Detail Pinned Board");
    await gotoReady(
      page,
      `${baseUrl}/communities`,
      '[data-testid="communities-grid"]',
    );
    await sleep(850);
    await page.locator('[data-testid="community-category-sports"]').click();
    await sleep(750);
    await page
      .locator('[data-testid="community-card-badminton-salaya"]')
      .click();
    await page.waitForSelector('[data-testid="community-hero"]', {
      state: "visible",
      timeout: 20000,
    });
    await sleep(850);
    await smoothScrollRatio(page, 0.55, 1000);
    await sleep(850);

    // 6. Dual-Mode Connect
    console.log("  → 5. Dual-Mode Connect (Casual, Teams, People, Mine)");
    await gotoReady(
      page,
      `${baseUrl}/connect`,
      '[data-testid="connect-listings-grid"]',
    );
    await sleep(850);
    await page.locator('[data-testid="connect-tab-serious"]').click();
    await page.waitForSelector('[data-testid="listing-card-cl10"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(800);
    await page.locator('[data-testid="listing-card-cl10"]').click();
    await page.waitForSelector('[data-testid="listing-detail-sheet"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(1000);
    await page.keyboard.press("Escape");
    await sleep(450);

    await page.locator('[data-testid="connect-tab-people"]').click();
    await page.waitForSelector('[data-testid="connect-people-grid"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(1000);

    await page.locator('[data-testid="connect-tab-mine"]').click();
    await page.waitForSelector('[data-testid="connect-mine-panel"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(850);

    // 7. Full-Bleed Messages
    console.log("  → 6. Full-Bleed Messages (DM, Group, Info Panel, Send)");
    await gotoReady(
      page,
      `${baseUrl}/messages`,
      '[data-testid="conversation-row-conv_dm1"]',
    );
    await sleep(750);
    await page.locator('[data-testid="conversation-row-conv_dm1"]').click();
    await page.waitForSelector('[data-testid="chat-thread-pane"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(900);

    await page.locator('[data-testid="conversation-row-conv_ev1"]').click();
    await sleep(800);
    await page.locator('[data-testid="chat-info-toggle-btn"]').click();
    await page.waitForSelector('[data-testid="thread-info-panel"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(900);

    await humanType(
      page,
      '[data-testid="chat-composer-input"]',
      "See everyone at Salaya Court 3 at 17:30!",
      42,
    );
    await sleep(300);
    await page.locator('[data-testid="chat-send-btn"]').click();
    await sleep(950);

    // 8. Editorial Profile + Lightbox + Edit Profile Dialog + Peer Shared Interests
    console.log("  → 7. Editorial Profile, Lightbox, Edit Dialog & Peer Profile");
    await gotoReady(
      page,
      `${baseUrl}/profile/tester`,
      '[data-testid="profile-header"]',
    );
    await sleep(1100);
    await smoothScrollRatio(page, 0.55, 1000);
    await sleep(850);
    await smoothScrollTo(page, 0, 850);
    await sleep(450);

    await page.locator('[data-testid="slideshow-open-lightbox"]').click();
    await page.waitForSelector('[data-testid="gallery-lightbox"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(850);
    await page.locator('[data-testid="gallery-zoom-in"]').click();
    await sleep(700);
    await page.locator('[data-testid="gallery-zoom-reset"]').click();
    await sleep(400);
    await page.locator('[data-testid="gallery-lightbox-next"]').click();
    await sleep(850);
    await page.keyboard.press("Escape");
    await sleep(450);

    await page.locator('[data-testid="profile-edit-btn"]').click();
    await page.waitForSelector('[data-testid="edit-profile-dialog"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(700);
    await smoothScrollContainer(
      page,
      '[data-testid="edit-profile-dialog"]',
      0.55,
      850,
    );
    await sleep(650);
    await smoothScrollContainer(
      page,
      '[data-testid="edit-profile-dialog"]',
      1.0,
      800,
    );
    await sleep(650);
    await page.keyboard.press("Escape");
    await sleep(450);

    await gotoReady(
      page,
      `${baseUrl}/profile/nattapong.w`,
      '[data-testid="profile-shared-cue"]',
    );
    await sleep(1200);

    // 9. Global Search (Ctrl+K) + Dark Mode + TH <-> EN Finale
    console.log("  → 8. Ctrl+K Search, Dark Mode & TH<->EN Finale");
    await gotoReady(
      page,
      `${baseUrl}/home`,
      '[data-testid="campus-calendar"]',
    );
    await sleep(550);
    await page.keyboard.press("Control+k");
    await page.waitForSelector('[data-testid="search-palette"]', {
      state: "visible",
      timeout: 10000,
    });
    await humanType(
      page,
      '[data-testid="search-palette-input"]',
      "badminton",
      65,
    );
    await sleep(1150);
    await page.keyboard.press("Escape");
    await sleep(450);

    await page.locator('[data-testid="topbar-theme-toggle"]').click();
    await page.waitForFunction(() =>
      document.documentElement.classList.contains("dark"),
    );
    await sleep(1150);

    await gotoReady(
      page,
      `${baseUrl}/messages?conversation=conv_ev1`,
      '[data-testid="chat-thread-pane"]',
    );
    await sleep(1200);

    await gotoReady(
      page,
      `${baseUrl}/profile/tester`,
      '[data-testid="profile-header"]',
    );
    await sleep(1000);

    const localeBtn = page
      .locator(
        'header button[aria-label="Switch to Thai"], header button[aria-label="สลับเป็นภาษาอังกฤษ"]',
      )
      .first();
    await localeBtn.click();
    await sleep(1300);
    await localeBtn.click();
    await sleep(850);
  } finally {
    await context.close();
  }

  const outWebm = path.join(DEMO_DIR, "01-mu-connect-student-tour.webm");
  await finalizeVideo(video, outWebm);
  const elapsedSec = (Date.now() - startedAt) / 1000;
  console.log(`✓ Clip 1 saved -> ${outWebm}`);
  return { outWebm, elapsedSec };
}

async function recordClip2OpsConsoleTour(baseUrl, executablePath, pageErrors) {
  const startedAt = Date.now();
  console.log("\n[Clip 2/3] Recording Stealth Operations Console Tour...");

  const clipRawDir = path.join(RAW_DIR, "clip2");
  fs.mkdirSync(clipRawDir, { recursive: true });

  // Reopen the SAME Chromium profile so Dexie IndexedDB keeps all live actions from Clip 1!
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    viewport: DESKTOP_SIZE,
    colorScheme: "light",
    recordVideo: { dir: clipRawDir, size: DESKTOP_SIZE },
  });

  let video;
  try {
    await context.addCookies([
      { name: "mu-connect-locale", value: "en", url: baseUrl },
      { name: "mu-connect-theme", value: "light", url: baseUrl },
    ]);

    const page = context.pages()[0] ?? (await context.newPage());
    video = page.video();
    page.on("pageerror", (err) => pageErrors.push(`Clip 2: ${err.message}`));

    // 1. Stealth Operations Vault Password Gate -> Type passcode -> Unlock
    console.log("  → 1. Operations Vault Gate Unlock");
    await gotoReady(
      page,
      `${baseUrl}/wingardiumleviosa`,
      '[data-testid="admin-gate-password-input"]',
    );
    await sleep(1000);
    await humanType(
      page,
      '[data-testid="admin-gate-password-input"]',
      "mu-ops-2026",
      70,
    );
    await sleep(400);
    await page.locator('[data-testid="admin-gate-submit"]').click();

    // 2. Overview & Analytics
    console.log("  → 2. Overview KPIs, SVG Chart & Live Audit Trail");
    await page.waitForSelector('[data-testid="admin-overview-dashboard"]', {
      state: "visible",
      timeout: 20000,
    });
    await sleep(1200);

    await smoothScrollTo(page, 420, 950);
    await sleep(550);

    await page.locator('[data-testid="admin-range-7"]').click();
    await sleep(750);
    await page.locator('[data-testid="admin-range-30"]').click();
    await sleep(750);
    await page.locator('[data-testid="admin-range-14"]').click();
    await sleep(550);

    const svgBox = await page
      .locator('[data-testid="admin-trend-chart"] svg')
      .first()
      .boundingBox();
    if (svgBox) {
      const hoverY = svgBox.y + svgBox.height * 0.52;
      for (const frac of [0.15, 0.35, 0.55, 0.75, 0.9]) {
        await page.mouse.move(svgBox.x + svgBox.width * frac, hoverY, {
          steps: 10,
        });
        await sleep(300);
      }
    }

    await smoothScrollRatio(page, 0.68, 1100);
    await sleep(1000);
    await smoothScrollRatio(page, 1.0, 1100);
    await sleep(1300);

    // 3. Reports Queue -> Live Target Preview Drawer
    console.log("  → 3. Reports Queue & Live Target Preview Drawer");
    await page.locator('[data-testid="admin-nav-reports"]').click();
    await page.waitForSelector('[data-testid="admin-reports-view"]', {
      state: "visible",
      timeout: 20000,
    });
    await sleep(900);
    const reportRow = page
      .locator('[data-testid="report-row-rep_seed_2"]')
      .or(page.locator('[data-testid^="report-row-"]').first());
    await reportRow.first().click();
    await page.waitForSelector('[data-testid="report-detail-drawer"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(950);
    await smoothScrollContainer(
      page,
      '[data-testid="report-detail-drawer"]',
      0.75,
      900,
    );
    await sleep(900);
    await page.keyboard.press("Escape");
    await sleep(450);

    // 4. Audit Log Explorer -> Filter -> JSON Payload Drawer
    console.log("  → 4. Audit Log Explorer & JSON Inspector");
    await page.locator('[data-testid="admin-nav-logs"]').click();
    await page.waitForSelector('[data-testid="admin-logs-view"]', {
      state: "visible",
      timeout: 20000,
    });
    await sleep(900);
    await page
      .locator('[data-testid="logs-filter-category"]')
      .selectOption("system");
    await sleep(850);
    await page.locator('[data-testid="logs-clear-filters"]').click();
    await sleep(600);
    await page.locator('[data-testid="log-table-row"]').first().click();
    await page.waitForSelector('[data-testid="log-detail-drawer"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(1000);
    await smoothScrollContainer(
      page,
      '[data-testid="log-detail-drawer"]',
      0.8,
      800,
    );
    await sleep(800);
    await page.keyboard.press("Escape");
    await sleep(450);

    // 5. Users & Content Tabs
    console.log("  → 5. Users & Content Moderation Tabs");
    await page.locator('[data-testid="admin-nav-content"]').click();
    await page.waitForSelector('[data-testid="content-panel-users"]', {
      state: "visible",
      timeout: 20000,
    });
    await sleep(900);
    await page.locator('[data-testid="content-tab-events"]').click();
    await page.waitForSelector('[data-testid="content-panel-events"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(900);
    await page.locator('[data-testid="content-tab-gallery"]').click();
    await page.waitForSelector('[data-testid="content-panel-gallery"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(950);

    // 6. Roles & Access
    console.log("  → 6. Roles & Access Governance + Vault Security Policy");
    await page.locator('[data-testid="admin-nav-roles"]').click();
    await page.waitForSelector('[data-testid="admin-roles-view"]', {
      state: "visible",
      timeout: 20000,
    });
    await sleep(950);
    await smoothScrollRatio(page, 0.55, 1000);
    await sleep(900);
    await smoothScrollRatio(page, 1.0, 1000);
    await sleep(950);
    await smoothScrollTo(page, 0, 750);
    await sleep(400);

    // 7. Dark Mode Sweep & Lock Console
    console.log("  → 7. Dark Mode Sweep & Lock Console");
    await page.locator('[data-testid="admin-theme-toggle"]').click();
    await page.waitForFunction(() =>
      document.documentElement.classList.contains("dark"),
    );
    await sleep(850);
    await page.locator('[data-testid="admin-nav-overview"]').click();
    await page.waitForSelector('[data-testid="admin-overview-dashboard"]', {
      state: "visible",
      timeout: 15000,
    });
    await sleep(2400);
    await page.locator('[data-testid="admin-lock-console-btn"]').click();
    await page.waitForSelector('[data-testid="admin-password-gate"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(1250);
  } finally {
    await context.close();
  }

  const outWebm = path.join(DEMO_DIR, "02-mu-connect-ops-console-tour.webm");
  await finalizeVideo(video, outWebm);
  const elapsedSec = (Date.now() - startedAt) / 1000;
  console.log(`✓ Clip 2 saved -> ${outWebm}`);
  return { outWebm, elapsedSec };
}

async function recordClip3MobileTour(baseUrl, executablePath, pageErrors) {
  const startedAt = Date.now();
  console.log("\n[Clip 3/3] Recording Mobile 390x844 Highlight Clip...");

  const clipRawDir = path.join(RAW_DIR, "clip3");
  fs.mkdirSync(clipRawDir, { recursive: true });

  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
  });

  const context = await browser.newContext({
    viewport: MOBILE_SIZE,
    isMobile: true,
    hasTouch: true,
    colorScheme: "light",
    recordVideo: { dir: clipRawDir, size: MOBILE_SIZE },
  });

  let video;
  try {
    await context.addCookies([
      { name: "mu-connect-locale", value: "en", url: baseUrl },
      { name: "mu-connect-theme", value: "light", url: baseUrl },
    ]);

    const page = await context.newPage();
    video = page.video();
    page.on("pageerror", (err) => pageErrors.push(`Clip 3: ${err.message}`));

    console.log("  → 1. Mobile /home");
    await gotoReady(
      page,
      `${baseUrl}/home`,
      '[data-testid="campus-calendar"]',
    );
    await sleep(1000);
    await smoothScrollRatio(page, 0.42, 1000);
    await sleep(1000);

    console.log("  → 2. Mobile /connect");
    await gotoReady(
      page,
      `${baseUrl}/connect`,
      '[data-testid="connect-listings-grid"]',
    );
    await sleep(950);
    await page.locator('[data-testid="connect-tab-serious"]').click();
    await sleep(950);
    await smoothScrollRatio(page, 0.3, 850);
    await sleep(800);

    console.log("  → 3. Mobile /messages Full-Screen Thread & Back Arrow");
    await gotoReady(
      page,
      `${baseUrl}/messages`,
      '[data-testid="conversation-row-conv_ev1"]',
    );
    await sleep(950);
    await page.locator('[data-testid="conversation-row-conv_ev1"]').click();
    await page.waitForSelector('[data-testid="chat-back-btn"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(1500);
    await page.locator('[data-testid="chat-back-btn"]').click();
    await page.waitForSelector('[data-testid="conversation-list-pane"]', {
      state: "visible",
      timeout: 10000,
    });
    await sleep(900);

    console.log("  → 4. Mobile /profile/tester Slideshow Cover & Active Rail");
    await gotoReady(
      page,
      `${baseUrl}/profile/tester`,
      '[data-testid="profile-mobile-banner"]',
    );
    await sleep(1200);
    await smoothScrollTo(page, 460, 1000);
    await sleep(1150);
    await smoothScrollTo(page, 900, 950);
    await sleep(1050);

    await smoothScrollTo(page, 0, 750);
    await page.locator('[data-testid="topbar-theme-toggle"]').click();
    await page.waitForFunction(() =>
      document.documentElement.classList.contains("dark"),
    );
    await sleep(1600);
  } finally {
    await context.close();
    await browser.close();
  }

  const outWebm = path.join(DEMO_DIR, "03-mu-connect-mobile-tour.webm");
  await finalizeVideo(video, outWebm);
  const elapsedSec = (Date.now() - startedAt) / 1000;
  console.log(`✓ Clip 3 saved -> ${outWebm}`);
  return { outWebm, elapsedSec };
}

async function main() {
  safeRmDir(RAW_DIR);
  fs.mkdirSync(RAW_DIR, { recursive: true });

  const executablePath = resolveChromiumExecutable();
  const { baseUrl, spawnedServer } = await ensureServer();
  const pageErrors = [];
  const results = [];

  try {
    results.push(
      await recordClip1StudentTour(baseUrl, executablePath, pageErrors),
    );
    results.push(
      await recordClip2OpsConsoleTour(baseUrl, executablePath, pageErrors),
    );
    results.push(
      await recordClip3MobileTour(baseUrl, executablePath, pageErrors),
    );
  } finally {
    killProcessTree(spawnedServer);
    safeRmDir(RAW_DIR);
  }

  assert.equal(
    pageErrors.length,
    0,
    `Unhandled page errors occurred during recording:\n${pageErrors.join("\n")}`,
  );

  const ffmpegAvailable = hasFfmpeg();
  if (!ffmpegAvailable) {
    console.log(
      "\nℹ ffmpeg not found on PATH — keeping crisp Playwright .webm recordings.",
    );
  } else {
    console.log("\n• Transcoding recordings to H.264 MP4 via ffmpeg...");
  }

  console.log("\n=== RECORDING SUMMARY ===");
  for (const item of results) {
    assert.ok(fs.existsSync(item.outWebm), `Missing output: ${item.outWebm}`);
    const webmStat = fs.statSync(item.outWebm);
    assert.ok(webmStat.size > 0, `Empty WebM output: ${item.outWebm}`);

    const durationSec = ffmpegAvailable
      ? probeDurationSec(item.outWebm, item.elapsedSec)
      : item.elapsedSec;
    const webmMb = (webmStat.size / (1024 * 1024)).toFixed(2);
    console.log(
      `  • ${path.relative(APP_ROOT, item.outWebm)} — ${webmMb} MB (~${durationSec.toFixed(1)}s)`,
    );

    if (ffmpegAvailable) {
      const mp4Path = transcodeToMp4(item.outWebm);
      if (mp4Path && fs.existsSync(mp4Path)) {
        const mp4Stat = fs.statSync(mp4Path);
        assert.ok(mp4Stat.size > 0, `Empty MP4 output: ${mp4Path}`);
        const mp4Mb = (mp4Stat.size / (1024 * 1024)).toFixed(2);
        console.log(
          `  • ${path.relative(APP_ROOT, mp4Path)} — ${mp4Mb} MB (~${durationSec.toFixed(1)}s)`,
        );
      }
    }
  }
  console.log("\nALL 3 FULL-SITE TOUR VIDEOS RECORDED WITH 0 ERRORS!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
