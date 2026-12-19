# MU Connect V7 — Production Backend Setup & Deployment Guide
# คู่มือการตั้งค่า Supabase Backend และ Deploy MU Connect V7 บน Production

> **Dual-Mode Architecture:** MU Connect V7 supports two runtime adapters controlled by `NEXT_PUBLIC_DATA_MODE`:
> - **`local`** *(Default)* — 100% offline-ready Dexie v3 IndexedDB (`mu-connect-v7`), zero backend credentials required.
> - **`supabase`** *(Production)* — Supabase PostgreSQL (14 RLS-protected tables + atomic RPCs), Supabase Auth, Supabase Storage (3 public + 1 private signed-URL bucket), Supabase Realtime, and Server-Side Operations Vault (`/api/ops/*`).

---

## Step 1: Create a Supabase Project (Free Tier) · สร้างโปรเจกต์ Supabase

1. Go to [https://supabase.com/dashboard](https://supabase.com/dashboard) and click **New Project**.
2. Choose **Region:** `Southeast Asia (Singapore)` (`ap-southeast-1`) for lowest latency across Thailand / Mahidol Salaya & Bangkok campuses.
3. Save your database password securely, then wait ~1–2 minutes for provisioning.
4. Open **Project Settings → API** and keep these 3 values handy:
   - **Project URL** (`https://<project-ref>.supabase.co`)
   - **`anon` public key** (browser-safe; guarded by PostgreSQL RLS)
   - **`service_role` secret key** (**SERVER-ONLY** — never expose in client code or Git!)

---

## Step 2: Run Database Migrations (SQL Editor) · รัน SQL Migrations

Open **SQL Editor → New Query** in Supabase Dashboard and run the two migration files **in exact order**:

1. Copy and execute the full contents of [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql)
   - Creates all **14 normalized tables**, indexes, triggers (`handle_new_user`, `guard_profile_sensitive_columns`, live participant/member/message counters), atomic RPCs (`rpc_rsvp_event`, `rpc_cancel_rsvp`, `rpc_mark_conversation_read`), and registers `public.messages` + `public.conversations` on the `supabase_realtime` publication.
2. Copy and execute the full contents of [`supabase/migrations/002_rls_and_storage.sql`](./supabase/migrations/002_rls_and_storage.sql)
   - Enables **3-Tier RBAC Row Level Security (`user` / `personnel` / `admin`)** on all 14 tables (append-only `audit_logs`, zero-client-access `system_settings`) and provisions all **4 Storage Buckets** with path-scoped RLS (`<bucket>/<auth.uid()>/<file>`):
     - `avatars` *(public, max 4 MB)*
     - `gallery` *(public, max 8 MB)*
     - `event-covers` *(public, max 8 MB)*
     - `chat-media` *(**private**, max 8 MB — participant-only signed URLs)*
3. Copy and execute the full contents of [`supabase/migrations/004_service_role_grants.sql`](./supabase/migrations/004_service_role_grants.sql)
   - Explicitly grants `service_role` table, sequence, and function privileges across `public.*` so server-side Operations Console APIs (`/api/ops/*` and `system_settings`) never hit PostgreSQL `42501 permission denied`.
4. Copy and execute the full contents of [`supabase/migrations/005_phase7_1_creator_crud_rls.sql`](./supabase/migrations/005_phase7_1_creator_crud_rls.sql)
   - Enables creator-owned `DELETE` RLS on `public.communities` (`created_by = auth.uid()`), allows creators to insert their `'owner'` membership on community creation, ensures `authenticated` table privileges, and adds automatic cleanup triggers for orphaned `event_group` / `team_group` conversations when events or connect listings are deleted.
5. Copy and execute the full contents of [`supabase/migrations/006_phase7_2_follows_privacy.sql`](./supabase/migrations/006_phase7_2_follows_privacy.sql)
   - Adds `show_follow_lists` privacy setting on `public.profiles`, creates the `public.user_follows` table with privacy-enforced RLS, and provisions `public.get_follow_counts(uuid)` and `public.get_follow_list(uuid, text)` RPCs.
6. Copy and execute the full contents of [`supabase/migrations/007_phase7_3_gallery_interactions.sql`](./supabase/migrations/007_phase7_3_gallery_interactions.sql)
   - Creates `public.gallery_likes` and `public.gallery_comments` referencing `public.gallery_items(id)` with author/photo-owner delete RLS and the Egress-friendly `public.get_gallery_interaction_counts(uuid[])` batch helper.
7. Copy and execute the full contents of [`supabase/migrations/008_phase8_performance_indexes.sql`](./supabase/migrations/008_phase8_performance_indexes.sql)
   - Additive `CREATE INDEX IF NOT EXISTS` performance indexes for bounded feed pagination, chat scrollback history, unread containment scans, batched community member lookups, and creator ownership filters.

### Verification SQL · ตรวจสอบว่า Schema, RLS, Storage และ Realtime พร้อมใช้งาน

Run this snippet in **SQL Editor** — you should see `14` RLS-enabled tables, `4` storage buckets, and `2` Realtime tables (`conversations`, `messages`):

```sql
-- 1) Expect 14 tables with rowsecurity = true
SELECT tablename, rowsecurity
  FROM pg_tables
 WHERE schemaname = 'public'
 ORDER BY tablename;

-- 2) Expect 4 buckets: avatars (true), event-covers (true), gallery (true), chat-media (false)
SELECT id, public, file_size_limit
  FROM storage.buckets
 WHERE id IN ('avatars', 'gallery', 'event-covers', 'chat-media')
 ORDER BY id;

-- 3) Expect conversations & messages in supabase_realtime
SELECT tablename
  FROM pg_publication_tables
 WHERE pubname = 'supabase_realtime'
   AND schemaname = 'public'
 ORDER BY tablename;
```

---

## Step 3: Configure Supabase Authentication, 6-Digit Email OTP & Domain Hook · ตั้งค่า Auth, OTP 6 หลัก และจำกัดอีเมลมหิดล

In Supabase Dashboard → **Authentication**:

1. **Providers → Email:**
   - Ensure **Email** provider is enabled and **Confirm email** is turned **ON** for production/staging OTP testing.
2. **Custom SMTP (Gmail App Password / Resend) & 6-Digit OTP Template (`{{ .Token }}`):**
   - Go to **Project Settings → Authentication → SMTP Settings** and enable **Custom SMTP** (e.g., Gmail `smtp.gmail.com` port `465`/`587` with a Google App Password, or Resend) so verification emails deliver reliably beyond Supabase's built-in rate limits.
   - Go to **Authentication → Email Templates → Confirm signup** and ensure the template displays **`{{ .Token }}`** prominently so students receive a crisp **6-digit verification code** they can enter directly on `/login` (`supabase.auth.verifyOtp({ email, token, type: 'signup' })`).
3. **URL Configuration:**
   - **Site URL:** `http://localhost:3000` *(update to `https://<your-vercel-domain>` once deployed)*
   - **Redirect URLs** (add both):
     - `http://localhost:3000/auth/callback`
     - `https://<your-vercel-domain>/auth/callback`
4. **Database-Level Mahidol Email Enforcement (Optional Campus-Only Launch · จำกัดเฉพาะอีเมลมหิดลระดับฐานข้อมูล):**
   - Keeps direct Supabase API sign-up requests locked exclusively to the 4 official Mahidol domains (`@student.mahidol.ac.th`, `@mahidol.ac.th`, `@mahidol.edu`, and `@alumni.mahidol.ac.th`):
     1. Run [`supabase/migrations/003_mahidol_email_auth_hook.sql`](./supabase/migrations/003_mahidol_email_auth_hook.sql) in **SQL Editor** (creates `public.hook_enforce_mahidol_email(event JSONB)` granted exclusively to `supabase_auth_admin`).
     2. In Supabase Dashboard, open **Authentication → Hooks → Before User Created**, enable the hook, and select **`public.hook_enforce_mahidol_email`**.
     3. Set `NEXT_PUBLIC_ENFORCE_MAHIDOL_EMAIL=true` in `mu-commu-hub/.env.local` and your Vercel project Environment Variables. *(Keep `false` and leave the hook disabled during open external staging demos.)*

---

## Step 4: Configure Environment Variables & Vault Secret · ตั้งค่า `.env.local`

Copy `.env.example` to `mu-commu-hub/.env.local` (`.env.local` is gitignored — never commit it!).

### Generate `OPS_VAULT_COOKIE_SECRET` (32+ bytes hex)

- **macOS / Linux / Git Bash:**
  ```bash
  openssl rand -hex 32
  ```
- **Windows PowerShell (using Node.js):**
  ```powershell
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```

### Populate `mu-commu-hub/.env.local`

```env
# Switch active adapter to Supabase PostgreSQL
NEXT_PUBLIC_DATA_MODE=supabase

# Public browser keys (guarded by PostgreSQL RLS)
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-public-key>

# [SERVER-ONLY] Never expose to browser or commit to Git
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-secret-key>
OPS_VAULT_COOKIE_SECRET=<64-hex-char-random-secret>
OPS_VAULT_DEFAULT_PASSCODE=<strong-initial-vault-passcode>

# Optional campus domain gate (`false` for staging, `true` for campus launch)
NEXT_PUBLIC_ENFORCE_MAHIDOL_EMAIL=false
```

---

## Step 5: Seed Staging Data OR Promote Your First Real Admin · สร้างข้อมูล Staging / ตั้งค่า Admin

### Option A — Run the Idempotent Staging Seed Script (Recommended for Staging)

From `mu-commu-hub/`:

```bash
npm run seed:supabase
```

The script safely creates (without duplicating on re-runs):
- **6 verified Mahidol staging users** (`email_confirm: true`, password `MuConnect2026!`):
  - `admin@student.mahidol.ac.th` — **Admin** (`@tester`, ICT)
  - `nattapong.w@student.mahidol.ac.th` — **Personnel** (Engineering)
  - `sirinya.k@student.mahidol.ac.th` — **Personnel** (Science)
  - `kritsada.b@student.mahidol.ac.th` — **User** (MUIC)
  - `kanya.t@student.mahidol.ac.th` — **User** (Medicine Siriraj)
  - `tawan.ph@student.mahidol.ac.th` — **User** (College of Music)
- **5 cross-faculty communities** + memberships + pinned/regular board posts
- **6 upcoming casual & serious events** + RSVPs + linked event group chats
- **5 dual-mode Connect listings** + join requests
- **Sample gallery items, direct/group chat messages, 4 reports** (all statuses/priorities), and **14 days of audit logs**
- **Server-side Operations Vault bootstrap** (`system_settings['console_security']` hashed with `scrypt`, preserving any already-rotated passcode)

### Option B — Production Launch (Promote Your First Real User to `admin`)

Sign up normally via `/login`, complete `/onboarding`, then run this SQL once in Supabase **SQL Editor**:

```sql
UPDATE public.profiles
   SET role = 'admin',
       onboarded = true
 WHERE email = 'your.name@student.mahidol.ac.th';
```

*(Note: After promotion, all future role changes should be performed inside the Operations Console `/wingardiumleviosa/roles`, which enforces server-side RBAC, self-demotion protection, last-admin protection, and immutable audit logging.)*

---

## Step 6: Live End-to-End Verification Checklist · เช็กลิสต์ทดสอบระบบจริง

Start the app locally in `supabase` mode (`npm run dev` inside `mu-commu-hub/`):

1. **Auth & Onboarding:**
   - Sign in as a seeded user (or register a new account at `/login` and finish `/onboarding`).
   - Verify browser refresh retains the session via Supabase HTTP cookies (`src/proxy.ts`).
2. **Dual-Mode Events & Atomic RSVP:**
   - Open `/home`, RSVP to an event, verify `current_participants_count` increments immediately and the linked **Event Group Chat** appears in `/messages`.
3. **Realtime Chat & Private Signed-URL Media:**
   - Open `/messages` in two different browser windows (e.g., `admin@student.mahidol.ac.th` and `kanya.t@student.mahidol.ac.th`).
   - Send a text message and an image attachment; verify instant delivery without page refresh and confirm the image loads via a time-limited signed URL from private bucket `chat-media`.
4. **Stealth Operations Console (`/wingardiumleviosa`) & 3-Layer RBAC:**
   - Verify `/admin` returns **404 Not Found**, `/robots.txt` disallows `/wingardiumleviosa` and `/api/ops/`, and `/wingardiumleviosa` sends `X-Robots-Tag: noindex, nofollow, noarchive`.
   - Sign in as a standard `user` → `/wingardiumleviosa` shows an innocuous 404/access-denied state with zero clues.
   - Sign in as `admin` → navigate to `/wingardiumleviosa` → unlock with `OPS_VAULT_DEFAULT_PASSCODE` → confirm `httpOnly` cookie `mu_ops_vault` is set (invisible to `document.cookie`).
   - Submit a student report from `/home` or `/communities` → verify it appears in `/wingardiumleviosa/reports` → preview the target → triage/resolve → confirm an immutable row appears in `/wingardiumleviosa/logs` → test JSON & RFC-4180 CSV export.
   - Sign in as `personnel` → confirm `/wingardiumleviosa/roles` is read-only / blocked from changing roles or vault settings (`403`) and cannot moderate an `admin`.

---

## Step 7: Deploy to Vercel Free Tier · นำขึ้น Production บน Vercel

1. Push your repository to GitHub (confirm `.env.local` is NOT tracked via `git status`).
2. Import the repository in [Vercel](https://vercel.com/new):
   - **Root Directory:** `mu-commu-hub`
   - **Framework Preset:** `Next.js`
   - **Build Command:** `npm run build` *(or `npm run build -- --webpack` if behind restricted font proxies)*
3. Under **Project Settings → Environment Variables**, add all 7 variables from Step 4 (`NEXT_PUBLIC_DATA_MODE=supabase`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OPS_VAULT_COOKIE_SECRET`, `OPS_VAULT_DEFAULT_PASSCODE`, `NEXT_PUBLIC_ENFORCE_MAHIDOL_EMAIL`).
4. Deploy! Copy your live Vercel URL (`https://<your-app>.vercel.app`) and add `https://<your-app>.vercel.app/auth/callback` to Supabase **Authentication → URL Configuration → Redirect URLs** (and update **Site URL**).

### Instant Rollback Tip · วิธีสลับกลับโหมด Demo / Offline ทันที

Need to present an offline demo or roll back cleanly without touching any code? Simply change one environment variable:

```env
NEXT_PUBLIC_DATA_MODE=local
```

Redeploy (or restart `next dev`) and MU Connect V7 seamlessly switches back to its local Dexie v3 IndexedDB engine with all 7 services intact.
