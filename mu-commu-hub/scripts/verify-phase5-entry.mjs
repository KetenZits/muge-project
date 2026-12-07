import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3464;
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
  await waitForServer(`${BASE_URL}/`);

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

  const attachErrorListeners = (p) => {
    p.on("console", (msg) => {
      if (msg.type() === "error" || /hydration|mismatch/i.test(msg.text())) {
        consoleErrors.push(`[${msg.type()}] ${msg.text()}`);
      }
    });
    p.on("pageerror", (err) => pageErrors.push(err.message));
  };

  const installFrame0Probe = async (p) => {
    await p.addInitScript(() => {
      window.__MU_FRAME0__ = null;
      document.addEventListener(
        "DOMContentLoaded",
        () => {
          const getRect = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return {
              top: r.top,
              bottom: r.bottom,
              left: r.left,
              right: r.right,
              transform: window.getComputedStyle(el).transform,
            };
          };
          window.__MU_FRAME0__ = {
            ts: performance.now(),
            attr: document.documentElement.dataset.muPreloader ?? null,
            navbar: getRect('[data-hero-piece="navbar"]'),
            headline1: getRect('[data-hero-piece="headline-1"]'),
            headline2: getRect('[data-hero-piece="headline-2"]'),
            previewShell: getRect('[data-hero-piece="preview-shell"]'),
            previewTopbar: getRect('[data-hero-piece="preview-topbar"]'),
            previewTabs: getRect('[data-hero-piece="preview-tabs"]'),
            previewPhoto: getRect('[data-hero-piece="preview-photo"]'),
            previewList: getRect('[data-hero-piece="preview-list"]'),
            overflow:
              document.documentElement.scrollWidth - window.innerWidth,
          };
        },
        { once: true },
      );
    });
  };

  // =========================================================================
  // 1. Phase 5.4 Zero-Flash Direct-DOM Frame-0 Check at 1440px AND 1920px
  // =========================================================================
  const geometryReport = {};

  for (const width of [1920, 1440]) {
    const freshCtx = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const freshPage = await freshCtx.newPage();
    attachErrorListeners(freshPage);
    await installFrame0Probe(freshPage);

    const startWall = Date.now();
    await freshPage.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });

    const frame0 = await freshPage.evaluate(() => window.__MU_FRAME0__);
    assert.ok(
      frame0?.attr === "active" || frame0?.attr === "running",
      `[${width}px] Expected data-mu-preloader active/running on Frame 0, got ${JSON.stringify(frame0)}`,
    );
    assert.notEqual(
      frame0?.headline1?.transform,
      "none",
      `[${width}px] Real headline-1 must already be scattered on Frame 0`,
    );
    assert.notEqual(
      frame0?.previewPhoto?.transform,
      "none",
      `[${width}px] Real preview-photo must already be scattered on Frame 0`,
    );

    // Geometry Audit at Frame 0:
    // (a) Navbar top >= 0 (never clipped at top edge)
    assert.ok(
      frame0.navbar && frame0.navbar.top >= 0,
      `[${width}px] Navbar must stay >= 0 at Frame 0, got top=${frame0.navbar?.top}`,
    );

    // (b) Preview shell & its 4 sub-pieces must NOT overlap headline-2
    const headline2Bottom = frame0.headline2?.bottom ?? 0;
    for (const [label, rect] of [
      ["preview-shell", frame0.previewShell],
      ["preview-topbar", frame0.previewTopbar],
      ["preview-tabs", frame0.previewTabs],
      ["preview-photo", frame0.previewPhoto],
      ["preview-list", frame0.previewList],
    ]) {
      assert.ok(
        rect && rect.top >= headline2Bottom,
        `[${width}px] ${label} (top=${rect?.top}) must not overlap headline-2 (bottom=${headline2Bottom})`,
      );
    }

    // (c) Zero horizontal overflow during active scatter
    assert.ok(
      frame0.overflow <= 0,
      `[${width}px] Horizontal overflow ${frame0.overflow}px on Frame 0`,
    );

    // Confirm NO fake Hero clone, NO Skip button, NO progress bar / % counter
    assert.equal(
      await freshPage.locator('[data-welcome-preloader]').count(),
      0,
      "Fake clone overlay [data-welcome-preloader] must not exist",
    );
    assert.equal(
      await freshPage.locator('[data-testid="welcome-hero-heading"]').count(),
      1,
      "There must be exactly 1 real Hero heading (no duplicate clone)",
    );
    assert.equal(
      await freshPage.locator('[data-welcome-preloader-guides] button').count(),
      0,
      "Blueprint guides must NOT contain any Skip button",
    );
    assert.equal(
      await freshPage
        .locator('[data-welcome-preloader-guides] [role="progressbar"]')
        .count(),
      0,
      "Blueprint guides must NOT contain any progress bar",
    );

    // Wait for ~2.8s assembly completion & verify exact timing window (2300ms..4000ms)
    await freshPage.waitForFunction(
      () => !document.documentElement.dataset.muPreloader,
      { timeout: 6000 },
    );
    const elapsedMs = Date.now() - startWall;
    assert.ok(
      elapsedMs >= 2300 && elapsedMs <= 4200,
      `[${width}px] Expected assembly duration between 2300ms and 4200ms, got ${elapsedMs}ms`,
    );

    // Verify every [data-hero-piece] settled cleanly at identity transform ("none")
    const settledTransforms = await freshPage.evaluate(() =>
      Array.from(document.querySelectorAll("[data-hero-piece]")).map((el) => ({
        piece: el.getAttribute("data-hero-piece"),
        transform: window.getComputedStyle(el).transform,
      })),
    );
    for (const item of settledTransforms) {
      assert.equal(
        item.transform,
        "none",
        `[${width}px] Piece '${item.piece}' must settle to identity transform 'none', got '${item.transform}'`,
      );
    }

    const postMeta = await freshPage.evaluate(() => ({
      attr: document.documentElement.dataset.muPreloader ?? null,
      bodyOverflow: window.getComputedStyle(document.body).overflowY,
      seen: window.sessionStorage.getItem("mu-connect-v7-preloader-seen"),
      guidesCount: document.querySelectorAll("[data-welcome-preloader-guides]")
        .length,
    }));
    assert.equal(postMeta.attr, null);
    assert.notEqual(postMeta.bodyOverflow, "hidden");
    assert.equal(postMeta.seen, "1");
    assert.equal(postMeta.guidesCount, 0);

    geometryReport[width] = {
      navbarTop: Math.round(frame0.navbar.top * 10) / 10,
      gapBelowHeadline2: Math.round(
        (frame0.previewTopbar.top - headline2Bottom) * 10,
      ) / 10,
      durationMs: elapsedMs,
    };

    if (width === 1920) {
      await freshCtx.close();
    } else {
      // Keep the 1440px context open for the rest of the session tests!
      globalThis.__MAIN_CTX__ = freshCtx;
      globalThis.__MAIN_PAGE__ = freshPage;
    }
  }

  const context = globalThis.__MAIN_CTX__;
  const page = globalThis.__MAIN_PAGE__;

  // Immediately click real Hero Preview tabs after assembly completes (proving instant interactivity)
  await page.waitForSelector('[data-testid="hero-preview-panel-calendar"]');
  await page.locator('[data-testid="hero-preview-tab-casual"]').click();
  await page.waitForSelector('[data-testid="hero-preview-panel-casual"]');
  await page.locator('[data-testid="hero-preview-tab-teams"]').click();
  await page.waitForSelector('[data-testid="hero-preview-panel-teams"]');
  await page.locator('[data-testid="hero-preview-cycle-btn"]').click();
  await page.waitForSelector('[data-testid="hero-preview-panel-calendar"]');

  // =========================================================================
  // 2. Repeat Visit / Reload Check (same session -> identity transforms on Frame 0)
  // =========================================================================
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  const repeatFrame0 = await page.evaluate(() => window.__MU_FRAME0__);
  assert.equal(
    repeatFrame0?.attr,
    null,
    "Repeat visit within same session must bypass data-mu-preloader",
  );
  assert.equal(
    repeatFrame0?.headline1?.transform,
    "none",
    "Repeat visit must render headline-1 at identity transform immediately on Frame 0",
  );
  assert.equal(
    repeatFrame0?.previewPhoto?.transform,
    "none",
    "Repeat visit must render preview-photo at identity transform immediately on Frame 0",
  );

  // =========================================================================
  // 3. Forced Replay (/?preloader=1) + Mobile 320px Active Overflow Check
  // =========================================================================
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`${BASE_URL}/?preloader=1`, { waitUntil: "domcontentloaded" });
  const replayFrame0 = await page.evaluate(() => window.__MU_FRAME0__);
  assert.ok(
    replayFrame0?.attr === "active" || replayFrame0?.attr === "running",
    "/?preloader=1 must force-activate direct-DOM assembly on Frame 0",
  );
  assert.ok(
    replayFrame0.overflow <= 0,
    `Horizontal overflow ${replayFrame0.overflow}px during /?preloader=1 at 320px`,
  );
  await page.waitForFunction(
    () => !document.documentElement.dataset.muPreloader,
    { timeout: 6000 },
  );

  // Return to desktop 1440px on clean /
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="welcome-page"]');

  // Verify old Student Voices section stays removed & all 6 beats render
  const fullBodyText = await page.evaluate(() => document.body.innerText);
  assert.ok(
    !/Why students asked for MU Connect|เสียงจากเพื่อนนักศึกษา/.test(fullBodyText),
    "Old Student Voices section must remain removed",
  );
  for (const beat of [
    "welcome-beat-hero",
    "welcome-beat-journey",
    "welcome-beat-pillars",
    "welcome-beat-dot-matrix",
    "welcome-beat-showcase",
    "welcome-beat-final-cta",
  ]) {
    assert.equal(
      await page.locator(`[data-testid="${beat}"]`).count(),
      1,
      `Expected welcome beat ${beat} to be rendered`,
    );
  }

  // =========================================================================
  // 4. Sequential 3D Journey, Ultrawide Marquee & Rising-Circle Final CTA
  // =========================================================================
  const initialCard01Opacity = await page
    .locator('[data-testid="journey-stop-calendar"]')
    .evaluate((el) => Number(window.getComputedStyle(el).opacity));
  const initialCard05Opacity = await page
    .locator('[data-testid="journey-stop-profile"]')
    .evaluate((el) => Number(window.getComputedStyle(el).opacity));

  assert.ok(initialCard01Opacity > 0.9);
  assert.ok(initialCard05Opacity < 0.2);

  const totalHeight = await page.evaluate(() => document.body.scrollHeight);
  const scrollSteps = 22;
  for (let i = 1; i <= scrollSteps; i += 1) {
    await page.evaluate(
      (y) => window.scrollTo({ top: y, behavior: "instant" }),
      Math.round((totalHeight * i) / scrollSteps),
    );
    await page.waitForTimeout(140);
  }
  await page.waitForTimeout(1200);

  for (const key of [
    "calendar",
    "communities",
    "connect",
    "chat",
    "profile",
  ]) {
    const op = await page
      .locator(`[data-testid="journey-stop-${key}"]`)
      .evaluate((el) => Number(window.getComputedStyle(el).opacity));
    assert.ok(op > 0.85, `Journey card '${key}' must reveal > 0.85`);
  }

  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(120);
    for (const halfId of [
      "marquee-row-1-half-a",
      "marquee-row-1-half-b",
      "marquee-row-2-half-a",
      "marquee-row-2-half-b",
    ]) {
      const box = await page
        .locator(`[data-testid="${halfId}"]`)
        .boundingBox();
      assert.ok(
        box && box.width >= width,
        `Marquee ${halfId} width (${box?.width}) must be >= ${width}px`,
      );
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() =>
    window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }),
  );
  await page.waitForTimeout(1200);

  const finalCtaOpacity = await page
    .locator('[data-testid="final-cta-content"]')
    .evaluate((el) => Number(window.getComputedStyle(el).opacity));
  assert.ok(finalCtaOpacity > 0.9);

  // TH <-> EN toggle + Start -> /login -> /onboarding -> /home -> /profile/tester
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  await page.locator('[data-testid="welcome-locale-toggle"]').click();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  assert.match(
    await page.locator('[data-testid="final-cta-heading"]').innerText(),
    /Start your journey with your[\s\S]*NEW FRIEND/,
  );

  await page.locator('[data-testid="final-cta-start-btn"]').click();
  await page.waitForFunction(() => window.location.pathname === "/login", {
    timeout: 10000,
  });
  await page.waitForSelector('[data-testid="login-auth-card"]');

  // Audit /login: strictly empty initial inputs (0 pre-fill), expected placeholders, and Mahidol Blue Light Mode CTA
  const loginInputAudit = await page.evaluate(() => {
    const submitBtn = document.querySelector('[data-testid="login-submit-btn"]');
    return {
      isDark: document.documentElement.classList.contains("dark"),
      submitBg: submitBtn ? getComputedStyle(submitBtn).backgroundColor : null,
      fields: Array.from(
        document.querySelectorAll('[data-testid="login-page"] input'),
      ).map((el) => ({
        id: el.id,
        type: el.type,
        value: el.value,
        placeholder: el.getAttribute("placeholder") ?? "",
      })),
    };
  });
  assert.ok(
    loginInputAudit.fields.length >= 2,
    `Expected >= 2 form inputs on /login, found ${loginInputAudit.fields.length}`,
  );
  for (const field of loginInputAudit.fields) {
    assert.equal(
      field.value,
      "",
      `Input #${field.id} on /login must start strictly empty, got '${field.value}'`,
    );
  }
  const emailField = loginInputAudit.fields.find((f) => f.id === "login-email");
  const passwordField = loginInputAudit.fields.find(
    (f) => f.id === "login-password",
  );
  assert.equal(
    emailField?.placeholder,
    "example@student.mahidol.ac.th",
    `Email input placeholder must be 'example@student.mahidol.ac.th', got '${emailField?.placeholder}'`,
  );
  assert.equal(
    passwordField?.placeholder,
    "Enter your password",
    `EN Password input placeholder must be 'Enter your password', got '${passwordField?.placeholder}'`,
  );
  assert.equal(loginInputAudit.isDark, false, "/login must be in Light Mode here");
  assert.equal(
    loginInputAudit.submitBg,
    "rgb(23, 70, 140)",
    `Light Mode primary submit button must be Mahidol Blue rgb(23, 70, 140), got '${loginInputAudit.submitBg}'`,
  );

  // Audit /login Architectural Split Geometry at 1440x900 and 1920x1080
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(80);
    const loginLayout = await page.evaluate(() => {
      const stage = document.querySelector('[data-testid="login-editorial-stage"]');
      const stageContent = document.querySelector(
        '[data-testid="login-editorial-content"]',
      );
      const preview = document.querySelector(
        '[data-testid="login-preview-composition"]',
      );
      const card = document.querySelector('[data-testid="login-auth-card"]');
      const stageRect = stage?.getBoundingClientRect();
      const contentRect = stageContent?.getBoundingClientRect();
      const cardRect = card?.getBoundingClientRect();
      return {
        stageVisible: Boolean(stageRect && stageRect.width > 400),
        stockImgsInPreview: preview ? preview.querySelectorAll("img").length : -1,
        stageCenterDeltaX:
          stageRect && contentRect
            ? Math.abs(
                contentRect.left +
                  contentRect.width / 2 -
                  (stageRect.left + stageRect.width / 2),
              )
            : 999,
        cardVerticalDelta: cardRect
          ? Math.abs(
              cardRect.top + cardRect.height / 2 - window.innerHeight / 2,
            )
          : 999,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    assert.equal(
      loginLayout.stageVisible,
      true,
      `[/login ${vp.width}x${vp.height}] Left editorial stage must be visible`,
    );
    assert.equal(
      loginLayout.stockImgsInPreview,
      0,
      `[/login ${vp.width}x${vp.height}] Preview composition must have 0 stock photos`,
    );
    assert.ok(
      loginLayout.stageCenterDeltaX <= 6,
      `[/login ${vp.width}x${vp.height}] Editorial content must be horizontally centered in left panel (delta=${loginLayout.stageCenterDeltaX.toFixed(1)}px)`,
    );
    assert.ok(
      loginLayout.cardVerticalDelta <= 24,
      `[/login ${vp.width}x${vp.height}] Auth card must be vertically centered (delta=${loginLayout.cardVerticalDelta.toFixed(1)}px)`,
    );
    assert.ok(
      loginLayout.overflow <= 0,
      `[/login ${vp.width}x${vp.height}] Must have 0 horizontal overflow (got ${loginLayout.overflow}px)`,
    );
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // Verify live TH <-> EN translation on /login
  await page.locator('[data-testid="login-locale-toggle"]').click();
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  assert.ok(
    (
      await page.locator('[data-testid="login-auth-card"] h1').innerText()
    ).includes("เข้าสู่ระบบ"),
    "Login heading must translate to Thai",
  );
  await page.locator('[data-testid="login-locale-toggle"]').click();
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");

  // Type credentials cleanly into empty inputs and sign in
  await page.locator("#login-email").fill("tester@student.mahidol.ac.th");
  await page.locator("#login-password").fill("demo1234");
  await page.locator('[data-testid="login-submit-btn"]').click();
  await page.waitForFunction(() => window.location.pathname === "/onboarding", {
    timeout: 10000,
  });

  await page.waitForSelector('[data-testid="onboarding-step-1"]');
  await page.waitForSelector('[data-testid="onboarding-live-preview"]');

  // Phase 5.6 Step 1 Alignment Audit: Faculty & Major inputs must share exact top & height (0px delta)
  const facultyBox = await page
    .locator('[data-testid="onboarding-faculty"]')
    .boundingBox();
  const majorBox = await page
    .locator('[data-testid="onboarding-major"]')
    .boundingBox();
  assert.ok(
    facultyBox && majorBox,
    "Faculty and Major inputs must render with valid bounding boxes",
  );
  assert.ok(
    Math.abs(facultyBox.y - majorBox.y) < 0.5,
    `Faculty (y=${facultyBox.y}) and Major (y=${majorBox.y}) must align with 0px vertical delta`,
  );
  assert.ok(
    Math.abs(facultyBox.height - majorBox.height) < 0.5,
    `Faculty (h=${facultyBox.height}) and Major (h=${majorBox.height}) must share identical height`,
  );

  // Verify grouped Dual-Mode Vibe sections (4 Casual + 4 Serious)
  assert.equal(
    await page
      .locator('[data-testid="onboarding-vibe-group-casual"] button')
      .count(),
    4,
    "Casual vibe group must render 4 options",
  );
  assert.equal(
    await page
      .locator('[data-testid="onboarding-vibe-group-serious"] button')
      .count(),
    4,
    "Serious vibe group must render 4 options",
  );

  // Fill Step 1, select Year 4 segmented pill, toggle Dual-Mode vibes -> verify Live Campus Card Preview
  await page
    .locator('[data-testid="onboarding-display-name"]')
    .fill("Tester Mahidol V7");
  await page
    .locator('[data-testid="onboarding-faculty"]')
    .selectOption("Engineering");
  await page
    .locator('[data-testid="onboarding-major"]')
    .fill("Computer Engineering");
  await page.locator('[data-testid="onboarding-year-4"]').click();
  assert.equal(
    await page
      .locator('[data-testid="onboarding-year-4"]')
      .getAttribute("aria-checked"),
    "true",
    "Year 4 segmented pill must become aria-checked=true",
  );

  // Toggle a Casual vibe (study_groups) and a Serious vibe (research) and verify preview reflects both
  const studyBtn = page.locator('[data-testid="onboarding-open-to-study_groups"]');
  if ((await studyBtn.getAttribute("aria-pressed")) !== "true") {
    await studyBtn.click();
  }
  const researchBtn = page.locator('[data-testid="onboarding-open-to-research"]');
  if ((await researchBtn.getAttribute("aria-pressed")) !== "true") {
    await researchBtn.click();
  }

  assert.equal(
    (await page.locator('[data-testid="preview-display-name"]').innerText()).trim(),
    "Tester Mahidol V7",
    "Live preview must update display name immediately",
  );
  const previewMetaEn = await page
    .locator('[data-testid="preview-academic-meta"]')
    .innerText();
  assert.ok(
    previewMetaEn.includes("Engineering") &&
      previewMetaEn.includes("Computer Engineering") &&
      previewMetaEn.includes("Year 4"),
    `Live preview academic meta must include Faculty, Major, and Year 4; got: ${previewMetaEn}`,
  );
  const previewVibesEn = await page
    .locator('[data-testid="preview-open-to"]')
    .innerText();
  assert.ok(
    previewVibesEn.includes("Study groups") && previewVibesEn.includes("Research"),
    `Live preview vibes must include toggled Casual & Serious options; got: ${previewVibesEn}`,
  );

  // Verify live TH <-> EN translation across Step 1 form & Live Campus Card Preview
  await page.locator('[data-testid="onboarding-locale-toggle"]').click();
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "th");
  assert.ok(
    (await page.locator('[data-testid="onboarding-step-1"] h1').innerText()).includes(
      "ตั้งค่าข้อมูลนักศึกษาของคุณ",
    ),
    "Step 1 heading must translate to Thai",
  );
  assert.ok(
    (await page.locator('[data-testid="preview-academic-meta"]').innerText()).includes(
      "ปี 4",
    ),
    "Live preview year must translate to Thai ('ปี 4')",
  );
  await page.locator('[data-testid="onboarding-locale-toggle"]').click();
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");

  // Proceed to Step 2, add a custom interest, check live preview & TH <-> EN, then finish
  await page.locator('[data-testid="onboarding-next-btn"]').click();
  await page.waitForSelector('[data-testid="onboarding-step-2"]');
  assert.equal(
    await page
      .locator('[data-testid="onboarding-stepper-2"]')
      .first()
      .getAttribute("aria-current"),
    "step",
    "Desktop stepper step 2 must carry aria-current=step",
  );

  await page
    .locator('[data-testid="onboarding-custom-interest-input"]')
    .fill("Ceramics");
  await page.locator('[data-testid="onboarding-custom-interest-add"]').click();
  assert.ok(
    (await page.locator('[data-testid="preview-interests"]').innerText()).includes(
      "Ceramics",
    ),
    "Live preview interests must show newly added custom tag immediately",
  );

  // Verify TH <-> EN translation on Step 2
  await page.locator('[data-testid="onboarding-locale-toggle"]').click();
  await page.waitForTimeout(100);
  assert.ok(
    (await page.locator('[data-testid="onboarding-step-2"] h1').innerText()).includes(
      "เลือกความสนใจและทักษะของคุณ",
    ),
    "Step 2 heading must translate to Thai",
  );
  await page.locator('[data-testid="onboarding-locale-toggle"]').click();
  await page.waitForTimeout(100);

  await page.locator('[data-testid="onboarding-finish-btn"]').click();
  await page.waitForFunction(() => window.location.pathname === "/home", {
    timeout: 10000,
  });

  await page.goto(`${BASE_URL}/profile/tester`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-display-name"]');
  assert.equal(
    await page.locator('[data-testid="profile-display-name"]').innerText(),
    "Tester Mahidol V7",
  );
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-display-name"]');
  assert.equal(
    await page.locator('[data-testid="profile-display-name"]').innerText(),
    "Tester Mahidol V7",
    "Onboarding profile changes must persist after reload",
  );

  // =========================================================================
  // 5. prefers-reduced-motion: reduce (0ms bypass, identity transforms, all opacity: 1)
  // =========================================================================
  const reducedCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const reducedPage = await reducedCtx.newPage();
  attachErrorListeners(reducedPage);
  await installFrame0Probe(reducedPage);

  await reducedPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await reducedPage.waitForSelector('[data-testid="welcome-page"]');
  const reducedFrame0 = await reducedPage.evaluate(() => window.__MU_FRAME0__);
  assert.equal(
    reducedFrame0?.attr,
    null,
    "Under prefers-reduced-motion, preloader must bypass on Frame 0",
  );
  assert.equal(
    reducedFrame0?.headline1?.transform,
    "none",
    "Under prefers-reduced-motion, Hero must start at identity transform",
  );

  for (const selector of [
    '[data-testid="welcome-beat-hero"]',
    '[data-testid="journey-stop-calendar"]',
    '[data-testid="journey-stop-communities"]',
    '[data-testid="journey-stop-connect"]',
    '[data-testid="journey-stop-chat"]',
    '[data-testid="journey-stop-profile"]',
    '[data-testid="pillar-row-casual"]',
    '[data-testid="pillar-row-serious"]',
    '[data-testid="pillar-row-network"]',
    '[data-testid="welcome-beat-dot-matrix"]',
    '[data-testid="welcome-beat-showcase"]',
    '[data-testid="final-cta-content"]',
  ]) {
    const opacity = await reducedPage
      .locator(selector)
      .evaluate((el) => window.getComputedStyle(el).opacity);
    assert.equal(
      opacity,
      "1",
      `Under prefers-reduced-motion, ${selector} must render at opacity 1`,
    );
  }
  await reducedCtx.close();

  // =========================================================================
  // 6. Responsive 0-horizontal-overflow across 320px–1920px on /, /login, /onboarding
  // =========================================================================
  for (const route of ["/", "/login", "/onboarding"]) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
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

  await context.close();

  // =========================================================================
  // 7. Phase 5.5 Cookie-Backed SSR Locale Synchronization (0ms Language Flash)
  // =========================================================================
  const installLocaleFlashProbe = async (p) => {
    await p.addInitScript(() => {
      window.__MU_LOCALE_SAMPLES__ = [];
      const capture = (label) => {
        const h1 =
          document
            .querySelector('[data-hero-piece="headline-1"]')
            ?.textContent?.trim() ?? null;
        const h2 =
          document
            .querySelector('[data-hero-piece="headline-2"]')
            ?.textContent?.trim() ?? null;
        const btn =
          document
            .querySelector('[data-testid="welcome-locale-toggle"]')
            ?.textContent?.trim() ?? null;
        window.__MU_LOCALE_SAMPLES__.push({
          label,
          lang: document.documentElement.lang,
          h1,
          h2,
          btn,
        });
      };

      document.addEventListener(
        "DOMContentLoaded",
        () => {
          capture("domcontentloaded");
          const target = document.querySelector(
            '[data-testid="welcome-hero-heading"]',
          );
          if (target) {
            const obs = new MutationObserver(() => capture("mutation"));
            obs.observe(target, {
              subtree: true,
              childList: true,
              characterData: true,
            });
          }
        },
        { once: true },
      );
    });
  };

  const sampleNow = (p, label) =>
    p.evaluate((lbl) => {
      const snap = {
        label: lbl,
        lang: document.documentElement.lang,
        h1:
          document
            .querySelector('[data-hero-piece="headline-1"]')
            ?.textContent?.trim() ?? null,
        h2:
          document
            .querySelector('[data-hero-piece="headline-2"]')
            ?.textContent?.trim() ?? null,
        btn:
          document
            .querySelector('[data-testid="welcome-locale-toggle"]')
            ?.textContent?.trim() ?? null,
      };
      if (Array.isArray(window.__MU_LOCALE_SAMPLES__)) {
        window.__MU_LOCALE_SAMPLES__.push(snap);
      }
      return snap;
    }, label);

  // Test A: EN Cookie -> Raw SSR HTML + Frame-0 Preloader 0ms Flash Check
  const localeCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const localePage = await localeCtx.newPage();
  attachErrorListeners(localePage);
  await installLocaleFlashProbe(localePage);

  await localePage.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
  await localePage.waitForFunction(
    () => !document.documentElement.dataset.muPreloader,
    { timeout: 6000 },
  );
  await localePage.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });

  // Toggle to EN & verify cookie written synchronously
  await localePage.locator('[data-testid="welcome-locale-toggle"]').click();
  await localePage.waitForTimeout(100);
  const enCookie = await localePage.evaluate(() => document.cookie);
  assert.match(
    enCookie,
    /(?:^|;\s*)mu-connect-locale=en(?:;|$)/,
    `Expected mu-connect-locale=en cookie after toggle, got: ${enCookie}`,
  );

  // Raw HTTP SSR check with EN cookie
  const ssrEnRes = await localeCtx.request.get(`${BASE_URL}/`);
  assert.equal(ssrEnRes.status(), 200);
  const ssrEnHtml = await ssrEnRes.text();
  assert.match(
    ssrEnHtml,
    /<html[^>]*\blang="en"/,
    "SSR HTML with EN cookie must output <html lang=\"en\">",
  );
  assert.ok(
    ssrEnHtml.includes("Your Mahidol Campus,") &&
      ssrEnHtml.includes("Connected."),
    "SSR HTML with EN cookie must contain English Hero headline",
  );
  assert.ok(
    !ssrEnHtml.includes("คอมมูนิตี้เด็กมหิดล"),
    "SSR HTML with EN cookie must NOT contain Thai Hero headline",
  );

  // Reload /?preloader=1 and sample at 0ms, 50ms, 150ms, 300ms, and completion
  await localePage.goto(`${BASE_URL}/?preloader=1`, {
    waitUntil: "domcontentloaded",
  });
  await sampleNow(localePage, "en-0ms");
  await localePage.waitForTimeout(50);
  await sampleNow(localePage, "en-50ms");
  await localePage.waitForTimeout(100);
  await sampleNow(localePage, "en-150ms");
  await localePage.waitForTimeout(150);
  await sampleNow(localePage, "en-300ms");
  await localePage.waitForFunction(
    () => !document.documentElement.dataset.muPreloader,
    { timeout: 6000 },
  );
  await sampleNow(localePage, "en-complete");

  const enSamples = await localePage.evaluate(() => window.__MU_LOCALE_SAMPLES__);
  assert.ok(enSamples.length >= 6, "Expected >= 6 EN locale samples");
  for (const s of enSamples) {
    assert.equal(
      s.lang,
      "en",
      `[EN 0ms check @ ${s.label}] Expected html.lang === 'en', got '${s.lang}'`,
    );
    assert.equal(
      s.h1,
      "Your Mahidol Campus,",
      `[EN 0ms check @ ${s.label}] Expected English headline-1, got '${s.h1}'`,
    );
    assert.equal(
      s.h2,
      "Connected.",
      `[EN 0ms check @ ${s.label}] Expected English headline-2, got '${s.h2}'`,
    );
    assert.equal(
      s.btn,
      "EN",
      `[EN 0ms check @ ${s.label}] Expected navbar toggle 'EN', got '${s.btn}'`,
    );
  }

  // Test B: TH Cookie -> Raw SSR HTML + Frame-0 Preloader 0ms Flash Check
  await localePage.locator('[data-testid="welcome-locale-toggle"]').click();
  await localePage.waitForTimeout(100);
  const thCookie = await localePage.evaluate(() => document.cookie);
  assert.match(
    thCookie,
    /(?:^|;\s*)mu-connect-locale=th(?:;|$)/,
    `Expected mu-connect-locale=th cookie after toggle back, got: ${thCookie}`,
  );

  const ssrThRes = await localeCtx.request.get(`${BASE_URL}/`);
  assert.equal(ssrThRes.status(), 200);
  const ssrThHtml = await ssrThRes.text();
  assert.match(
    ssrThHtml,
    /<html[^>]*\blang="th"/,
    "SSR HTML with TH cookie must output <html lang=\"th\">",
  );
  assert.ok(
    ssrThHtml.includes("คอมมูนิตี้เด็กมหิดล") && ssrThHtml.includes("ข้ามคณะ."),
    "SSR HTML with TH cookie must contain Thai Hero headline",
  );
  assert.ok(
    !ssrThHtml.includes("Your Mahidol Campus,"),
    "SSR HTML with TH cookie must NOT contain English Hero headline",
  );

  await localePage.goto(`${BASE_URL}/?preloader=1`, {
    waitUntil: "domcontentloaded",
  });
  await sampleNow(localePage, "th-0ms");
  await localePage.waitForTimeout(50);
  await sampleNow(localePage, "th-50ms");
  await localePage.waitForTimeout(100);
  await sampleNow(localePage, "th-150ms");
  await localePage.waitForTimeout(150);
  await sampleNow(localePage, "th-300ms");
  await localePage.waitForFunction(
    () => !document.documentElement.dataset.muPreloader,
    { timeout: 6000 },
  );
  await sampleNow(localePage, "th-complete");

  const thSamples = await localePage.evaluate(() => window.__MU_LOCALE_SAMPLES__);
  assert.ok(thSamples.length >= 6, "Expected >= 6 TH locale samples");
  for (const s of thSamples) {
    assert.equal(
      s.lang,
      "th",
      `[TH 0ms check @ ${s.label}] Expected html.lang === 'th', got '${s.lang}'`,
    );
    assert.equal(
      s.h1,
      "คอมมูนิตี้เด็กมหิดล",
      `[TH 0ms check @ ${s.label}] Expected Thai headline-1, got '${s.h1}'`,
    );
    assert.equal(
      s.h2,
      "ข้ามคณะ.",
      `[TH 0ms check @ ${s.label}] Expected Thai headline-2, got '${s.h2}'`,
    );
    assert.equal(
      s.btn,
      "TH",
      `[TH 0ms check @ ${s.label}] Expected navbar toggle 'TH', got '${s.btn}'`,
    );
  }
  await localeCtx.close();

  // Test C: Cookie-only (empty localStorage) -> Zero 1-frame Thai flash on hydration
  const cookieOnlyCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await cookieOnlyCtx.addCookies([
    {
      name: "mu-connect-locale",
      value: "en",
      url: BASE_URL,
    },
  ]);
  const cookieOnlyPage = await cookieOnlyCtx.newPage();
  attachErrorListeners(cookieOnlyPage);
  await installLocaleFlashProbe(cookieOnlyPage);

  await cookieOnlyPage.goto(`${BASE_URL}/?preloader=1`, {
    waitUntil: "domcontentloaded",
  });
  await sampleNow(cookieOnlyPage, "cookie-only-0ms");
  await cookieOnlyPage.waitForTimeout(80);
  await sampleNow(cookieOnlyPage, "cookie-only-80ms");
  await cookieOnlyPage.waitForTimeout(150);
  await sampleNow(cookieOnlyPage, "cookie-only-230ms");
  await cookieOnlyPage.waitForFunction(
    () => !document.documentElement.dataset.muPreloader,
    { timeout: 6000 },
  );
  await sampleNow(cookieOnlyPage, "cookie-only-complete");

  const cookieOnlySamples = await cookieOnlyPage.evaluate(
    () => window.__MU_LOCALE_SAMPLES__,
  );
  for (const s of cookieOnlySamples) {
    assert.equal(
      s.lang,
      "en",
      `[Cookie-only EN @ ${s.label}] Expected html.lang === 'en', got '${s.lang}'`,
    );
    assert.equal(
      s.h1,
      "Your Mahidol Campus,",
      `[Cookie-only EN @ ${s.label}] Expected English headline-1 with empty localStorage, got '${s.h1}'`,
    );
  }
  await cookieOnlyCtx.close();

  // Test D: Legacy localStorage-only user migrates seamlessly to cookie in <head>
  const legacyCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const legacyPage = await legacyCtx.newPage();
  attachErrorListeners(legacyPage);
  await legacyPage.addInitScript(() => {
    if (!window.localStorage.getItem("mu-connect-v7-ui")) {
      window.localStorage.setItem(
        "mu-connect-v7-ui",
        JSON.stringify({
          state: { locale: "en", sidebarCollapsed: false },
          version: 0,
        }),
      );
    }
  });
  await legacyPage.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
  const migratedCookie = await legacyPage.evaluate(() => document.cookie);
  assert.match(
    migratedCookie,
    /(?:^|;\s*)mu-connect-locale=en(?:;|$)/,
    `Expected legacy localStorage user to auto-migrate cookie in <head>, got: ${migratedCookie}`,
  );
  await legacyCtx.close();

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    `PASS: Phase 5.5 Cookie-Backed SSR Locale + Phase 5.4 Direct-DOM Preloader verified! Geometry & Timing: ${JSON.stringify(geometryReport)} — 0ms EN/TH locale flash (SSR + 0ms/50ms/150ms/300ms/complete + cookie-only + legacy migration), 0px jump, 0 hydration/console errors, and 0 overflow across 320px–1920px!`,
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
