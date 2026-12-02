import {
  Award,
  BookOpen,
  Code2,
  Coffee,
  FlaskConical,
  Palette,
  Rocket,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { OpenToOption } from "@/types";

export const MAHIDOL_FACULTIES = [
  "Information and Communication Technology",
  "Mahidol University International College (MUIC)",
  "Engineering",
  "Science",
  "Liberal Arts",
  "College of Music",
  "Pharmacy",
  "Medical Technology",
  "Nursing",
  "Environment and Resource Studies",
  "Social Sciences and Humanities",
  "Physical Therapy",
  "Medicine Siriraj Hospital",
  "Medicine Ramathibodi Hospital",
  "Dentistry",
  "Veterinary Science",
  "Public Health",
] as const;

export const ACADEMIC_YEARS = [1, 2, 3, 4, 5, 6] as const;

export const PRESET_INTERESTS = [
  "Sports",
  "Badminton",
  "Board Games",
  "Drawing & Art",
  "Gaming",
  "Photography",
  "Music & Acoustic",
  "Travel & Cafe",
  "Startups",
  "AI & Data",
  "Hackathons",
  "Web Development",
  "Running",
  "Volunteering",
  "Study Groups",
] as const;

export const PRESET_SKILLS = [
  "Frontend",
  "UI/UX",
  "TypeScript",
  "React",
  "Python",
  "Figma",
  "Illustration",
  "Video Editing",
  "Pitching",
  "Marketing",
  "Data Analysis",
  "Project Management",
  "Public Speaking",
  "Photography",
  "Research",
] as const;

export const CASUAL_VIBE_OPTIONS: readonly OpenToOption[] = [
  "hangouts",
  "sports",
  "hobbies",
  "study_groups",
];

export const SERIOUS_VIBE_OPTIONS: readonly OpenToOption[] = [
  "projects",
  "competitions",
  "hackathons",
  "research",
];

export const CASUAL_OPEN_TO_SET: ReadonlySet<OpenToOption> = new Set(
  CASUAL_VIBE_OPTIONS,
);

/** Distinct Lucide icon per Dual-Mode campus vibe option. */
export const OPEN_TO_ICONS: Record<OpenToOption, LucideIcon> = {
  hangouts: Coffee,
  sports: Trophy,
  hobbies: Palette,
  study_groups: BookOpen,
  projects: Rocket,
  competitions: Award,
  hackathons: Code2,
  research: FlaskConical,
};

export function slugifyTag(tag: string): string {
  return tag
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function mergeUniqueCaseInsensitive(
  base: readonly string[],
  extra: readonly string[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...base, ...extra]) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "MU";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}
