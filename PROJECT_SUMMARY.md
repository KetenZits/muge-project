# MU Connect — Project Summary & AI Context Guide

> เอกสารสรุปภาพรวมโปรเจกต์ **MU Connect** (สถาปัตยกรรม, ระบบดีไซน์, หน้าตาของทุกหน้าเว็บทั้ง 19 Routes, Modal หลัก, และกฎเหล็กของระบบ) ออกแบบมาเพื่อให้ส่งต่อหรือแนบให้ AI อ่านก่อนสั่งงานได้ทันที

---

## 1. ภาพรวมโปรเจกต์ (Project Overview)

- **ชื่อโปรเจกต์:** **MU Connect** (อยู่ในโฟลเดอร์ `mu-commu-hub/`)
- **ประเภท:** Frontend-only Prototype เว็บแอปพลิเคชันคอมมูนิตี้นักศึกษามหาวิทยาลัยมหิดล (Independent Student Concept — **ไม่ใช่เว็บทางการของมหาวิทยาลัย**)
- **เป้าหมายหลัก:** ช่วยให้นักศึกษาค้นหาคนที่มีความสนใจและทักษะเข้ากันได้ข้ามคณะ หาเพื่อนร่วมทีมลงแข่งขัน/ทำโปรเจกต์/แฮกกาธอน แลกเปลี่ยนไอเดียในฟีด เข้าร่วมคอมมูนิตี้ความสนใจ และติดตามกิจกรรมในมหาลัย
- **เวอร์ชันงานปัจจุบัน:** **V6 UX Overhaul ("The Campus Commons")**
  - หน้า `/home` เป็น **Task Dashboard** (มี 6 การ์ดทางลัดสีพาสเทล) ส่วนฟีดโพสต์ย้ายไปอยู่ที่ `/home?view=feed`
  - เมนูหลักปรับเหลือ **5 ปลายทางหลัก** (`Home`, `Discover`, `Teams`, `Messages`, `Profile`) และรวมเมนูรองไว้ใน **Explore Campus Sheet**
  - รองรับ Responsive ครบทุกขนาดจอ (320px – 1920px) ทั้ง Desktop, Tablet, และ Mobile Web
  - รองรับข้อความภาษาอังกฤษและภาษาไทย (ฟอนต์ `Inter` + `Kanit`)

---

## 2. Tech Stack & สถาปัตยกรรม (Architecture)

| ส่วนประกอบ | เทคโนโลยีที่ใช้ |
|---|---|
| **Framework** | Next.js `16.3.6` (App Router), React `19.2.8`, TypeScript `5` |
| **Styling & UI** | Tailwind CSS `4`, Radix UI / shadcn (`Sidebar`, `Sheet`, `Tabs`, `Dialog`, `Tooltip`, `Separator`, `DropdownMenu`), `lucide-react`, `cmdk` (Command Palette), `sonner` (Toast) |
| **Animation & 3D** | `motion` (`motion/react`), `gsap` + `ScrollTrigger`, React Bits (`Galaxy`, `LightRays`, `Folder`, `DriftWall`, `SplitText`, `GradientText`, `ScrollReveal`, `BlurText`, `StrokeText`, `AnimatedContent`), `three` + `@react-three/fiber` (แสดงโมเดล 3D `mu-emblem.glb`) |
| **State & Form** | `zustand` (`src/stores/app.ts`), `react-hook-form` + `zod` |
| **Mock API & Local DB** | **MSW** (`public/mockServiceWorker.js`, `src/mocks/handlers/index.ts`), **Dexie / IndexedDB v3** (`src/lib/db/index.ts`), `@faker-js/faker` (Deterministic seed) |
| **Testing** | Playwright (`playwright-core`) ผ่านสคริปต์ใน `mu-commu-hub/scripts/` |

### การไหลของข้อมูล (Data Flow — Frontend Only)

1. **ไม่มี Backend / ไม่มี Next.js API Route จริง** — UI เรียก Action ใน Zustand (`src/stores/app.ts`) → เรียก Typed Service (`src/lib/api/client.ts`) → ยิง `/api/*` → **MSW** ดักคำขอในเบราว์เซอร์แล้วรวมข้อมูล Seed (`src/lib/mock/`) กับข้อมูลที่ผู้ใช้สร้างเองใน **IndexedDB**
2. **การเก็บข้อมูลในเครื่อง (Persistence):**
   - `localStorage`: เก็บ Demo User Profile (`mu-connect-user`), สถานะ Onboarding (`mu-connect-onboarded`), และ Draft ข้อความแชต (`mu-connect-message-drafts:<userId>`)
   - `IndexedDB` (Dexie v3 ชื่อฐานข้อมูล `mu-connect-prototype`): เก็บ `posts`, `teams`, `bookmarks`, `follows`, `notifications`, `drafts`, `conversations`, `messages`, `interactions` (`like`, `teamRequest`, `join`, `eventRsvp`), `comments`, และ `postImages` (เก็บรูปภาพเป็น Blob ไม่เก็บใน localStorage)
3. **Seed Data เริ่มต้น:**
   - บัญชี Demo เริ่มต้น: **Tester** (`@tester`, `user@gmail.com`, id `u0`, Information Technology, Year 1)
   - ข้อมูลตัวอย่างในระบบ: 40 นักศึกษา, 60 โพสต์, 15 ทีม, 12 การแข่งขัน, 15 อีเวนต์, 9 คอมมูนิตี้, 30 แจ้งเตือน, 10 ห้องแชต

---

## 3. กฎเหล็กที่ AI ต้องยึดถือเวลาแก้โค้ด (Guardrails)

1. **ห้ามสร้าง Backend / Auth จริงโดยพลการ:** คงสถาปัตยกรรม Frontend-only (MSW + Dexie + Zustand) และห้ามลบหรือทำให้ข้อมูลเดิมใน IndexedDB พัง
2. **ห้ามแอบอ้างว่าเป็นเว็บทางการของมหาวิทยาลัย:** คงสถานะ "Independent local demo" ห้ามใส่โลโก้ทางการ ห้ามทำข้อความที่หลอกว่าส่งข้อความ/คำขอถึงคนอื่นจริง หรือมีสิทธิ์ Organizer/Admin จริง (Role ในหน้า Login เป็นแค่ Preview)
3. **คง Brand & Design System ("The Campus Commons"):**
   - สีหลัก: **University Blue `#17468C`** (hover `#0F3672`), **University Gold `#A5812D`**, **Warm Yellow `#FAC334`** (ปุ่ม Gold / Focus accent)
   - พื้นหลังแอป: Cool Canvas `#F6F8FB` / `#F5F8FC`, การ์ดพื้นขาว `#FFFFFF` เส้นขอบบาง `#E5EBF2` มุมมน `16px` (`--radius` ปรับแต่งเฉพาะใน `globals.css`)
   - ฟอนต์: `Inter` + `Kanit` (ต้องรองรับภาษาไทยเสมอ)
   - ห้ามเอาสเกลฟอนต์ยักษ์หรือ Glassmorphism ของหน้า Welcome (`/`) มาใช้ในหน้าแอปทั่วไป
