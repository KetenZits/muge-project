import { getV7Db, isIndexedDbAvailable } from "@/lib/db/v7-db";
import { resetActiveDemoUserId } from "@/lib/db/v7-session";
import {
  CONSOLE_SECURITY_SETTING_KEY,
  DEFAULT_CONSOLE_PASSCODE,
  DEFAULT_CONSOLE_TIMEOUT_MINUTES,
  clearConsoleUnlockSession,
  hashPasscode,
} from "@/lib/security/console-crypto";
import type {
  AuditLogEntry,
  CampusEvent,
  Community,
  CommunityMember,
  CommunityPost,
  ConnectListing,
  ConnectRequest,
  ConsoleSecurityConfig,
  ContentReport,
  Conversation,
  EntityId,
  EventParticipation,
  GalleryCommentRecord,
  GalleryItem,
  GalleryLike,
  ISODateString,
  Message,
  UserFollow,
  UserProfile,
  UserRole,
} from "@/types";
import { buildSeedAuditLogs, buildSeedReports } from "./v7-telemetry-seed";

export const V7_SEED_VERSION = "v7.5.0";

/** Canonical seeded RBAC role assignments for local demo accounts. */
export const SEED_DEFAULT_ROLE_BY_ID: Readonly<Record<string, UserRole>> = {
  u0: "admin",
  u2: "personnel",
  u3: "personnel",
};

/** Builds the default operations console vault security config (`mu-ops-2026`). */
export async function buildDefaultConsoleSecurityConfig(
  nowIso: ISODateString = new Date().toISOString(),
): Promise<ConsoleSecurityConfig> {
  const passwordHash = await hashPasscode(DEFAULT_CONSOLE_PASSCODE);
  return {
    passwordHash,
    passwordUpdatedAt: nowIso,
    updatedByUserId: "u0",
    sessionTimeoutMinutes: DEFAULT_CONSOLE_TIMEOUT_MINUTES,
    failedAttempts: 0,
    lockedUntil: null,
  };
}

