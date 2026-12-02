import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const APP_ROOT = fileURLToPath(new URL("..", import.meta.url));

const PORT = 3484;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ADMIN_PATH = "/wingardiumleviosa";
const DEFAULT_PASSCODE = "mu-ops-2026";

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
  { cwd: APP_ROOT, stdio: ["ignore", "pipe", "pipe"] },
);

let browser;
try {
  await waitForServer(`${BASE_URL}/home`);

  // =========================================================================
  // 1. SSR Cookie HTML Verification (Zero-Flash Server-Side Class Injection)
  // =========================================================================
  for (const route of ["/", "/home", "/login", "/messages", ADMIN_PATH]) {
    const defaultRes = await fetch(`${BASE_URL}${route}`);
    assert.equal(defaultRes.status, 200, `Expected ${route} to return 200`);
    const defaultHtml = await defaultRes.text();
    const htmlTagDefault = defaultHtml.match(/<html[^>]*>/i)?.[0] ?? "";
    assert.ok(
      !/\bdark\b/.test(htmlTagDefault),
      `${route} default SSR html tag must NOT contain 'dark' class (got: ${htmlTagDefault})`,
    );
    assert.match(
      htmlTagDefault,
      /data-theme-preference="light"/,
      `${route} default SSR must set data-theme-preference="light"`,
    );

    const darkRes = await fetch(`${BASE_URL}${route}`, {
      headers: { Cookie: "mu-connect-theme=dark; mu-connect-locale=en" },
    });
    assert.equal(darkRes.status, 200, `Expected dark ${route} to return 200`);
    const darkHtml = await darkRes.text();
    const htmlTagDark = darkHtml.match(/<html[^>]*>/i)?.[0] ?? "";
    assert.match(
      htmlTagDark,
      /class="[^"]*\bdark\b[^"]*"/,
      `${route} dark-cookie SSR must emit .dark class on <html> (got: ${htmlTagDark})`,
    );
    assert.match(
      htmlTagDark,
      /data-theme-preference="dark"/,
      `${route} dark-cookie SSR must set data-theme-preference="dark"`,
    );
  }
  console.log("✓ 1. SSR Cookie HTML emits zero-flash .dark & default light cleanly");

  // Launch headless browser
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
        executablePath
          ? { executablePath, headless: true }
          : { headless: true },
      );
      break;
    } catch (err) {
      launchError = err;
    }
  }
  if (!browser) throw launchError;

  const consoleErrors = [];
  const pageErrors = [];

  function attachErrorListeners(page) {
    page.on("console", (msg) => {
      if (
        msg.type() === "error" ||
        /hydration|mismatch|did not match/i.test(msg.text())
      ) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
  }

  async function measureSurfaceLuminance(page) {
    return page.evaluate(() => {
      function srgbToLinear(c) {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      }
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });

      function parseLuminance(colorStr) {
        if (!colorStr || !ctx) return null;
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "rgba(0, 0, 0, 0)";
        ctx.fillStyle = colorStr;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        if (a === 0) return null;
        return (
          0.2126 * srgbToLinear(r) +
          0.7152 * srgbToLinear(g) +
          0.0722 * srgbToLinear(b)
        );
      }

      const bodyBg = getComputedStyle(document.body).backgroundColor;
      const htmlBg = getComputedStyle(document.documentElement).backgroundColor;
      const bgLum = parseLuminance(bodyBg) ?? parseLuminance(htmlBg);

      let headingLum = null;
      let headingText = null;
      const headings = Array.from(document.querySelectorAll("h1, h2, h3"));
      for (const el of headings) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.opacity === "0") continue;
        const text = (el.textContent || "").trim();
        if (!text) continue;
        const lum = parseLuminance(style.color);
        if (lum !== null) {
          headingLum = lum;
          headingText = text.slice(0, 60);
          break;
        }
      }

      return {
        isDark: document.documentElement.classList.contains("dark"),
        themePref:
          document.documentElement.getAttribute("data-theme-preference"),
        colorScheme: getComputedStyle(document.documentElement).colorScheme,
        bodyBg,
        bgLum,
        headingLum,
        headingText,
        overflowPx:
          document.documentElement.scrollWidth - window.innerWidth,
      };
    });
  }

  // =========================================================================
  // 2. Default Light Baseline & Topbar Toggle -> Dark + Cookie Persistence
  // =========================================================================
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
  });
  await context.addCookies([
    { name: "mu-connect-locale", value: "en", url: BASE_URL },
  ]);
  const page = await context.newPage();
  attachErrorListeners(page);

  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  const welcomeLight = await measureSurfaceLuminance(page);
  assert.equal(welcomeLight.isDark, false, "/ must default to Light Mode");
  assert.equal(welcomeLight.themePref, "light");
  assert.ok(
    welcomeLight.bgLum !== null && welcomeLight.bgLum > 0.85,
    `/ default light bg luminance should be > 0.85 (got ${welcomeLight.bgLum})`,
  );
  await page.waitForSelector('[data-testid="welcome-theme-toggle"]');

  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');
  const homeLight = await measureSurfaceLuminance(page);
  assert.equal(homeLight.isDark, false, "/home must default to Light Mode");
  assert.ok(
    homeLight.bgLum !== null && homeLight.bgLum > 0.85,
    `/home default light bg luminance should be > 0.85 (got ${homeLight.bgLum})`,
  );

  // Click Topbar toggle -> Dark
  await page.click('[data-testid="topbar-theme-toggle"]');
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("dark"),
  );
  const afterToggle = await page.evaluate(() => ({
    isDark: document.documentElement.classList.contains("dark"),
    pref: document.documentElement.getAttribute("data-theme-preference"),
    cookie: document.cookie,
  }));
  assert.equal(afterToggle.isDark, true);
  assert.equal(afterToggle.pref, "dark");
  assert.match(afterToggle.cookie, /mu-connect-theme=dark/);
  console.log("✓ 2. Default Light baseline & Topbar 1-click Dark toggle + cookie persistence");

  // =========================================================================
  // 3. Frame-0 Zero-Flash Check on Reload (`/?preloader=1`, `/home`, & `system`)
  // =========================================================================
  await page.goto(`${BASE_URL}/?preloader=1`, {
    waitUntil: "domcontentloaded",
  });
  const preloaderFrame0 = await measureSurfaceLuminance(page);
  assert.equal(
    preloaderFrame0.isDark,
    true,
    "/?preloader=1 Frame-0 must already have .dark class",
  );
  assert.ok(
    preloaderFrame0.bgLum !== null && preloaderFrame0.bgLum < 0.12,
    `/?preloader=1 Frame-0 bg luminance must be < 0.12 (got ${preloaderFrame0.bgLum}, bg=${preloaderFrame0.bodyBg})`,
  );
  await page.waitForLoadState("networkidle");

  await page.goto(`${BASE_URL}/home`, { waitUntil: "domcontentloaded" });
  const homeFrame0 = await measureSurfaceLuminance(page);
  assert.equal(
    homeFrame0.isDark,
    true,
    "/home Frame-0 must already have .dark class with zero flash",
  );
  assert.ok(
    homeFrame0.bgLum !== null && homeFrame0.bgLum < 0.12,
    `/home Frame-0 bg luminance must be < 0.12 (got ${homeFrame0.bgLum})`,
  );
  await page.waitForSelector('[data-v7-ready="true"]');

  // Test pre-paint script when preference === "system" and OS prefers dark
  const sysContext = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    colorScheme: "dark",
  });
  await sysContext.addCookies([
    { name: "mu-connect-locale", value: "en", url: BASE_URL },
    { name: "mu-connect-theme", value: "system", url: BASE_URL },
  ]);
  const sysPage = await sysContext.newPage();
  attachErrorListeners(sysPage);
  await sysPage.goto(`${BASE_URL}/home`, { waitUntil: "domcontentloaded" });
  const sysFrame0 = await measureSurfaceLuminance(sysPage);
  assert.equal(
    sysFrame0.isDark,
    true,
    "Pre-paint script must resolve system + OS dark -> .dark at Frame 0",
  );
  assert.equal(sysFrame0.themePref, "system");
  assert.ok(
    sysFrame0.bgLum !== null && sysFrame0.bgLum < 0.12,
    `System-dark Frame-0 bg luminance must be < 0.12 (got ${sysFrame0.bgLum})`,
  );
  await sysPage.waitForSelector('[data-v7-ready="true"]');
  await sysContext.close();
  console.log("✓ 3. Frame-0 zero-flash verified on /?preloader=1, /home, and system+OS-dark");

  // =========================================================================
  // 4. Settings 3-Way Segmented Control & Live System OS Reactivity
  // =========================================================================
  await page.goto(`${BASE_URL}/profile/tester?tab=settings`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="settings-theme-segmented"]');
  await page.click('[data-testid="theme-option-system"]');
  await page.waitForFunction(
    () =>
      document.documentElement.getAttribute("data-theme-preference") ===
      "system",
  );

  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("dark"),
  );
  assert.equal(
    await page.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    ),
    true,
    "System mode must activate .dark when OS colorScheme is dark",
  );

  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForFunction(
    () => !document.documentElement.classList.contains("dark"),
  );
  assert.equal(
    await page.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    ),
    false,
    "System mode must remove .dark when OS colorScheme switches to light",
  );

  // Switch explicitly back to Dark for full-route luminance audit
  await page.click('[data-testid="theme-option-dark"]');
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("dark"),
  );
  console.log("✓ 4. Profile Settings 3-way selector & live matchMedia system reactivity verified");

  // =========================================================================
  // 5. Command Palette (Ctrl+K) Theme Quick Action
  // =========================================================================
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');
  await page.keyboard.press("Control+k");
  await page.waitForSelector('[data-testid="search-action-switch-theme"]');
  await page.click('[data-testid="search-action-switch-theme"]');
  await page.waitForFunction(
    () => !document.documentElement.classList.contains("dark"),
  );

  // Toggle right back to Dark via Ctrl+K
  await page.keyboard.press("Control+k");
  await page.waitForSelector('[data-testid="search-action-switch-theme"]');
  await page.click('[data-testid="search-action-switch-theme"]');
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("dark"),
  );
  console.log("✓ 5. Ctrl+K Global Search Palette theme switch action verified");

  // =========================================================================
  // 6. Full-Route Dark Mode Luminance, Contrast, Toggle Mounts & Zero Overflow
  // =========================================================================
  const studentRoutes = [
    { path: "/", toggleTestId: "welcome-theme-toggle" },
    { path: "/login", toggleTestId: "login-theme-toggle" },
    { path: "/onboarding", toggleTestId: "onboarding-theme-toggle" },
    { path: "/home", toggleTestId: "topbar-theme-toggle" },
    { path: "/communities", toggleTestId: "topbar-theme-toggle" },
    { path: "/connect", toggleTestId: "topbar-theme-toggle" },
    { path: "/messages", toggleTestId: "topbar-theme-toggle" },
    { path: "/profile/tester", toggleTestId: "topbar-theme-toggle" },
  ];

  for (const r of studentRoutes) {
    await page.goto(`${BASE_URL}${r.path}`, { waitUntil: "networkidle" });
    await page.waitForSelector(`[data-testid="${r.toggleTestId}"]`);
    await page.waitForSelector("h1, h2", { state: "visible", timeout: 10000 });
    const metrics = await measureSurfaceLuminance(page);
    assert.equal(metrics.isDark, true, `${r.path} must stay in Dark Mode`);
    assert.equal(
      metrics.colorScheme,
      "dark",
      `${r.path} must report color-scheme: dark`,
    );
    assert.ok(
      metrics.bgLum !== null && metrics.bgLum < 0.12,
      `${r.path} dark canvas luminance must be < 0.12 (got ${metrics.bgLum}, bg=${metrics.bodyBg})`,
    );
    assert.ok(
      metrics.headingLum !== null && metrics.headingLum > 0.7,
      `${r.path} primary heading luminance must be > 0.70 (got ${metrics.headingLum} on "${metrics.headingText}")`,
    );
    assert.ok(
      metrics.overflowPx <= 1,
      `${r.path} desktop 1280px must have 0 horizontal overflow (got ${metrics.overflowPx}px)`,
    );
  }

  // Unlock stealth Admin console & inspect Vault + all 5 Admin routes
  await page.goto(`${BASE_URL}${ADMIN_PATH}`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="admin-gate-theme-toggle"]');
  await page.waitForSelector('[data-testid="admin-gate-password-input"]');
  await page.fill('[data-testid="admin-gate-password-input"]', DEFAULT_PASSCODE);
  await page.click('[data-testid="admin-gate-submit"]');
  await page.waitForSelector('[data-testid="admin-theme-toggle"]');

  const adminRoutes = [
    ADMIN_PATH,
    `${ADMIN_PATH}/reports`,
    `${ADMIN_PATH}/logs`,
    `${ADMIN_PATH}/content`,
    `${ADMIN_PATH}/roles`,
  ];

  for (const route of adminRoutes) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="admin-theme-toggle"]');
    await page.waitForSelector("h1, h2", { state: "visible", timeout: 10000 });
    const metrics = await measureSurfaceLuminance(page);
    assert.equal(metrics.isDark, true, `${route} must stay in Dark Mode`);
    assert.ok(
      metrics.bgLum !== null && metrics.bgLum < 0.12,
      `${route} dark canvas luminance must be < 0.12 (got ${metrics.bgLum})`,
    );
    assert.ok(
      metrics.headingLum !== null && metrics.headingLum > 0.7,
      `${route} heading luminance must be > 0.70 (got ${metrics.headingLum} on "${metrics.headingText}")`,
    );
    assert.ok(
      metrics.overflowPx <= 1,
      `${route} desktop 1280px must have 0 horizontal overflow (got ${metrics.overflowPx}px)`,
    );
  }
  console.log("✓ 6. All 13 routes passed dark luminance (<0.12), heading contrast (>0.70), toggle mounts & desktop overflow");

  // =========================================================================
  // 7. Mobile Responsive Zero-Overflow Check (375px & 320px) in Dark Mode
  // =========================================================================
  const mobileRoutes = [
    "/",
    "/home",
    "/messages",
    "/profile/tester",
    ADMIN_PATH,
  ];
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    for (const route of mobileRoutes) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.ok(
        overflowPx <= 1,
        `${route} at ${width}px must have 0 horizontal overflow (got ${overflowPx}px)`,
      );
    }
  }
  console.log("✓ 7. Mobile zero horizontal overflow verified at 375px & 320px across key routes");

  // =========================================================================
  // 8. Audit Log Telemetry (`ui.theme.switch`) Check
  // =========================================================================
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]');

  const themeLogs = await page.evaluate(async () => {
    const bridge = window.__MU_CONNECT_V7__;
    const res = await bridge.services.admin.listLogs({
      category: "system",
      q: "ui.theme.switch",
      page: 1,
      pageSize: 20,
    });
    return res.success ? res.data.items : [];
  });
  const switchLogs = themeLogs.filter((l) => l.action === "ui.theme.switch");
  assert.ok(
    switchLogs.length >= 2,
    `Expected >= 2 ui.theme.switch audit logs, found ${switchLogs.length}`,
  );
  assert.ok(
    switchLogs.some(
      (l) =>
        l.metadata &&
        (l.metadata.to === "dark" || l.metadata.to === "system") &&
        (l.metadata.resolved === "dark" || l.metadata.resolved === "light"),
    ),
    "ui.theme.switch audit log must record { from, to, resolved } metadata",
  );
  console.log(`✓ 8. Verified ${switchLogs.length} ui.theme.switch telemetry logs in Dexie auditLogs`);

  // =========================================================================
  // 9. Zero Console / Page / Hydration Errors
  // =========================================================================
  assert.equal(
    consoleErrors.length,
    0,
    `Expected 0 console/hydration errors, got:\n${consoleErrors.join("\n")}`,
  );
  assert.equal(
    pageErrors.length,
    0,
    `Expected 0 page errors, got:\n${pageErrors.join("\n")}`,
  );
  console.log("✓ 9. Zero console, hydration, and page errors");

  await context.close();
  console.log("\nALL PHASE 5.10 THEME MODE CHECKS PASSED!");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