4. **Accessibility & UX Standard:**
   - ปุ่มและ Interactive targets ต้องสูงขั้นต่ำ **`44px`** (`min-h-11`)
   - คง Focus ring (`3px` น้ำเงิน + inner yellow), `aria-*` labels, Keyboard navigation, และเคารพ `prefers-reduced-motion`
   - สีข้อความใน Shortcut tiles ทั้ง 6 โทนต้องคง opacity เต็ม `1` เพื่อให้ผ่าน Contrast Ratio (5.35–7.37:1)
   - ใช้ URL Search Params (`useUrlState`) เก็บสถานะแท็บ/ตัวกรอง เพื่อให้กด Back/Forward ได้ปกติ

### สีประจำหมวดหมู่ (Section Accents)
- **Home:** `#17468C` (Tint `#EAF1FC`)
- **Discover:** `#4845A5` (Tint `#EFEFFB`)
- **Teams:** `#75409A` (Tint `#F5EEF9`)
- **Competitions:** `#805D15` (Tint `#FBF3DA`)
- **Communities:** `#146D67` (Tint `#E8F5F2`)
- **Events:** `#A34337` (Tint `#FDF0EC`)
- **Messages:** `#146A91` (Tint `#EAF5FC`)

---

## 4. โครงสร้างหลักของแอป (Global App Shell)

ใช้ครอบทุกหน้าในกลุ่ม `src/app/(app)/` (ไฟล์: `src/components/layout/app-shell.tsx`, `navigation.tsx`):

- **Desktop Left Sidebar (`>= 1024px`):** ใช้ shadcn Sidebar ยุบเหลือแต่ไอคอนได้ (`Cmd/Ctrl + B` หรือกดปุ่มซ้ายบน, กว้าง `240px` / ยุบ `72px` มี Tooltip)
  - โลโก้ `M· MU Connect` ด้านบน
  - 5 เมนูหลัก: **Home**, **Discover**, **Teams**, **Messages**, **Profile** (รายการที่เลือกมีพื้นหลังฟ้าอ่อน `#EAF1FC` + ไอคอนติ๊กถูก)
  - ปุ่ม **Explore campus** (เปิด Drawer ด้านขวา)
  - Footer: ข้อความ *"Your campus, connected. Independent local demo."* + ปุ่ม Account Menu (Dropdown ไป View & edit profile, My Activity, Saved, Notifications, Return to login)
- **Sticky Topbar (สูง `72px` พื้นขาวทึบ):**
  - ซ้าย: ปุ่มยุบ Sidebar (บน Desktop) หรือโลโก้ `M·` ย่อ (บน Mobile) + ชื่อหน้าปัจจุบัน
  - ขวา: ปุ่ม `+` เปิดหน้าต่างสร้างโพสต์, ปุ่ม `Search campus ⌘K` เปิด Command Search, ปุ่มแฮมเบอร์เกอร์ Explore (บน Mobile), ไอคอนกระดิ่ง Notifications พร้อม Badge ตัวเลขที่ยังไม่อ่าน, และ Account Avatar Menu
- **Mobile Bottom Navigation (`< 1024px`):** แถบล่างติดขอบจอ มี 5 เมนูหลักเหมือน Sidebar (`Home`, `Discover`, `Teams`, `Messages`, `Profile`)
- **Explore Campus Sheet (Drawer สไลด์จากขวา):**
  - ปุ่มหลัก `+ Create post`
  - ลิงก์ไป 7 หน้ารอง: **Campus conversations** (`/home?view=feed`), **People directory** (`/people`), **Communities**, **Competitions**, **Events & gatherings**, **Saved for later**, **My Activity** (`/me`)
  - ลิงก์ `Return to login` และหมายเหตุ Local Demo
- **พื้นที่เนื้อหาหลัก (Main Content):** กว้างสูงสุด `1200px` จัดวางกลางพื้นที่ฝั่งขวาของ Sidebar

---

## 5. แผนผังทุก Route (Quick Route Map)

| Route | ชื่อหน้า | ใช้ App Shell | ไฟล์ View หลัก (`mu-commu-hub/src/...`) |
|---|---|:---:|---|
| `/` | Welcome / Landing Page | ไม่ | `features/landing-view.tsx` + `components/welcome/*` |
| `/login` | Demo Login | ไม่ | `features/auth-views.tsx` (`LoginView`) |
| `/onboarding` | Onboarding (2 Steps) | ไม่ | `features/auth-views.tsx` (`OnboardingView`) |
| `/home` | Home Dashboard | ใช่ | `features/home-view.tsx` |
| `/home?view=feed` | Campus Conversations Feed | ใช่ | `features/home-feed.tsx` |
| `/discover` | Discover Hub (People-first) | ใช่ | `features/discover-view.tsx` |
| `/people` | People Directory | ใช่ | `features/people-view.tsx` |
| `/profile/[username]` | Student Profile | ใช่ | `features/profile-view.tsx` |
| `/teams` | Teams Board (`browse` / `mine` / `requests`) | ใช่ | `features/teams-view.tsx` |
| `/teams/[id]` | Team Recruitment Detail | ใช่ | `features/team-detail-view.tsx` |
| `/posts/[id]` | Post Detail & Comments | ใช่ | `features/post-detail-view.tsx` |
| `/competitions` | Competitions Board | ใช่ | `features/competitions-view.tsx` |
| `/competitions/[id]` | Competition Detail | ใช่ | `features/competition-detail-view.tsx` |
| `/events` | Events & Gatherings (`Cards` / `Calendar`) | ใช่ | `features/events-view.tsx` |
| `/communities` | Communities Directory | ใช่ | `features/communities-view.tsx` |
| `/communities/[slug]` | Community Detail (`Posts` / `Members` / `About`) | ใช่ | `features/community-detail-view.tsx` |
| `/messages` | Direct Messages Workspace | ใช่ | `features/messages-view.tsx` |
| `/notifications` | Notifications Center | ใช่ | `features/notifications-view.tsx` |
| `/saved` | Saved / Bookmarks | ใช่ | `features/saved-view.tsx` |
| `/me` | My Activity Dashboard | ใช่ | `features/me-view.tsx` |