/** Helper generating an ISO timestamp relative to `base` at a specific local hour/minute. */
function relDate(
  base: Date,
  dayOffset: number,
  hour: number,
  minute = 0,
): ISODateString {
  const d = new Date(base);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

/** Helper generating an ISO timestamp offset by minutes from `base`. */
function relMinutes(base: Date, minuteOffset: number): ISODateString {
  return new Date(base.getTime() + minuteOffset * 60_000).toISOString();
}

export interface V7SeedSnapshot {
  users: UserProfile[];
  galleryItems: GalleryItem[];
  communities: Community[];
  communityMembers: CommunityMember[];
  communityPosts: CommunityPost[];
  events: CampusEvent[];
  eventParticipations: EventParticipation[];
  connectListings: ConnectListing[];
  connectRequests: ConnectRequest[];
  conversations: Conversation[];
  messages: Message[];
  auditLogs: AuditLogEntry[];
  reports: ContentReport[];
  userFollows: UserFollow[];
  galleryLikes: GalleryLike[];
  galleryComments: GalleryCommentRecord[];
}

export interface V7DatabaseCounts {
  users: number;
  galleryItems: number;
  events: number;
  eventParticipations: number;
  communities: number;
  communityMembers: number;
  communityPosts: number;
  connectListings: number;
  connectRequests: number;
  conversations: number;
  messages: number;
  mediaBlobs: number;
  auditLogs: number;
  reports: number;
  systemSettings: number;
  userFollows: number;
  galleryLikes: number;
  galleryComments: number;
}

/**
 * Generates deterministic, realistic bilingual (TH/EN) Mahidol campus seed data
 * anchored relative to `now` so the Calendar & upcoming deadlines always feel alive.
 */
export function buildV7SeedData(now: Date = new Date()): V7SeedSnapshot {
  const createdBase = relDate(now, -30, 10, 0);

  // ==========================================================================
  // 1. Cross-Faculty Mahidol Students (18 profiles)
  // ==========================================================================
  const users: UserProfile[] = [
    {
      id: "u0",
      username: "tester",
      displayName: "Tester",
      email: "tester@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-students.webp",
      bio: "ICT ปี 1 ศาลายา ชอบตีแบด วาดสเก็ตช์ และหาเพื่อนทำโปรเจกต์/แฮกกาธอนข้ามคณะ · Salaya student exploring sports, sketching, and campus tech builds.",
      faculty: "Information and Communication Technology",
      major: "Software Engineering",
      year: 1,
      interests: [
        "Badminton",
        "Sketching",
        "Web Development",
        "Board Games",
        "Hackathons",
      ],
      skills: ["TypeScript", "React", "Next.js", "Figma", "Python"],
      openTo: ["hangouts", "sports", "hobbies", "projects", "hackathons"],
      socialLinks: {
        instagram: "@tester.salaya",
        line: "tester_mu",
        github: "tester-mu",
      },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: relDate(now, -1, 14, 0),
    },
    {
      id: "u1",
      username: "pimchanok.s",
      displayName: "Pimchanok Srisuwan (พิม)",
      email: "pimchanok.s@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-design.webp",
      bio: "MUIC Communication Design ชอบวาดสีน้ำ ถ่ายฟิล์ม และออกแบบ UI/UX ให้ทีมแข่ง · Always down for sunset sketch walks at Prince Mahidol Hall.",
      faculty: "Mahidol University International College (MUIC)",
      major: "Communication Design",
      year: 3,
      interests: ["Art & Drawing", "Film Photography", "UI/UX Design", "Cafe Hopping"],
      skills: ["Figma", "Illustration", "Brand Design", "Prototyping"],
      openTo: ["hobbies", "hangouts", "competitions", "projects"],
      socialLinks: { instagram: "@pim.sketches", portfolio: "https://pim-design.example.com" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u2",
      username: "nattapong.w",
      displayName: "Nattapong Wongsa (นัท)",
      email: "nattapong.w@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-programming.webp",
      bio: "วิศวะคอมฯ ศาลายา ตีแบดเย็นอังคาร-พฤหัส และชอบลุย Hackathon ด้าน AI & IoT",
      faculty: "Engineering",
      major: "Computer Engineering",
      year: 3,
      interests: ["Badminton", "Artificial Intelligence", "IoT", "Board Games"],
      skills: ["Python", "PyTorch", "Node.js", "C++", "Arduino"],
      openTo: ["sports", "hackathons", "competitions", "research"],
      socialLinks: { instagram: "@nut.ce", github: "nattapong-w" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u3",
      username: "sirinya.k",
      displayName: "Sirinya Kanjana (มิ้นท์)",
      email: "sirinya.k@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-ai-data.webp",
      bio: "คณะวิทย์ฯ Data & Bioinfo ชอบวิ่งรอบมหิดลตอนเย็น และหาเพื่อนติว Python / Data Viz",
      faculty: "Science",
      major: "Applied Mathematics",
      year: 2,
      interests: ["Running", "Data Science", "Coffee & Study", "Board Games"],
      skills: ["Python", "SQL", "Data Analysis", "R"],
      openTo: ["sports", "study_groups", "research", "competitions"],
      socialLinks: { instagram: "@mint.runs" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u4",
      username: "kritsada.b",
      displayName: "Kritsada Boonmee (กฤต)",
      email: "kritsada.b@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-pitching.webp",
      bio: "MUIC Finance & Business ชอบแข่ง Case Competition และจัดคืนเล่นบอร์ดเกม Avalon / Catan ที่ MLC",
      faculty: "Mahidol University International College (MUIC)",
      major: "Business Economics",
      year: 4,
      interests: ["Board Games", "Startup Pitching", "Case Competitions", "Travel"],
      skills: ["Pitching", "Business Strategy", "Financial Modeling", "Public Speaking"],
      openTo: ["hangouts", "competitions", "projects"],
      socialLinks: { instagram: "@krit.muic", linkedin: "https://linkedin.com/in/kritsada-mu" },
      preferredLocale: "en",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u5",
      username: "nicha.p",
      displayName: "Nicha Preecha (ณิชา)",
      email: "nicha.p@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-marketing.webp",
      bio: "ศิลปศาสตร์ เอกภาษาอังกฤษ-ญี่ปุ่น ชอบนั่งคาเฟ่แถวประตู 4 วาดรูปดิจิทัล และเล่น Valorant ชิลล์ๆ",
      faculty: "Liberal Arts",
      major: "English",
      year: 2,
      interests: ["Gaming", "Art & Drawing", "Japanese", "Cafe Hopping"],
      skills: ["Copywriting", "Presentation", "Digital Art", "Social Media"],
      openTo: ["hangouts", "hobbies", "study_groups"],
      socialLinks: { instagram: "@nicha.doodles" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u6",
      username: "tawan.ph",
      displayName: "Tawan Phromdee (ตะวัน)",
      email: "tawan.ph@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-collaboration.webp",
      bio: "วิทยาลัยดุริยางคศิลป์ เล่นกีตาร์โปร่งกับเปียโน ชวนแจมดนตรีริมสระศาลายาได้ทุกเย็นวันศุกร์",
      faculty: "College of Music",
      major: "Music Technology",
      year: 3,
      interests: ["Acoustic Music", "Audio Production", "Film", "Cafe Hopping"],
      skills: ["Guitar", "Ableton Live", "Sound Design", "Video Editing"],
      openTo: ["hobbies", "hangouts", "projects"],
      socialLinks: { instagram: "@tawan.acoustic" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u7",
      username: "kanya.t",
      displayName: "Kanya Theerakul (กันยา)",
      email: "kanya.t@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-robotics.webp",
      bio: "เภสัชศาสตร์ ปี 4 สนใจ HealthTech & Digital Health ชอบตีแบดคลายเครียดหลังแล็บ",
      faculty: "Pharmacy",
      major: "Pharmaceutical Sciences",
      year: 4,
      interests: ["Badminton", "HealthTech", "Wellness", "Reading"],
      skills: ["Healthcare Domain", "Research", "Public Speaking"],
      openTo: ["sports", "competitions", "research", "hackathons"],
      socialLinks: { instagram: "@kanya.rx" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u8",
      username: "punnawat.j",
      displayName: "Punnawat Jirawat (ปัน)",
      email: "punnawat.j@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-programming.webp",
      bio: "ICT ปี 2 Full-Stack & Mobile Dev ชอบเล่น RoV / Valorant หลังสอบ และสร้างเว็บแอปช่วยนักศึกษา",
      faculty: "Information and Communication Technology",
      major: "Computer Science",
      year: 2,
      interests: ["Web Development", "Gaming", "Hackathons", "Badminton"],
      skills: ["TypeScript", "Next.js", "Flutter", "PostgreSQL"],
      openTo: ["hobbies", "hackathons", "projects"],
      socialLinks: { github: "punnawat-j", instagram: "@pun.dev" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u9",
      username: "sasithorn.n",
      displayName: "Sasithorn Narin (พลอย)",
      email: "sasithorn.n@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-design.webp",
      bio: "เทคนิคการแพทย์ ปี 3 รักการถ่ายภาพฟิล์ม 35mm และอยากร่วมทีม Health Innovation ข้ามคณะ",
      faculty: "Medical Technology",
      major: "Medical Technology",
      year: 3,
      interests: ["Film Photography", "Travel", "HealthTech", "Cafe Hopping"],
      skills: ["Lightroom", "Clinical Research", "Storytelling"],
      openTo: ["hobbies", "hangouts", "competitions"],
      socialLinks: { instagram: "@ploy.35mm" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u10",
      username: "anan.r",
      displayName: "Anan Rattanakul (อนันต์)",
      email: "anan.r@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-robotics.webp",
      bio: "วิศวกรรมชีวการแพทย์ ปี 3 ลุยโปรเจกต์หุ่นยนต์กับ AI ทางการแพทย์ ยามว่างวิ่ง 5K ที่ศาลายา",
      faculty: "Engineering",
      major: "Biomedical Engineering",
      year: 3,
      interests: ["Robotics", "Running", "Artificial Intelligence", "Badminton"],
      skills: ["ROS", "Python", "CAD", "Embedded Systems"],
      openTo: ["sports", "research", "hackathons", "projects"],
      socialLinks: { github: "anan-bme" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u11",
      username: "chanya.l",
      displayName: "Chanya Lim (ชัญญา)",
      email: "chanya.l@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-students.webp",
      bio: "พยาบาลศาสตร์ ปี 2 ชอบจัดกลุ่มอ่านหนังสือช่วงใกล้สอบ และชอบเล่นบอร์ดเกมสายปาร์ตี้",
      faculty: "Nursing",
      major: "Nursing Science",
      year: 2,
      interests: ["Board Games", "Study Groups", "Volunteer", "Cafe Hopping"],
      skills: ["Event Coordination", "Healthcare Domain", "Communication"],
      openTo: ["hangouts", "study_groups", "hobbies"],
      socialLinks: { instagram: "@chanya.ns" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u12",
      username: "danai.v",
      displayName: "Danai Vong (ดนัย)",
      email: "danai.v@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-ai-data.webp",
      bio: "สิ่งแวดล้อมและทรัพยากรศาสตร์ ปี 3 ชอบเดินป่า ถ่ายภาพธรรมชาติ และทำโปรเจกต์ Green Campus",
      faculty: "Environment and Resource Studies",
      major: "Environmental Science",
      year: 3,
      interests: ["Travel", "Film Photography", "Sustainability", "Running"],
      skills: ["GIS", "Data Analysis", "Project Management"],
      openTo: ["sports", "hobbies", "projects", "competitions"],
      socialLinks: { instagram: "@danai.green" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u13",
      username: "maya.chen",
      displayName: "Maya Chen",
      email: "maya.chen@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-marketing.webp",
      bio: "MUIC Computer Science exchange/international student looking for badminton rallies, Thai food spots, and hackathon teams!",
      faculty: "Mahidol University International College (MUIC)",
      major: "Computer Science",
      year: 2,
      interests: ["Badminton", "Web Development", "Travel", "Board Games"],
      skills: ["React", "TypeScript", "UI Design", "Machine Learning"],
      openTo: ["hangouts", "sports", "hackathons", "projects"],
      socialLinks: { instagram: "@mayachen.bkk", github: "mayachen-dev" },
      preferredLocale: "en",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u14",
      username: "parinya.m",
      displayName: "Parinya Maneerat (ปริญ)",
      email: "parinya.m@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-collaboration.webp",
      bio: "สังคมศาสตร์และมนุษยศาสตร์ ปี 2 ชอบทำหนังสั้น ตัดต่อวิดีโอ และจัดกิจกรรมอาสา",
      faculty: "Social Sciences and Humanities",
      major: "Media & Society",
      year: 2,
      interests: ["Film Photography", "Acoustic Music", "Volunteer", "Gaming"],
      skills: ["Video Editing", "Storytelling", "Marketing"],
      openTo: ["hangouts", "hobbies", "projects"],
      socialLinks: { instagram: "@parin.frames" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u15",
      username: "khao.pt",
      displayName: "Khaopun Suksawat (ข้าวปุ้น)",
      email: "khaopun.s@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-students.webp",
      bio: "กายภาพบำบัด ปี 3 สายวิ่ง สายแบด และชอบแลกเปลี่ยนเรื่องออกกำลังกายแบบไม่บาดเจ็บ",
      faculty: "Physical Therapy",
      major: "Physical Therapy",
      year: 3,
      interests: ["Running", "Badminton", "Wellness", "Travel"],
      skills: ["Sports Rehab", "Team Leadership", "Public Speaking"],
      openTo: ["sports", "hangouts", "projects"],
      socialLinks: { instagram: "@khaopun.pt" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u16",
      username: "bank.dev",
      displayName: "Thanakorn S. (แบงค์)",
      email: "thanakorn.s@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-programming.webp",
      bio: "ICT ปี 4 Cybersecurity & Backend ชอบทำ CTF และเล่น RoV / Valorant ช่วงสุดสัปดาห์",
      faculty: "Information and Communication Technology",
      major: "Cybersecurity",
      year: 4,
      interests: ["Gaming", "Cybersecurity", "Web Development", "Startup Pitching"],
      skills: ["Go", "Docker", "Security Auditing", "Node.js"],
      openTo: ["hobbies", "competitions", "hackathons"],
      socialLinks: { github: "bank-sec" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
    {
      id: "u17",
      username: "fah.art",
      displayName: "Pattarawadee S. (ฟ้า)",
      email: "pattarawadee.s@student.mahidol.edu",
      avatarUrl: "/images/welcome/photo-design.webp",
      bio: "คณะวิทยาศาสตร์ ปี 1 ชอบวาดรูป Procreate เล่นบอร์ดเกม และกำลังหาเพื่อนใหม่ข้ามคณะในศาลายา",
      faculty: "Science",
      major: "Biology",
      year: 1,
      interests: ["Art & Drawing", "Board Games", "Cafe Hopping", "Sketching"],
      skills: ["Illustration", "Graphic Design", "Biology"],
      openTo: ["hangouts", "hobbies", "study_groups"],
      socialLinks: { instagram: "@fah.procreate" },
      preferredLocale: "th",
      createdAt: createdBase,
      updatedAt: createdBase,
    },
  ];

  // ==========================================================================
  // 2. Visual Profile Gallery Items (16 items — Instagram-style showcase)
  // ==========================================================================
  const galleryItems: GalleryItem[] = [
    {
      id: "g1",
      userId: "u0",
      imageUrl: "/images/welcome/photo-collaboration.webp",
      caption: "ซ้อมตีแบด + นั่งคุยไอเดียโปรเจกต์กับเพื่อนข้ามคณะที่ศาลายา",
      tags: ["salaya", "friends", "campus"],
      createdAt: relDate(now, -12, 18, 30),
      updatedAt: relDate(now, -12, 18, 30),
    },
    {
      id: "g2",
      userId: "u0",
      imageUrl: "/images/welcome/photo-programming.webp",
      caption: "Late-night Next.js prototype sprint before Friday demo.",
      tags: ["coding", "hackathon", "ict"],
      createdAt: relDate(now, -8, 22, 15),
      updatedAt: relDate(now, -8, 22, 15),
    },
    {
      id: "g3",
      userId: "u0",
      imageUrl: "/images/welcome/photo-design.webp",
      caption: "Weekend watercolor & UI wireframe notebook at MLC.",
      tags: ["sketching", "design", "mlc"],
      createdAt: relDate(now, -5, 16, 0),
      updatedAt: relDate(now, -5, 16, 0),
    },
    {
      id: "g4",
      userId: "u0",
      imageUrl: "/images/welcome/photo-students.webp",
      caption: "Evening hangout with the Salaya badminton & board game crew!",
      tags: ["badminton", "casual", "salaya"],
      createdAt: relDate(now, -2, 19, 45),
      updatedAt: relDate(now, -2, 19, 45),
    },
    {
      id: "g5",
      userId: "u1",
      imageUrl: "/images/welcome/graphic-design.webp",
      caption: "Poster study inspired by Prince Mahidol Hall architecture.",
      tags: ["art", "poster", "salaya"],
      createdAt: relDate(now, -10, 15, 0),
      updatedAt: relDate(now, -10, 15, 0),
    },
    {
      id: "g6",
      userId: "u1",
      imageUrl: "/images/welcome/photo-design.webp",
      caption: "Sunset plein-air sketching session with the Art Jam group.",
      tags: ["sketching", "watercolor", "community"],
      createdAt: relDate(now, -4, 17, 40),
      updatedAt: relDate(now, -4, 17, 40),
    },
    {
      id: "g7",
      userId: "u2",
      imageUrl: "/images/welcome/robotics.webp",
      caption: "Testing our sensor rig for the Smart Salaya IoT build.",
      tags: ["iot", "engineering", "prototype"],
      createdAt: relDate(now, -9, 14, 0),
      updatedAt: relDate(now, -9, 14, 0),
    },
    {
      id: "g8",
      userId: "u2",
      imageUrl: "/images/welcome/ai-data.webp",
      caption: "Weekend AI Hackathon prep notes & model benchmarks.",
      tags: ["ai", "hackathon", "python"],
      createdAt: relDate(now, -3, 20, 0),
      updatedAt: relDate(now, -3, 20, 0),
    },
    {
      id: "g9",
      userId: "u4",
      imageUrl: "/images/welcome/photo-pitching.webp",
      caption: "Pitch deck rehearsal with our cross-faculty startup team.",
      tags: ["pitching", "startup", "muic"],
      createdAt: relDate(now, -7, 16, 30),
      updatedAt: relDate(now, -7, 16, 30),
    },
    {
      id: "g10",
      userId: "u4",
      imageUrl: "/images/welcome/business.webp",
      caption: "Friday Catan + Avalon table at MLC — 8 players strong!",
      tags: ["boardgames", "mlc", "chill"],
      createdAt: relDate(now, -2, 21, 0),
      updatedAt: relDate(now, -2, 21, 0),
    },
    {
      id: "g11",
      userId: "u6",
      imageUrl: "/images/welcome/video-production.webp",
      caption: "Acoustic mic check before Friday evening lakeside jam.",
      tags: ["music", "acoustic", "salaya"],
      createdAt: relDate(now, -6, 18, 0),
      updatedAt: relDate(now, -6, 18, 0),
    },
    {
      id: "g12",
      userId: "u9",
      imageUrl: "/images/welcome/photo-marketing.webp",
      caption: "Golden hour Kodak Gold 200 walk around Salaya campus.",
      tags: ["film", "35mm", "photography"],
      createdAt: relDate(now, -5, 17, 20),
      updatedAt: relDate(now, -5, 17, 20),
    },
    {
      id: "g13",
      userId: "u10",
      imageUrl: "/images/welcome/photo-robotics.webp",
      caption: "Biomedical Robotics Lab open demo day!",
      tags: ["robotics", "bme", "demo"],
      createdAt: relDate(now, -4, 13, 30),
      updatedAt: relDate(now, -4, 13, 30),
    },
    {
      id: "g14",
      userId: "u13",
      imageUrl: "/images/welcome/photo-programming.webp",
      caption: "First semester building apps with new Mahidol friends!",
      tags: ["muic", "coding", "friends"],
      createdAt: relDate(now, -3, 15, 10),
      updatedAt: relDate(now, -3, 15, 10),
    },
    {
      id: "g15",
      userId: "u17",
      imageUrl: "/images/welcome/graphic-design.webp",
      caption: "วาดคาแรกเตอร์ศาลายาตอนพักเที่ยงที่โรงอาหารกลาง",
      tags: ["procreate", "illustration", "art"],
      createdAt: relDate(now, -1, 12, 45),
      updatedAt: relDate(now, -1, 12, 45),
    },
    {
      id: "g16",
      userId: "u15",
      imageUrl: "/images/welcome/photo-students.webp",
      caption: "Post-run cooldown stretch with the Salaya 5K squad.",
      tags: ["running", "5k", "salaya"],
      createdAt: relDate(now, -1, 19, 0),
      updatedAt: relDate(now, -1, 19, 0),
    },
  ];

  // ==========================================================================
  // 3. Cross-Faculty Interest Communities (8 groups) + Members + Posts
  // ==========================================================================
  const communityMemberMap: Record<EntityId, Array<{ userId: EntityId; role: "member" | "moderator" }>> = {
    c1: [
      { userId: "u2", role: "moderator" },
      { userId: "u0", role: "member" },
      { userId: "u7", role: "member" },
      { userId: "u8", role: "member" },
      { userId: "u10", role: "member" },
      { userId: "u13", role: "member" },
      { userId: "u15", role: "member" },
    ],
    c2: [
      { userId: "u1", role: "moderator" },
      { userId: "u0", role: "member" },
      { userId: "u5", role: "member" },
      { userId: "u9", role: "member" },
      { userId: "u17", role: "member" },
    ],
    c3: [
      { userId: "u4", role: "moderator" },
      { userId: "u2", role: "member" },
      { userId: "u3", role: "member" },
      { userId: "u11", role: "member" },
      { userId: "u13", role: "member" },
      { userId: "u17", role: "member" },
    ],
    c4: [
      { userId: "u16", role: "moderator" },
      { userId: "u5", role: "member" },
      { userId: "u8", role: "member" },
      { userId: "u14", role: "member" },
    ],
    c5: [
      { userId: "u8", role: "moderator" },
      { userId: "u0", role: "member" },
      { userId: "u2", role: "member" },
      { userId: "u3", role: "member" },
      { userId: "u10", role: "member" },
      { userId: "u13", role: "member" },
      { userId: "u16", role: "member" },
    ],
    c6: [
      { userId: "u15", role: "moderator" },
      { userId: "u3", role: "member" },
      { userId: "u10", role: "member" },
      { userId: "u12", role: "member" },
    ],
    c7: [
      { userId: "u9", role: "moderator" },
      { userId: "u1", role: "member" },
      { userId: "u6", role: "member" },
      { userId: "u12", role: "member" },
      { userId: "u14", role: "member" },
    ],
    c8: [
      { userId: "u4", role: "moderator" },
      { userId: "u1", role: "member" },
      { userId: "u7", role: "member" },
      { userId: "u16", role: "member" },
    ],
  };

  const communities: Community[] = [
    {
      id: "c1",
      slug: "badminton-salaya",
      name: "Salaya Badminton Club · แบดมินตันศาลายา",
      description:
        "ตีแบดสายชิลล์และจับคู่ซ้อมทุกเย็นวันอังคาร/พฤหัส ที่ศูนย์กีฬา ม.มหิดล ศาลายา มือใหม่มาได้เลย ไม่ต้องมีคู่ล่วงหน้า",
      category: "sports",
      coverImageUrl: "/images/welcome/photo-students.webp",
      memberCount: communityMemberMap.c1.length,
      tags: ["Badminton", "Salaya", "Beginner Friendly", "Sports"],
      createdAt: createdBase,
      updatedAt: relDate(now, -2, 18, 0),
    },
    {
      id: "c2",
      slug: "salaya-art-sketch",
      name: "Salaya Art & Sketch Jam · วาดรูปศาลายา",
      description:
        "Cross-faculty sketching, watercolor, Procreate, and casual sunset drawing sessions around Prince Mahidol Hall and MLC.",
      category: "art_design",
      coverImageUrl: "/images/welcome/photo-design.webp",
      memberCount: communityMemberMap.c2.length,
      tags: ["Drawing", "Sketching", "Procreate", "Art Jam"],
      createdAt: createdBase,
      updatedAt: relDate(now, -2, 15, 0),
    },
    {
      id: "c3",
      slug: "mu-boardgames-chill",
      name: "MU Board Games Chill Night",
      description:
        "รวมตัวเล่น Catan, Avalon, Coup, Splendor และเกมปาร์ตี้ทุกคืนวันพุธ/ศุกร์ที่ MLC ไม่ต้องรู้จักใครมาก่อนก็จอยโต๊ะได้",
      category: "gaming",
      coverImageUrl: "/images/welcome/business.webp",
      memberCount: communityMemberMap.c3.length,
      tags: ["Board Games", "MLC", "Social", "Casual"],
      createdAt: createdBase,
      updatedAt: relDate(now, -1, 20, 0),
    },
    {
      id: "c4",
      slug: "mu-gaming-hub",
      name: "Mahidol Casual Gaming & Esports",
      description:
        "หาตี้ Valorant, RoV, League, Monster Hunter และปาร์ตี้เกมชิลล์หลังเลิกเรียน รวมเกมเมอร์ทุกคณะในมหิดล",
      category: "gaming",
      coverImageUrl: "/images/welcome/photo-programming.webp",
      memberCount: communityMemberMap.c4.length,
      tags: ["Valorant", "RoV", "Gaming", "Discord"],
      createdAt: createdBase,
      updatedAt: relDate(now, -3, 21, 0),
    },
    {
      id: "c5",
      slug: "mu-tech-builders",
      name: "MU Tech & Code Builders",
      description:
        "Cross-faculty web, mobile, AI, and IoT builders collaborating on hackathons, weekend side projects, and study jams.",
      category: "tech_coding",
      coverImageUrl: "/images/welcome/ai-data.webp",
      memberCount: communityMemberMap.c5.length,
      tags: ["Coding", "AI", "Web Dev", "Hackathons"],
      createdAt: createdBase,
      updatedAt: relDate(now, -1, 14, 0),
    },
    {
      id: "c6",
      slug: "salaya-runners",
      name: "Salaya Evening Runners 5K",
      description:
        "วิ่งเย็นรอบศาลายาเพซสบาย 6:30–8:00 มีทั้งกลุ่มเดินเร็วและกลุ่มวิ่ง 5K พร้อมวอร์มอัปกับเพื่อนสายกายภาพฯ",
      category: "sports",
      coverImageUrl: "/images/welcome/photo-collaboration.webp",
      memberCount: communityMemberMap.c6.length,
      tags: ["Running", "5K", "Fitness", "Salaya"],
      createdAt: createdBase,
      updatedAt: relDate(now, -2, 17, 30),
    },
    {
      id: "c7",
      slug: "mu-photo-film",
      name: "Salaya Film & Street Photo Walk",
      description:
        "เดินถ่ายฟิล์ม 35mm กล้องดิจิทัล และแลกเปลี่ยนเทคนิคแต่งภาพ รอบมหิดล ศาลายา และคาเฟ่นครปฐม",
      category: "music_film",
      coverImageUrl: "/images/welcome/photo-marketing.webp",
      memberCount: communityMemberMap.c7.length,
      tags: ["Film", "Photography", "Walk", "Creative"],
      createdAt: createdBase,
      updatedAt: relDate(now, -4, 16, 0),
    },
    {
      id: "c8",
      slug: "mu-startup-pitch",
      name: "MU Startup & Pitch Circle",
      description:
        "Peer pitch practice, business case prep, and cross-faculty founder matching between MUIC, ICT, Engineering, and Health Sciences.",
      category: "entrepreneurship",
      coverImageUrl: "/images/welcome/photo-pitching.webp",
      memberCount: communityMemberMap.c8.length,
      tags: ["Startup", "Pitching", "Innovation", "Case Comp"],
      createdAt: createdBase,
      updatedAt: relDate(now, -3, 18, 0),
    },
  ];

  const communityMembers: CommunityMember[] = [];
  let memberSeq = 1;
  for (const [communityId, entries] of Object.entries(communityMemberMap)) {
    entries.forEach((entry, idx) => {
      const joinedAt = relDate(now, -(20 - idx), 11, 0);
      communityMembers.push({
        id: `cm${memberSeq++}`,
        communityId,
        userId: entry.userId,
        role: entry.role,
        joinedAt,
        createdAt: joinedAt,
        updatedAt: joinedAt,
      });
    });
  }

  const communityPosts: CommunityPost[] = [
    // c1: badminton-salaya
    {
      id: "cp1",
      communityId: "c1",
      authorId: "u2",
      title: "[Pinned] กติกาจองคอร์ทแบดศาลายา & แชร์ค่าลูกขนไก่ประจำสัปดาห์",
      content:
        "ทุกอังคารและพฤหัส 17:30–19:30 เราจองคอร์ท 3–4 ที่ Salaya Sports Complex ไว้ให้สมาชิกครับ แชร์ค่าลูกขนไก่คนละ 35–45 บาท มีไม้สำรองให้ยืม 3 อันสำหรับมือใหม่ ไม่ต้องกลัวโพสต์จมเพราะปักหมุดอัปเดตคอร์ทไว้กระทู้นี้ตลอดเทอม!",
      imageUrls: ["/images/welcome/photo-students.webp"],
      isPinned: true,
      likeCount: 24,
      commentCount: 9,
      createdAt: relDate(now, -14, 12, 0),
      updatedAt: relDate(now, -2, 12, 0),
    },
    {
      id: "cp2",
      communityId: "c1",
      authorId: "u13",
      title: "Anyone free for casual doubles warm-up before Tuesday session?",
      content:
        "I usually finish class at MUIC around 16:30 and head to the Sports Complex early. Happy to rally with beginners or intermediate players!",
      imageUrls: [],
      isPinned: false,
      likeCount: 11,
      commentCount: 4,
      createdAt: relDate(now, -2, 15, 20),
      updatedAt: relDate(now, -2, 15, 20),
    },
    {
      id: "cp3",
      communityId: "c1",
      authorId: "u7",
      title: "รีวิวร้านขึ้นเอ็นแบดใกล้หน้า ม.มหิดล ศาลายา",
      content:
        "เพิ่งไปขึ้นเอ็น BG66 Ultimax ที่ร้านแถวตลาดศาลายามา งานไวมาก ประมาณ 1 ชั่วโมงเสร็จ ใครอยากได้พิกัดคอมเมนต์ถามได้เลยค่ะ",
      imageUrls: [],
      isPinned: false,
      likeCount: 15,
      commentCount: 6,
      createdAt: relDate(now, -1, 11, 10),
      updatedAt: relDate(now, -1, 11, 10),
    },
    // c2: salaya-art-sketch
    {
      id: "cp4",
      communityId: "c2",
      authorId: "u1",
      title: "[Pinned] Monthly Sketch Prompts & Sunset Jam Spots around Salaya",
      content:
        "This month's casual prompts: 1) Prince Mahidol Hall at golden hour, 2) Favorite campus cat, 3) Study desk chaos. Bring any medium — sketchbook, iPad, watercolor, or pencil!",
      imageUrls: ["/images/welcome/graphic-design.webp"],
      isPinned: true,
      likeCount: 31,
      commentCount: 12,
      createdAt: relDate(now, -12, 16, 0),
      updatedAt: relDate(now, -3, 16, 0),
    },
    {
      id: "cp5",
      communityId: "c2",
      authorId: "u17",
      title: "แชร์บรัชสีไม้ใน Procreate ที่ใช้สเก็ตช์บรรยากาศในมอ",
      content:
        "ลองปรับ texture 6B Pencil ให้ฟีลเหมือนกระดาษหยาบ วาดต้นไม้รอบสระมหิดลแล้วละมุนมาก เดี๋ยวเอาไฟล์ไปแบ่งในรอบ Sunset Sketch อาทิตย์นี้ค่ะ",
      imageUrls: ["/images/welcome/photo-design.webp"],
      isPinned: false,
      likeCount: 18,
      commentCount: 5,
      createdAt: relDate(now, -2, 13, 45),
      updatedAt: relDate(now, -2, 13, 45),
    },
    // c3: mu-boardgames-chill
    {
      id: "cp6",
      communityId: "c3",
      authorId: "u4",
      title: "[Pinned] คลังบอร์ดเกมที่กลุ่มมี & วิธีลงชื่อโต๊ะทุกคืนวันศุกร์",
      content:
        "เกมประจำโต๊ะตอนนี้มี Catan, Avalon, Splendor, Dixit, Code Names และ Heat ครับ ใครมีเกมอยากหิ้วมาแจมลงชื่อในกระทู้นี้ได้เลย มือใหม่มีคนสอนกติกาให้ก่อนเล่นทุกครั้ง",
      imageUrls: ["/images/welcome/business.webp"],
      isPinned: true,
      likeCount: 27,
      commentCount: 10,
      createdAt: relDate(now, -10, 19, 0),
      updatedAt: relDate(now, -1, 19, 0),
    },
    {
      id: "cp7",
      communityId: "c3",
      authorId: "u11",
      title: "โหวตเกมหลักรอบค่ำวันศุกร์นี้ที่ MLC ชั้น 2",
      content:
        "รอบนี้อยากเปิด 2 โต๊ะคู่กัน โต๊ะแรกเป็นสายบลัฟ (Avalon / Secret Hitler) โต๊ะสองสายวางแผนเบาๆ (Splendor / Azul) ใครถนัดโต๊ะไหนคอมเมนต์ไว้เลย!",
      imageUrls: [],
      isPinned: false,
      likeCount: 14,
      commentCount: 7,
      createdAt: relDate(now, -1, 14, 0),
      updatedAt: relDate(now, -1, 14, 0),
    },
    // c4: mu-gaming-hub
    {
      id: "cp8",
      communityId: "c4",
      authorId: "u16",
      title: "[Pinned] ช่องรวม Riot ID / RoV & กฎเล่นตี้สายชิลล์ไม่หัวร้อน",
      content:
        "กลุ่มนี้เน้นเล่นสนุกหลังเลิกเรียนและหาเพื่อนต่างคณะครับ ห้าม toxic ในห้องแชต ใครอยากลงชื่อหาตี้ลงแรงก์หรือเล่น Unrated แปะเวลาที่สะดวกไว้ได้เลย",
      imageUrls: [],
      isPinned: true,
      likeCount: 22,
      commentCount: 11,
      createdAt: relDate(now, -11, 21, 0),
      updatedAt: relDate(now, -3, 21, 0),
    },
    {
      id: "cp9",
      communityId: "c4",
      authorId: "u5",
      title: "คืนนี้ 3 ทุ่มมีใครว่างลง Valorant Swiftplay ชิลล์ๆ ไหมคะ",
      content:
        "เล่นขำๆ ฝึก Aim ไม่ซีเรียสแรงก์ ขาดอีก 2 คน ไมค์เปิดหรือไม่เปิดก็ได้ค่ะ",
      imageUrls: [],
      isPinned: false,
      likeCount: 9,
      commentCount: 4,
      createdAt: relDate(now, -1, 17, 0),
      updatedAt: relDate(now, -1, 17, 0),
    },
    // c5: mu-tech-builders
    {
      id: "cp10",
      communityId: "c5",
      authorId: "u8",
      title: "[Pinned] Upcoming Hackathons & Open-Source Starter Kits for Mahidol Students",
      content:
        "Keeping a clean pinned list of national & campus hackathons this semester plus our Next.js + FastAPI starter templates so cross-faculty teams can ship faster.",
      imageUrls: ["/images/welcome/ai-data.webp"],
      isPinned: true,
      likeCount: 36,
      commentCount: 14,
      createdAt: relDate(now, -13, 10, 0),
      updatedAt: relDate(now, -1, 10, 0),
    },
    {
      id: "cp11",
      communityId: "c5",
      authorId: "u3",
      title: "สรุปโน้ต Python Data Viz & Pandas จาก Study Group สัปดาห์ที่แล้ว",
      content:
        "อัปโหลดโน้ตสรุปการคลีนข้อมูลสาธารณสุขเบื้องต้นและการพล็อตกราฟด้วย Plotly ให้เพื่อนๆ ที่ไม่ได้เข้าเมื่อวันพุธครับ",
      imageUrls: [],
      isPinned: false,
      likeCount: 19,
      commentCount: 5,
      createdAt: relDate(now, -3, 16, 30),
      updatedAt: relDate(now, -3, 16, 30),
    },
    {
      id: "cp12",
      communityId: "c5",
      authorId: "u10",
      title: "Demo day recap: Smart Salaya Shuttle Tracker prototype",
      content:
        "Thanks to everyone from ICT, Engineering, and MUIC who gave UX feedback at the showcase! Looking for 1 more Flutter helper for Phase 2.",
      imageUrls: ["/images/welcome/robotics.webp"],
      isPinned: false,
      likeCount: 21,
      commentCount: 6,
      createdAt: relDate(now, -1, 19, 15),
      updatedAt: relDate(now, -1, 19, 15),
    },
    // c6: salaya-runners
    {
      id: "cp13",
      communityId: "c6",
      authorId: "u15",
      title: "[Pinned] เส้นทางวิ่ง 3K / 5K รอบศาลายา & ตารางยืดเหยียดกันเจ็บ",
      content:
        "จุดนัดพบหน้า MLC ทุกเย็นจันทร์/พุธ/เสาร์ 17:30 น. มีกลุ่ม Pace 6:30 และกลุ่มวิ่งสลับเดินสำหรับคนที่เพิ่งเริ่มวิ่ง 5K ครับ",
      imageUrls: [],
      isPinned: true,
      likeCount: 17,
      commentCount: 6,
      createdAt: relDate(now, -9, 17, 0),
      updatedAt: relDate(now, -2, 17, 0),
    },
    {
      id: "cp14",
      communityId: "c6",
      authorId: "u12",
      title: "เสาร์นี้วิ่งจบแล้วไปกินน้ำเต้าหู้หน้าประตู 4 กันไหมครับ",
      content:
        "อากาศช่วงเย็นเริ่มดีแล้ว รอบเสาร์นี้ตั้งใจวิ่งชิลล์ 4 กิโลแล้วแวะเติมพลังกันครับ",
      imageUrls: [],
      isPinned: false,
      likeCount: 12,
      commentCount: 5,
      createdAt: relDate(now, -2, 18, 40),
      updatedAt: relDate(now, -2, 18, 40),
    },
    // c7: mu-photo-film
    {
      id: "cp15",
      communityId: "c7",
      authorId: "u9",
      title: "[Pinned] ร้านล้างสแกนฟิล์มแนะนำ + ปฏิทิน Photo Walk ประจำเดือน",
      content:
        "รวมพิกัดร้านล้างฟิล์มราคาดีสำหรับนักศึกษาและธีม Photo Walk เดือนนี้: 'Salaya Shadows & Golden Reflections' มือถือหรือกล้องฟิล์มก็มาร่วมเดินได้ค่ะ",
      imageUrls: ["/images/welcome/photo-marketing.webp"],
      isPinned: true,
      likeCount: 25,
      commentCount: 8,
      createdAt: relDate(now, -10, 15, 0),
      updatedAt: relDate(now, -2, 15, 0),
    },
    {
      id: "cp16",
      communityId: "c7",
      authorId: "u14",
      title: "ชวนเดินถ่าย Street รอบสถานีรถไฟศาลายาเย็นวันอาทิตย์",
      content:
        "แสงช่วง 16:30–18:00 ตรงทางข้ามรถไฟศาลายาสวยมาก ใครอยากไปถ่ายด้วยกันลงชื่อในอีเวนต์หรือทักในนี้ได้เลยครับ",
      imageUrls: [],
      isPinned: false,
      likeCount: 13,
      commentCount: 3,
      createdAt: relDate(now, -1, 13, 0),
      updatedAt: relDate(now, -1, 13, 0),
    },
    // c8: mu-startup-pitch
    {
      id: "cp17",
      communityId: "c8",
      authorId: "u4",
      title: "[Pinned] 5-Minute Pitch Deck Checklist for Cross-Faculty Teams",
      content:
        "Problem clarity, Mahidol domain edge, realistic unit economics, and a crisp 2-minute demo. Drop your draft slides here before Thursday office hours for friendly peer feedback.",
      imageUrls: ["/images/welcome/photo-pitching.webp"],
      isPinned: true,
      likeCount: 29,
      commentCount: 7,
      createdAt: relDate(now, -11, 14, 0),
      updatedAt: relDate(now, -2, 14, 0),
    },
    {
      id: "cp18",
      communityId: "c8",
      authorId: "u7",
      title: "อยากหาสาย Tech + Design มาร่วมไอเดียแอปดูแลการใช้ยาผู้สูงอายุ",
      content:
        "มีโจทย์จริงจากการฝึกงานเภสัชฯ อยากลองปั้น Prototype ส่งเวทีนวัตกรรมนักศึกษาเดือนหน้าค่ะ",
      imageUrls: [],
      isPinned: false,
      likeCount: 16,
      commentCount: 6,
      createdAt: relDate(now, -2, 11, 20),
      updatedAt: relDate(now, -2, 11, 20),
    },
  ];

  // ==========================================================================
  // 4. Campus Events (19 events — 12 Casual / 7 Serious) & Participations
  //    Edge cases included:
  //    - 3 events clustered on Day +2, 2 events on Day +4
  //    - 1 FULL event (ev4: 8/8 going)
  //    - 2 ENDED past events (ev18, ev19)
  //    - 3 upcoming events where @tester (u0) is already `going` (ev1, ev3, ev13)
  // ==========================================================================
  const eventGoingMap: Record<EntityId, EntityId[]> = {
    ev1: ["u2", "u0", "u7", "u8", "u13", "u15"], // 6 / 16 (u0 going, linked to conv_ev1)
    ev2: ["u15", "u3", "u10", "u12"], // 4 / 25
    ev3: ["u1", "u0", "u5", "u9", "u17"], // 5 / 15 (u0 going, linked to conv_ev3)
    ev4: ["u4", "u2", "u3", "u5", "u11", "u13", "u14", "u17"], // 8 / 8 FULL!
    ev5: ["u16", "u5", "u8", "u14"], // 4 / 10
    ev6: ["u6", "u1", "u9", "u14"], // 4 / 20
    ev7: ["u5", "u1", "u11", "u17"], // 4 / 12
    ev8: ["u9", "u1", "u12", "u14"], // 4 / 15
    ev9: ["u2", "u7", "u13", "u15"], // 4 / 16
    ev10: ["u15", "u3", "u12"], // 3 / 30
    ev11: ["u4", "u11", "u17"], // 3 / 12
    ev12: ["u6", "u5", "u9"], // 3 / null (uncapped)
    ev13: ["u8", "u0", "u2", "u3", "u10", "u13"], // 6 / 30 (u0 going, serious)
    ev14: ["u4", "u1", "u7", "u16"], // 4 / 24
    ev15: ["u3", "u2", "u8", "u10"], // 4 / 20
    ev16: ["u1", "u8", "u13", "u17"], // 4 / 18
    ev17: ["u4", "u7", "u10", "u12"], // 4 / 40
    ev18: ["u2", "u0", "u7", "u15"], // ended past casual event
    ev19: ["u8", "u2", "u3", "u13"], // ended past serious event
  };

  const events: CampusEvent[] = [
    // --- Day +1 ---
    {
      id: "ev1",
      title: "Evening Badminton Rally · ตีแบดเย็นศาลายา",
      description:
        "ตีแบดคู่สายชิลล์สลับทีมทุกเกม เปิดรับทุกคณะและมือใหม่ มีไม้สำรองให้ยืม 3 อัน แชร์ค่าลูกขนไก่หน้างาน",
      mode: "casual",
      category: "sports",
      coverImageUrl: "/images/welcome/photo-students.webp",
      startAt: relDate(now, 1, 17, 30),
      endAt: relDate(now, 1, 19, 30),
      location: "Salaya Sports Complex (Courts 3–4)",
      facultyScope: "all",
      maxParticipants: 16,
      currentParticipantsCount: eventGoingMap.ev1.length,
      hostId: "u2",
      communityId: "c1",
      status: "upcoming",
      createdAt: relDate(now, -7, 10, 0),
      updatedAt: relDate(now, -1, 10, 0),
    },
    // --- Day +2 (Multi-event cluster: 3 events on the same day!) ---
    {
      id: "ev2",
      title: "Salaya Morning 5K Easy Run",
      description:
        "วิ่งเบาๆ 5 กิโลเมตรรอบแคมปัสศาลายา พร้อมวอร์มอัปกับเพื่อนกายภาพบำบัด ปิดท้ายด้วยน้ำเต้าหู้หน้าประตู 4",
      mode: "casual",
      category: "sports",
      coverImageUrl: "/images/welcome/photo-collaboration.webp",
      startAt: relDate(now, 2, 7, 0),
      endAt: relDate(now, 2, 8, 30),
      location: "MLC Front Plaza, Salaya",
      facultyScope: "all",
      maxParticipants: 25,
      currentParticipantsCount: eventGoingMap.ev2.length,
      hostId: "u15",
      communityId: "c6",
      status: "upcoming",
      createdAt: relDate(now, -6, 9, 0),
      updatedAt: relDate(now, -2, 9, 0),
    },
    {
      id: "ev3",
      title: "Sunset Sketching & Art Jam @ Prince Mahidol Hall Lawn",
      description:
        "ปูเสื่อนั่งวาดรูปสีน้ำ ดินสอ หรือ iPad ช่วงแสงเย็นหน้าหอประชุมมหิดลสิทธาคาร มาคนเดียวก็จอยได้เลย มีสมุดสเก็ตช์แบ่งให้ลอง",
      mode: "casual",
      category: "arts_music",
      coverImageUrl: "/images/welcome/photo-design.webp",
      startAt: relDate(now, 2, 16, 30),
      endAt: relDate(now, 2, 18, 30),
      location: "Prince Mahidol Hall Lawn, Salaya",
      facultyScope: "all",
      maxParticipants: 15,
      currentParticipantsCount: eventGoingMap.ev3.length,
      hostId: "u1",
      communityId: "c2",
      status: "upcoming",
      createdAt: relDate(now, -6, 14, 0),
      updatedAt: relDate(now, -1, 14, 0),
    },
    {
      id: "ev13",
      title: "Mahidol Cross-Faculty Hackathon Prep Night",
      description:
        "เตรียมทีมลงแข่ง Hackathon ปลายเดือน! แชร์โจทย์ HealthTech & Smart Campus, จับคู่สาย Dev + Design + Business และซ้อมแบ่งสโคป MVP",
      mode: "serious",
      category: "hackathon",
      coverImageUrl: "/images/welcome/photo-programming.webp",
      startAt: relDate(now, 2, 19, 0),
      endAt: relDate(now, 2, 21, 0),
      location: "ICT Building, Co-Working Room 204",
      facultyScope: "all",
      maxParticipants: 30,
      currentParticipantsCount: eventGoingMap.ev13.length,
      hostId: "u8",
      communityId: "c5",
      status: "upcoming",
      createdAt: relDate(now, -8, 12, 0),
      updatedAt: relDate(now, -1, 12, 0),
    },
    // --- Day +3 (FULL Event edge case!) ---
    {
      id: "ev4",
      title: "Board Games Chill Night @ MLC (Catan & Avalon)",
      description:
        "คืนวันศุกร์ผ่อนคลายกับบอร์ดเกม Catan, Avalon และ Splendor ที่โซน Learning Space ชั้น 2 มือใหม่สอนกติกาให้ตั้งแต่ต้น",
      mode: "casual",
      category: "gaming",
      coverImageUrl: "/images/welcome/business.webp",
      startAt: relDate(now, 3, 18, 0),
      endAt: relDate(now, 3, 21, 0),
      location: "Mahidol Learning Center (MLC) 2nd Floor",
      facultyScope: "all",
      maxParticipants: 8,
      currentParticipantsCount: eventGoingMap.ev4.length, // 8/8 FULL
      hostId: "u4",
      communityId: "c3",
      status: "upcoming",
      createdAt: relDate(now, -5, 16, 0),
      updatedAt: relDate(now, -1, 16, 0),
    },
    // --- Day +4 (2 events on the same day) ---
    {
      id: "ev8",
      title: "Salaya Film & Street Photo Walk",
      description:
        "เดินถ่ายฟิล์ม 35mm และกล้องดิจิทัลช่วง Golden Hour ตั้งแต่หอสมุดกลางไปจนถึงตลาดศาลายา แวะจิบกาแฟแลกรูปกันท้ายทริป",
      mode: "casual",
      category: "arts_music",
      coverImageUrl: "/images/welcome/photo-marketing.webp",
      startAt: relDate(now, 4, 16, 0),
      endAt: relDate(now, 4, 18, 30),
      location: "Central Library Main Steps -> Salaya Station",
      facultyScope: "all",
      maxParticipants: 15,
      currentParticipantsCount: eventGoingMap.ev8.length,
      hostId: "u9",
      communityId: "c7",
      status: "upcoming",
      createdAt: relDate(now, -5, 11, 0),
      updatedAt: relDate(now, -2, 11, 0),
    },
    {
      id: "ev5",
      title: "Valorant & RoV Casual 5-Stack Night",
      description:
        "รวมตี้เล่นขำๆ คืนวันเสาร์ ไม่หัวร้อน ไม่จำกัดแรงก์ เปิดห้อง Discord เล่นสลับตี้ทั้ง Valorant Swiftplay และ RoV",
      mode: "casual",
      category: "gaming",
      coverImageUrl: "/images/welcome/ai-data.webp",
      startAt: relDate(now, 4, 20, 30),
      endAt: relDate(now, 4, 23, 0),
      location: "Online (MU Gaming Hub Discord)",
      facultyScope: "all",
      maxParticipants: 10,
      currentParticipantsCount: eventGoingMap.ev5.length,
      hostId: "u16",
      communityId: "c4",
      status: "upcoming",
      createdAt: relDate(now, -4, 19, 0),
      updatedAt: relDate(now, -1, 19, 0),
    },
    // --- Day +5 ---
    {
      id: "ev6",
      title: "Lakeside Acoustic Jam Session · แจมดนตรีริมสระ",
      description:
        "พกกีตาร์ อูคูเลเล่ หรือมานั่งฟังเพลงชิลล์ๆ ริมสระน้ำศาลายา เปิดโอกาสให้เพื่อนทุกคณะมาร้องแจมกันแบบเป็นกันเอง",
      mode: "casual",
      category: "arts_music",
      coverImageUrl: "/images/welcome/video-production.webp",
      startAt: relDate(now, 5, 17, 30),
      endAt: relDate(now, 5, 19, 30),
      location: "Salaya Lakeside Pavilion",
      facultyScope: "all",
      maxParticipants: 20,
      currentParticipantsCount: eventGoingMap.ev6.length,
      hostId: "u6",
      communityId: "c7",
      status: "upcoming",
      createdAt: relDate(now, -5, 13, 0),
      updatedAt: relDate(now, -2, 13, 0),
    },
    // --- Day +6 ---
    {
      id: "ev14",
      title: "Startup Pitch Deck Clinic & Storytelling Workshop",
      description:
        "เวิร์กช็อปปั้นสไลด์ Pitch 5 นาทีให้คมชัดสำหรับเวทีแข่งขันระดับมหาวิทยาลัย พร้อมซ้อม Q&A กับรุ่นพี่สาย Business และ Tech",
      mode: "serious",
      category: "workshop",
      coverImageUrl: "/images/welcome/photo-pitching.webp",
      startAt: relDate(now, 6, 17, 0),
      endAt: relDate(now, 6, 19, 30),
      location: "MUIC Aditayathorn Building, Room A302",
      facultyScope: "all",
      maxParticipants: 24,
      currentParticipantsCount: eventGoingMap.ev14.length,
      hostId: "u4",
      communityId: "c8",
      status: "upcoming",
      createdAt: relDate(now, -6, 15, 0),
      updatedAt: relDate(now, -2, 15, 0),
    },
    // --- Day +8 ---
    {
      id: "ev7",
      title: "Salaya Gate 4 Cafe Hopping & Study Buddy Meetup",
      description:
        "นัดนั่งอ่านหนังสือและชิมมัทฉะ/กาแฟร้านเด็ดแถวประตู 4 ศาลายา พกงานหรือแล็ปท็อปมานั่งทำงานข้างๆ กันแบบไม่เหงา",
      mode: "casual",
      category: "social",
      coverImageUrl: "/images/welcome/photo-students.webp",
      startAt: relDate(now, 8, 13, 30),
      endAt: relDate(now, 8, 16, 30),
      location: "Salaya Gate 4 Cafe Street",
      facultyScope: "all",
      maxParticipants: 12,
      currentParticipantsCount: eventGoingMap.ev7.length,
      hostId: "u5",
      status: "upcoming",
      createdAt: relDate(now, -4, 12, 0),
      updatedAt: relDate(now, -2, 12, 0),
    },
    // --- Day +10 ---
    {
      id: "ev15",
      title: "AI & Data Science Hands-On Study Group",
      description:
        "ตะลุยโจทย์ Classification และ Data Cleaning ด้วย Python & scikit-learn สำหรับเพื่อนสายวิทย์ฯ วิศวะ และ ICT ที่อยากเตรียมลง Kaggle",
      mode: "serious",
      category: "study_session",
      coverImageUrl: "/images/welcome/photo-ai-data.webp",
      startAt: relDate(now, 10, 17, 30),
      endAt: relDate(now, 10, 19, 30),
      location: "Faculty of Science, Lecture Room SC2-210",
      facultyScope: "all",
      maxParticipants: 20,
      currentParticipantsCount: eventGoingMap.ev15.length,
      hostId: "u3",
      communityId: "c5",
      status: "upcoming",
      createdAt: relDate(now, -5, 10, 0),
      updatedAt: relDate(now, -1, 10, 0),
    },
    // --- Day +12 ---
    {
      id: "ev9",
      title: "Mid-Month Salaya Badminton Mixed Doubles",
      description:
        "ตีแบดคู่ผสมแบบสุ่มคู่ทุก 2 เกม ได้ทำความรู้จักเพื่อนต่างคณะแน่นอน ทุกระดับฝีมือร่วมได้",
      mode: "casual",
      category: "sports",
      coverImageUrl: "/images/welcome/photo-collaboration.webp",
      startAt: relDate(now, 12, 18, 0),
      endAt: relDate(now, 12, 20, 0),
      location: "Salaya Sports Complex (Courts 1–2)",
      facultyScope: "all",
      maxParticipants: 16,
      currentParticipantsCount: eventGoingMap.ev9.length,
      hostId: "u2",
      communityId: "c1",
      status: "upcoming",
      createdAt: relDate(now, -3, 18, 0),
      updatedAt: relDate(now, -1, 18, 0),
    },
    // --- Day +14 ---
    {
      id: "ev16",
      title: "UX/UI Rapid Design Sprint: Campus Life Challenge",
      description:
        "Design Sprint 3 ชั่วโมงเต็ม จาก User Interview สู่ Interactive Figma Prototype พร้อมรับฟีดแบ็กจากเพื่อนสาย Design และ Developer",
      mode: "serious",
      category: "workshop",
      coverImageUrl: "/images/welcome/graphic-design.webp",
      startAt: relDate(now, 14, 13, 0),
      endAt: relDate(now, 14, 16, 0),
      location: "MLC Innovation Lab 301",
      facultyScope: "all",
      maxParticipants: 18,
      currentParticipantsCount: eventGoingMap.ev16.length,
      hostId: "u1",
      communityId: "c2",
      status: "upcoming",
      createdAt: relDate(now, -4, 15, 0),
      updatedAt: relDate(now, -1, 15, 0),
    },
    // --- Day +16 ---
    {
      id: "ev10",
      title: "Salaya Sunset 5K Fun Run & Stretch",
      description:
        "วิ่งเย็นรับลมรอบสวนมหิดล ระยะทาง 3K หรือ 5K เลือกกลุ่มตามเพซที่สบายใจ มีน้ำดื่มแชร์กันหน้างาน",
      mode: "casual",
      category: "sports",
      coverImageUrl: "/images/welcome/photo-students.webp",
      startAt: relDate(now, 16, 17, 30),
      endAt: relDate(now, 16, 19, 0),
      location: "Prince Mahidol Hall East Gate",
      facultyScope: "all",
      maxParticipants: 30,
      currentParticipantsCount: eventGoingMap.ev10.length,
      hostId: "u15",
      communityId: "c6",
      status: "upcoming",
      createdAt: relDate(now, -3, 12, 0),
      updatedAt: relDate(now, -1, 12, 0),
    },
    // --- Day +18 ---
    {
      id: "ev17",
      title: "National Student Innovation Contest — Team Info Session",
      description:
        "สรุปกติกา ไทม์ไลน์ และแนวทางจับทีมข้ามคณะเพื่อส่งผลงานเข้าประกวดเวทีนวัตกรรมนักศึกษาประจำปี (Health, Green Tech & EdTech)",
      mode: "serious",
      category: "competition",
      coverImageUrl: "/images/welcome/photo-robotics.webp",
      startAt: relDate(now, 18, 17, 0),
      endAt: relDate(now, 18, 19, 0),
      location: "Engineering Building 3, Auditorium",
      facultyScope: "all",
      maxParticipants: 40,
      currentParticipantsCount: eventGoingMap.ev17.length,
      hostId: "u4",
      communityId: "c8",
      status: "upcoming",
      createdAt: relDate(now, -5, 11, 0),
      updatedAt: relDate(now, -1, 11, 0),
    },
    // --- Day +20 ---
    {
      id: "ev11",
      title: "Weekend Strategy Board Games Marathon",
      description:
        "นัดเปิดกล่องเกมยาวช่วงบ่ายวันเสาร์ ทั้ง Wingspan, Terraforming Mars และ Brass พร้อมโต๊ะปาร์ตี้เกมเบาๆ สำหรับมือใหม่",
      mode: "casual",
      category: "gaming",
      coverImageUrl: "/images/welcome/business.webp",
      startAt: relDate(now, 20, 13, 0),
      endAt: relDate(now, 20, 17, 30),
      location: "MLC 2nd Floor Study Commons",
      facultyScope: "all",
      maxParticipants: 12,
      currentParticipantsCount: eventGoingMap.ev11.length,
      hostId: "u4",
      communityId: "c3",
      status: "upcoming",
      createdAt: relDate(now, -2, 16, 0),
      updatedAt: relDate(now, -1, 16, 0),
    },
    // --- Day +23 ---
    {
      id: "ev12",
      title: "Open Mic & Chill Acoustic Night",
      description:
        "เปิดพื้นที่ให้เพื่อนๆ มหิดลมาเล่นดนตรีอะคูสติก ร้องเพลง หรือมานั่งพักใจหลังสอบมิดเทอม ไม่จำกัดจำนวนผู้ร่วมงาน",
      mode: "casual",
      category: "arts_music",
      coverImageUrl: "/images/welcome/video-production.webp",
      startAt: relDate(now, 23, 18, 0),
      endAt: relDate(now, 23, 20, 30),
      location: "College of Music Lawn, Salaya",
      facultyScope: "all",
      maxParticipants: null,
      currentParticipantsCount: eventGoingMap.ev12.length,
      hostId: "u6",
      status: "upcoming",
      createdAt: relDate(now, -2, 14, 0),
      updatedAt: relDate(now, -1, 14, 0),
    },
    // --- Ended Past Events (Edge cases: Day -4 & Day -2) ---
    {
      id: "ev18",
      title: "Welcome Back Badminton Kickoff (Ended)",
      description:
        "รอบตีแบดเปิดเทอมศาลายา ขอบคุณเพื่อนๆ ทั้ง 4 คณะที่มาจอยกัน เจอกันใหม่รอบสัปดาห์หน้า!",
      mode: "casual",
      category: "sports",
      coverImageUrl: "/images/welcome/photo-students.webp",
      startAt: relDate(now, -4, 17, 30),
      endAt: relDate(now, -4, 19, 30),
      location: "Salaya Sports Complex (Court 2)",
      facultyScope: "all",
      maxParticipants: 16,
      currentParticipantsCount: eventGoingMap.ev18.length,
      hostId: "u2",
      communityId: "c1",
      status: "ended",
      createdAt: relDate(now, -14, 10, 0),
      updatedAt: relDate(now, -4, 20, 0),
    },
    {
      id: "ev19",
      title: "Intro to Next.js & TypeScript Build Night (Ended)",
      description:
        "Hands-on kickoff session building a student project starter kit with Next.js App Router and Tailwind CSS.",
      mode: "serious",
      category: "workshop",
      coverImageUrl: "/images/welcome/photo-programming.webp",
      startAt: relDate(now, -2, 18, 0),
      endAt: relDate(now, -2, 20, 30),
      location: "ICT Building, Lab 105",
      facultyScope: "all",
      maxParticipants: 25,
      currentParticipantsCount: eventGoingMap.ev19.length,
      hostId: "u8",
      communityId: "c5",
      status: "ended",
      createdAt: relDate(now, -12, 12, 0),
      updatedAt: relDate(now, -2, 21, 0),
    },
  ];

  const eventParticipations: EventParticipation[] = [];
  let partSeq = 1;
  for (const [eventId, userIds] of Object.entries(eventGoingMap)) {
    userIds.forEach((userId, idx) => {
      const joinedAt = relDate(now, -(5 - Math.min(idx, 4)), 12 + (idx % 5), 0);
      eventParticipations.push({
        id: `ep${partSeq++}`,
        eventId,
        userId,
        status: "going",
        joinedAt,
        createdAt: joinedAt,
        updatedAt: joinedAt,
      });
    });
  }
  // Also add one `interested` bookmark for @tester on ev14
  eventParticipations.push({
    id: `ep${partSeq++}`,
    eventId: "ev14",
    userId: "u0",
    status: "interested",
    joinedAt: relDate(now, -1, 15, 0),
    createdAt: relDate(now, -1, 15, 0),
    updatedAt: relDate(now, -1, 15, 0),
  });

  // ==========================================================================
  // 5. Connect Listings (15 dual-mode listings: 9 Casual / 6 Serious) & Requests
  //    Edge cases included:
  //    - cl10 authored by @tester (u0)
  //    - cl11 has a `pending` ConnectRequest from @tester (u0)
  //    - cl9 is `full` (4/4)
  //    - cl15 is `closed`
  // ==========================================================================
  const connectListings: ConnectListing[] = [
    // --- Casual (9 listings) ---
    {
      id: "cl1",
      mode: "casual",
      title: "หาคู่ตีแบดเย็นวันพฤหัส ศาลายา (มือใหม่–กลาง)",
      description:
        "จองคอร์ทที่ Salaya Sports Complex ไว้แล้ว 18:00–19:30 ขาดอีก 2 คนครบ 4 ตีคู่ชิลล์ๆ เน้นออกกำลังกายไม่กดดัน",
      category: "sports_fitness",
      authorId: "u2",
      skillsNeeded: ["Badminton"],
      workMode: "onsite",
      location: "Salaya Sports Complex",
      maxSlots: 4,
      filledSlots: 2,
      status: "open",
      createdAt: relDate(now, -3, 14, 0),
      updatedAt: relDate(now, -1, 14, 0),
    },
    {
      id: "cl2",
      mode: "casual",
      title: "Looking for Weekend Sketching & Watercolor Buddy",
      description:
        "Planning to sit around Prince Mahidol Hall or MLC cafe this Sunday afternoon to sketch. Open to any faculty and any skill level!",
      category: "art_creative",
      authorId: "u1",
      skillsNeeded: ["Sketching", "Illustration"],
      workMode: "onsite",
      location: "Prince Mahidol Hall / MLC",
      maxSlots: 4,
      filledSlots: 1,
      status: "open",
      createdAt: relDate(now, -2, 16, 20),
      updatedAt: relDate(now, -2, 16, 20),
    },
    {
      id: "cl3",
      mode: "casual",
      title: "เปิดโต๊ะบอร์ดเกม Catan + Coup วันพุธเย็นหลังเลิกเรียน",
      description:
        "หาเพื่อนเพิ่มอีก 2–3 คนมาเปิดกล่อง Catan ที่ MLC ชั้น 2 สอนเล่นให้ได้ครับ เล่นจบประมาณ 2 ทุ่ม",
      category: "board_games_gaming",
      authorId: "u4",
      skillsNeeded: ["Board Games"],
      workMode: "onsite",
      location: "MLC 2nd Floor",
      maxSlots: 5,
      filledSlots: 2,
      status: "open",
      createdAt: relDate(now, -2, 11, 30),
      updatedAt: relDate(now, -1, 11, 30),
    },
    {
      id: "cl4",
      mode: "casual",
      title: "หาเพื่อนอ่านหนังสือเงียบๆ คาเฟ่ประตู 4 (Body Doubling)",
      description:
        "ใกล้สอบแล้วอ่านคนเดียวหลุดโฟกัสง่าย อยากหาเพื่อน 2–3 คนมานั่งอ่านหนังสือเงียบๆ แบบ Pomodoro 50/10 แถวประตู 4 ศาลายาค่ะ",
      category: "study_buddy",
      authorId: "u11",
      skillsNeeded: ["Study Focus"],
      workMode: "onsite",
      location: "Cafe near Salaya Gate 4",
      maxSlots: 4,
      filledSlots: 2,
      status: "open",
      createdAt: relDate(now, -1, 10, 15),
      updatedAt: relDate(now, -1, 10, 15),
    },
    {
      id: "cl5",
      mode: "casual",
      title: "ตี้ Valorant / RoV สายชิลล์หลัง 3 ทุ่ม ไม่หัวร้อน",
      description:
        "เล่นสนุกๆ คลายเครียดหลังทำการบ้าน รับทุกตำแหน่ง ทุกคณะ แวะมาคุยเล่นใน Discord กันได้",
      category: "board_games_gaming",
      authorId: "u5",
      skillsNeeded: ["Valorant", "RoV"],
      workMode: "online",
      location: "Discord",
      maxSlots: 5,
      filledSlots: 3,
      status: "open",
      createdAt: relDate(now, -1, 20, 0),
      updatedAt: relDate(now, -1, 20, 0),
    },
    {
      id: "cl6",
      mode: "casual",
      title: "ชวนแจมกีตาร์โปร่ง + ร้องเพลงป๊อป/อินดี้ ริมสระศาลายา",
      description:
        "มีกีตาร์กับคาฮองแล้ว อยากชวนเพื่อนที่ร้องเพลงหรือเล่นเครื่องดนตรีเบาๆ มาแจมชิลล์ๆ เย็นวันศุกร์",
      category: "music_jam",
      authorId: "u6",
      skillsNeeded: ["Guitar", "Vocals"],
      workMode: "onsite",
      location: "Salaya Lakeside",
      maxSlots: 5,
      filledSlots: 2,
      status: "open",
      createdAt: relDate(now, -4, 17, 0),
      updatedAt: relDate(now, -2, 17, 0),
    },
    {
      id: "cl7",
      mode: "casual",
      title: "Day Trip ถ่ายฟิล์ม + ตะลุยของกินนครปฐมวันเสาร์",
      description:
        "นั่งรถไฟจากสถานีศาลายาไปองค์พระปฐมเจดีย์ ถ่ายภาพสตรีทและแวะคาเฟ่ กลับถึงศาลายาไม่เกิน 6 โมงเย็น",
      category: "travel_explore",
      authorId: "u9",
      skillsNeeded: ["Photography"],
      workMode: "onsite",
      location: "Salaya Train Station -> Nakhon Pathom",
      maxSlots: 6,
      filledSlots: 3,
      status: "open",
      createdAt: relDate(now, -3, 15, 0),
      updatedAt: relDate(now, -1, 15, 0),
    },
    {
      id: "cl8",
      mode: "casual",
      title: "Thai / English Language Exchange over Iced Matcha",
      description:
        "MUIC student wanting to practice conversational Thai while helping with English speaking or presentation prep!",
      category: "hangout_food",
      authorId: "u13",
      skillsNeeded: ["English", "Thai"],
      workMode: "hybrid",
      location: "MUIC Cafe / Zoom",
      maxSlots: 3,
      filledSlots: 1,
      status: "open",
      createdAt: relDate(now, -2, 13, 0),
      updatedAt: relDate(now, -2, 13, 0),
    },
    {
      id: "cl9",
      mode: "casual",
      title: "วิ่งเย็น 5K เพซ 7:00 รอบมหิดล (ครบกลุ่มแล้ว)",
      description:
        "กลุ่มวิ่งชิลล์รอบนี้ครบ 4 คนแล้วครับ เจอกันรอบหน้าใน Salaya Evening Runners นะครับ!",
      category: "sports_fitness",
      authorId: "u15",
      skillsNeeded: ["Running"],
      workMode: "onsite",
      location: "MLC Front Plaza",
      maxSlots: 4,
      filledSlots: 4,
      status: "full", // FULL edge case
      createdAt: relDate(now, -6, 17, 0),
      updatedAt: relDate(now, -2, 18, 0),
    },

    // --- Serious (6 listings) ---
    {
      id: "cl10",
      mode: "serious",
      title: "Salaya Campus Companion — Hackathon Team (Open Roles)",
      description:
        "กำลังฟอร์มทีมลงแข่ง Mahidol Campus Innovation Hackathon สร้างเว็บแอปช่วยนักศึกษาจัดการตารางกิจกรรมและหาเพื่อนข้ามคณะ ตอนนี้มีสาย Frontend/Next.js แล้ว กำลังหาสาย UX/UI และ Business Pitch มาร่วมทีม!",
      category: "hackathon",
      authorId: "u0", // Authored by @tester!
      rolesNeeded: ["UI/UX Designer", "Pitch & Strategy Lead"],
      skillsNeeded: ["Figma", "Pitching", "User Research"],
      workMode: "hybrid",
      location: "ICT Building / Discord",
      maxSlots: 4,
      filledSlots: 2,
      deadlineAt: relDate(now, 10, 23, 59),
      status: "open",
      createdAt: relDate(now, -3, 19, 0),
      updatedAt: relDate(now, -1, 19, 0),
    },
    {
      id: "cl11",
      mode: "serious",
      title: "HealthTech Med-Adherence App for National Innovation Contest",
      description:
        "ทีมข้ามคณะเภสัชฯ + วิศวะ กำลังสร้าง Prototype แอปช่วยเตือนกินยาและคัดกรองอาการเบื้องต้นสำหรับผู้สูงอายุ เปิดรับ Frontend/Mobile Developer และ UI Designer มาร่วมปั้นเดโมส่งประกวดครับ",
      category: "competition",
      authorId: "u7",
      rolesNeeded: ["Frontend Developer", "UI/UX Designer"],
      skillsNeeded: ["React", "TypeScript", "Figma", "Healthcare Domain"],
      workMode: "hybrid",
      location: "MLC / Online",
      maxSlots: 5,
      filledSlots: 3,
      deadlineAt: relDate(now, 14, 23, 59),
      status: "open",
      createdAt: relDate(now, -5, 11, 0),
      updatedAt: relDate(now, -1, 11, 0),
    },
    {
      id: "cl12",
      mode: "serious",
      title: "AI Medical Image Triage Mini-Research Team",
      description:
        "โปรเจกต์วิจัยเล็กๆ ร่วมกับเพื่อนสายเทคนิคการแพทย์และวิศวะชีวการแพทย์ ทำโมเดลช่วยคัดกรองภาพสไลด์เบื้องต้นด้วย PyTorch เพื่อส่งงาน Student Symposium",
      category: "research",
      authorId: "u10",
      rolesNeeded: ["ML Engineer", "Data Visualization Lead"],
      skillsNeeded: ["Python", "PyTorch", "Data Analysis"],
      workMode: "hybrid",
      location: "Engineering Building 3",
      maxSlots: 4,
      filledSlots: 2,
      deadlineAt: relDate(now, 16, 23, 59),
      status: "open",
      createdAt: relDate(now, -4, 15, 30),
      updatedAt: relDate(now, -1, 15, 30),
    },
    {
      id: "cl13",
      mode: "serious",
      title: "Green Salaya Carbon Footprint Dashboard Startup",
      description:
        "Looking for a Backend Developer and Marketing Storyteller to join our sustainability startup pitch for the upcoming regional accelerator.",
      category: "startup",
      authorId: "u12",
      rolesNeeded: ["Backend Developer", "Growth & Marketing"],
      skillsNeeded: ["Node.js", "PostgreSQL", "Marketing", "Pitching"],
      workMode: "hybrid",
      location: "Environment Faculty / Zoom",
      maxSlots: 4,
      filledSlots: 2,
      deadlineAt: relDate(now, 12, 23, 59),
      status: "open",
      createdAt: relDate(now, -4, 10, 0),
      updatedAt: relDate(now, -2, 10, 0),
    },
    {
      id: "cl14",
      mode: "serious",
      title: "ASEAN FinTech Case Competition — Cross-Faculty Squad",
      description:
        "เปิดรับสาย Tech Architecture หรือ UX มาร่วมกับทีม MUIC Business เพื่อทำโซลูชัน Financial Literacy สำหรับนักศึกษาอาเซียน",
      category: "competition",
      authorId: "u4",
      rolesNeeded: ["Product Designer", "Tech Advisor"],
      skillsNeeded: ["Figma", "Business Strategy", "Presentation"],
      workMode: "online",
      location: "Zoom / Figma",
      maxSlots: 4,
      filledSlots: 2,
      deadlineAt: relDate(now, 9, 23, 59),
      status: "open",
      createdAt: relDate(now, -2, 18, 0),
      updatedAt: relDate(now, -1, 18, 0),
    },
    {
      id: "cl15",
      mode: "serious",
      title: "Campus Shuttle Live Map Prototype (Closed)",
      description:
        "ปิดรับสมัครสมาชิกแล้วครับ ขอบคุณทุกคนที่สนใจ ติดตามเดโมได้ที่กลุ่ม MU Tech & Code Builders!",
      category: "project",
      authorId: "u8",
      rolesNeeded: ["Flutter Developer"],
      skillsNeeded: ["Flutter", "TypeScript"],
      workMode: "hybrid",
      location: "ICT Building",
      maxSlots: 4,
      filledSlots: 4,
      deadlineAt: relDate(now, -1, 23, 59),
      status: "closed", // CLOSED edge case
      createdAt: relDate(now, -15, 10, 0),
      updatedAt: relDate(now, -1, 12, 0),
    },
  ];

  const connectRequests: ConnectRequest[] = [
    // @tester (u0) already sent a pending request to cl11
    {
      id: "cr1",
      listingId: "cl11",
      requesterId: "u0",
      roleApplied: "Frontend Developer",
      message:
        "สวัสดีครับพี่กันยา ผมเรียน ICT ปี 1 ถนัด React/Next.js กับ TypeScript อยากช่วยทำหน้า Frontend Prototype สำหรับผู้สูงอายุครับ!",
      status: "pending",
      createdAt: relDate(now, -1, 16, 30),
      updatedAt: relDate(now, -1, 16, 30),
    },
    // u1 sent a pending request to @tester's listing cl10
    {
      id: "cr2",
      listingId: "cl10",
      requesterId: "u1",
      roleApplied: "UI/UX Designer",
      message:
        "Hi Tester! I do Communication Design at MUIC and would love to design the calendar & profile flows in Figma.",
      status: "pending",
      createdAt: relDate(now, -1, 18, 10),
      updatedAt: relDate(now, -1, 18, 10),
    },
    // Accepted request on cl1
    {
      id: "cr3",
      listingId: "cl1",
      requesterId: "u13",
      message: "Count me in for Thursday badminton doubles!",
      status: "accepted",
      createdAt: relDate(now, -2, 19, 0),
      updatedAt: relDate(now, -2, 19, 30),
    },
  ];

  // ==========================================================================
  // 6. Conversations (4 Direct + 2 Event Group) & Messages
  // ==========================================================================
  const conversations: Conversation[] = [
    {
      id: "conv_dm1",
      type: "direct",
      participantIds: ["u0", "u1"],
      lastMessageAt: relMinutes(now, -18),
      createdAt: relDate(now, -5, 14, 0),
      updatedAt: relMinutes(now, -18),
    },
    {
      id: "conv_dm2",
      type: "direct",
      participantIds: ["u0", "u2"],
      lastMessageAt: relMinutes(now, -75),
      createdAt: relDate(now, -6, 18, 0),
      updatedAt: relMinutes(now, -75),
    },
    {
      id: "conv_dm3",
      type: "direct",
      participantIds: ["u0", "u7"],
      lastMessageAt: relMinutes(now, -240),
      createdAt: relDate(now, -2, 16, 0),
      updatedAt: relMinutes(now, -240),
    },
    {
      id: "conv_dm4",
      type: "direct",
      participantIds: ["u0", "u13"],
      lastMessageAt: relDate(now, -1, 20, 15),
      createdAt: relDate(now, -4, 12, 0),
      updatedAt: relDate(now, -1, 20, 15),
    },
    {
      id: "conv_ev1",
      type: "event_group",
      title: "Evening Badminton Rally · ตีแบดเย็นศาลายา",
      referenceId: "ev1",
      participantIds: [...eventGoingMap.ev1],
      lastMessageAt: relMinutes(now, -42),
      createdAt: relDate(now, -7, 10, 5),
      updatedAt: relMinutes(now, -42),
    },
    {
      id: "conv_ev3",
      type: "event_group",
      title: "Sunset Sketching & Art Jam @ Prince Mahidol Hall",
      referenceId: "ev3",
      participantIds: [...eventGoingMap.ev3],
      lastMessageAt: relMinutes(now, -135),
      createdAt: relDate(now, -6, 14, 5),
      updatedAt: relMinutes(now, -135),
    },
  ];

  const messages: Message[] = [
    // conv_dm1 (u0 <-> u1: has UNREAD message from u1)
    {
      id: "m1",
      conversationId: "conv_dm1",
      senderId: "u0",
      content: "สวัสดีครับพี่พิม อาทิตย์นี้รอบ Sunset Sketch พกสีน้ำไปด้วยดีไหมครับ?",
      createdAt: relMinutes(now, -55),
      updatedAt: relMinutes(now, -55),
      readByIds: ["u0", "u1"],
    },
    {
      id: "m2",
      conversationId: "conv_dm1",
      senderId: "u1",
      content:
        "พกมาได้เลย! พี่เตรียมถ้วยน้ำกับกระดาษ 300 แกรมเผื่อไว้ให้ด้วย แล้วเจอกันหน้าหอประชุมมหิดลสิทธาคารนะ",
      createdAt: relMinutes(now, -30),
      updatedAt: relMinutes(now, -30),
      readByIds: ["u1"], // Unread by u0
    },
    {
      id: "m3",
      conversationId: "conv_dm1",
      senderId: "u1",
      content:
        "ปล. พี่กดส่งคำขอเข้าทีม Hackathon ไปด้วยนะ เผื่อคุยสโคป Figma หลังวาดรูปเสร็จเลย!",
      createdAt: relMinutes(now, -18),
      updatedAt: relMinutes(now, -18),
      readByIds: ["u1"], // Unread by u0
    },

    // conv_dm2 (u0 <-> u2: all read)
    {
      id: "m4",
      conversationId: "conv_dm2",
      senderId: "u2",
      content: "พรุ่งนี้เย็น 5 โมงครึ่งเจอกันคอร์ท 3 ศาลายานะ มีไม้สำรองไหม?",
      createdAt: relMinutes(now, -95),
      updatedAt: relMinutes(now, -95),
      readByIds: ["u2", "u0"],
    },
    {
      id: "m5",
      conversationId: "conv_dm2",
      senderId: "u0",
      content: "มีไม้ของตัวเองแล้วครับ เดี๋ยวแวะซื้อน้ำที่ 7-Eleven หน้าหอไปเผื่อด้วย!",
      createdAt: relMinutes(now, -75),
      updatedAt: relMinutes(now, -75),
      readByIds: ["u0", "u2"],
    },

    // conv_dm3 (u0 <-> u7: UNREAD reply about HealthTech team)
    {
      id: "m6",
      conversationId: "conv_dm3",
      senderId: "u0",
      content: "สวัสดีครับพี่กันยา ผมส่งคำขอตำแหน่ง Frontend สำหรับโปรเจกต์ HealthTech ไปแล้วนะครับ",
      createdAt: relMinutes(now, -300),
      updatedAt: relMinutes(now, -300),
      readByIds: ["u0", "u7"],
    },
    {
      id: "m7",
      conversationId: "conv_dm3",
      senderId: "u7",
      content:
        "เห็นโปรไฟล์กับงาน Next.js แล้วน่าสนใจมากเลยค่ะ เดี๋ยวคืนนี้พี่นัดคุยสโคปกับเพื่อนวิศวะแล้วทักคอนเฟิร์มนะ!",
      createdAt: relMinutes(now, -240),
      updatedAt: relMinutes(now, -240),
      readByIds: ["u7"], // Unread by u0
    },

    // conv_dm4 (u0 <-> u13: all read)
    {
      id: "m8",
      conversationId: "conv_dm4",
      senderId: "u13",
      content: "Hey Tester! Are you joining the Hackathon Prep Night at ICT Building?",
      createdAt: relDate(now, -1, 19, 50),
      updatedAt: relDate(now, -1, 19, 50),
      readByIds: ["u13", "u0"],
    },
    {
      id: "m9",
      conversationId: "conv_dm4",
      senderId: "u0",
      content: "Yes! I'll be in Room 204 around 18:50. See you there!",
      createdAt: relDate(now, -1, 20, 15),
      updatedAt: relDate(now, -1, 20, 15),
      readByIds: ["u0", "u13"],
    },

    // conv_ev1 (Event Group: Evening Badminton Rally)
    {
      id: "m10",
      conversationId: "conv_ev1",
      senderId: "u2",
      content:
        "ยินดีต้อนรับทุกคนเข้าห้องแบดรอบพรุ่งนี้ครับ! เราได้คอร์ท 3 กับ 4 เวลา 17:30–19:30 เจอกันตรงโต๊ะด้านหน้าทางเข้าได้เลย",
      createdAt: relMinutes(now, -180),
      updatedAt: relMinutes(now, -180),
      readByIds: ["u2", "u0", "u7", "u13"],
    },
    {
      id: "m11",
      conversationId: "conv_ev1",
      senderId: "u13",
      content: "Awesome! Is anyone taking the Salaya tram from MUIC around 17:15?",
      createdAt: relMinutes(now, -120),
      updatedAt: relMinutes(now, -120),
      readByIds: ["u13", "u2", "u0"],
    },
    {
      id: "m12",
      conversationId: "conv_ev1",
      senderId: "u15",
      content: "เราเดินจากฝั่งกายภาพฯ ไปถึงประมาณ 17:20 เดี๋ยวช่วยนำยืดเหยียดข้อไหล่ก่อนตี 5 นาทีครับ",
      createdAt: relMinutes(now, -42),
      updatedAt: relMinutes(now, -42),
      readByIds: ["u15", "u2"], // Unread by u0
    },

    // conv_ev3 (Event Group: Sunset Sketching & Art Jam)
    {
      id: "m13",
      conversationId: "conv_ev3",
      senderId: "u1",
      content:
        "เจอกันสนามหญ้าฝั่งต้นไม้ใหญ่หน้าหอประชุมมหิดลสิทธาคาร 16:30 น. นะทุกคน พี่เอาเสื่อไป 2 ผืนกับกระติกน้ำเย็น!",
      createdAt: relMinutes(now, -210),
      updatedAt: relMinutes(now, -210),
      readByIds: ["u1", "u0", "u5", "u17"],
    },
    {
      id: "m14",
      conversationId: "conv_ev3",
      senderId: "u17",
      content: "เย้ เดี๋ยวซื้อขนมจากโรงอาหารกลางไปแชร์ด้วยค่ะ ใครอยากลองวาดบน iPad มี Apple Pencil สำรองให้ยืมนะ",
      createdAt: relMinutes(now, -135),
      updatedAt: relMinutes(now, -135),
      readByIds: ["u17", "u1"], // Unread by u0
    },
  ];

  const auditLogs = buildSeedAuditLogs(users, now);
  const reports = buildSeedReports(now);

  const followPairs: readonly [EntityId, EntityId, number][] = [
    ["u1", "u0", -8],
    ["u3", "u0", -6],
    ["u5", "u0", -3],
    ["u0", "u1", -7],
    ["u0", "u4", -4],
    ["u1", "u2", -9],
    ["u3", "u2", -5],
    ["u4", "u2", -2],
    ["u2", "u1", -8],
    ["u2", "u5", -3],
    ["u4", "u1", -6],
    ["u6", "u1", -4],
    ["u7", "u3", -5],
  ];

  const userFollows: UserFollow[] = followPairs.map(
    ([followerId, followingId, dayOffset], idx) => ({
      id: `uf_${followerId}_${followingId}`,
      followerId,
      followingId,
      createdAt: relDate(now, dayOffset, 10 + (idx % 8), 15),
    }),
  );

  const galleryLikePairs: readonly [EntityId, EntityId, number][] = [
    ["g4", "u1", -1],
    ["g4", "u2", -1],
    ["g3", "u0", -4],
    ["g3", "u4", -4],
    ["g2", "u2", -7],
    ["g1", "u1", -10],
    ["g8", "u1", -2],
    ["g8", "u3", -2],
    ["g7", "u0", -8],
    ["g5", "u0", -9],
    ["g6", "u2", -3],
  ];

  const galleryLikes: GalleryLike[] = galleryLikePairs.map(
    ([photoId, userId, dayOffset], idx) => ({
      id: `gl_${photoId}_${userId}`,
      photoId,
      userId,
      createdAt: relDate(now, dayOffset, 12 + (idx % 9), 20),
    }),
  );

  const galleryComments: GalleryCommentRecord[] = [
    {
      id: "gc1",
      photoId: "g4",
      userId: "u1",
      content: "บรรยากาศดีมากเลย! รอบหน้าชวนไปตีแบดด้วยนะ 🏸",
      createdAt: relDate(now, -2, 20, 15),
    },
    {
      id: "gc2",
      photoId: "g4",
      userId: "u2",
      content: "That rally was super fun — see you at Salaya Sports Complex next week!",
      createdAt: relDate(now, -1, 9, 30),
    },
    {
      id: "gc3",
      photoId: "g3",
      userId: "u4",
      content: "โทนสีน้ำกับ wireframe เข้ากันมาก ชอบเลยครับ",
      createdAt: relDate(now, -4, 18, 10),
    },
    {
      id: "gc4",
      photoId: "g8",
      userId: "u1",
      content: "Benchmark numbers look super clean! Good luck with the hackathon!",
      createdAt: relDate(now, -3, 21, 5),
    },
    {
      id: "gc5",
      photoId: "g8",
      userId: "u2",
      content: "Thanks! Still tuning inference latency before Saturday's pitch.",
      createdAt: relDate(now, -2, 10, 45),
    },
  ];

  const usersWithRoles: UserProfile[] = users.map((user) => ({
    ...user,
    role: user.role ?? SEED_DEFAULT_ROLE_BY_ID[user.id] ?? "user",
    showFollowLists: user.showFollowLists ?? true,
  }));

  return {
    users: usersWithRoles,
    galleryItems,
    communities,
    communityMembers,
    communityPosts,
    events,
    eventParticipations,
    connectListings,
    connectRequests,
    conversations,
    messages,
    auditLogs,
    reports,
    userFollows,
    galleryLikes,
    galleryComments,
  };
}

let seedInFlight: Promise<void> | null = null;

async function writeSeedTransaction(clearMediaBlobs: boolean): Promise<void> {
  const db = getV7Db();
  const snapshot = buildV7SeedData(new Date());
  const nowIso = new Date().toISOString();
  // Hash passcode before entering Dexie rw transaction (avoid non-Dexie async inside tx).
  const defaultConsoleSecurity = await buildDefaultConsoleSecurityConfig(nowIso);

  await db.transaction(
    "rw",
    [
      db.users,
      db.galleryItems,
      db.events,
      db.eventParticipations,
      db.communities,
      db.communityMembers,
      db.communityPosts,
      db.connectListings,
      db.connectRequests,
      db.conversations,
      db.messages,
      db.mediaBlobs,
      db.auditLogs,
      db.reports,
      db.systemSettings,
      db.userFollows,
      db.galleryLikes,
      db.galleryComments,
      db.meta,
    ],
    async () => {
      await Promise.all([
        db.users.clear(),
        db.galleryItems.clear(),
        db.events.clear(),
        db.eventParticipations.clear(),
        db.communities.clear(),
        db.communityMembers.clear(),
        db.communityPosts.clear(),
        db.connectListings.clear(),
        db.connectRequests.clear(),
        db.conversations.clear(),
        db.messages.clear(),
        db.auditLogs.clear(),
        db.reports.clear(),
        db.systemSettings.clear(),
        db.userFollows.clear(),
        db.galleryLikes.clear(),
        db.galleryComments.clear(),
        clearMediaBlobs ? db.mediaBlobs.clear() : Promise.resolve(),
      ]);

      await Promise.all([
        db.users.bulkPut(snapshot.users),
        db.galleryItems.bulkPut(snapshot.galleryItems),
        db.communities.bulkPut(snapshot.communities),
        db.communityMembers.bulkPut(snapshot.communityMembers),
        db.communityPosts.bulkPut(snapshot.communityPosts),
        db.events.bulkPut(snapshot.events),
        db.eventParticipations.bulkPut(snapshot.eventParticipations),
        db.connectListings.bulkPut(snapshot.connectListings),
        db.connectRequests.bulkPut(snapshot.connectRequests),
        db.conversations.bulkPut(snapshot.conversations),
        db.messages.bulkPut(snapshot.messages),
        db.auditLogs.bulkPut(snapshot.auditLogs),
        db.reports.bulkPut(snapshot.reports),
        db.userFollows.bulkPut(snapshot.userFollows),
        db.galleryLikes.bulkPut(snapshot.galleryLikes),
        db.galleryComments.bulkPut(snapshot.galleryComments),
        db.systemSettings.put({
          key: CONSOLE_SECURITY_SETTING_KEY,
          value: defaultConsoleSecurity,
          updatedAt: nowIso,
        }),
        db.meta.bulkPut([
          { key: "seedVersion", value: V7_SEED_VERSION },
          { key: "seededAt", value: nowIso },
        ]),
      ]);
    },
  );
}

/**
 * Idempotent, concurrency-safe seeder for `mu-connect-v7`.
 * - Fresh DB: seeds all 16 tables cleanly (including RBAC roles & `console_security`).
 * - Upgrade from v1/v2 (`userCount > 0`): preserves existing user-authored rows while
 *   backfilling missing `auditLogs`, `reports`, user `role` assignments, and `console_security`.
 */
export async function ensureSeeded(): Promise<void> {
  if (!isIndexedDbAvailable()) return;

  if (seedInFlight) {
    return seedInFlight;
  }

  seedInFlight = (async () => {
    const db = getV7Db();
    const versionRow = await db.meta.get("seedVersion");
    const userCount = await db.users.count();
    if (versionRow?.value === V7_SEED_VERSION && userCount > 0) {
      const secRow = await db.systemSettings.get(CONSOLE_SECURITY_SETTING_KEY);
      if (secRow) return;
    }

    if (userCount > 0) {
      // Non-breaking v1/v2/v3/v4 -> v5 upgrade: preserve all existing user tables
      const [
        auditCount,
        reportCount,
        followCount,
        galleryLikeCount,
        galleryCommentCount,
        existingUsers,
        existingGallery,
        existingSec,
      ] = await Promise.all([
        db.auditLogs.count(),
        db.reports.count(),
        db.userFollows.count(),
        db.galleryLikes.count(),
        db.galleryComments.count(),
        db.users.toArray(),
        db.galleryItems.toArray(),
        db.systemSettings.get(CONSOLE_SECURITY_SETTING_KEY),
      ]);
      const now = new Date();
      const nowIso = now.toISOString();
      const defaultConsoleSecurity = existingSec
        ? null
        : await buildDefaultConsoleSecurityConfig(nowIso);
      const needsSnapshotBackfill =
        followCount === 0 ||
        (galleryLikeCount === 0 && galleryCommentCount === 0);
      const upgradeSnapshot = needsSnapshotBackfill
        ? buildV7SeedData(now)
        : null;

      const usersNeedingBackfill: UserProfile[] = existingUsers
        .filter((u) => !u.role || u.showFollowLists === undefined)
        .map((u) => ({
          ...u,
          role: u.role ?? SEED_DEFAULT_ROLE_BY_ID[u.id] ?? "user",
          showFollowLists: u.showFollowLists ?? true,
        }));

      await db.transaction(
        "rw",
        [
          db.users,
          db.auditLogs,
          db.reports,
          db.userFollows,
          db.galleryLikes,
          db.galleryComments,
          db.systemSettings,
          db.meta,
        ],
        async () => {
          if (usersNeedingBackfill.length > 0) {
            await db.users.bulkPut(usersNeedingBackfill);
          }
          if (auditCount === 0) {
            await db.auditLogs.bulkPut(buildSeedAuditLogs(existingUsers, now));
          }
          if (reportCount === 0) {
            await db.reports.bulkPut(buildSeedReports(now));
          }
          if (upgradeSnapshot) {
            const existingUserIds = new Set(existingUsers.map((u) => u.id));
            const existingPhotoIds = new Set(existingGallery.map((g) => g.id));

            if (followCount === 0) {
              const validFollows = upgradeSnapshot.userFollows.filter(
                (f) =>
                  existingUserIds.has(f.followerId) &&
                  existingUserIds.has(f.followingId),
              );
              if (validFollows.length > 0) {
                await db.userFollows.bulkPut(validFollows);
              }
            }

            if (galleryLikeCount === 0 && galleryCommentCount === 0) {
              const validLikes = upgradeSnapshot.galleryLikes.filter(
                (l) =>
                  existingPhotoIds.has(l.photoId) &&
                  existingUserIds.has(l.userId),
              );
              const validComments = upgradeSnapshot.galleryComments.filter(
                (c) =>
                  existingPhotoIds.has(c.photoId) &&
                  existingUserIds.has(c.userId),
              );
              if (validLikes.length > 0) {
                await db.galleryLikes.bulkPut(validLikes);
              }
              if (validComments.length > 0) {
                await db.galleryComments.bulkPut(validComments);
              }
            }
          }
          if (defaultConsoleSecurity) {
            await db.systemSettings.put({
              key: CONSOLE_SECURITY_SETTING_KEY,
              value: defaultConsoleSecurity,
              updatedAt: nowIso,
            });
          }
          await db.meta.bulkPut([
            { key: "seedVersion", value: V7_SEED_VERSION },
            { key: "upgradedAt", value: nowIso },
          ]);
        },
      );
      return;
    }

    await writeSeedTransaction(false);
  })().finally(() => {
    seedInFlight = null;
  });

  return seedInFlight;
}

/**
 * Completely clears `mu-connect-v7` (including uploaded media blobs),
 * clears console unlock session, resets active demo user to `@tester` (`u0`), and re-seeds cleanly.
 */
export async function resetLocalDatabase(): Promise<void> {
  if (!isIndexedDbAvailable()) return;

  if (seedInFlight) {
    await seedInFlight;
  }

  seedInFlight = (async () => {
    clearConsoleUnlockSession();
    resetActiveDemoUserId();
    await writeSeedTransaction(true);
  })().finally(() => {
    seedInFlight = null;
  });

  return seedInFlight;
}

/** Diagnostic count snapshot across all `mu-connect-v7` tables. */
export async function getV7DatabaseCounts(): Promise<V7DatabaseCounts> {
  await ensureSeeded();
  const db = getV7Db();
  const [
    users,
    galleryItems,
    events,
    eventParticipations,
    communities,
    communityMembers,
    communityPosts,
    connectListings,
    connectRequests,
    conversations,
    messages,
    mediaBlobs,
    auditLogs,
    reports,
    systemSettings,
    userFollows,
    galleryLikes,
    galleryComments,
  ] = await Promise.all([
    db.users.count(),
    db.galleryItems.count(),
    db.events.count(),
    db.eventParticipations.count(),
    db.communities.count(),
    db.communityMembers.count(),
    db.communityPosts.count(),
    db.connectListings.count(),
    db.connectRequests.count(),
    db.conversations.count(),
    db.messages.count(),
    db.mediaBlobs.count(),
    db.auditLogs.count(),
    db.reports.count(),
    db.systemSettings.count(),
    db.userFollows.count(),
    db.galleryLikes.count(),
    db.galleryComments.count(),
  ]);

  return {
    users,
    galleryItems,
    events,
    eventParticipations,
    communities,
    communityMembers,
    communityPosts,
    connectListings,
    connectRequests,
    conversations,
    messages,
    mediaBlobs,
    auditLogs,
    reports,
    systemSettings,
    userFollows,
    galleryLikes,
    galleryComments,
  };
}
