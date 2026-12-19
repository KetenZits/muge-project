import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3472;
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

  // 1. Own Profile (/profile/tester): 4-stat bar overhaul + lower tabs preserved + no Follow button
  await page.goto(`${BASE_URL}/profile/tester`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="profile-stats-cluster"]', {
    timeout: 10000,
  });

  const statButtons = await page
    .locator('[data-testid="profile-stats-cluster"] > button')
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
  assert.deepEqual(
    statButtons,
    [
      "profile-stat-gallery",
      "profile-stat-events",
      "profile-stat-followers",
      "profile-stat-following",
    ],
    `Top 4-stat bar must be Photos | Events | Followers | Following, got ${JSON.stringify(statButtons)}`,
  );

  // Lower profile navigation still retains Listings & Communities tabs
  assert.equal(
    await page.locator('[data-testid="profile-tab-listings"]').count(),
    1,
    "Listings tab must remain in lower navigation",
  );
  assert.equal(
    await page.locator('[data-testid="profile-tab-communities"]').count(),
    1,
    "Communities tab must remain in lower navigation",
  );
  // Own profile must NOT render Follow button
  assert.equal(
    await page.locator('[data-testid="profile-follow-btn"]').count(),
    0,
    "Own profile must not render Follow button",
  );

  const ownFollowers = Number(
    await page.locator('[data-testid="profile-stat-followers-value"]').innerText(),
  );
  const ownFollowing = Number(
    await page.locator('[data-testid="profile-stat-following-value"]').innerText(),
  );
  assert.equal(ownFollowers, 3, `Expected 3 seeded followers for @tester, got ${ownFollowers}`);
  assert.equal(ownFollowing, 2, `Expected 2 seeded following for @tester, got ${ownFollowing}`);

  // Open Followers modal on own profile and verify rows + tab switch to Following
  await page.locator('[data-testid="profile-stat-followers"]').click();
  await page.waitForSelector('[data-testid="follow-list-modal"]');
  await page.waitForSelector('[data-testid="follow-modal-list"]');
  assert.equal(
    await page.locator('[data-testid^="follow-modal-row-"]').count(),
    3,
    "Own followers modal must show 3 rows",
  );
  await page.locator('[data-testid="follow-modal-tab-following"]').click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll('[data-testid^="follow-modal-row-"]').length === 2,
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="follow-list-modal"]', {
    state: "detached",
  });

  // 2. Peer profile (/profile/nattapong.w): Follow / Hover Unfollow / Optimistic Count / Persist / Modal
  await page.goto(`${BASE_URL}/profile/nattapong.w`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-follow-btn"]');

  const followBtn = page.locator('[data-testid="profile-follow-btn"]');
  assert.equal(
    await followBtn.getAttribute("data-following"),
    "false",
    "@tester should not initially follow @nattapong.w",
  );
  const initialPeerFollowers = Number(
    await page.locator('[data-testid="profile-stat-followers-value"]').innerText(),
  );
  assert.equal(initialPeerFollowers, 3);

  // Click Follow -> optimistic flip + count increments immediately
  await followBtn.click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="profile-follow-btn"]')
        ?.getAttribute("data-following") === "true",
  );
  assert.equal(
    Number(
      await page.locator('[data-testid="profile-stat-followers-value"]').innerText(),
    ),
    4,
    "Follower count must increment optimistically to 4",
  );

  // Hover Following button -> shows Unfollow label
  await followBtn.hover();
  assert.match(
    await followBtn.innerText(),
    /เลิกติดตาม|Unfollow/,
    "Hovering Following button must show Unfollow cue",
  );

  // Reload and verify Follow persistence
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-follow-btn"]');
  assert.equal(
    await page.locator('[data-testid="profile-follow-btn"]').getAttribute("data-following"),
    "true",
    "Follow state must persist across reload",
  );
  assert.equal(
    Number(
      await page.locator('[data-testid="profile-stat-followers-value"]').innerText(),
    ),
    4,
    "Follower count must persist across reload",
  );

  // Open peer's Followers modal -> verify @tester row has NO self-follow button, other rows have quick toggle
  await page.locator('[data-testid="profile-stat-followers"]').click();
  await page.waitForSelector('[data-testid="follow-modal-list"]');
  assert.equal(
    await page.locator('[data-testid="follow-modal-row-tester"]').count(),
    1,
    "Peer followers modal must list @tester after following",
  );
  assert.equal(
    await page.locator('[data-testid="follow-modal-toggle-tester"]').count(),
    0,
    "Self row inside modal must not show Follow button",
  );
  // Quick-follow @sirinya.k from inside the modal
  const sirinyaToggle = page.locator('[data-testid="follow-modal-toggle-sirinya.k"]');
  assert.equal(await sirinyaToggle.getAttribute("data-following"), "false");
  await sirinyaToggle.click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="follow-modal-toggle-sirinya.k"]')
        ?.getAttribute("data-following") === "true",
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="follow-list-modal"]', {
    state: "detached",
  });

  // Unfollow @nattapong.w and verify count drops back to 3 & persists
  await page.locator('[data-testid="profile-follow-btn"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="profile-follow-btn"]')
        ?.getAttribute("data-following") === "false",
  );
  assert.equal(
    Number(
      await page.locator('[data-testid="profile-stat-followers-value"]').innerText(),
    ),
    3,
    "Unfollowing must decrement follower count back to 3",
  );

  // 3. Privacy Toggle in Settings (/profile/tester?tab=settings)
  await page.goto(`${BASE_URL}/profile/tester?tab=settings`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="profile-privacy-card"]');
  const privacyToggle = page.locator(
    '[data-testid="settings-show-follow-lists-toggle"]',
  );
  assert.equal(await privacyToggle.getAttribute("aria-checked"), "true");

  // Disable show_follow_lists -> persists across reload
  await privacyToggle.click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="settings-show-follow-lists-toggle"]')
        ?.getAttribute("aria-checked") === "false",
  );
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="settings-show-follow-lists-toggle"]');
  assert.equal(
    await page
      .locator('[data-testid="settings-show-follow-lists-toggle"]')
      .getAttribute("aria-checked"),
    "false",
    "Privacy setting must persist across reload",
  );

  // Own profile must STILL be able to view own Followers & Following lists when private
  await page.locator('[data-testid="profile-stat-followers"]').click();
  await page.waitForSelector('[data-testid="follow-modal-list"]');
  assert.equal(
    await page.locator('[data-testid="follow-modal-private-state"]').count(),
    0,
    "Owner must always be able to view own follow lists",
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="follow-list-modal"]', {
    state: "detached",
  });

  // Switch active demo student to u2 (@nattapong.w) and inspect @tester's profile
  await page
    .locator('[data-testid="settings-switch-user-select"]')
    .selectOption("u2");
  await page.waitForFunction(
    () => window.location.pathname === "/profile/nattapong.w",
    { timeout: 10000 },
  );

  await page.goto(`${BASE_URL}/profile/tester`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="profile-stats-cluster"]');
  // Counts MUST remain accurate even when lists are private
  assert.equal(
    Number(
      await page.locator('[data-testid="profile-stat-followers-value"]').innerText(),
    ),
    3,
    "Private profile must still display accurate Followers count (3)",
  );
  assert.equal(
    Number(
      await page.locator('[data-testid="profile-stat-following-value"]').innerText(),
    ),
    3,
    "Private profile must still display accurate Following count (3, including quick-followed @sirinya.k)",
  );

  // Opening Followers modal as another user MUST show locked private state (TH)
  await page.locator('[data-testid="profile-stat-followers"]').click();
  await page.waitForSelector('[data-testid="follow-modal-private-state"]');
  assert.equal(
    await page.locator('[data-testid="follow-modal-list"]').count(),
    0,
    "Private profile must never leak follower rows",
  );
  assert.match(
    await page.locator('[data-testid="follow-modal-private-state"]').innerText(),
    /ผู้ใช้ตั้งค่ารายชื่อผู้ติดตามเป็นส่วนตัว/,
  );

  // Switching to Following tab must STILL show locked private state
  await page.locator('[data-testid="follow-modal-tab-following"]').click();
  await page.waitForSelector('[data-testid="follow-modal-private-state"]');
  assert.equal(
    await page.locator('[data-testid="follow-modal-list"]').count(),
    0,
    "Private profile must never leak following rows",
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="follow-list-modal"]', {
    state: "detached",
  });

  // Switch locale to EN on @nattapong.w's settings and re-verify EN private copy
  await page.goto(`${BASE_URL}/profile/nattapong.w?tab=settings`, {
    waitUntil: "networkidle",
  });
  await page.locator('[data-testid="settings-locale-en"]').click();
  await page.waitForTimeout(150);
  await page.goto(`${BASE_URL}/profile/tester`, { waitUntil: "networkidle" });
  await page.locator('[data-testid="profile-stat-followers"]').click();
  await page.waitForSelector('[data-testid="follow-modal-private-state"]');
  assert.match(
    await page.locator('[data-testid="follow-modal-private-state"]').innerText(),
    /This user's follow lists are private/,
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('[data-testid="follow-list-modal"]', {
    state: "detached",
  });

  // Reset demo data cleanly and verify 0 horizontal overflow across 320px–1440px (including modal)
  await page.goto(`${BASE_URL}/profile/nattapong.w?tab=settings`, {
    waitUntil: "networkidle",
  });
  await page.locator('[data-testid="settings-reset-demo-btn"]').click();
  await page.waitForFunction(
    () => window.location.pathname === "/profile/tester",
    { timeout: 10000 },
  );

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of [
      "/profile/tester",
      "/profile/tester?tab=settings",
      "/profile/nattapong.w",
    ]) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(100);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.ok(
        overflow <= 0,
        `Horizontal overflow ${overflow}px on ${route} at ${width}px`,
      );
    }

    // Verify Follow modal has 0 horizontal overflow at narrowest mobile widths too
    if (width === 320 || width === 390) {
      await page.locator('[data-testid="profile-stat-followers"]').click();
      await page.waitForSelector('[data-testid="follow-list-modal"]');
      await page.waitForTimeout(100);
      const modalOverflow = await page.evaluate(() => {
        const modal = document.querySelector('[data-testid="follow-list-modal"]');
        return {
          doc: document.documentElement.scrollWidth - window.innerWidth,
          modal: modal ? modal.scrollWidth - modal.clientWidth : 999,
        };
      });
      assert.ok(
        modalOverflow.doc <= 0 && modalOverflow.modal <= 1,
        `FollowListModal overflow at ${width}px: ${JSON.stringify(modalOverflow)}`,
      );
      await page.keyboard.press("Escape");
      await page.waitForSelector('[data-testid="follow-list-modal"]', {
        state: "detached",
      });
    }
  }

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    "PASS: Phase 7.2 Follow / Following System, Privacy Settings & Profile Stats Overhaul verified — 4-stat bar (Photos | Events | Followers | Following), optimistic Follow/Unfollow + reload persistence, Followers/Following modal + quick follow, Privacy toggle hiding peer lists while keeping accurate counts & own-profile access (TH/EN), and 0 overflow across 320px–1440px!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