---

## 6. รายละเอียดหน้าตาและฟีเจอร์ของแต่ละหน้าเว็บ (Page-by-Page Breakdown)

### กลุ่มที่ 1: หน้าเปิดตัวและเข้าใช้งาน (Entry Flow — ไม่มี Sidebar/Topbar)

#### 1) `/` — Welcome / Landing Page
หน้าเปิดตัวสไตล์ Editorial + Interactive 3D/Motion แบ่งเป็น 4 ช่วงต่อเนื่องขณะเลื่อนหน้าจอ (GSAP ScrollTrigger):
- **Floating Transforming Navbar (`welcome-navbar.tsx`):** ด้านบนเป็นแคปซูลกระจกฝ้า (`MU CONNECT`) ลอยอยู่กลางจอ เมื่อเลื่อนลงจนถึงท้ายหน้า แคปซูลนี้จะค่อยๆ ขยายออกเป็น **แผง CTA เต็มจอสีน้ำเงินเข้ม (`#071E40`)** ที่มีฉากหลังเป็นกำแพงรูปภาพเอียงไหลช้าๆ (**DriftWall** 5 คอลัมน์), หัวข้อขนาดใหญ่ *"Find your people. Build something together."* (คำว่า *together* เป็นสีทอง Serif + Gradient), และปุ่ม **`Start ↗`** ที่พาไป `/login`
- **Hero Section (`hero.tsx`):**
  - **ครึ่งบน (สีน้ำเงินเข้มไล่เฉด + โค้งเว้าด้านล่าง):** มีพื้นหลังดวงดาว (**Galaxy** บนจอใหญ่ / CSS Stars บนมือถือ), ลำแสง **LightRays**, วงโคจร, คำลอยพื้นหลัง (`CONNECT / CREATE / COLLABORATE`), และ **โมเดล 3D ตราสัญลักษณ์มหาวิทยาลัย (`/models/mu-emblem.glb`)** ที่หมุนลอยและขยับตามเมาส์ได้ (ถ้าไม่มี WebGL จะซ่อนอย่างปลอดภัย)
  - **ครึ่งล่าง (พื้นสีขาว):** มี **Collage รูปถ่าย 6 ใบ** (Desktop 6 / Tablet 5 / Mobile 3) เอียงและลอยรอบๆ ตัวอักษร Wordmark **`MU CONNECT`** ตรงกลาง (เปิดตัวด้วย StrokeText แล้วไหลสีด้วย GradientText) พร้อมป้าย *"SCROLL TO EXPLORE"* เมื่อเลื่อนลงรูป Collage จะกระจายตัวออก
- **Section 01 — The Possibilities / Benefits (`benefits.tsx`):**
  - หัวข้อ *"Good things begin together."*
  - กริด **การ์ด 4 ใบ** (`01 Find your team`, `02 Show what you can do`, `03 Build together`, `04 Explore what's next`) แต่ละใบมีคอมโพเนนต์ **Folder 3D แบบกดคลิกเปิดดูแผ่นกระดาษข้างในได้** + คำอธิบาย + ลิงก์ตรงเข้าแอป (`/teams`, `/me`, `/home`, `/discover`)
- **Section 02 — Meet the Makers / Talents (`talents.tsx`):**
  - หัวข้อ *"There's room for your kind of brilliant."* โชว์ **6 โปรไฟล์ตัวอย่างสมมติ** (`Programming`, `Design`, `Marketing`, `Pitching`, `AI & Data`, `Robotics`) จาก `src/data/welcome.ts`
  - **Desktop:** Sticky Scroll — เริ่มจากการ์ดโปรไฟล์ใบแรกอยู่กลางจอขนาดใหญ่ เมื่อเลื่อนลงการ์ดจะย้ายไปอยู่คอลัมน์ขวาและเผยแถบหมวดหมู่ 01–06 ทางซ้าย จากนั้นการเลื่อนจะสลับเนื้อหาโปรไฟล์ 1–6 แบบ Crossfade ในกรอบเดิม (มีป้ายชัดเจนว่า *FICTIONAL PROFILE / STOCK PHOTOGRAPHY*)
  - **Mobile:** เป็นแถบ Tab เลื่อนแนวนอนด้านบนและกดสลับการ์ดได้โดยหน้าไม่กระตุก
- **Final Breath Section (`#welcome-final`):** ข้อความ *"THE NEXT IDEA STARTS WITH A HELLO."* เป็นจุด trigger ให้ Navbar ขยายเป็นแผง CTA ปุ่ม **Start**

#### 2) `/login` — Demo Login Page
- **Desktop (`>= 1024px`) แบ่ง 2 คอลัมน์ซ้าย-ขวา:**
  - **ฝั่งซ้าย (Navy Story Panel `#071E40`):** โลโก้ `MU CONNECT·`, พาดหัวใหญ่ *"Find your people."* + ตัวเอียงสีทอง *"Build something together."* (SplitText + BlurText), การ์ดภาพถ่ายนักศึกษานั่งทำงานร่วมกัน (`photo-collaboration.webp`) พร้อมคำอธิบายว่าเป็นภาพประกอบ, และฟุตเตอร์
  - **ฝั่งขวา (White Form Panel กว้างสูงสุด `400px`):** ลิงก์ `← Back to home`, หัวข้อ **"Enter the demo"**, แถบปุ่มเลือก **Preview Role 3 ปุ่ม** (`Student`, `Organizer`, `Admin` — ระบุชัดว่า *no real permissions*), ฟอร์มกรอก Demo email (ค่าเริ่มต้น `user@gmail.com`) และ Password (ค่าเริ่มต้น `demo1234` มีปุ่มลูกตาโชว์/ซ่อนรหัส), ปุ่มหลักสีน้ำเงิน **"Continue to campus →"**, ตัวคั่น *"or explore instantly"*, ปุ่มรอง **"Continue as demo [role]"**
- **Mobile (`< 1024px`):** ซ่อนฝั่งซ้าย เหลือเฉพาะฟอร์มด้านขวาเต็มหน้าจอพร้อมโลโก้ด้านบน
- **พฤติกรรม:** ถ้ายังไม่เคยผ่าน Onboarding จะพาไป `/onboarding` ถ้าเคยแล้วจะพาไป `/home` (ถ้าโหลด Local Storage/IndexedDB พลาดจะแสดง `ErrorState` + ปุ่ม Retry)

