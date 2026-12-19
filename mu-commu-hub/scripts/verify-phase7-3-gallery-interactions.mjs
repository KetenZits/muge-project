import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3473;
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
  await waitForServer(`${BASE_URL}/profile/tester`);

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

  // 1. Own Profile Gallery Grid badges (/profile/tester)
  await page.goto(`${BASE_URL}/profile/tester`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="gallery-tile-g4"]', {
    timeout: 10000,
  });

  // Wait for batch interaction counts to hydrate
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="gallery-tile-likes-g4"]')?.textContent?.trim() ===
      "2",
    { timeout: 10000 },
  );
  assert.equal(
    (await page.locator('[data-testid="gallery-tile-comments-g4"]').innerText()).trim(),
    "2",
    "Tile g4 must display 2 seeded comments",
  );

  // 2. Open Instagram-style Lightbox -> verify desktop split layout, optimistic Like & live grid sync
  await page.locator('[data-testid="gallery-tile-g4"]').click();
  await page.waitForSelector('[data-testid="gallery-lightbox"]');
  await page.waitForSelector('[data-testid="gallery-comments-list"]');

  const splitCheck = await page.evaluate(() => {
    const img = document
      .querySelector('[data-testid="gallery-lightbox-img"]')
      ?.getBoundingClientRect();
    const comments = document
      .querySelector('[data-testid="gallery-comments-section"]')
      ?.getBoundingClientRect();
    return { img, comments };
  });
  assert.ok(
    splitCheck.img &&
      splitCheck.comments &&
      splitCheck.comments.left >= splitCheck.img.right - 2,
    `Desktop lightbox must place Interaction Panel to the right of Photo: ${JSON.stringify(splitCheck)}`,
  );

  const likeBtn = page.locator('[data-testid="gallery-like-btn"]');
  assert.equal(await likeBtn.getAttribute("data-liked"), "false");
  assert.match(
    await page.locator('[data-testid="gallery-like-count"]').innerText(),
    /2\s*ถูกใจ/,
  );

  // Optimistic Like toggle
  await likeBtn.click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="gallery-like-btn"]')
        ?.getAttribute("data-liked") === "true",
  );
  assert.match(
    await page.locator('[data-testid="gallery-like-count"]').innerText(),
    /3\s*ถูกใจ/,
  );

  // Close lightbox and confirm Gallery Grid tile immediately synced to 3
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="gallery-lightbox"]', {
    state: "detached",
  });
  assert.equal(
    (await page.locator('[data-testid="gallery-tile-likes-g4"]').innerText()).trim(),
    "3",
    "Gallery Grid tile like count must sync immediately after liking inside modal",
  );

  // Reload to confirm persistence
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="gallery-tile-likes-g4"]')?.textContent?.trim() ===
      "3",
  );

  // 3. Comments: Owner can delete peer comment on own photo + post new comment via Enter
  await page.locator('[data-testid="gallery-tile-g4"]').click();
  await page.waitForSelector('[data-testid="gallery-comment-gc1"]');
  await page.waitForSelector('[data-testid="gallery-comment-delete-gc1"]');

  // Delete peer comment gc1 as photo owner
  await page.locator('[data-testid="gallery-comment-delete-gc1"]').click();
  await page.waitForSelector('[data-testid="gallery-comment-gc1"]', {
    state: "detached",
  });
  assert.equal(
    (await page.locator('[data-testid="gallery-comment-count"]').innerText()).trim(),
    "1",
  );

  // Post a comment containing `-` and `0` (verify keyboard zoom shortcuts do not hijack input!)
  const commentInput = page.locator('[data-testid="gallery-comment-input"]');
  await commentInput.fill("รอบหน้าเจอกัน 18:00-20:00 น. ที่คอร์ท 3!");
  await commentInput.press("Enter");
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="gallery-comments-list"]')
        ?.textContent?.includes("18:00-20:00"),
  );
  assert.equal(
    (await page.locator('[data-testid="gallery-comment-count"]').innerText()).trim(),
    "2",
  );
  assert.equal(
    await page.locator('[data-testid="gallery-lightbox-img"]').getAttribute("data-zoom"),
    "1",
    "Typing '-' or '0' inside comment input must not trigger lightbox zoom shortcuts",
  );

  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="gallery-lightbox"]', {
    state: "detached",
  });
  assert.equal(
    (await page.locator('[data-testid="gallery-tile-comments-g4"]').innerText()).trim(),
    "2",
    "Gallery tile comment count must sync immediately",
  );

  // 4. Empty comments state on g2 (0 seeded comments)
  await page.locator('[data-testid="gallery-tile-g2"]').click();
  await page.waitForSelector('[data-testid="gallery-comments-empty"]');
  assert.match(
    await page.locator('[data-testid="gallery-comments-empty"]').innerText(),
    /ยังไม่มีความคิดเห็น/,
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="gallery-lightbox"]', {
    state: "detached",
  });

  // 5. Pagination (> 20 comments): Seed 22 comments on g1 -> first page shows 20 + Load more button
  await page.evaluate(async () => {
    const bridge = window.__MU_CONNECT_V7__;
    for (let i = 1; i <= 22; i++) {
      await bridge.services.users.addGalleryComment(
        "g1",
        `Paginated campus comment #${i}`,
      );
    }
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="gallery-tile-g1"]');
  await page.locator('[data-testid="gallery-tile-g1"]').click();
  await page.waitForSelector('[data-testid="gallery-comments-load-more"]');

  const initialLoadedCount = await page
    .locator('[data-testid="gallery-comments-list"] > [data-testid^="gallery-comment-"]')
    .count();
  assert.equal(
    initialLoadedCount,
    20,
    `Initial comment page must limit to 20 comments, got ${initialLoadedCount}`,
  );

  await page.locator('[data-testid="gallery-comments-load-more"]').click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        '[data-testid="gallery-comments-list"] > [data-testid^="gallery-comment-"]',
      ).length === 22,
  );
  assert.equal(
    await page.locator('[data-testid="gallery-comments-load-more"]').count(),
    0,
    "Load more button must disappear once all comments are loaded",
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="gallery-lightbox"]', {
    state: "detached",
  });

  // 6. Peer Profile (/profile/nattapong.w -> g8): Cannot delete others' comments, CAN delete own comment
  await page.goto(`${BASE_URL}/profile/nattapong.w`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="gallery-tile-g8"]');
  await page.locator('[data-testid="gallery-tile-g8"]').click();
  await page.waitForSelector('[data-testid="gallery-comment-gc4"]');
  await page.waitForSelector('[data-testid="gallery-comment-gc5"]');

  assert.equal(
    await page.locator('[data-testid="gallery-comment-delete-gc4"]').count(),
    0,
    "Viewer must NOT see delete button on another user's comment on a peer photo",
  );
  assert.equal(
    await page.locator('[data-testid="gallery-comment-delete-gc5"]').count(),
    0,
    "Viewer must NOT see delete button on photo owner's comment",
  );

  // Post own comment on peer photo -> viewer CAN delete their own comment
  await page
    .locator('[data-testid="gallery-comment-input"]')
    .fill("Great benchmark progress!");
  await page.locator('[data-testid="gallery-comment-submit"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="gallery-comments-list"]')
        ?.textContent?.includes("Great benchmark progress!"),
  );

  const ownDeleteBtn = page.locator('[data-testid^="gallery-comment-delete-"]');
  assert.equal(
    await ownDeleteBtn.count(),
    1,
    "Viewer must see delete button ONLY on their own comment",
  );
  await ownDeleteBtn.click();
  await page.waitForFunction(
    () =>
      !document
        .querySelector('[data-testid="gallery-comments-list"]')
        ?.textContent?.includes("Great benchmark progress!"),
  );

  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="gallery-lightbox"]', {
    state: "detached",
  });

  // 7. Bilingual EN verification + Mobile Stacked Layout & 0 Overflow (320px & 390px)
  await page.goto(`${BASE_URL}/profile/tester?tab=settings`, {
    waitUntil: "networkidle",
  });
  await page.locator('[data-testid="settings-locale-en"]').click();
  await page.waitForTimeout(150);
  await page.goto(`${BASE_URL}/profile/tester`, { waitUntil: "networkidle" });
  await page.locator('[data-testid="gallery-tile-g4"]').click();
  await page.waitForSelector('[data-testid="gallery-like-count"]');
  assert.match(
    await page.locator('[data-testid="gallery-like-count"]').innerText(),
    /3\s*likes/,
    "EN locale must display plural '3 likes'",
  );

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(120);
    const mobileAudit = await page.evaluate(() => {
      const img = document
        .querySelector('[data-testid="gallery-lightbox-img"]')
        ?.getBoundingClientRect();
      const comments = document
        .querySelector('[data-testid="gallery-comments-section"]')
        ?.getBoundingClientRect();
      const lightbox = document.querySelector('[data-testid="gallery-lightbox"]');
      return {
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
        lightboxOverflow: lightbox
          ? lightbox.scrollWidth - lightbox.clientWidth
          : 999,
        stackedVertically: Boolean(
          img && comments && comments.top >= img.bottom - 2,
        ),
      };
    });
    assert.ok(
      mobileAudit.docOverflow <= 0 &&
        mobileAudit.lightboxOverflow <= 1 &&
        mobileAudit.stackedVertically,
      `Mobile lightbox at ${width}px must stack vertically with 0 overflow: ${JSON.stringify(mobileAudit)}`,
    );
  }

  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="gallery-lightbox"]', {
    state: "detached",
  });

  // Reset demo data cleanly
  await page.goto(`${BASE_URL}/profile/tester?tab=settings`, {
    waitUntil: "networkidle",
  });
  await page.locator('[data-testid="settings-reset-demo-btn"]').click();
  await page.waitForTimeout(300);

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    "PASS: Phase 7.3 Instagram-Style Profile Gallery Likes & Comments verified — Grid tile badges & live sync, Desktop split / Mobile stacked Lightbox, optimistic Heart Like + persistence, paginated comments (20/page + Load more), author & photo-owner delete RBAC, empty state, bilingual TH/EN copy, and 0 overflow across 320px–1440px!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
