import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const PORT = 3458;
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function waitForServer(url, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry until Next.js server is listening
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

  // 1. Fresh deep-link directly to /communities/badminton-salaya
  await page.goto(`${BASE_URL}/communities/badminton-salaya`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });

  const initialCounts = await page.evaluate(async () => {
    const bridge = window.__MU_CONNECT_V7__;
    if (!bridge) throw new Error("V7 bridge missing");
    // Fire concurrent ensureSeeded() calls to verify Strict Mode / concurrency idempotency
    await Promise.all([
      bridge.ensureSeeded(),
      bridge.ensureSeeded(),
      bridge.ensureSeeded(),
    ]);
    return bridge.getDatabaseCounts();
  });

  assert.equal(initialCounts.users, 18, "Expected 18 seeded Mahidol students");
  assert.equal(initialCounts.galleryItems, 16, "Expected 16 gallery items");
  assert.equal(initialCounts.events, 19, "Expected 19 campus events");
  assert.equal(initialCounts.communities, 8, "Expected 8 communities");
  assert.equal(initialCounts.communityPosts, 18, "Expected 18 community posts");
  assert.equal(initialCounts.connectListings, 15, "Expected 15 connect listings");
  assert.equal(initialCounts.connectRequests, 3, "Expected 3 connect requests");
  assert.equal(initialCounts.conversations, 6, "Expected 6 conversations");
  assert.equal(initialCounts.messages, 14, "Expected 14 messages");
  assert.equal(initialCounts.mediaBlobs, 0, "Expected 0 media blobs initially");

  // Confirm live currentUser renders in the App Shell sidebar
  const sidebarChipText = await page
    .locator('[data-testid="sidebar-user-chip"]')
    .innerText();
  assert.match(sidebarChipText, /Tester/);
  assert.match(sidebarChipText, /Information and Communication Technology/);

  // 2. Navigate to /home and run full service + validation + transaction + media blob suite
  await page.goto(`${BASE_URL}/home`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });

  const mutationReport = await page.evaluate(async () => {
    const bridge = window.__MU_CONNECT_V7__;
    if (!bridge) throw new Error("V7 bridge missing");
    const { services, media } = bridge;

    const futureStart = new Date(Date.now() + 3 * 86400_000).toISOString();
    const futureEnd = new Date(Date.now() + 3 * 86400_000 + 7200_000).toISOString();

    // --- Event validation + create + RSVP edge cases ---
    const badEvent = await services.events.createEvent({
      title: "Bad Date Event",
      description: "End time precedes start time and must fail validation.",
      mode: "casual",
      category: "sports",
      startAt: futureEnd,
      endAt: futureStart,
      location: "Salaya",
      facultyScope: "all",
    });

    const createdEvent = await services.events.createEvent({
      title: "Phase 2 Verified Frisbee Night",
      description: "Casual frisbee session at Salaya field for all Mahidol faculties.",
      mode: "casual",
      category: "sports",
      startAt: futureStart,
      endAt: futureEnd,
      location: "Salaya Football Field",
      facultyScope: "all",
      maxParticipants: 20,
    });

    const fullEventAttempt = await services.events.toggleRsvp("ev4", "going");
    const endedEventAttempt = await services.events.toggleRsvp("ev18", "going");
    const joinEv2 = await services.events.toggleRsvp("ev2", "going");
    const ev2After = await services.events.getEventById("ev2");

    const rangeEvents = await services.events.listEvents({
      startFrom: new Date(Date.now()).toISOString(),
      startTo: new Date(Date.now() + 10 * 86400_000).toISOString(),
      mode: "casual",
    });

    // --- Community lookup, pinned ordering & toggleJoin ---
    const badminton = await services.communities.getBySlug("badminton-salaya");
    const badmintonPosts = await services.communities.listPosts("c1");
    const joinBoardGames = await services.communities.toggleJoin("c3");

    // --- Connect conditional Zod validation, createListing, requestToJoin, withdraw ---
    const badSerious = await services.connect.createListing({
      mode: "serious",
      title: "Missing Roles & Deadline",
      description: "Should fail Zod conditional validation for serious mode.",
      category: "hackathon",
      skillsNeeded: ["TypeScript"],
      workMode: "online",
      maxSlots: 4,
    });

    const createdListing = await services.connect.createListing({
      mode: "serious",
      title: "Mahidol Open Data Challenge Squad",
      description: "Building an interactive Salaya transit & study room availability tool.",
      category: "competition",
      rolesNeeded: ["Backend Developer", "Data Analyst"],
      skillsNeeded: ["TypeScript", "Python"],
      workMode: "hybrid",
      location: "ICT Building",
      maxSlots: 4,
      deadlineAt: futureEnd,
    });

    const ownReq = await services.connect.requestToJoin({
      listingId: "cl10",
      message: "Trying to request my own listing.",
    });
    const fullReq = await services.connect.requestToJoin({
      listingId: "cl9",
      message: "Trying to request a full listing.",
    });
    const dupReq = await services.connect.requestToJoin({
      listingId: "cl11",
      message: "Trying to send a duplicate request.",
    });
    const goodReq = await services.connect.requestToJoin({
      listingId: "cl1",
      message: "ขอจอยตีแบดเย็นวันพฤหัสด้วยครับ!",
    });
    const withdrawnReq = goodReq.success
      ? await services.connect.withdrawRequest(goodReq.data.id)
      : null;

    // --- Chat sendMessage, validation & markAsRead ---
    const badMsg = await services.chat.sendMessage({
      conversationId: "conv_dm1",
      content: "   ",
    });
    const sentMsg = await services.chat.sendMessage({
      conversationId: "conv_dm1",
      content: "Phase 2 persistence test · ทดสอบส่งข้อความภาษาไทย!",
    });
    const markedRead = await services.chat.markAsRead("conv_dm1");

    // --- User profile update ---
    const updatedProfile = await services.users.updateProfile({
      displayName: "Tester V7",
      bio: "Updated bio persisted in mu-connect-v7 IndexedDB.",
    });
    await bridge.getAuthState().refreshCurrentUser();

    // --- Media blob save -> get -> delete ---
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#17468C";
      ctx.fillRect(0, 0, 64, 64);
    }
    const pngBlob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png"),
    );
    const file = new File([pngBlob], "test-campus.png", { type: "image/png" });
    const blobUri = await media.saveImageBlob(file);
    const fetchedBlob = await media.getImageBlob(blobUri);
    await media.deleteImageBlob(blobUri);
    const afterDeleteBlob = await media.getImageBlob(blobUri);

    return {
      badEventOk: !badEvent.success && badEvent.error.code === "VALIDATION_ERROR",
      createdEventId: createdEvent.success ? createdEvent.data.id : null,
      fullEventBlocked: !fullEventAttempt.success && fullEventAttempt.error.code === "EVENT_FULL",
      endedEventBlocked: !endedEventAttempt.success && endedEventAttempt.error.code === "EVENT_CLOSED",
      joinEv2Ok: joinEv2.success && ev2After.success && ev2After.data?.currentParticipantsCount === 5,
      rangeEventsCount: rangeEvents.success ? rangeEvents.data.items.length : 0,
      badmintonSlug: badminton.success ? badminton.data?.slug : null,
      firstPostPinned: badmintonPosts.success ? badmintonPosts.data.items[0]?.isPinned === true : false,
      joinBoardGamesOk: joinBoardGames.success && joinBoardGames.data.joined === true && joinBoardGames.data.memberCount === 7,
      badSeriousBlocked: !badSerious.success && badSerious.error.code === "VALIDATION_ERROR",
      createdListingId: createdListing.success ? createdListing.data.id : null,
      ownReqBlocked: !ownReq.success && ownReq.error.code === "OWN_LISTING",
      fullReqBlocked: !fullReq.success && fullReq.error.code === "LISTING_UNAVAILABLE",
      dupReqBlocked: !dupReq.success && dupReq.error.code === "DUPLICATE_REQUEST",
      withdrawnOk: withdrawnReq?.success && withdrawnReq.data.status === "withdrawn",
      badMsgBlocked: !badMsg.success && badMsg.error.code === "VALIDATION_ERROR",
      sentMsgId: sentMsg.success ? sentMsg.data.id : null,
      markedReadOk: markedRead.success,
      updatedProfileName: updatedProfile.success ? updatedProfile.data.displayName : null,
      mediaRoundTripOk:
        typeof blobUri === "string" &&
        blobUri.startsWith("blob-db://") &&
        fetchedBlob instanceof Blob &&
        fetchedBlob.size > 0 &&
        afterDeleteBlob === null,
    };
  });

  assert.equal(mutationReport.badEventOk, true, "Invalid event dates must fail Zod validation");
  assert.ok(mutationReport.createdEventId, "Event creation must succeed");
  assert.equal(mutationReport.fullEventBlocked, true, "Full event RSVP must return EVENT_FULL");
  assert.equal(mutationReport.endedEventBlocked, true, "Ended event RSVP must return EVENT_CLOSED");
  assert.equal(mutationReport.joinEv2Ok, true, "Joining ev2 must atomically increment count to 5");
  assert.ok(mutationReport.rangeEventsCount >= 5, "Date-range casual filter should return upcoming events");
  assert.equal(mutationReport.badmintonSlug, "badminton-salaya", "badminton-salaya community must exist");
  assert.equal(mutationReport.firstPostPinned, true, "Pinned community posts must sort first");
  assert.equal(mutationReport.joinBoardGamesOk, true, "Joining c3 must atomically increment memberCount to 7");
  assert.equal(mutationReport.badSeriousBlocked, true, "Serious listing without roles/deadline must fail Zod");
  assert.ok(mutationReport.createdListingId, "Valid serious listing must be created");
  assert.equal(mutationReport.ownReqBlocked, true, "Requesting own listing must be blocked");
  assert.equal(mutationReport.fullReqBlocked, true, "Requesting full listing must be blocked");
  assert.equal(mutationReport.dupReqBlocked, true, "Duplicate request must be blocked");
  assert.equal(mutationReport.withdrawnOk, true, "Withdraw request must set status to withdrawn");
  assert.equal(mutationReport.badMsgBlocked, true, "Empty chat message must fail Zod validation");
  assert.ok(mutationReport.sentMsgId, "Valid message must be sent");
  assert.equal(mutationReport.markedReadOk, true, "markAsRead must succeed");
  assert.equal(mutationReport.updatedProfileName, "Tester V7", "Profile update must succeed");
  assert.equal(mutationReport.mediaRoundTripOk, true, "Media blob save/get/delete round-trip must succeed");

  // 3. Full page reload — verify EVERY mutation persisted in IndexedDB!
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('[data-v7-ready="true"]', { timeout: 10000 });

  const reloadedChip = await page
    .locator('[data-testid="sidebar-user-chip"]')
    .innerText();
  assert.match(reloadedChip, /Tester V7/, "Updated displayName must persist across reload");

  const persistedCheck = await page.evaluate(
    async ({ createdEventId, createdListingId, sentMsgId }) => {
      const { services } = window.__MU_CONNECT_V7__;
      const ev = await services.events.getEventById(createdEventId);
      const ev2 = await services.events.getEventById("ev2");
      const c3 = await services.communities.getBySlug("mu-boardgames-chill");
      const cl = await services.connect.getListingById(createdListingId);
      const msgs = await services.chat.getMessages("conv_dm1");
      const me = await services.users.getCurrentUser();
      return {
        eventPersisted: ev.success && ev.data?.title === "Phase 2 Verified Frisbee Night",
        ev2CountPersisted: ev2.success && ev2.data?.currentParticipantsCount === 5,
        c3CountPersisted: c3.success && c3.data?.memberCount === 7,
        listingPersisted: cl.success && cl.data?.title === "Mahidol Open Data Challenge Squad",
        messagePersisted: msgs.success && msgs.data.items.some((m) => m.id === sentMsgId),
        profilePersisted: me.success && me.data?.displayName === "Tester V7",
      };
    },
    {
      createdEventId: mutationReport.createdEventId,
      createdListingId: mutationReport.createdListingId,
      sentMsgId: mutationReport.sentMsgId,
    },
  );

  assert.equal(persistedCheck.eventPersisted, true, "Created event must survive reload");
  assert.equal(persistedCheck.ev2CountPersisted, true, "RSVP count must survive reload");
  assert.equal(persistedCheck.c3CountPersisted, true, "Community join must survive reload");
  assert.equal(persistedCheck.listingPersisted, true, "Created listing must survive reload");
  assert.equal(persistedCheck.messagePersisted, true, "Sent message must survive reload");
  assert.equal(persistedCheck.profilePersisted, true, "Updated profile must survive reload");

  // 4. Test "Reset Demo Data" button directly in Topbar Account Menu
  await page.locator('[data-testid="topbar-account-trigger"]').click();
  await page.locator('[data-testid="reset-demo-data-item"]').click();
  await page.waitForFunction(() => {
    const chip = document.querySelector('[data-testid="sidebar-user-chip"]');
    return chip && chip.textContent && !chip.textContent.includes("Tester V7") && chip.textContent.includes("Tester");
  });

  const resetCounts = await page.evaluate(async () =>
    window.__MU_CONNECT_V7__.getDatabaseCounts(),
  );
  assert.deepEqual(
    resetCounts,
    initialCounts,
    "Reset Demo Data must restore exact pristine seed counts across all tables",
  );

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(consoleErrors, [], `Console/hydration errors: ${consoleErrors.join("; ")}`);

  console.log(
    "PASS: mu-connect-v7 IndexedDB seeded cleanly, idempotent under concurrency, all 5 local services + Zod guards + media blobs persisted across reload, and Reset Demo Data restored pristine counts with 0 console/hydration errors!",
  );
} finally {
  if (browser) await browser.close();
  server.kill();
}