#### 3) `/onboarding` — Onboarding (2 Steps)
- พื้นหลังสีอ่อน `#F5F8FC`, โลโก้ `M. MU Connect` ด้านบน, การ์ดสีขาวอยู่กลางจอ (`max-w-3xl`)
- **Progress Bar 2 ช่อง** ด้านบนการ์ด + ป้าย `STEP 1 OF 2` / `STEP 2 OF 2`
- **Step 1 — *"What are you curious about?"*:** ปุ่ม Pill รายการ Interests ให้กดเลือกหลายอัน (บังคับอย่างน้อย **3 อย่าง** — อันที่เลือกจะเป็นพื้นหลังครีมทอง `#FFF4D4` ขอบทองมีเครื่องหมายถูก)
- **Step 2 — *"What can you bring to a team?"*:** ปุ่ม Pill รายการ Skills ให้กดเลือก (บังคับอย่างน้อย **1 อย่าง**)
- แถบล่างแสดงจำนวนที่เลือกแล้ว + ปุ่ม `Back` (ใน Step 2) และปุ่ม `Continue` / `Enter the community →` บันทึกลง `localStorage` แล้วพาไป `/home`

---

### กลุ่มที่ 2: 5 หน้าหลักใน Primary Navigation

#### 4) `/home` — Home Dashboard (หน้าหลักค่าเริ่มต้น)
- **Header:** คำทักทาย *"Welcome back, [ชื่อ]."* + คำโปรย + ปุ่มรองด้านขวา **`Campus conversations`** (ลิงก์ไป `/home?view=feed`)
- **โซน 6 การ์ดทางลัด ("Where would you like to start?"):** กริด 3 คอลัมน์บนจอใหญ่ / 2 คอลัมน์บนแท็บเล็ต-มือถือ / 1 คอลัมน์บนจอเล็กมาก (`< 360px`) เป็นการ์ดสีพาสเทล 6 โทน กดได้ทั้งใบ (hover แล้วยกขึ้น 3px):
  1. **Discover People** (โทนฟ้า) → `/discover?scope=People`
  2. **Find Teams** (โทนม่วง) → `/teams`
  3. **Create a Team** (โทนเขียว) → เปิด `CreatePostModal` ในโหมด `Team` ทันที
  4. **My Teams** (โทนส้ม) → `/teams?view=mine`
  5. **Messages** (โทนชมพู) → `/messages`
  6. **My Profile** (โทนฟ้าอมเขียว) → `/profile/[username]`
- **แถบ "More around campus":** แถบลิงก์แนวนอนมีเส้นคั่นบน-ล่าง พาไป `Communities`, `Competitions`, `Events`
- **โซน "People you could connect with":** แสดงการ์ดนักศึกษาแนะนำสูงสุด 3 คน (กริด 3 คอลัมน์, อ้างอิงคะแนน matching จากโปรไฟล์ในเครื่อง) แสดง Avatar, ชื่อ, สาขา, ทักษะเด่น 2 อย่าง
- **โซน "Teams looking for members":** แสดง `TeamCard` สูงสุด 2 ทีมที่ยังไม่เต็ม ยังไม่ปิดรับสมัคร และไม่ใช่ทีมที่เราเป็นหัวหน้า (กริด 2 คอลัมน์)

#### 4b) `/home?view=feed` — Campus Conversations Feed
- ลิงก์ `← Back to your dashboard` ด้านบน
- **Header:** *"Campus conversations"* + ลิงก์ `Find a team →` + ปุ่มหลัก `+ Create post`
- **Controls:** แถบ Segmented 4 ตัวเลือก (`All posts`, `Following`, `Latest`, `Popular`) + ช่องค้นหาโพสต์/หัวข้อ + ตัวนับจำนวนโพสต์ที่พบ
- **Feed List:** เรียงการ์ด `PostCard` แนวตั้งทีละใบ (เริ่มต้นแสดง 16 โพสต์) มีปุ่ม **`Load more posts`** ด้านล่างเมื่อมีโพสต์เหลือ

#### 5) `/discover` — Discover Hub (People-first)
- **Header:** *"Discover"*
- **Directory Toolbar (กล่องขาวขอบมน):**
  - ช่อง Search ขนาดใหญ่สูง `52px` (*"Search names, skills, teams, or topics..."*)
  - แถบเลือกประเภทผลลัพธ์ (Scope): ปุ่มเด่น 3 ปุ่มพร้อมจำนวนผลลัพธ์ **`People`** (ค่าเริ่มต้น), **`Teams`**, **`All`** + Dropdown **`More…`** (เลือก `Posts`, `Competitions`, `Events`, `Communities`)
  - ตัวกรองหลัก 2 ช่องที่เปลี่ยนตาม Scope (เช่น People = Skill & Interest, Teams = Skill & Work mode)
  - ปุ่ม **`More filters`** (Desktop = กดกาง Inline `<details>`, Mobile `< 640px` = เปิด Bottom Sheet) สำหรับตัวกรองละเอียด: Faculty, Major, Year, Skill, Interest, Post category, Availability, Work mode
  - แถบชิป **Applied filters** กด `×` ลบทีละตัว หรือกด `Reset filters`
- **แถบสถานะ:** แสดงจำนวนผลลัพธ์ + ลิงก์ `Open Team Finder →`
- **พื้นที่ผลลัพธ์:**
  - ถ้าเลือกเฉพาะ Scope (เช่น `People`) แสดงกริด 2 คอลัมน์ (สูงสุด 12 รายการ + ปุ่ม `Show more`)
  - ถ้าเลือก `All` แสดงตัวอย่างหมวดละ 2 รายการเรียงลงมาครบทุกหมวด (People, Teams, Posts, Competitions, Events, Communities) พร้อมลิงก์ `View all →` และมีกล่องพับ *"Explore skills in the sample community"* ด้านล่าง

#### 6) `/teams` — Teams Board
- **Header:** *"Teams"* + ปุ่มหลัก **`+ Create a Team`** (เปิด Composer โหมด Team)
- **Segmented 3 โหมด:**
  1. **`Find teams`** (`?view=browse`): หาทีมทั้งหมดในระบบ
  2. **`My teams`** (`?view=mine`): เฉพาะทีมที่ผู้ใช้ปัจจุบันเป็นหัวหน้า (`leaderId === user.id`)
  3. **`Join requests`** (`?view=requests`): เฉพาะทีมที่ผู้ใช้กดส่งคำขอเข้าร่วมไว้ในเครื่อง
- **Directory Toolbar:** ช่อง Search + Dropdown เลือก `Open role` + ปุ่ม `More filters` (Skill, Work mode, Competition, Faculty, Application deadline: Any / 7 days / 30 days) + Applied filters
- **หัวข้อผลลัพธ์ + Sort Dropdown:** เรียงตาม `Recommended`, `Newest`, `Deadline soon`, `Most active`
- **Result Grid:** กริด 2 คอลัมน์ของ **`TeamCard`** (แสดงสูงสุด 12 ใบ + `Show more teams`) และลิงก์ด้านล่าง *"Explore competitions to build a team around"*

