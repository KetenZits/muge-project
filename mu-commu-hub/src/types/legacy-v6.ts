/**
 * @deprecated Legacy V6 prototype types preserved temporarily during Phase 0
 * so existing V6 UI views continue to pass `tsc --noEmit` until removed in Phases 1–5.
 * New V7 code MUST NOT import from this file.
 */

export type Role = "student" | "organizer" | "admin";

export interface User {
  id: string;
  username: string;
  name: string;
  initials: string;
  faculty: string;
  major: string;
  year: number;
  bio: string;
  skills: string[];
  interests: string[];
  availability: string[];
  avatarColor: string;
  followersCount: number;
  followingCount: number;
  achievements?: string[];
  role?: Role;
  email?: string;
  displayRole?: string;
}

export interface Profile extends User {
  achievements: string[];
  projects: string[];
}

export interface Interest {
  id: string;
  name: string;
}

export interface Skill {
  id: string;
  name: string;
}

export interface Follow {
  id: string;
  userId: string;
  targetId: string;
}

export interface Event {
  id: string;
  title: string;
  category: string;
  description: string;
  date: string;
  time: string;
  location: string;
  host: string;
  attendees: number;
  postId?: string;
}

export interface Club {
  id: string;
  slug: string;
  name: string;
  description: string;
  members: number;
  activePosts: number;
  tags: string[];
  icon: string;
  color: string;
}
