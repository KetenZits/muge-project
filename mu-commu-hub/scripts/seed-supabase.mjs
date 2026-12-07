#!/usr/bin/env node
/**
 * MU Connect V7 — Idempotent Supabase Staging Seed Script
 *
 * Usage:
 *   npm run seed:supabase
 *
 * Requirements:
 *   - Migrations `supabase/migrations/001_initial_schema.sql` and
 *     `supabase/migrations/002_rls_and_storage.sql` already applied.
 *   - `.env.local` (or shell env) defines `NEXT_PUBLIC_SUPABASE_URL` and
 *     `SUPABASE_SERVICE_ROLE_KEY`.
 *
 * Safety & Idempotency:
 *   - Safe to execute multiple times: checks existing records by email, slug,
 *     title, composite keys, or seedTag and creates 0 duplicate rows.
 *   - Never overwrites an existing `system_settings['console_security']` row
 *     so rotated Operations Vault passcodes remain intact.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { createClient } from "@supabase/supabase-js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");

const SEED_TAG = "v7_staging_seed";
const DEFAULT_STAGING_PASSWORD =
  process.env.SEED_STAGING_PASSWORD?.trim() || "MuConnect2026!";
const DEFAULT_VAULT_TIMEOUT_MINUTES = 30;
const CONSOLE_SECURITY_KEY = "console_security";

// ---------------------------------------------------------------------------
// 1. Load `.env.local` (and `.env` fallback) without clobbering shell env
// ---------------------------------------------------------------------------
function loadEnvFile(filename) {
  const fullPath = path.join(PROJECT_ROOT, filename);
  if (!fs.existsSync(fullPath)) return;

  const raw = fs.readFileSync(fullPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    if (!key || process.env[key] !== undefined) continue;

    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      const commentIndex = value.indexOf(" #");
      if (commentIndex !== -1) {
        value = value.slice(0, commentIndex).trim();
      }
    }

    process.env[key] = value;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

// ---------------------------------------------------------------------------
// 2. Helpers: Exact Vault scrypt Hash & Relative Timestamps
// ---------------------------------------------------------------------------
function hashVaultPasscodeServer(plain) {
  const N = 16384;
  const r = 8;
  const p = 1;
  const keylen = 64;
  const saltHex = crypto.randomBytes(16).toString("hex");
  const derivedHex = crypto
    .scryptSync(plain, saltHex, keylen, { N, r, p })
    .toString("hex");
  return `scrypt$${N}$${r}$${p}$${saltHex}$${derivedHex}`;
}

function relDate(base, dayOffset, hour, minute = 0) {
  const d = new Date(base);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function assertOk(result, context) {
  if (result.error) {
    throw new Error(`[seed-supabase] ${context}: ${result.error.message}`);
  }
  return result.data;
}

// ---------------------------------------------------------------------------
// 3. Validate Required Environment Variables
// ---------------------------------------------------------------------------
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
const vaultDefaultPasscode =
  process.env.OPS_VAULT_DEFAULT_PASSCODE?.trim() || "mu-ops-2026";

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    "\n[seed-supabase] Missing required Supabase credentials.\n" +
      "Please set the following in `mu-commu-hub/.env.local` (or your shell environment):\n" +
      "  - NEXT_PUBLIC_SUPABASE_URL\n" +
      "  - SUPABASE_SERVICE_ROLE_KEY\n\n" +
      "See `mu-commu-hub/SETUP_BACKEND.md` for full step-by-step setup instructions.\n",
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

// ---------------------------------------------------------------------------
// 4. Staging Seed Blueprint
// ---------------------------------------------------------------------------
const STAGING_USERS = [
  {
    key: "admin",
    email: "admin@student.mahidol.ac.th",
    username: "tester",
    display_name: "Tester (Campus Admin)",
    avatar_url: "/images/welcome/photo-students.webp",
    bio: "ICT Salaya · MU Connect V7 Operations Lead. ชอบตีแบด วาดสเก็ตช์ และช่วยเชื่อมต่อเพื่อนๆ ข้ามคณะศาลายา",
    faculty: "Information and Communication Technology",
    major: "Software Engineering",
    year: 2,
    interests: [
      "Badminton",
      "Sketching",
      "Web Development",
      "Board Games",
      "Hackathons",
    ],
    skills: ["TypeScript", "React", "Next.js", "PostgreSQL", "Figma"],
    open_to: ["hangouts", "sports", "hobbies", "projects", "hackathons"],
    social_links: {
      instagram: "@tester.salaya",
      line: "tester_mu",
      github: "tester-mu",
    },
    preferred_locale: "th",
    role: "admin",
  },
  {
    key: "nattapong",
    email: "nattapong.w@student.mahidol.ac.th",
    username: "nattapong.w",
    display_name: "Nattapong Wongsa (นัท)",
    avatar_url: "/images/welcome/photo-programming.webp",
    bio: "วิศวะคอมฯ ศาลายา ตีแบดเย็นอังคาร-พฤหัส และดูแลคอมมูนิตี้สาย AI & IoT",
    faculty: "Engineering",
    major: "Computer Engineering",
    year: 3,
    interests: ["Badminton", "Artificial Intelligence", "IoT", "Board Games"],
    skills: ["Python", "PyTorch", "Node.js", "C++", "Arduino"],
    open_to: ["sports", "hackathons", "competitions", "research"],
    social_links: { instagram: "@nut.ce", github: "nattapong-w" },
    preferred_locale: "th",
    role: "personnel",
  },
  {
    key: "sirinya",
    email: "sirinya.k@student.mahidol.ac.th",
    username: "sirinya.k",
    display_name: "Sirinya Kanjana (มิ้นท์)",
    avatar_url: "/images/welcome/photo-ai-data.webp",
    bio: "คณะวิทย์ฯ Data & Bioinfo ชอบวิ่งรอบมหิดลตอนเย็น และช่วยดูแลกิจกรรมสายวิชาการ",
    faculty: "Science",
    major: "Applied Mathematics",
    year: 2,
    interests: ["Running", "Data Science", "Coffee & Study", "Board Games"],
    skills: ["Python", "SQL", "Data Analysis", "R"],
    open_to: ["sports", "study_groups", "research", "competitions"],
    social_links: { instagram: "@mint.runs" },
    preferred_locale: "th",
    role: "personnel",
  },
  {
    key: "kritsada",
    email: "kritsada.b@student.mahidol.ac.th",
    username: "kritsada.b",
    display_name: "Kritsada Boonmee (กฤต)",
    avatar_url: "/images/welcome/photo-pitching.webp",
    bio: "MUIC Finance & Business · Loves case competitions and Avalon/Catan nights at MLC.",
    faculty: "Mahidol University International College (MUIC)",
    major: "Business Economics",
    year: 4,
    interests: ["Board Games", "Startup Pitching", "Case Competitions", "Travel"],
    skills: [
      "Pitching",
      "Business Strategy",
      "Financial Modeling",
      "Public Speaking",
    ],
    open_to: ["hangouts", "competitions", "projects"],
    social_links: {
      instagram: "@krit.muic",
      linkedin: "https://linkedin.com/in/kritsada-mu",
    },
    preferred_locale: "en",
    role: "user",
  },
  {
    key: "kanya",
    email: "kanya.t@student.mahidol.ac.th",
    username: "kanya.t",
    display_name: "Kanya Thongchai (กัญญา)",
    avatar_url: "/images/welcome/photo-design.webp",
    bio: "แพทย์ศิริราช ปี 3 สนใจ HealthTech, วาดสีน้ำคลายเครียด และหาเพื่อนต่างคณะทำโปรเจกต์เพื่อสังคม",
    faculty: "Medicine Siriraj Hospital",
    major: "Doctor of Medicine",
    year: 3,
    interests: [
      "Art & Drawing",
      "HealthTech",
      "Volunteer",
      "Cafe Hopping",
    ],
    skills: ["Clinical Research", "Medical Design", "Presentation", "Illustration"],
    open_to: ["hobbies", "hangouts", "research", "competitions"],
    social_links: { instagram: "@kanya.sketches" },
    preferred_locale: "th",
    role: "user",
  },
  {
    key: "tawan",
    email: "tawan.ph@student.mahidol.ac.th",
    username: "tawan.ph",
    display_name: "Tawan Phromdee (ตะวัน)",
    avatar_url: "/images/welcome/photo-collaboration.webp",
    bio: "วิทยาลัยดุริยางคศิลป์ เล่นกีตาร์โปร่งกับเปียโน ชวนแจมดนตรีริมสระศาลายาได้ทุกเย็นวันศุกร์",
    faculty: "College of Music",
    major: "Music Technology",
    year: 3,
    interests: ["Acoustic Music", "Audio Production", "Film", "Cafe Hopping"],
    skills: ["Guitar", "Ableton Live", "Sound Design", "Video Editing"],
    open_to: ["hobbies", "hangouts", "projects"],
    social_links: { instagram: "@tawan.acoustic" },
    preferred_locale: "th",
    role: "user",
  },
];

async function listAllAuthUsers() {
  const users = [];
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) {
      throw new Error(`[seed-supabase] listUsers failed: ${error.message}`);
    }
    const batch = data?.users ?? [];
    users.push(...batch);
    if (batch.length < perPage) break;
    page += 1;
  }

  return users;
}

async function seedUsers(summary) {
  const existingAuthUsers = await listAllAuthUsers();
  const authByEmail = new Map(
    existingAuthUsers
      .filter((u) => typeof u.email === "string")
      .map((u) => [u.email.toLowerCase(), u]),
  );

  const userMap = {};

  for (const spec of STAGING_USERS) {
    const emailLower = spec.email.toLowerCase();
    let authUser = authByEmail.get(emailLower);

    if (!authUser) {
      const { data, error } = await supabase.auth.admin.createUser({
        email: spec.email,
        password: DEFAULT_STAGING_PASSWORD,
        email_confirm: true,
        user_metadata: {
          username: spec.username,
          display_name: spec.display_name,
        },
      });
      if (error || !data?.user) {
        throw new Error(
          `[seed-supabase] createUser(${spec.email}) failed: ${error?.message ?? "unknown error"}`,
        );
      }
      authUser = data.user;
      summary.usersCreated += 1;
    } else {
      summary.usersSkipped += 1;
    }

    // Check if desired username is available or already belongs to this user
    const { data: usernameHolder } = await supabase
      .from("profiles")
      .select("id")
      .eq("username", spec.username)
      .maybeSingle();

    const safeUsername =
      !usernameHolder || usernameHolder.id === authUser.id
        ? spec.username
        : `${spec.username}_${authUser.id.slice(0, 6)}`;

    assertOk(
      await supabase
        .from("profiles")
        .upsert(
          {
            id: authUser.id,
            username: safeUsername,
            display_name: spec.display_name,
            email: spec.email,
            avatar_url: spec.avatar_url,
            bio: spec.bio,
            faculty: spec.faculty,
            major: spec.major,
            year: spec.year,
            interests: spec.interests,
            skills: spec.skills,
            open_to: spec.open_to,
            social_links: spec.social_links,
            preferred_locale: spec.preferred_locale,
            role: spec.role,
            moderation_status: "active",
            onboarded: true,
          },
          { onConflict: "id" },
        ),
      `upsert profile ${spec.email}`,
    );

    userMap[spec.key] = {
      id: authUser.id,
      email: spec.email,
      username: safeUsername,
      displayName: spec.display_name,
      faculty: spec.faculty,
      role: spec.role,
    };
  }

  return userMap;
}

async function seedCommunitiesAndPosts(users, summary) {
  const communitySpecs = [
    {
      key: "badminton",
      slug: "salaya-badminton-crew",
      name: "Salaya Badminton Crew · ชมรมตีแบดศาลายา",
      description:
        "Casual evening badminton sessions at MU Sports Complex. All skill levels welcome — rackets available to borrow!",
      category: "sports",
      cover_image_url: "/images/welcome/photo-students.webp",
      tags: ["Badminton", "Salaya", "Sports", "BeginnerFriendly"],
      created_by: users.nattapong.id,
      members: [
        { user_id: users.nattapong.id, role: "owner" },
        { user_id: users.admin.id, role: "moderator" },
        { user_id: users.sirinya.id, role: "member" },
        { user_id: users.kritsada.id, role: "member" },
      ],
    },
    {
      key: "builders",
      slug: "mahidol-builders-ai",
      name: "Mahidol Builders & AI Lab",
      description:
        "Cross-faculty community for student developers, designers, and researchers building software, AI prototypes, and hackathon projects.",
      category: "tech_coding",
      cover_image_url: "/images/welcome/photo-programming.webp",
      tags: ["AI", "WebDev", "Hackathon", "HealthTech"],
      created_by: users.admin.id,
      members: [
        { user_id: users.admin.id, role: "owner" },
        { user_id: users.nattapong.id, role: "moderator" },
        { user_id: users.sirinya.id, role: "member" },
        { user_id: users.kanya.id, role: "member" },
        { user_id: users.kritsada.id, role: "member" },
      ],
    },
    {
      key: "sketch",
      slug: "prince-mahidol-sketch-club",
      name: "Prince Mahidol Sketch & Film Walk",
      description:
        "Weekend watercolor, digital sketching, and analog film walks around Prince Mahidol Hall & Salaya lakes.",
      category: "art_design",
      cover_image_url: "/images/welcome/photo-design.webp",
      tags: ["Sketching", "Watercolor", "FilmPhotography", "Salaya"],
      created_by: users.kanya.id,
      members: [
        { user_id: users.kanya.id, role: "owner" },
        { user_id: users.admin.id, role: "member" },
        { user_id: users.tawan.id, role: "member" },
      ],
    },
    {
      key: "boardgames",
      slug: "mlc-boardgame-society",
      name: "MLC Board Game Society",
      description:
        "Friday strategy & party game nights (Avalon, Catan, Splendor, Codenames) at Mahidol Learning Center.",
      category: "gaming",
      cover_image_url: "/images/welcome/photo-pitching.webp",
      tags: ["BoardGames", "MLC", "Avalon", "Catan"],
      created_by: users.kritsada.id,
      members: [
        { user_id: users.kritsada.id, role: "owner" },
        { user_id: users.admin.id, role: "member" },
        { user_id: users.nattapong.id, role: "member" },
        { user_id: users.sirinya.id, role: "member" },
      ],
    },
    {
      key: "acoustic",
      slug: "salaya-acoustic-sessions",
      name: "Salaya Acoustic & Jam Sessions",
      description:
        "Open acoustic jams, songwriting exchanges, and indie music nights led by College of Music & friends from every faculty.",
      category: "music_film",
      cover_image_url: "/images/welcome/photo-collaboration.webp",
      tags: ["Acoustic", "Music", "OpenMic", "CollegeOfMusic"],
      created_by: users.tawan.id,
      members: [
        { user_id: users.tawan.id, role: "owner" },
        { user_id: users.kanya.id, role: "member" },
        { user_id: users.admin.id, role: "member" },
      ],
    },
  ];

  const communities = {};

  for (const spec of communitySpecs) {
    const existing = assertOk(
      await supabase
        .from("communities")
        .select("*")
        .eq("slug", spec.slug)
        .maybeSingle(),
      `lookup community ${spec.slug}`,
    );

    let row = existing;
    if (!row) {
      row = assertOk(
        await supabase
          .from("communities")
          .insert({
            slug: spec.slug,
            name: spec.name,
            description: spec.description,
            category: spec.category,
            cover_image_url: spec.cover_image_url,
            tags: spec.tags,
            created_by: spec.created_by,
          })
          .select("*")
          .single(),
        `insert community ${spec.slug}`,
      );
      summary.communitiesCreated += 1;
    } else {
      summary.communitiesSkipped += 1;
    }

    communities[spec.key] = row;

    assertOk(
      await supabase.from("community_memberships").upsert(
        spec.members.map((m) => ({
          community_id: row.id,
          user_id: m.user_id,
          role: m.role,
        })),
        { onConflict: "community_id,user_id", ignoreDuplicates: true },
      ),
      `upsert memberships for ${spec.slug}`,
    );
  }

  // Seed Community Posts (idempotent by community_id + title)
  const postSpecs = [
    {
      key: "badminton_pin",
      community_id: communities.badminton.id,
      author_id: users.nattapong.id,
      title: "[Pinned] ตารางจองคอร์ตแบดประจำสัปดาห์ & กติกาหารค่าลูก",
      content:
        "ยินดีต้อนรับสมาชิกใหม่ทุกคนครับ! เราตีทุกวันอังคารและพฤหัสบดี 18:00–20:00 ที่สนามกีฬาในร่ม ม.มหิดล ศาลายา คอร์ต 3–4 หารค่าคอร์ตและลูกขนไก่เท่ากัน ~60 บาทต่อคนครับ",
      tags: ["Schedule", "Badminton", "Pinned"],
      is_pinned: true,
      like_count: 14,
      comment_count: 3,
    },
    {
      key: "builders_pin",
      community_id: communities.builders.id,
      author_id: users.admin.id,
      title: "[Pinned] MU HealthTech Hackathon 2026 — Resource & Team Matching Guide",
      content:
        "Looking for teammates across ICT, Engineering, Medicine, and MUIC? Drop your portfolio link here or post directly on the Connect tab so we can match developers, designers, and clinical advisors before Friday!",
      tags: ["Hackathon", "TeamMatching", "HealthTech"],
      is_pinned: true,
      like_count: 22,
      comment_count: 6,
    },
    {
      key: "builders_spam_sample",
      community_id: communities.builders.id,
      author_id: users.kritsada.id,
      title: "Quick Poll: Next Saturday Figma-to-Next.js Workshop Topic",
      content:
        "Should we focus on Design Systems & Tailwind v4 or Realtime Collaborative Apps with Supabase? Vote in the comments so we can prepare starter repos!",
      tags: ["Workshop", "Figma", "NextJS"],
      is_pinned: false,
      like_count: 9,
      comment_count: 2,
    },
    {
      key: "sketch_walk",
      community_id: communities.sketch.id,
      author_id: users.kanya.id,
      title: "Golden Hour Sketch Walk @ Prince Mahidol Hall — Supply Checklist",
      content:
        "เย็นวันเสาร์นี้เรานัดเจอกันหน้าหอประชุมมหิดลสิทธาคาร 16:30 น. พกแค่สมุดสเก็ตช์กับดินสอหรือสีน้ำชุดเล็กมาก็พอค่ะ มีเสื่อปิกนิกเผื่อไว้แล้ว!",
      tags: ["SketchWalk", "Salaya"],
      is_pinned: true,
      like_count: 11,
      comment_count: 4,
    },
    {
      key: "boardgames_friday",
      community_id: communities.boardgames.id,
      author_id: users.kritsada.id,
      title: "Friday Night Lineup: Avalon, Catan & Splendor @ MLC 2F",
      content:
        "Bringing 6 boxes this Friday at 17:30! First-timers welcome — we always run a 10-minute rules walkthrough before starting.",
      tags: ["BoardGames", "MLC"],
      is_pinned: false,
      like_count: 16,
      comment_count: 5,
    },
  ];

  const posts = {};
  for (const spec of postSpecs) {
    const existing = assertOk(
      await supabase
        .from("community_posts")
        .select("*")
        .eq("community_id", spec.community_id)
        .eq("title", spec.title)
        .maybeSingle(),
      `lookup post ${spec.key}`,
    );

    if (existing) {
      posts[spec.key] = existing;
      summary.postsSkipped += 1;
      continue;
    }

    const inserted = assertOk(
      await supabase
        .from("community_posts")
        .insert({
          community_id: spec.community_id,
          author_id: spec.author_id,
          title: spec.title,
          content: spec.content,
          tags: spec.tags,
          is_pinned: spec.is_pinned,
          like_count: spec.like_count,
          comment_count: spec.comment_count,
        })
        .select("*")
        .single(),
      `insert post ${spec.key}`,
    );
    posts[spec.key] = inserted;
    summary.postsCreated += 1;
  }

  return { communities, posts };
}

async function seedEvents(users, communities, now, summary) {
  const eventSpecs = [
    {
      key: "badminton_night",
      title: "Salaya Open Badminton Night (Courts 3–4)",
      description:
        "Friendly doubles rotation for all faculties. Bring non-marking shoes; extra rackets & shuttles shared at court.",
      mode: "casual",
      category: "sports",
      location: "MU Sports Complex, Salaya (Courts 3–4)",
      faculty_scope: "all",
      start_at: relDate(now, 1, 18, 0),
      end_at: relDate(now, 1, 20, 0),
      capacity: 16,
      cover_image_url: "/images/welcome/photo-students.webp",
      tags: ["Badminton", "Sports", "AllFaculties"],
      host_id: users.nattapong.id,
      community_id: communities.badminton.id,
      attendees: [users.nattapong.id, users.admin.id, users.sirinya.id, users.kritsada.id],
    },
    {
      key: "sketch_sunset",
      title: "Sunset Watercolor & Sketch Walk @ Prince Mahidol Hall",
      description:
        "Unwind after lectures with a relaxed outdoor drawing session by the reflection pond. Open to complete beginners and seasoned illustrators alike.",
      mode: "casual",
      category: "arts_music",
      location: "Prince Mahidol Hall Lawn, Salaya",
      faculty_scope: "all",
      start_at: relDate(now, 3, 16, 30),
      end_at: relDate(now, 3, 18, 30),
      capacity: 20,
      cover_image_url: "/images/welcome/photo-design.webp",
      tags: ["Sketching", "Watercolor", "Relax"],
      host_id: users.kanya.id,
      community_id: communities.sketch.id,
      attendees: [users.kanya.id, users.admin.id, users.tawan.id],
    },
    {
      key: "acoustic_lake",
      title: "Friday Acoustic Unplugged by the Lake",
      description:
        "Bring your acoustic guitar, ukulele, or just come listen! Cozy open-mic evening with student performers from College of Music & friends.",
      mode: "casual",
      category: "arts_music",
      location: "Salaya Lake Pavilion (Near Music Square)",
      faculty_scope: "all",
      start_at: relDate(now, 5, 17, 30),
      end_at: relDate(now, 5, 19, 30),
      capacity: 30,
      cover_image_url: "/images/welcome/photo-collaboration.webp",
      tags: ["Acoustic", "LiveMusic", "Chill"],
      host_id: users.tawan.id,
      community_id: communities.acoustic.id,
      attendees: [users.tawan.id, users.kanya.id, users.kritsada.id],
    },
    {
      key: "healthtech_hackathon",
      title: "MU Cross-Faculty HealthTech Hackathon 2026",
      description:
        "48-hour sprint pairing Medicine, ICT, Engineering, and MUIC teams to prototype real clinical & campus wellness tools with alumni mentors.",
      mode: "serious",
      category: "hackathon",
      location: "ICT Building Auditorium & Co-Working Hub",
      faculty_scope: "all",
      start_at: relDate(now, 4, 9, 0),
      end_at: relDate(now, 5, 18, 0),
      capacity: 60,
      cover_image_url: "/images/welcome/photo-robotics.webp",
      tags: ["Hackathon", "HealthTech", "CrossFaculty", "Prizes"],
      host_id: users.admin.id,
      community_id: communities.builders.id,
      attendees: [
        users.admin.id,
        users.nattapong.id,
        users.kanya.id,
        users.sirinya.id,
        users.kritsada.id,
      ],
    },
    {
      key: "python_data_clinic",
      title: "Applied Python & Data Visualization Clinic",
      description:
        "Hands-on workshop covering Pandas, clean chart storytelling, and reproducible notebooks for thesis and competition decks.",
      mode: "serious",
      category: "workshop",
      location: "Faculty of Science, Room SC3-302",
      faculty_scope: "all",
      start_at: relDate(now, 6, 13, 30),
      end_at: relDate(now, 6, 16, 0),
      capacity: 35,
      cover_image_url: "/images/welcome/photo-ai-data.webp",
      tags: ["Python", "DataViz", "Workshop"],
      host_id: users.sirinya.id,
      community_id: communities.builders.id,
      attendees: [users.sirinya.id, users.admin.id, users.nattapong.id],
    },
    {
      key: "case_pitch_lab",
      title: "ASEAN Business Case & Startup Pitch Lab",
      description:
        "Mock pitch deck clinic with live Q&A feedback from national case-comp finalists. Bring a 5-slide draft or join as a reviewer.",
      mode: "serious",
      category: "talk_seminar",
      location: "MUIC Aditayathorn Building, Room A305",
      faculty_scope: "all",
      start_at: relDate(now, 8, 14, 0),
      end_at: relDate(now, 8, 17, 0),
      capacity: 40,
      cover_image_url: "/images/welcome/photo-pitching.webp",
      tags: ["CaseComp", "Pitching", "MUIC"],
      host_id: users.kritsada.id,
      community_id: communities.boardgames.id,
      attendees: [users.kritsada.id, users.admin.id, users.kanya.id],
    },
  ];

  const events = {};
  const eventConversations = {};

  for (const spec of eventSpecs) {
    let eventRow = assertOk(
      await supabase
        .from("events")
        .select("*")
        .eq("title", spec.title)
        .eq("host_id", spec.host_id)
        .maybeSingle(),
      `lookup event ${spec.key}`,
    );

    let groupConvId = eventRow?.group_conversation_id ?? null;

    if (!eventRow) {
      const conv = assertOk(
        await supabase
          .from("conversations")
          .insert({
            type: "event_group",
            title: spec.title,
            participant_ids: spec.attendees,
            last_message_preview: "Event group chat created",
          })
          .select("*")
          .single(),
        `create group chat for ${spec.key}`,
      );
      groupConvId = conv.id;

      eventRow = assertOk(
        await supabase
          .from("events")
          .insert({
            title: spec.title,
            description: spec.description,
            mode: spec.mode,
            category: spec.category,
            location: spec.location,
            faculty_scope: spec.faculty_scope,
            start_at: spec.start_at,
            end_at: spec.end_at,
            capacity: spec.capacity,
            status: "upcoming",
            cover_image_url: spec.cover_image_url,
            tags: spec.tags,
            host_id: spec.host_id,
            community_id: spec.community_id,
            group_conversation_id: groupConvId,
          })
          .select("*")
          .single(),
        `insert event ${spec.key}`,
      );

      assertOk(
        await supabase
          .from("conversations")
          .update({ reference_id: eventRow.id })
          .eq("id", groupConvId),
        `link event reference on group chat ${spec.key}`,
      );

      summary.eventsCreated += 1;
    } else {
      summary.eventsSkipped += 1;
    }

    assertOk(
      await supabase.from("event_rsvps").upsert(
        spec.attendees.map((uid) => ({
          event_id: eventRow.id,
          user_id: uid,
          status: "going",
        })),
        { onConflict: "event_id,user_id", ignoreDuplicates: true },
      ),
      `upsert rsvps for ${spec.key}`,
    );

    events[spec.key] = eventRow;
    if (groupConvId) {
      eventConversations[spec.key] = groupConvId;
    }
  }

  return { events, eventConversations };
}

async function seedConnectListings(users, now, summary) {
  const listingSpecs = [
    {
      key: "badminton_partner",
      author_id: users.nattapong.id,
      mode: "casual",
      category: "sports_fitness",
      title: "หาเพื่อนตีแบดเย็นวันพุธ 2 คน (เน้นสนุก ไม่ซีเรียส)",
      description:
        "จองคอร์ตไว้แล้ว 18:00–19:30 ที่ MU Sports Complex ครับ ตอนนี้มี 2 คนแล้ว อยากหาอีก 2 คนมาตีคู่สลับกัน มือใหม่มาได้เลย!",
      work_mode: "onsite",
      location: "MU Sports Complex, Salaya",
      max_slots: 4,
      filled_slots: 2,
      roles_needed: ["Doubles Partner", "Beginner Friendly"],
      skills: ["Badminton"],
      faculty_requirement: null,
      deadline_at: relDate(now, 3, 17, 0),
      status: "open",
      requests: [
        {
          requester_id: users.admin.id,
          role: "Doubles Partner",
          message: "ไปด้วยครับ! มีไม้แบดเอง เจอกัน 17:50 หน้าคอร์ตนะ",
          status: "accepted",
        },
        {
          requester_id: users.sirinya.id,
          role: "Doubles Partner",
          message: "ขอแจมด้วยคนได้ไหมคะ ตีได้ระดับกลางๆ ค่ะ",
          status: "pending",
        },
      ],
    },
    {
      key: "acoustic_duo",
      author_id: users.tawan.id,
      mode: "casual",
      category: "music_jam",
      title: "Looking for Vocalist & Cajon Player for Campus Coffee Gig",
      description:
        "Playing a chill 40-minute indie Thai/English acoustic set near Gate 4 next weekend. One casual rehearsal on Thursday evening.",
      work_mode: "onsite",
      location: "College of Music Practice Room B2",
      max_slots: 3,
      filled_slots: 1,
      roles_needed: ["Vocalist", "Cajon / Percussion"],
      skills: ["Vocals", "Acoustic Music", "Rhythm"],
      faculty_requirement: null,
      deadline_at: relDate(now, 6, 20, 0),
      status: "open",
      requests: [
        {
          requester_id: users.kanya.id,
          role: "Vocalist",
          message: "ชอบร้องเพลงแนวอินดี้มากค่ะ ส่งคลิปสั้นๆ ให้ลองฟังได้นะคะ!",
          status: "pending",
        },
      ],
    },
    {
      key: "healthtech_team",
      author_id: users.kanya.id,
      mode: "serious",
      category: "hackathon",
      title: "Team MedBridge — Recruiting Full-Stack Dev & UI/UX for MU HealthTech Hackathon",
      description:
        "Building an AI medication-adherence & bilingual discharge summary assistant validated by Siriraj clinical students. Need a React/Next.js dev and product designer.",
      work_mode: "hybrid",
      location: "Salaya MLC + Discord",
      max_slots: 5,
      filled_slots: 3,
      roles_needed: ["Full-Stack Developer", "UI/UX Designer", "ML Engineer"],
      skills: ["Next.js", "TypeScript", "Figma", "Python"],
      faculty_requirement: "Open to all Mahidol faculties",
      deadline_at: relDate(now, 3, 23, 59),
      status: "open",
      requests: [
        {
          requester_id: users.admin.id,
          role: "Full-Stack Developer",
          message: "สนใจร่วมทีมมากครับ ถนัด Next.js + Supabase + Tailwind เต็มรูปแบบ!",
          status: "accepted",
        },
        {
          requester_id: users.nattapong.id,
          role: "ML Engineer",
          message: "ช่วยทำส่วน LLM prompt pipeline กับ evaluation ให้ได้ครับ",
          status: "accepted",
        },
      ],
    },
    {
      key: "asean_case_comp",
      author_id: users.kritsada.id,
      mode: "serious",
      category: "competition",
      title: "ASEAN Sustainability Case Competition — Seeking Data & Policy Teammate",
      description:
        "3 MUIC/Engineering seniors looking for 1 data-literate teammate to model clean-energy adoption scenarios for the national qualifiers.",
      work_mode: "hybrid",
      location: "MUIC Co-Working Space",
      max_slots: 4,
      filled_slots: 3,
      roles_needed: ["Data Analyst", "Deck Storyteller"],
      skills: ["Python", "SQL", "Financial Modeling", "Presentation"],
      faculty_requirement: "Science / ICT / MUIC preferred",
      deadline_at: relDate(now, 7, 21, 0),
      status: "open",
      requests: [
        {
          requester_id: users.sirinya.id,
          role: "Data Analyst",
          message: "สนใจค่ะ ทำ data modeling ด้วย Python/SQL และทำ visualization ได้เลย",
          status: "pending",
        },
      ],
    },
    {
      key: "bioinfo_research",
      author_id: users.sirinya.id,
      mode: "serious",
      category: "research",
      title: "Student Research Pod: Urban Heat & Green Canopy Mapping in Salaya",
      description:
        "Interdisciplinary undergraduate research project combining satellite NDVI imagery with campus micro-climate sensors.",
      work_mode: "hybrid",
      location: "Faculty of Science SC2 + Salaya Campus",
      max_slots: 4,
      filled_slots: 2,
      roles_needed: ["IoT Sensor Builder", "GIS / Data Viz"],
      skills: ["Python", "Arduino", "Data Analysis"],
      faculty_requirement: null,
      deadline_at: relDate(now, 12, 18, 0),
      status: "open",
      requests: [],
    },
  ];

  const listings = {};

  for (const spec of listingSpecs) {
    let row = assertOk(
      await supabase
        .from("connect_listings")
        .select("*")
        .eq("title", spec.title)
        .eq("author_id", spec.author_id)
        .maybeSingle(),
      `lookup listing ${spec.key}`,
    );

    if (!row) {
      row = assertOk(
        await supabase
          .from("connect_listings")
          .insert({
            author_id: spec.author_id,
            mode: spec.mode,
            category: spec.category,
            title: spec.title,
            description: spec.description,
            work_mode: spec.work_mode,
            location: spec.location,
            max_slots: spec.max_slots,
            filled_slots: spec.filled_slots,
            roles_needed: spec.roles_needed,
            skills: spec.skills,
            faculty_requirement: spec.faculty_requirement,
            deadline_at: spec.deadline_at,
            status: spec.status,
          })
          .select("*")
          .single(),
        `insert listing ${spec.key}`,
      );
      summary.listingsCreated += 1;
    } else {
      summary.listingsSkipped += 1;
    }

    if (spec.requests.length > 0) {
      assertOk(
        await supabase.from("connect_requests").upsert(
          spec.requests.map((r) => ({
            listing_id: row.id,
            requester_id: r.requester_id,
            role: r.role,
            message: r.message,
            status: r.status,
          })),
          { onConflict: "listing_id,requester_id", ignoreDuplicates: true },
        ),
        `upsert requests for ${spec.key}`,
      );
    }

    listings[spec.key] = row;
  }

  return listings;
}

async function seedGalleryItems(users, summary) {
  const gallerySpecs = [
    {
      key: "kanya_watercolor",
      user_id: users.kanya.id,
      image_url: "/images/welcome/photo-design.webp",
      caption: "Prince Mahidol Hall golden hour watercolor study · สเก็ตช์สีน้ำยามเย็นหน้าหอประชุม",
      tags: ["Watercolor", "Salaya", "Architecture"],
    },
    {
      key: "nattapong_iot",
      user_id: users.nattapong.id,
      image_url: "/images/welcome/photo-robotics.webp",
      caption: "Campus micro-climate ESP32 sensor rig built at Engineering Lab",
      tags: ["IoT", "Robotics", "Engineering"],
    },
    {
      key: "admin_campus",
      user_id: users.admin.id,
      image_url: "/images/welcome/photo-students.webp",
      caption: "Cross-faculty badminton meetup after midterms @ Salaya Sports Complex",
      tags: ["Badminton", "Salaya", "Friends"],
    },
    {
      key: "tawan_jam",
      user_id: users.tawan.id,
      image_url: "/images/welcome/photo-collaboration.webp",
      caption: "Friday acoustic rehearsal before Salaya Lake unplugged night",
      tags: ["Acoustic", "Music", "JamSession"],
    },
  ];

  const items = {};
  for (const spec of gallerySpecs) {
    let row = assertOk(
      await supabase
        .from("gallery_items")
        .select("*")
        .eq("user_id", spec.user_id)
        .eq("caption", spec.caption)
        .maybeSingle(),
      `lookup gallery item ${spec.key}`,
    );

    if (!row) {
      row = assertOk(
        await supabase
          .from("gallery_items")
          .insert({
            user_id: spec.user_id,
            image_url: spec.image_url,
            caption: spec.caption,
            tags: spec.tags,
          })
          .select("*")
          .single(),
        `insert gallery item ${spec.key}`,
      );
      summary.galleryCreated += 1;
    } else {
      summary.gallerySkipped += 1;
    }

    items[spec.key] = row;
  }

  return items;
}

async function seedConversationsAndMessages(users, eventConversations, summary) {
  // Fetch all existing direct conversations to check idempotently
  const existingDirects = assertOk(
    await supabase
      .from("conversations")
      .select("*")
      .eq("type", "direct"),
    "list direct conversations",
  );

  function findDirect(idA, idB) {
    return (existingDirects ?? []).find((c) => {
      const ids = c.participant_ids ?? [];
      return ids.length === 2 && ids.includes(idA) && ids.includes(idB);
    });
  }

  const directSpecs = [
    {
      key: "admin_kanya",
      participants: [users.admin.id, users.kanya.id],
      messages: [
        {
          sender_id: users.kanya.id,
          body: "สวัสดีค่า! ดีใจมากที่มาร่วมทีม MedBridge HealthTech Hackathon นะคะ",
          read_by_ids: [users.kanya.id, users.admin.id],
        },
        {
          sender_id: users.admin.id,
          body: "ยินดีเลยครับ! เดี๋ยวเย็นนี้ผมตั้ง starter repo Next.js + Supabase ไว้ให้ลองคลิก flow กันก่อนครับ",
          read_by_ids: [users.admin.id, users.kanya.id],
        },
        {
          sender_id: users.kanya.id,
          body: "ยอดเยี่ยมเลยค่ะ เจอกันที่ MLC ชั้น 2 พรุ่งนี้ 17:00 นะคะ",
          read_by_ids: [users.kanya.id],
        },
      ],
    },
    {
      key: "admin_nattapong",
      participants: [users.admin.id, users.nattapong.id],
      messages: [
        {
          sender_id: users.nattapong.id,
          body: "เย็นนี้เจอกันคอร์ต 3 นะครับ เอาลูกขนไก่ไป 2 หลอดแล้ว",
          read_by_ids: [users.nattapong.id, users.admin.id],
        },
        {
          sender_id: users.admin.id,
          body: "ได้เลยครับนัท เดี๋ยวถึงก่อน 10 นาทีไปวอร์มก่อน!",
          read_by_ids: [users.admin.id],
        },
      ],
    },
  ];

  const directConvMap = {};

  for (const spec of directSpecs) {
    let conv = findDirect(spec.participants[0], spec.participants[1]);
    if (!conv) {
      conv = assertOk(
        await supabase
          .from("conversations")
          .insert({
            type: "direct",
            participant_ids: spec.participants,
            last_message_preview: "",
          })
          .select("*")
          .single(),
        `insert direct conversation ${spec.key}`,
      );
      summary.conversationsCreated += 1;
    } else {
      summary.conversationsSkipped += 1;
    }
    directConvMap[spec.key] = conv;

    const existingCountRes = await supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conv.id);

    if ((existingCountRes.count ?? 0) === 0) {
      assertOk(
        await supabase.from("messages").insert(
          spec.messages.map((m) => ({
            conversation_id: conv.id,
            sender_id: m.sender_id,
            body: m.body,
            read_by_ids: m.read_by_ids,
          })),
        ),
        `insert messages for ${spec.key}`,
      );
      summary.messagesCreated += spec.messages.length;
    }
  }

  // Seed starter messages in event group chats if empty
  const eventWelcomeMessages = [
    {
      convId: eventConversations.badminton_night,
      sender_id: users.nattapong.id,
      body: "ยินดีต้อนรับเข้ากลุ่มแชตตีแบดครับ! คืนนี้เจอกันคอร์ต 3–4 ตั้งแต่ 18:00 น. นะครับ",
    },
    {
      convId: eventConversations.healthtech_hackathon,
      sender_id: users.admin.id,
      body: "Welcome to MU Cross-Faculty HealthTech Hackathon 2026! Feel free to introduce your faculty & skills here.",
    },
  ];

  for (const item of eventWelcomeMessages) {
    if (!item.convId) continue;
    const countRes = await supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", item.convId);

    if ((countRes.count ?? 0) === 0) {
      assertOk(
        await supabase.from("messages").insert({
          conversation_id: item.convId,
          sender_id: item.sender_id,
          body: item.body,
          read_by_ids: [item.sender_id],
        }),
        "insert event group welcome message",
      );
      summary.messagesCreated += 1;
    }
  }

  return directConvMap;
}

async function seedReports(users, posts, events, listings, now, summary) {
  const reportSpecs = [
    {
      reporter_id: users.sirinya.id,
      target_type: "community_post",
      target_id: posts.builders_spam_sample.id,
      target_label: posts.builders_spam_sample.title,
      target_owner_id: posts.builders_spam_sample.author_id,
      reason: "misleading_info",
      details:
        "Staging sample report (Open / High): Workshop date in title needs confirmation from ICT room booking office.",
      priority: "high",
      status: "open",
      resolution_action: null,
      admin_note: null,
      reviewed_by_id: null,
      reviewed_at: null,
    },
    {
      reporter_id: users.tawan.id,
      target_type: "connect_listing",
      target_id: listings.asean_case_comp.id,
      target_label: listings.asean_case_comp.title,
      target_owner_id: listings.asean_case_comp.author_id,
      reason: "other",
      details:
        "Staging sample report (Investigating / Critical): Verifying whether external registration fee applies for cross-faculty participants.",
      priority: "critical",
      status: "investigating",
      resolution_action: null,
      admin_note: "Checking official competition circular with MUIC club coordinator.",
      reviewed_by_id: users.nattapong.id,
      reviewed_at: relDate(now, -1, 15, 30),
    },
    {
      reporter_id: users.kritsada.id,
      target_type: "event",
      target_id: events.badminton_night.id,
      target_label: events.badminton_night.title,
      target_owner_id: events.badminton_night.host_id,
      reason: "misleading_info",
      details:
        "Staging sample report (Resolved / Medium): Court numbers were originally listed as 1–2 before host updated to Courts 3–4.",
      priority: "medium",
      status: "resolved",
      resolution_action: "none",
      admin_note: "Host updated court numbers in event details. Verified accurate.",
      reviewed_by_id: users.admin.id,
      reviewed_at: relDate(now, -2, 11, 0),
    },
    {
      reporter_id: users.kanya.id,
      target_type: "user",
      target_id: users.tawan.id,
      target_label: users.tawan.displayName,
      target_owner_id: users.tawan.id,
      reason: "spam",
      details:
        "Staging sample report (Dismissed / Low): Accidental duplicate tap during testing.",
      priority: "low",
      status: "dismissed",
      resolution_action: "none",
      admin_note: "Confirmed accidental report with reporter; no violation found.",
      reviewed_by_id: users.sirinya.id,
      reviewed_at: relDate(now, -3, 14, 15),
    },
  ];

  for (const spec of reportSpecs) {
    const existing = assertOk(
      await supabase
        .from("reports")
        .select("id")
        .eq("reporter_id", spec.reporter_id)
        .eq("target_type", spec.target_type)
        .eq("target_id", spec.target_id)
        .maybeSingle(),
      `lookup report ${spec.target_type}/${spec.target_id}`,
    );

    if (existing) {
      summary.reportsSkipped += 1;
      continue;
    }

    assertOk(
      await supabase.from("reports").insert(spec),
      `insert report ${spec.target_type}/${spec.target_id}`,
    );
    summary.reportsCreated += 1;
  }
}

async function seedAuditLogs(users, communities, events, listings, now, summary) {
  const existingCheck = await supabase
    .from("audit_logs")
    .select("id", { count: "exact", head: true })
    .contains("metadata", { seedTag: SEED_TAG });

  if ((existingCheck.count ?? 0) > 0) {
    summary.auditLogsSkipped = existingCheck.count ?? 0;
    return;
  }

  const rows = [
    {
      timestamp: relDate(now, -13, 9, 15),
      category: "system",
      action: "system.bootstrap",
      severity: "info",
      actor_id: users.admin.id,
      actor_name: users.admin.displayName,
      actor_faculty: users.admin.faculty,
      target_type: "system",
      target_label: "MU Connect V7 Staging",
      route: "/wingardiumleviosa",
      locale: "en",
      metadata: { seedTag: SEED_TAG, version: "v7.4.0" },
    },
    {
      timestamp: relDate(now, -12, 10, 30),
      category: "auth",
      action: "auth.login",
      severity: "info",
      actor_id: users.nattapong.id,
      actor_name: users.nattapong.displayName,
      actor_faculty: users.nattapong.faculty,
      target_type: "user",
      target_id: users.nattapong.id,
      target_label: users.nattapong.displayName,
      route: "/login",
      locale: "th",
      metadata: { seedTag: SEED_TAG },
    },
    {
      timestamp: relDate(now, -11, 14, 10),
      category: "community",
      action: "community.create",
      severity: "info",
      actor_id: users.nattapong.id,
      actor_name: users.nattapong.displayName,
      actor_faculty: users.nattapong.faculty,
      target_type: "community",
      target_id: communities.badminton.id,
      target_label: communities.badminton.name,
      route: "/communities",
      locale: "th",
      metadata: { seedTag: SEED_TAG },
    },
    {
      timestamp: relDate(now, -10, 16, 45),
      category: "navigation",
      action: "nav.route_view",
      severity: "info",
      actor_id: users.kanya.id,
      actor_name: users.kanya.displayName,
      actor_faculty: users.kanya.faculty,
      target_type: "route",
      target_label: "/home",
      route: "/home",
      locale: "th",
      metadata: { seedTag: SEED_TAG },
    },
    {
      timestamp: relDate(now, -9, 11, 20),
      category: "community",
      action: "community.join",
      severity: "info",
      actor_id: users.kanya.id,
      actor_name: users.kanya.displayName,
      actor_faculty: users.kanya.faculty,
      target_type: "community",
      target_id: communities.builders.id,
      target_label: communities.builders.name,
      route: `/communities/${communities.builders.slug}`,
      locale: "th",
      metadata: { seedTag: SEED_TAG },
    },
    {
      timestamp: relDate(now, -8, 13, 5),
      category: "event",
      action: "event.create",
      severity: "info",
      actor_id: users.admin.id,
      actor_name: users.admin.displayName,
      actor_faculty: users.admin.faculty,
      target_type: "event",
      target_id: events.healthtech_hackathon.id,
      target_label: events.healthtech_hackathon.title,
      route: "/home",
      locale: "en",
      metadata: { seedTag: SEED_TAG, mode: "serious" },
    },
    {
      timestamp: relDate(now, -7, 15, 0),
      category: "event",
      action: "event.rsvp",
      severity: "info",
      actor_id: users.sirinya.id,
      actor_name: users.sirinya.displayName,
      actor_faculty: users.sirinya.faculty,
      target_type: "event",
      target_id: events.healthtech_hackathon.id,
      target_label: events.healthtech_hackathon.title,
      route: "/home",
      locale: "th",
      metadata: { seedTag: SEED_TAG },
    },
    {
      timestamp: relDate(now, -6, 17, 25),
      category: "connect",
      action: "connect.create",
      severity: "info",
      actor_id: users.kanya.id,
      actor_name: users.kanya.displayName,
      actor_faculty: users.kanya.faculty,
      target_type: "connect_listing",
      target_id: listings.healthtech_team.id,
      target_label: listings.healthtech_team.title,
      route: "/connect",
      locale: "th",
      metadata: { seedTag: SEED_TAG, mode: "serious" },
    },
    {
      timestamp: relDate(now, -5, 19, 10),
      category: "connect",
      action: "connect.request_send",
      severity: "info",
      actor_id: users.admin.id,
      actor_name: users.admin.displayName,
      actor_faculty: users.admin.faculty,
      target_type: "connect_listing",
      target_id: listings.healthtech_team.id,
      target_label: listings.healthtech_team.title,
      route: "/connect",
      locale: "th",
      metadata: { seedTag: SEED_TAG },
    },
    {
      timestamp: relDate(now, -4, 12, 40),
      category: "search",
      action: "search.query",
      severity: "info",
      actor_id: users.kritsada.id,
      actor_name: users.kritsada.displayName,
      actor_faculty: users.kritsada.faculty,
      target_type: "route",
      target_label: "hackathon",
      route: "/connect",
      locale: "en",
      metadata: { seedTag: SEED_TAG, query: "hackathon", resultCount: 4 },
    },
    {
      timestamp: relDate(now, -3, 14, 15),
      category: "admin",
      action: "admin.report.update",
      severity: "info",
      actor_id: users.sirinya.id,
      actor_name: users.sirinya.displayName,
      actor_faculty: users.sirinya.faculty,
      target_type: "report",
      target_label: users.tawan.displayName,
      route: "/wingardiumleviosa/reports",
      locale: "th",
      metadata: { seedTag: SEED_TAG, status: "dismissed" },
    },
    {
      timestamp: relDate(now, -2, 11, 5),
      category: "admin",
      action: "admin.report.update",
      severity: "warn",
      actor_id: users.admin.id,
      actor_name: users.admin.displayName,
      actor_faculty: users.admin.faculty,
      target_type: "report",
      target_label: events.badminton_night.title,
      route: "/wingardiumleviosa/reports",
      locale: "en",
      metadata: { seedTag: SEED_TAG, status: "resolved" },
    },
    {
      timestamp: relDate(now, -2, 18, 30),
      category: "chat",
      action: "chat.message_send",
      severity: "info",
      actor_id: users.tawan.id,
      actor_name: users.tawan.displayName,
      actor_faculty: users.tawan.faculty,
      target_type: "conversation",
      target_label: "Direct Message",
      route: "/messages",
      locale: "th",
      metadata: { seedTag: SEED_TAG },
    },
    {
      timestamp: relDate(now, -1, 10, 20),
      category: "profile",
      action: "profile.update",
      severity: "info",
      actor_id: users.kanya.id,
      actor_name: users.kanya.displayName,
      actor_faculty: users.kanya.faculty,
      target_type: "user",
      target_id: users.kanya.id,
      target_label: users.kanya.displayName,
      route: "/profile",
      locale: "th",
      metadata: { seedTag: SEED_TAG },
    },
    {
      timestamp: relDate(now, -1, 15, 30),
      category: "report",
      action: "report.submit",
      severity: "warn",
      actor_id: users.tawan.id,
      actor_name: users.tawan.displayName,
      actor_faculty: users.tawan.faculty,
      target_type: "connect_listing",
      target_id: listings.asean_case_comp.id,
      target_label: listings.asean_case_comp.title,
      route: "/connect",
      locale: "en",
      metadata: { seedTag: SEED_TAG, priority: "critical" },
    },
    {
      timestamp: relDate(now, 0, 9, 0),
      category: "admin",
      action: "admin.vault.unlock",
      severity: "info",
      actor_id: users.admin.id,
      actor_name: users.admin.displayName,
      actor_faculty: users.admin.faculty,
      target_type: "system",
      target_label: "Operations Vault",
      route: "/wingardiumleviosa",
      locale: "en",
      metadata: { seedTag: SEED_TAG },
    },
    {
      timestamp: relDate(now, 0, 9, 30),
      category: "navigation",
      action: "nav.route_view",
      severity: "info",
      actor_id: users.kritsada.id,
      actor_name: users.kritsada.displayName,
      actor_faculty: users.kritsada.faculty,
      target_type: "route",
      target_label: "/communities",
      route: "/communities",
      locale: "en",
      metadata: { seedTag: SEED_TAG },
    },
    {
      timestamp: relDate(now, 0, 10, 15),
      category: "event",
      action: "event.rsvp",
      severity: "info",
      actor_id: users.admin.id,
      actor_name: users.admin.displayName,
      actor_faculty: users.admin.faculty,
      target_type: "event",
      target_id: events.badminton_night.id,
      target_label: events.badminton_night.title,
      route: "/home",
      locale: "th",
      metadata: { seedTag: SEED_TAG },
    },
  ];

  assertOk(
    await supabase.from("audit_logs").insert(rows),
    "insert historical audit logs",
  );
  summary.auditLogsCreated = rows.length;
}

async function bootstrapConsoleSecurity(adminUser, now, summary) {
  const existing = assertOk(
    await supabase
      .from("system_settings")
      .select("key")
      .eq("key", CONSOLE_SECURITY_KEY)
      .maybeSingle(),
    "check console_security setting",
  );

  if (existing) {
    summary.vaultBootstrapped = false;
    return;
  }

  const nowIso = now.toISOString();
  const passwordHash = hashVaultPasscodeServer(vaultDefaultPasscode);

  assertOk(
    await supabase.from("system_settings").upsert(
      {
        key: CONSOLE_SECURITY_KEY,
        value: {
          passwordHash,
          passwordUpdatedAt: nowIso,
          updatedByUserId: adminUser.id,
          sessionTimeoutMinutes: DEFAULT_VAULT_TIMEOUT_MINUTES,
          failedAttempts: 0,
          lockedUntil: null,
        },
        updated_by_id: adminUser.id,
      },
      { onConflict: "key", ignoreDuplicates: true },
    ),
    "bootstrap console_security setting",
  );

  summary.vaultBootstrapped = true;
}

// ---------------------------------------------------------------------------
// 5. Main Execution
// ---------------------------------------------------------------------------
async function main() {
  const now = new Date();
  const summary = {
    usersCreated: 0,
    usersSkipped: 0,
    communitiesCreated: 0,
    communitiesSkipped: 0,
    postsCreated: 0,
    postsSkipped: 0,
    eventsCreated: 0,
    eventsSkipped: 0,
    listingsCreated: 0,
    listingsSkipped: 0,
    galleryCreated: 0,
    gallerySkipped: 0,
    conversationsCreated: 0,
    conversationsSkipped: 0,
    messagesCreated: 0,
    reportsCreated: 0,
    reportsSkipped: 0,
    auditLogsCreated: 0,
    auditLogsSkipped: 0,
    vaultBootstrapped: false,
  };

  console.log(`\n[seed-supabase] Connecting to ${supabaseUrl} ...`);

  const users = await seedUsers(summary);
  const { communities, posts } = await seedCommunitiesAndPosts(users, summary);
  const { events, eventConversations } = await seedEvents(
    users,
    communities,
    now,
    summary,
  );
  const listings = await seedConnectListings(users, now, summary);
  await seedGalleryItems(users, summary);
  await seedConversationsAndMessages(users, eventConversations, summary);
  await seedReports(users, posts, events, listings, now, summary);
  await seedAuditLogs(users, communities, events, listings, now, summary);
  await bootstrapConsoleSecurity(users.admin, now, summary);

  console.log("\n[seed-supabase] Seed completed cleanly (idempotent)!\n");
  console.table([
    {
      Entity: "Users (Auth + Profiles)",
      Created: summary.usersCreated,
      Existing: summary.usersSkipped,
    },
    {
      Entity: "Communities",
      Created: summary.communitiesCreated,
      Existing: summary.communitiesSkipped,
    },
    {
      Entity: "Community Posts",
      Created: summary.postsCreated,
      Existing: summary.postsSkipped,
    },
    {
      Entity: "Events",
      Created: summary.eventsCreated,
      Existing: summary.eventsSkipped,
    },
    {
      Entity: "Connect Listings",
      Created: summary.listingsCreated,
      Existing: summary.listingsSkipped,
    },
    {
      Entity: "Gallery Items",
      Created: summary.galleryCreated,
      Existing: summary.gallerySkipped,
    },
    {
      Entity: "Direct Conversations",
      Created: summary.conversationsCreated,
      Existing: summary.conversationsSkipped,
    },
    {
      Entity: "Messages Inserted",
      Created: summary.messagesCreated,
      Existing: 0,
    },
    {
      Entity: "Reports",
      Created: summary.reportsCreated,
      Existing: summary.reportsSkipped,
    },
    {
      Entity: "Audit Logs",
      Created: summary.auditLogsCreated,
      Existing: summary.auditLogsSkipped,
    },
  ]);

  console.log("\nStaging Accounts (Password for all: " + DEFAULT_STAGING_PASSWORD + "):");
  console.table(
    STAGING_USERS.map((u) => ({
      Role: u.role.toUpperCase(),
      Email: u.email,
      Username: users[u.key].username,
      Faculty: u.faculty,
    })),
  );

  console.log(
    `\nOperations Console (/wingardiumleviosa): ` +
      (summary.vaultBootstrapped
        ? `Bootstrapped scrypt Vault hash from ${process.env.OPS_VAULT_DEFAULT_PASSCODE ? "OPS_VAULT_DEFAULT_PASSCODE" : 'default ("mu-ops-2026")'}.`
        : "Existing `console_security` Vault configuration preserved (unchanged)."),
  );
  console.log("");
}

main().catch((err) => {
  console.error("\n[seed-supabase] FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
});