#### 7) `/messages` — Direct Messages Workspace
- **Header:** *"Messages"* + ปุ่มรอง **`New conversation`** (ลิงก์ไป `/people`) + หมายเหตุว่าข้อความอยู่ในเครื่องเท่านั้น
- **กรอบแชต 2 คอลัมน์ใน Card เดียว (ความสูง `min(720px, 100svh - 240px)`):**
  - **ซ้าย (`280px` บน Desktop):** ช่องค้นหาชื่อเพื่อน + รายการห้องแชตเรียงตามเวลาล่าสุด แสดง Avatar, ชื่อ, เวลา, ข้อความล่าสุด (หรือ `Draft: ...` ถ้าพิมพ์ค้างไว้), และจำนวน `unread`
  - **ขวา (Thread Area):**
    - หัวแชต: ปุ่มย้อนกลับ (เฉพาะมือถือ), Avatar + ชื่อคู่สนทนา (คลิกไปดูโปรไฟล์ได้), คำกำกับ *"Local demo conversation"*
    - พื้นที่ข้อความ (พื้นหลังสีอ่อน `#F8FAFD`, เลื่อนเฉพาะกล่องข้อความ): ฟองข้อความของเราอยู่ชิดขวาพื้นน้ำเงิน `#17468C` ตัวขาว, ของอีกฝั่งชิดซ้ายพื้นขาวขอบเทา พร้อมเวลาส่ง
    - แถบพิมพ์ข้อความด้านล่าง: ปุ่มเพิ่มอีโมจิ `🙂`, ช่องพิมพ์ (บันทึกลง Draft อัตโนมัติแยกตามห้อง), และปุ่มส่ง (รองรับพารามิเตอร์ `?user=<id>&invite=<teamId>` สำหรับเปิดแชตพร้อมข้อความชวนเข้าทีมอัตโนมัติ)
- **บน Mobile (`< 768px`):** แสดงทีละฝั่ง (หน้ารายชื่อแชต ↔ หน้าห้องแชต)

#### 8) `/profile/[username]` — Student Profile
- ลิงก์ย้อนกลับ (`BackLink`)
- **Profile Summary Card (มีเส้นสีน้ำเงินด้านบนการ์ด):**
  - Avatar ขนาดใหญ่ (`96px`), ชื่อเต็ม, `@username`, ตำแหน่ง/อีเมล (แสดงอีเมลเฉพาะโปรไฟล์ตัวเอง), `Faculty · Major · Year`
  - ปุ่มมุมขวา: ถ้าเป็นตัวเอง = ปุ่ม **`Edit profile`** (เปิด `EditProfileDialog`), ถ้าเป็นคนอื่น = ปุ่ม **`Follow / Unfollow`** + ปุ่ม **`Message`**
  - แถบแท็กสีเขียว **`Open to`** (ความพร้อมในการร่วมงาน เช่น Hackathons, Side projects)
  - แถบสถิติ 4 ค่า: `posts`, `following`, `followers`, `teams led`
- **โซน "What you have in common" (แสดงเฉพาะตอนดูโปรไฟล์คนอื่น):** สรุป Interests, Skills และ Availability ที่ตรงกับโปรไฟล์ของเรา
- **Radix Tabs 5 แท็บ (เลื่อนแนวนอนได้บนมือถือ พร้อมตัวเลขจำนวน):**
  1. **`About`:** Bio แนะนำตัว, แท็ก Skills (สีฟ้า), แท็ก Interests (สีทอง)
  2. **`Posts`:** ลิสต์ `PostCard` ที่คนนี้โพสต์
  3. **`Projects`:** เฉพาะโพสต์หมวด `Project` และ `Startup`
  4. **`Led teams`:** กริด 2 คอลัมน์ของ `TeamCard` ที่คนนี้เป็นหัวหน้า
  5. **`Achievements`:** รายการผลงาน/รางวัลพร้อมไอคอนถ้วยรางวัลสีทอง

---

### กลุ่มที่ 3: หน้ารองใน Explore Campus (Secondary Routes)

#### 9) `/people` — People Directory
- หน้ารวมรายชื่อนักศึกษาโดยเฉพาะ (แยกจาก `/discover`)
- **Directory Toolbar:** ช่อง Search (*"Name, skill, or interest"*) + ปุ่ม `More filters` ที่มี Dropdown ครบ 7 ช่อง (`Faculty`, `Major`, `Year`, `Skill`, `Interest`, `Availability`, และ `Sort`: Best match / Name)
- แสดง Applied filters, จำนวนนักศึกษา, คำอธิบายการเรียงแบบ Best match, และกริด 2 คอลัมน์ของ **`PersonCard`** (ทีละ 12 คน + ปุ่ม `Show more people`)

#### 10) `/competitions` — Competitions Board
- **Header:** *"Competitions"*
- **Toolbar:** ช่อง Search + แถบ Segmented สถานะ (`All`, `Open`, `Closing Soon`, `Upcoming`)
- **Featured Banner (แสดงเมื่อยังไม่ได้กรอง):** แถบไฮไลต์สีทองอ่อน (`--section-tint`) แสดงงานแข่งเด่น 1 งานพร้อมเดดไลน์, ขนาดทีม, สถานที่ และลิงก์ `Explore challenge →`
- **Grid 2 คอลัมน์:** การ์ด **`CompetitionCard`** แสดงสถานะ, เดดไลน์, ชื่อการแข่ง, ขนาดทีม, สถานที่, คุณสมบัติผู้สมัคร, แท็กหมวด/ทักษะ, วันแข่ง, รางวัล, ผู้จัด, ปุ่ม `Explore competition`, แชร์, บุ๊กมาร์ก, และปุ่มน้ำเงิน **`Find teammates →`** (พาไป `/teams?competition=[id]`)

