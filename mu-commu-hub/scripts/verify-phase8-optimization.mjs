import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const ROOT = process.cwd();

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function listTsFiles(dirRelPath) {
  const absDir = path.join(ROOT, dirRelPath);
  const out = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const rel = path.join(dirRelPath, entry.name);
    if (entry.isDirectory()) {
      out.push(...listTsFiles(rel));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push(rel);
    }
  }
  return out;
}

// --- Part 1: Static Performance & Free-Tier Guardrail Assertions ---

// 1.1 Zero `select("*")` in Supabase services & auth-store
const supabaseServiceFiles = listTsFiles("src/services/supabase");
for (const file of [...supabaseServiceFiles, "src/stores/auth-store.ts"]) {
  const text = readText(file);
  assert.ok(
    !/\.select\(\s*["']\*["']\s*\)/.test(text),
    `Found disallowed select("*") in ${file}`,
  );
}

// 1.2 Immutable 1-year Cache-Control & per-bucket WebP compression budgets
const mediaAdapterText = readText("src/lib/media/media-adapter.ts");
assert.ok(
  mediaAdapterText.includes('"31536000"'),
  "media-adapter.ts must set cacheControl to 31536000 (1-year immutable)",
);
assert.ok(
  mediaAdapterText.includes("maxDimension: 512") &&
    mediaAdapterText.includes("quality: 0.8") &&
    mediaAdapterText.includes("80 * 1024"),
  "media-adapter.ts must enforce avatar compression budget (512px, 0.80, <80KB)",
);
assert.ok(
  mediaAdapterText.includes("maxDimension: 1440") &&
    mediaAdapterText.includes("quality: 0.78") &&
    mediaAdapterText.includes("150 * 1024"),
  "media-adapter.ts must enforce gallery/cover compression budget (1440px, 0.78, <150KB)",
);

// 1.3 Realtime hygiene: `.channel(` strictly isolated to `use-chat-realtime.ts` with `removeChannel` & dedup map
const allSrcFiles = listTsFiles("src");
const channelCallFiles = allSrcFiles.filter((file) =>
  /\.channel\s*\(/.test(readText(file)),
);
assert.deepEqual(
  channelCallFiles.map((f) => f.replaceAll("\\", "/")),
  ["src/hooks/use-chat-realtime.ts"],
  `Supabase Realtime .channel() must ONLY exist in src/hooks/use-chat-realtime.ts, found: ${channelCallFiles.join(", ")}`,
);
const realtimeHookText = readText("src/hooks/use-chat-realtime.ts");
assert.ok(
  realtimeHookText.includes("removeChannel") &&
    realtimeHookText.includes("sharedChannels"),
  "use-chat-realtime.ts must deduplicate channels via sharedChannels and call supabase.removeChannel on cleanup",
);

// 1.4 Additive-only SQL migration `008_phase8_performance_indexes.sql`
const migrationSql = readText(
  "supabase/migrations/008_phase8_performance_indexes.sql",
);
assert.ok(
  !/\b(DROP|ALTER|TRUNCATE|DELETE)\b/i.test(migrationSql),
  "008_phase8_performance_indexes.sql must be strictly additive (no DROP/ALTER/TRUNCATE/DELETE)",
);
for (const expectedIndex of [
  "idx_events_start_at",
  "idx_events_host_id",
  "idx_events_created_at_desc",
  "idx_connect_listings_created_at_desc",
  "idx_connect_listings_author_id",
  "idx_communities_created_at_desc",
  "idx_communities_created_by",
  "idx_messages_conversation_created",
  "idx_messages_read_by_ids_gin",
  "idx_community_memberships_community_joined",
  "idx_event_rsvps_event_joined",
]) {
  assert.ok(
    migrationSql.includes(`CREATE INDEX IF NOT EXISTS ${expectedIndex}`),
    `008_phase8_performance_indexes.sql missing index ${expectedIndex}`,
  );
}

// --- Part 2: Runtime Playwright Checks (Chat 40-Message Scrollback + Lazy Images) ---

const PORT = 3488;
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
      consoleErrors.push(`[${msg.type()}] ${msg.text()}`);
    }
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  // 2.1 Profile gallery lazy images vs eager profile header avatar
  await page.goto(`${BASE_URL}/profile/tester`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="profile-gallery-grid"]', {
    timeout: 10000,
  });

  const imgAttrs = await page.evaluate(() => {
    const galleryImgs = Array.from(
      document.querySelectorAll('[data-testid="profile-gallery-grid"] img'),
    ).map((el) => ({
      loading: el.getAttribute("loading"),
      decoding: el.getAttribute("decoding"),
    }));
    const headerAvatar = document.querySelector(
      '[data-testid="profile-header"] img',
    );
    return {
      galleryImgs,
      headerAvatarLoading: headerAvatar?.getAttribute("loading") ?? null,
    };
  });
  assert.ok(
    imgAttrs.galleryImgs.length > 0 &&
      imgAttrs.galleryImgs.every(
        (img) => img.loading === "lazy" && img.decoding === "async",
      ),
    `All gallery grid thumbnails must have loading="lazy" and decoding="async", got ${JSON.stringify(imgAttrs.galleryImgs)}`,
  );

  // 2.2 Chat 40-message bounded initial fetch + "Load older messages" scrollback pagination
  await page.goto(`${BASE_URL}/messages?conversation=conv_dm1`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-testid="chat-thread-pane"]', {
    timeout: 10000,
  });

  // Inject 48 synthetic historical messages directly into IndexedDB `mu-connect-v7`
  await page.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open("mu-connect-v7");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("messages", "readwrite");
        const store = tx.objectStore("messages");
        const baseMs = Date.UTC(2025, 0, 1, 8, 0, 0);
        for (let i = 1; i <= 48; i += 1) {
          const ts = new Date(baseMs + i * 60_000).toISOString();
          store.put({
            id: `p8_hist_${String(i).padStart(2, "0")}`,
            conversationId: "conv_dm1",
            senderId: i % 2 === 0 ? "u0" : "u1",
            content: `Phase 8 historical message #${i}`,
            readByIds: ["u0", "u1"],
            createdAt: ts,
            updatedAt: ts,
          });
        }
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  });

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="chat-load-older-btn"]', {
    timeout: 10000,
  });

  const initialCount = await page
    .locator('[data-testid="chat-messages-timeline"] [data-testid^="chat-message-"]')
    .count();
  assert.equal(
    initialCount,
    40,
    `Initial chat thread load must be bounded to 40 recent messages, got ${initialCount}`,
  );

  await page.locator('[data-testid="chat-load-older-btn"]').click();
  await page.waitForSelector('[data-testid="chat-message-p8_hist_01"]', {
    timeout: 10000,
  });

  const expandedCount = await page
    .locator('[data-testid="chat-messages-timeline"] [data-testid^="chat-message-"]')
    .count();
  assert.ok(
    expandedCount > 40,
    `Expected > 40 messages after clicking Load older messages, got ${expandedCount}`,
  );
  await page.waitForSelector('[data-testid="chat-load-older-btn"]', {
    state: "detached",
  });

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console/hydration errors: ${consoleErrors.join("; ")}`,
  );

  console.log(
    `PASS: Phase 8 optimization verified — 0 select(*) in Supabase services/auth-store, 1-year immutable storage cacheControl + WebP budgets, single deduplicated chat-only Realtime hook, 11 additive SQL indexes, lazy/async gallery thumbnails, and bounded 40-message chat scrollback (${initialCount} -> ${expandedCount} messages)!`,
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