#### 11) `/events` — Events & Gatherings
- **Header:** *"Events & gatherings"* + ปุ่ม Segmented สลับโหมดขวาบน: **`Cards`** | **`Calendar`**
- **Toolbar & Category Pills:** ช่อง Search + แถบปุ่มทรงเม็ดยา (Pill) เลื่อนแนวนอนเลือกหมวดหมู่อีเวนต์ (`All`, Workshop, Talk, Meetup, ฯลฯ)
- **โหมด `Cards`:** ลิสต์ **`EventCard`** แนวตั้ง แต่ละใบมีกล่องวันที่สีคอรัลซ้ายมือ (เลขวัน + เดือน), แท็กหมวดหมู่, ปุ่มบุ๊กมาร์ก, ชื่อกิจกรรม, ผู้จัด, เวลา/สถานที่, จำนวนผู้เข้าร่วมตัวอย่าง และปุ่ม **`I'm going` / `Cancel RSVP`** (บันทึกในเครื่อง) — *หมายเหตุ: โพสต์ประเภท Event ที่สร้างจาก Composer จะโผล่ในหน้านี้ด้วยอัตโนมัติ*
- **โหมด `Calendar` (`event-calendar.tsx`):** ปฏิทินรายเดือน (จันทร์–อาทิตย์) เปลี่ยนเดือนซ้าย/ขวาได้ วันที่มีกิจกรรมจะมีจุดสีทอง กดเลือกวันแล้วจะแสดงรายการ `EventCard` ของวันนั้นด้านล่าง

#### 12) `/communities` — Communities Directory
- **Header:** *"Communities"*
- **Toolbar:** ช่อง Search คอมมูนิตี้หรือหัวข้อ
- **Grid 2 คอลัมน์:** การ์ด **`ClubCard`** (9 ชมรม/คอมมูนิตี้ตัวอย่าง) แสดงไอคอนสีเขียวน้ำทะเล, ชื่อคอมมูนิตี้, คำอธิบาย, แท็ก, ลิงก์ไปโพสต์ที่เกี่ยวข้องล่าสุด 1 โพสต์, จำนวนสมาชิกตัวอย่าง และปุ่ม **`Join community` / `Leave community`**

#### 13) `/saved` — Saved for Later
- **Header:** *"Saved for later"*
- **Radix Tabs 4 หมวดพร้อมตัวเลข:** `Posts`, `Teams`, `Competitions`, `Events` (เปิดมาจะเลือกแท็บแรกที่มีรายการโดยอัตโนมัติ)
- แสดงรายการที่ผู้ใช้กดบุ๊กมาร์กไว้ในกริด 2 คอลัมน์ (ใช้ `PostCard`, `TeamCard`, `CompetitionCard`, `EventCard` ตามแท็บ) ถ้าว่างจะขึ้น `EmptyState` พร้อมปุ่มพาไปสำรวจหมวดนั้น

#### 14) `/notifications` — Notifications Center
- **Header:** *"Notifications"* + จำนวนที่ยังไม่อ่าน + ปุ่ม **`Mark all as read`**
- **Controls:** Segmented 6 หมวด (`All`, `Mentions`, `Teams`, `Follows`, `Competitions`, `System`) + Checkbox **`Unread only`**
- **List View:** ลิสต์แถวคั่นเส้นบาง รายการที่ยังไม่อ่านมีพื้นหลังฟ้าจาง `#EAF1FC/50` และป้าย `Unread` แต่ละแถวมีไอคอนตามหมวด, หัวข้อ, รายละเอียด, เวลา, ลิงก์ **`Open update →`** (คลิกแล้ว mark read อัตโนมัติ), และปุ่ม `Mark as read`

#### 15) `/me` — My Activity Dashboard
- **Header:** *"My Activity"* + ปุ่ม `View profile →`
- **Stats Strip (4 ช่องแบ่งเส้นบน-ล่าง):** `Posts created`, `Teams led`, `Saved items`, `Following`
- **6 โซนเนื้อหา (เรียง 2 คอลัมน์เมื่อจอ `>= 1100px`):**
  1. **My posts** (3 โพสต์ล่าสุดของเรา + ลิงก์ดูทั้งหมด)
  2. **Teams I lead** (ทีมที่เราสร้าง)
  3. **Join requests** (ทีมที่เรากดขอเข้าร่วม)
  4. **Saved competitions** (งานแข่งที่บุ๊กมาร์กไว้)
  5. **Upcoming events** (อีเวนต์ที่กด RSVP `I'm going` ไว้และยังไม่หมดเขต)
  6. **Recent activity** (ไทม์ไลน์ 5 กิจกรรมล่าสุดจากการโพสต์และการส่งข้อความ)

---

### กลุ่มที่ 4: หน้ารายละเอียด (Detail Pages)

#### 16) `/posts/[id]` — Post Detail
- `BackLink` กลับหน้าเดิม
- **การ์ดโพสต์หลัก:** Avatar + ชื่อผู้เขียน (ลิงก์ไปโปรไฟล์) + สาขา + เวลา + แท็กหมวดหมู่, หัวข้อขนาดใหญ่, เนื้อหาเต็ม, กล่องวันเวลา/สถานที่ (ถ้าเป็นโพสต์ Event), แท็กทั้งหมด, **`PostImageGrid`** (แกลเลอรีรูปภาพ 1–5 รูป กดขยายเต็มจอได้), แถบปุ่ม `Like` (พร้อมตัวเลข), `Save`, `Share` (ก๊อปลิงก์)
- **การ์ด Conversation (ด้านล่าง):** หัวข้อพร้อมจำนวนคอมเมนต์, ฟอร์มช่องพิมพ์คอมเมนต์ (ขั้นต่ำ 2 ตัวอักษร) + ปุ่มส่ง, และรายการคอมเมนต์ทั้งหมดเรียงจากเก่าไปใหม่

#### 17) `/teams/[id]` — Team Recruitment Detail
- `BackLink` กลับ `/teams`
- **การ์ดใหญ่ที่มีแบนเนอร์หัวสีน้ำเงิน `#17468C`:** แท็กชื่อการแข่งขันสีทอง (หรือ Independent project), ชื่อทีม, สถานะ (*Looking for collaborators / Team full / Applications closed / Your team*), และแถบข้อมูลสั้น (จำนวนคน, โหมด/สถานที่, เดดไลน์)
- **แถบ Anchor Navigation:** `Overview` | `Skills needed` | `Members`
- **แถบปุ่ม Action:** ปุ่มหลัก **`Request to join` / `Withdraw request`** + ปุ่มรอง **`Save team`**
- **เนื้อหา 2 คอลัมน์ (`1fr` + `230px` Sidebar):**
  - **ซ้าย:** *About the project*, *Objectives* (รายการหัวข้อ), *Open positions* (รายชื่อตำแหน่งพร้อมป้าย `Open` สีทอง / `Filled` สีเขียว), *Skills needed* (แท็กฟ้า), *Timeline* (วันปิดรับสมัครและวันแข่ง)
  - **ขวา (Soft Card "Team at a glance"):** Progress bar จำนวนสมาชิก, ลิงก์ไปโปรไฟล์ **Team leader**, รายชื่อ **Members**, ข้อกำหนดคณะ (ถ้ามี), ช่องทางติดต่อ + ลิงก์ **`Message leader`**, และวันปิดรับสมัคร

#### 18) `/competitions/[id]` — Competition Detail
- `BackLink` กลับ `/competitions`
- **Hero Banner สีน้ำเงินขอบมน `24px` (มีลวดลายวงแหวนสีทองมุมขวาบน):** ป้ายสถานะ+เดดไลน์, ชื่อการแข่งขัน, ผู้จัด, คำอธิบาย, และ 3 ปุ่ม: ปุ่มสีเหลืองทอง **`Find teammates →`** (`/teams?competition=[id]`), **`Save`**, **`Share`**
- **แถว Info Cards 4 ใบ:** Competition date, Register by, Location, Prize
- **เนื้อหา 2 คอลัมน์:**
  - **ซ้าย (Card ขาว):** About the challenge, Requirements (ลิสต์เงื่อนไข), Important dates (ไทม์ไลน์), Skills & categories
  - **ขวา (Soft Card):** *Who can join?* (คุณสมบัติ + ขนาดทีม), *Need a team?* + ปุ่ม `Explore teams`
- **โซนด้านล่าง:** *"Teams recruiting for this challenge"* แสดงกริด 2 คอลัมน์ของ `TeamCard` ที่ผูกกับการแข่งขันนี้

#### 19) `/communities/[slug]` — Community Detail
- `BackLink` กลับ `/communities`
- **Header Card:** ชื่อคอมมูนิตี้, คำอธิบาย, จำนวนสมาชิกตัวอย่างและจำนวนโพสต์ที่เกี่ยวข้อง, ปุ่ม **`Join community` / `Leave community`**
- **Segmented 3 แท็บ:**
  1. **`Posts`:** โพสต์ที่แท็กตรงกับคอมมูนิตี้ (สูงสุด 5 โพสต์)
  2. **`Members`:** แสดงตัวอย่างนักศึกษา 6 คนในกริด `PersonCard` (มีป้ายบอกชัดว่าไม่ใช่รายชื่อสมาชิกจริง)
  3. **`About`:** คำอธิบายคอมมูนิตี้ + แท็กสีทอง

---

## 7. Global Modals & Reusable Domain Cards

### Modals ที่เรียกใช้ได้ทั่วแอป
1. **Create Post Modal (`src/components/posts/create-post-modal.tsx`):**
   - เลือกหมวดหมู่ได้ **15 หมวด** (`General`, `Friends`, `Team`, `Competition`, `Project`, `Question`, `Study`, `Research`, `Startup`, `Technology`, `Design`, `Gaming`, `Sports`, `Activity`, `Event`)
   - กรอก Title (สูงสุด 120 ตัวอักษร), Content (สูงสุด 2,000 ตัวอักษร), Tags (คั่นด้วยคอมมา)
   - **อัปโหลดรูปภาพ (`PostImageUploader`):** รองรับ JPEG/PNG/WebP สูงสุด 5 รูป (ไม่เกิน 8MB/รูป), ลากวางได้, ย่อขนาดอัตโนมัติไม่เกิน 2560px, จัดลำดับรูปได้ (ถ้าโพสต์รูปทั่วไป Title/Caption ไม่บังคับ)
   - **Dynamic Fields:**
     - หมวด `Team` / `Competition` / `Project`: เพิ่มช่อง Competition, Roles needed, Team size (เช่น `1 of 5`), Deadline, Work mode, Location, Faculty requirement, Contact method (สร้างทั้ง Post และ TeamRecruitment พร้อมกันแบบ Atomic)
     - หมวด `Event`: เพิ่มช่อง Event date, Event time, Event location (โผล่ในหน้า `/events` ด้วย)
   - **Draft อัตโนมัติ:** กด `Save draft` หรือปิด Modal ขณะพิมพ์ค้างไว้ ระบบจะเซฟข้อความ+รูปลง IndexedDB และกู้คืนเมื่อเปิดใหม่ (มีปุ่ม `Discard draft`)
2. **Global Search Palette (`⌘K` / `Ctrl+K`, `src/components/layout/search-palette.tsx`):**
   - Command Palette (`cmdk`) ค้นหาข้ามทุกหมวดพร้อมกัน: `People`, `Teams`, `Posts`, `Competitions`, `Events`, `Communities` เลือกแล้วกระโดดไปหน้านั้นทันที
3. **Edit Profile Dialog (`src/components/people/edit-profile-dialog.tsx`):**
   - แก้ไข Name, Bio, Faculty, Major, Year (1–8), Skills, Interests, Open to (คั่นด้วยคอมมา) บันทึกลง `localStorage`
4. **Post Image Lightbox (`src/components/posts/post-image-lightbox.tsx`):**
   - ดูรูปภาพในโพสต์แบบเต็มจอ เปลี่ยนรูปด้วยปุ่มลูกศร/คีย์บอร์ด/ปัดนิ้ว (Swipe) และกด Escape เพื่อปิด

### หน้าตาของ Domain Cards ทั้ง 6 แบบ (`src/components/shared/cards/`)
- **`PersonCard`:** Avatar + ชื่อ/สาขา/ชั้นปี/คณะ, ทักษะเด่น 1 อัน, Bio 2 บรรทัด, ชิปทักษะ 3 อัน, แถบ `Open to`, จำนวนความสนใจที่ตรงกัน, ปุ่มหลัก `View profile →` + ปุ่มรอง `Follow`, และแถบพับ `<details>` ชื่อ *"Connect & match details"* (ข้างในมีปุ่ม `Message`, ปุ่ม `Invite to team` ที่เปิด Modal เลือกทีมของเรา, และคะแนน Local relevance เต็ม 100)
- **`TeamCard`:** ชื่อการแข่ง (หรือ Independent project), ชื่อทีม, ปุ่มบุ๊กมาร์ก, แท็กสถานะ (`Recruiting` / `Team full` / `Applications closed`) + ตำแหน่งที่เปิดรับ (สีฟ้า), เดดไลน์ + จำนวนคน + โหมด/สถานที่, คำอธิบาย 2 บรรทัด, แท็กทักษะ, ชื่อหัวหน้าทีม+เงื่อนไขคณะ, ปุ่ม `View team →` + ปุ่ม `Request to join`
- **`PostCard`:** Avatar+ผู้เขียน+คณะ+เวลา+ป้ายหมวดหมู่, หัวข้อ+เนื้อหา 3 บรรทัด, แถบข้อมูล Event (ถ้ามี), กล่องลิงก์ทีมรับสมัคร (ถ้าเป็นโพสต์หาทีม), แท็ก, แกลเลอรีรูป (`PostImageGrid`), แถบล่างปุ่ม Like / Comment / Bookmark / Share
- **`CompetitionCard`:** แท็กสถานะ+เดดไลน์+บุ๊กมาร์ก, ชื่อการแข่ง, ขนาดทีม/สถานที่/คุณสมบัติ, คำอธิบาย, แท็กหมวดสีทอง+ทักษะ, วันแข่ง+รางวัล, ชื่อผู้จัด, ปุ่ม `Explore competition`, ปุ่มแชร์, และปุ่มน้ำเงินเต็มแถว `Find teammates →`
- **`EventCard`:** กล่องวันที่สีคอรัลซ้ายมือ, แท็กหมวด+บุ๊กมาร์ก, ชื่อกิจกรรม, ผู้จัด, เวลา/สถานที่, จำนวนผู้เข้าร่วมตัวอย่าง + ปุ่ม `I'm going` / `Cancel RSVP`
- **`ClubCard`:** ไอคอน+ชื่อคอมมูนิตี้, คำอธิบาย, แท็ก, ลิงก์ "Related conversation" 1 โพสต์, จำนวนสมาชิกตัวอย่าง + ปุ่ม `Join / Leave community`

---

## 8. โครงสร้างโฟลเดอร์สำคัญ (Quick File Map)

```text
muge-project/
├── PROJECT_SUMMARY.md                 # ไฟล์สรุปนี้ (สำหรับให้ AI อ่านบริบทเร็วๆ)
└── mu-commu-hub/                      # Root ของแอป Next.js
    ├── PRODUCT.md                     # ขอบเขตโปรดักต์ กลุ่มผู้ใช้ และหลักการ
    ├── DESIGN.md                      # Design System ฉบับเต็ม (Tokens, สี, ฟอนต์, Spacing)
    ├── README.md                      # คู่มือรันและรายละเอียดทางเทคนิค
    ├── docs/MU-CONNECT-V6.md          # บันทึกการปรับปรุง V6 UX Overhaul
    ├── public/
    │   ├── mockServiceWorker.js       # MSW Service Worker
    │   ├── models/mu-emblem.glb       # โมเดล 3D หน้า Welcome
    │   └── images/welcome/            # รูปภาพ WebP หน้า Welcome & Login
    ├── scripts/                       # สคริปต์ Playwright ตรวจ Smoke, UI, V6, Motion, Auth, Images
    └── src/
        ├── app/                       # Next.js App Router pages, layout.tsx, globals.css
        ├── components/
        │   ├── layout/                # app-shell, navigation, search-palette, page-loading
        │   ├── welcome/               # hero, benefits, talents, welcome-navbar, university-emblem, welcome.css
        │   ├── posts/                 # create-post-modal, post-image-{uploader,grid,lightbox}
        │   ├── people/                # edit-profile-dialog
        │   ├── events/                # event-calendar
        │   ├── shared/cards/          # PersonCard, TeamCard, PostCard, CompetitionCard, EventCard, ClubCard
        │   ├── ui/                    # Radix/shadcn primitives (button, sidebar, sheet, tabs, dialog, etc.)
        │   └── *.tsx                  # React Bits components (Galaxy, LightRays, Folder, DriftWall, etc.)
        ├── data/                      # welcome.ts (ข้อมูลการ์ดหน้าแรก), drift-wall-images.json
        ├── features/                  # ไฟล์ View ของทุกหน้าเว็บ (*-view.tsx, home-feed.tsx, shared-controls.tsx)
        ├── lib/
        │   ├── api/client.ts          # Typed API client เรียก /api/*
        │   ├── db/                    # Dexie schema (index.ts), post/image/draft repositories
        │   ├── mock/                  # Seed data แยกตามโดเมน (users, posts, teams, competitions, events, ...)
        │   ├── validation/            # Zod schemas (create-post, post-images, post-payload)
        │   ├── discovery.ts           # ระบบ Filter และคำนวณ Match Score
        │   └── navigation.ts          # useUrlState, withReturnTo
        ├── mocks/handlers/index.ts    # MSW API handlers ทั้งหมด
        ├── stores/app.ts              # Zustand global store
        └── types/                     # TypeScript types แยกตามโดเมน
```

---

## 9. คำสั่งรันและตรวจสอบงาน (Run & Verification Commands)

รันในโฟลเดอร์ `mu-commu-hub/`:

```bash
npm install
npm run dev              # เปิดเซิร์ฟเวอร์พัฒนาที่ http://localhost:3000
npm run typecheck        # ตรวจ TypeScript (tsc --noEmit)
npm run lint             # ตรวจ ESLint
npm run build            # ทดสอบ Production Build

# ชุดทดสอบเบราว์เซอร์ (ต้องเปิด dev server ไว้ก่อน)
npm run test:smoke       # ตรวจ route หลัก & responsive overflow
npm run test:v6          # ตรวจเมทริกซ์ V6 (20 views x 6 ขนาดจอ)
npm run test:ui          # ตรวจ URL state, validation, search, tabs, sheets
npm run test:interactions# ตรวจการโพสต์, คอมเมนต์, บุ๊กมาร์ก, แชต, โปรไฟล์ ข้าม refresh
npm run test:images      # ตรวจการอัปโหลดรูป, draft, lightbox
npm run test:auth        # ตรวจ session restore, login, onboarding, DB recovery
npm run test:motion      # ตรวจแอนิเมชันและ 3D หน้า Welcome
```

---

## 10. ตัวอย่างวิธีใช้ไฟล์นี้สั่งงาน AI (Prompt Template)

เวลาเริ่มคุยกับ AI ตัวใหม่ สามารถแนบไฟล์ `PROJECT_SUMMARY.md` (และถ้าแก้งาน UI แนบ `mu-commu-hub/DESIGN.md` เพิ่มด้วย) แล้วสั่งงานแบบนี้ได้เลย:

```text
อ่านไฟล์ PROJECT_SUMMARY.md เพื่อเข้าใจโปรเจกต์ MU Connect ก่อนนะ
ตอนนี้ฉันอยากให้ช่วยแก้หน้า [ชื่อหน้า / Route เช่น /teams หรือ /home]
สิ่งที่อยากปรับคือ: [อธิบายสิ่งที่อยากเพิ่มหรือแก้]
เงื่อนไข: ทำตาม Design System และกฎเหล็กในเอกสาร (Frontend-only, คงสี #17468C/#A5812D, รองรับมือถือ, ไม่ทำข้อมูลเดิมใน IndexedDB พัง)
```
