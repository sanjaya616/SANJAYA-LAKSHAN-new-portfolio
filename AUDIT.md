# Full-Stack Portfolio & 3D World Audit (`AUDIT.md`)

**Repository:** `https://github.com/sanjaya616/SANJAYA-LAKSHAN-new-portfolio`  
**Owner:** Gunasirige Sanjaya Lakshan Rajapaksha (`Sanjaya Lakshan`)  
**Stack:** Vite `8.4.0`, Three.js `0.187.0` (`three/webgpu` & TSL), `@dimforge/rapier3d` `0.19.3`, `howler` `2.2.4`, `gsap` `3.15.1`, Express `5.3.0`, Drizzle ORM `0.45.4` + PostgreSQL (Cloud SQL), Firebase Auth (`firebase` `13.4.0` / `firebase-admin` `14.5.1`), Stylus `0.64.0` (`Pally`, `Nunito`, `Amatic SC`).  
**Date:** Audited prior to executing code remediations.

---

## 1. Baseline Command Verification

| Command | Status | Observed Output / Warnings |
| :--- | :--- | :--- |
| `npm run typecheck` | **PASS** | 138 modules & 7 data schema contracts verified (`scripts/type-check.mjs`). |
| `npm run lint` | **PASS** | 138 JS modules & Stylus stylesheets checked (`scripts/lint-check.mjs`). |
| `npm test` | **PASS** | `verify-portfolio.mjs` passed (11 projects, 5 skill categories, 5 milestones, 6 services, 10 offline Q&As) + `vehicle-dynamics.test.mjs` 5/5 passed. |
| `node --test scripts/portfolio-rules.test.mjs` | **PASS** | 7/7 tests passed. |
| `npm run build` | **PASS (with warnings)** | Built in 3.54s; main bundle `dist/assets/index-*.js` is **2,886.86 kB** (746.65 kB gzip), triggering Vite `> 500 kB` chunk warning. Stylus logs runtime asset path notices for `../fonts/Pally-*` and `../ui/*`. |

---

## 2. Cloud SQL Live Schema vs. `src/db/schema.ts` (CRITICAL)

Querying `information_schema.columns` on the provisioned Cloud SQL PostgreSQL database proves the live database schema is out of sync with `src/db/schema.ts` and `src/db/seed.ts`:

| Table | Missing Columns in Live Cloud SQL | Severity | Reference |
| :--- | :--- | :--- | :--- |
| `site_profile` | `full_cv_url`, `availability_status`, `availability_note`, `about_details`, `experience_entries`, `highlights`, `certifications` | **CRITICAL** | `src/db/schema.ts:45-59`, `src/db/seed.ts:64-90` |
| `projects` | `year`, `team_type`, `why_created`, `future_improvements`, `architecture`, `lessons_learned` | **CRITICAL** | `src/db/schema.ts:94-112`, `src/db/seed.ts:125-143` |
| `journey_milestones` | `image_url`, `external_link` | **CRITICAL** | `src/db/schema.ts:168-169`, `src/db/seed.ts:229-230` |
| `services` | `example_slugs` | **CRITICAL** | `src/db/schema.ts:182`, `src/db/seed.ts:248` |

**Impact:** When `SQL_HOST` is active, any Drizzle `select`/`insert`/`update` touching those columns fails at runtime against Postgres until `cloudsql.UpdateSchema` pushes `src/db/schema.ts` and missing columns (including `features_implemented` / `process` / `challenges` pairs for Case Studies if structured) are aligned.

---

## 3. Security, Authentication & Backend API Audit

1. **Unconditional Dev Auth Bypass & Unverified JWT Decoding (CRITICAL)**
   - `/src/lib/firebase-admin.ts:28-43` accepts `'mock-admin-token'`, `'mock-admin-*'`, and `'dev:*'` unconditionally even when `NODE_ENV === 'production'`.
   - `/src/lib/firebase-admin.ts:61-77` falls back to base64url-decoding **unverified JWT payloads** whenever Firebase verification is unavailable or fails.
   - `/sources/services/firebaseClient.js:35-90` falls back to a `localStorage` mock session (`sl_admin_mock_token`, `mock-admin-token`) even in production builds instead of failing closed or loading Firebase client config safely.
2. **Hardcoded Admin Email Allowlist & Documentation Mismatch (HIGH)**
   - `/src/middleware/auth.ts:20-31` hardcodes real email addresses in `DEFAULT_ADMIN_EMAILS`. Allowlist must come strictly from environment configuration (`ADMIN_ALLOWED_EMAILS` / `ADMIN_EMAILS`) with no hardcoded fallback addresses in source or docs (`README.md:146` also prints default admin emails and lists mismatched env names `SQL_DATABASE` / `ADMIN_ALLOWED_EMAILS` vs `.env.example` `SQL_DB_NAME` / `ADMIN_EMAILS`).
   - `.env.example` lacks `VITE_FIREBASE_*`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, and `ADMIN_ALLOWED_EMAILS` documentation.
3. **Gallery Reorder Payload Mismatch Bug (HIGH)**
   - `/sources/services/adminApp.js:592` sends `{ ids: gallery.map((m) => m.id) }` to `PUT /api/admin/projects/:id/media/reorder`.
   - `/server.ts:1285` validates `z.object({ mediaIds: z.array(z.number().int().positive()).min(1) })`. Reordering project gallery items always fails with HTTP 400.
4. **Missing Security Headers, Rate Limits & Admin Route Error Handling (HIGH)**
   - `/server.ts:462-466` sets only `X-Content-Type-Options` and `Referrer-Policy`. Missing `X-Frame-Options` / `frame-ancestors`, `Content-Security-Policy` tailored for WebGL/WASM/Firebase, `Strict-Transport-Security` (in production), and rate limiting on `/api/admin/*`.
   - Several `/api/admin/*` handlers (`server.ts:909-1000`, `1145-1243`, `1433-1687`) invoke `db.*` directly without `try/catch`, meaning a transient DB failure causes unhandled rejections or raw 500s instead of structured JSON error responses.
   - `/api/admin/overview` (`server.ts:885-905`) returns static fallback + empty memory logs instead of reporting live DB/storage health accurately.
5. **Upload Processing & Storage Durability (MEDIUM-HIGH)**
   - `/server.ts:469-542` saves uploaded PNG/JPG/WebP buffers directly to disk (`uploads/`) without stripping EXIF metadata or generating `sharp` optimized WebP derivatives / 16:9 game-billboard crops / thumbnails (`sharp` `0.34.5` is installed in `package.json`).
   - Note on persistence: Local disk `uploads/` is ephemeral on stateless container hosts; should support persistent object storage configuration (e.g., GCS/Firebase Storage when bucket credentials exist) and documented storage status in Admin Dashboard, while keeping `/uploads/*` confined and magic-byte validated locally.
6. **Volatile Contact Message Fallback (MEDIUM-HIGH)**
   - `/server.ts:765-830` stores contact submissions in `inMemoryContactMessages` (RAM) when DB fails/offline, returning `201 ok` even though messages vanish on restart. Submissions must persist durably (Postgres or durable retry queue file when DB briefly unreachable, or return an honest 503 error if neither durable store succeeds).

---

## 4. Classic Reader Site & Project Case Study Gaps (`Frontend A` & `Frontend B`)

1. **Missing Routes & Empty-Route Visibility Handling (`PortfolioUI.js`, `server.ts`)**
   - `/server.ts:1769-1782` supports `/experience`, `/highlights`, `/certifications`, `/guide`, etc., but `/achievements` and `/resume` are missing from `validStaticRoutes` and `PortfolioUI.js` `parsePath()`.
   - When `certifications` (`[]` in `sources/data/profile.js`) or `achievements` has zero verified records, `/sources/Game/PortfolioUI.js:1601-1615` renders a placeholder card instead of hiding the empty route/nav link cleanly.
2. **Global Navigation, Command Palette & Polish (`sources/index.html`, `PortfolioUI.js`, `portfolio.styl`)**
   - `/sources/index.html:74-96` top nav crowds 9+ buttons (wrapping awkwardly at tablet widths), has no Command Palette (`Ctrl/Cmd+K`) to jump across routes and projects, and has no scroll-progress indicator.
   - Homepage `PortfolioUI.js` uses `highlight.length` static stats without count-up animation, lacks keyboard Left/Right arrow focus scrolling and drag support on the Featured Projects strip, and `getSafeMediaMarkup` (`PortfolioUI.js:774-798`) renders literal `"MEDIA PLACEHOLDER"` / `"IMAGE UNAVAILABLE"` text strings instead of clean SVG/gradient visual fallbacks.
   - `/projects` filter state (category, technology, status, search query) is not synced to URL query parameters (`?category=...&tech=...&status=...&q=...`).
3. **Case Study Page (`/projects/:slug`) Completeness (`PortfolioUI.js:2410-2620`)**
   - Missing: sticky desktop Table of Contents (scroll-spy), reading-progress bar, Copy Link share button, Previous/Next project navigation links at bottom, disabled `Private Repository` badge when `repoUrl` is null, embedded/linked `videoUrl` support, grouped Tech Stack breakdown, Why I Built It / Future Improvements / Architecture / Lessons Learned editorial presentation, and 10-section schema alignment (`challenges[]` pairs, `process[]` steps, `lessons[]`).

---

## 5. Admin CMS Gaps (`Frontend D` — `sources/services/adminApp.js`)

1. **Sidebar & Security Lifecycle**
   - Missing `Achievements` and `Certifications` standalone sidebar entries, plus an `Audit Log` standalone filterable module.
   - Missing automatic inactivity sign-out timer and expired-token recovery state.
   - Missing unsaved-changes guard (`beforeunload` + module-switch confirmation) when editing projects/profile.
2. **Project Editor & GitHub Auto-Fill**
   - Project editor is one long scrolling form rather than tabbed (`Basics`, `Links`, `Case Study`, `Tech Stack`, `Media`).
   - Missing: `Duplicate` project action, `Autosave` drafts + local/server version history of recent saves with restore, Markdown live preview on Case Study fields, `Open to test` link validation buttons, tag-chip input with suggestions, per-project `billboardImageUrl` selector, and **Link Existing GitHub Repo** auto-fill via server-side GitHub API helper (`/api/admin/github-preview`).
3. **Media Library, Profile & Content Managers**
   - Missing upload progress indicator, WebP variant metadata / 16:9 billboard crop preview, Profile game-specific About text + Photo Wall gallery manager, Achievements/Certifications/Experience dedicated CRUD UI, and **Export CSV** on Contact Messages inbox.

---

## 6. 3D Driving Game Bugs, Dead Code & Missing Features (`Frontend C`)

1. **Dead Camera Mode Reference (`sources/Game/View.js:138`)**
   - `View.js:138` references `View.MODE_FREE`, which does not exist on `View`.
   - Camera tuning parameters are scattered across `View.js` and `vehicleDynamics.js` instead of a single exposed `View` config object.
   - Missing `KeyQ` hold-to-look-back action in Chase / First-Person, and reverse look smoothing polish.
   - In `computeFirstPersonPose` (`View.js:785-885`), chassis mesh occlusion hiding when entering First-Person mode and static obstacle raycasting ahead/behind driver head are missing.
2. **Bruno Simon Upstream Texture Remnants (`CareerArea.js`, `Game.js`) — HIGH**
   - `Game.js:180-185` and `CareerArea.js:88` load upstream Bruno Simon career slab textures (`careerHetic`, `careerUzik`, `careerImmersiveGarden`, `careerIRLTeacher`, `careerOnlineTeacher`). These must be replaced cleanly with procedural/dynamic canvas textures displaying **Sanjaya Lakshan's** real NIBM & Freelance journey milestones (`journey` API data).
3. **Hardcoded Area Data & Placeholder Textures (`LabArea.js`, `ProjectsArea.js`) — HIGH**
   - `LabArea.js:5` displays static `sources/data/lab.js` (Bruno Simon WebGL/GSAP experiments) instead of live skills/research/projects from `portfolioStore` API.
   - `ProjectsArea.js:93` hardcodes `'/projects/images/pms-pos-1.png'` fallback and has redundant project loading helpers instead of using dynamic cover/gallery media cleanly with Canvas fallback.
4. **Input Focus & Control Conflicts (`Keyboard.js`, `Player.js`, `Nipple.js`) — HIGH**
   - `Keyboard.js:24` skips `keydown` only for `input, textarea, [contenteditable]`, omitting `select`. Crucially, if a modal opens or input focuses while `W` is held, no synthetic key release runs, so the car keeps accelerating or coasting under open modals! Driving input must release active keys and apply gentle braking when `document.activeElement` is an interactive field or when `portfolioStore.modalOpen` / modal overlay is open.
   - `Player.js:242` binds `KeyH` to `honk`, which conflicts directly with the spec requirement for `KeyH` opening the **Controls Help Overlay**. Rebind Controls Help to `KeyH` / `?` and horn honk to `KeyG` / UI button (avoiding conflict while keeping horn sound + achievement working).
5. **3D Name Letters Intro (`LandingArea.js:225`) — MEDIUM-HIGH**
   - Letters currently spawn statically (`sleeping: true`) with uniform `0.22` mass and default damping; no GSAP staggered reveal (`~80ms` kinematic entrance transitioning to damped dynamic Rapier bodies with high sleep thresholds, CCD, scaled mass, and out-of-bounds plaza recovery).
6. **Drift Mechanics & Gameplay Depth Gaps (`PhysicsVehicle.js`, `Tracks.js`, `index.html`, `World.js`)**
   - Missing: explicit separated front/rear friction slip transition (normal `3.0–3.5`, drift `1.0–1.4` over ~0.15s lerp, restore ~0.4s), slip-angle drift state detector (>15 deg & >8 m/s), **Drift Meter & Combo HUD**, **Nitro burst reward** when meter fills, **World Boundary walls / Kill-plane safe respawn**, **Flip/Upside-Down >2s On-Screen Unstuck Prompt**, **Controls Overlay (`KeyH`)**, **Pause Menu (`Esc`)**, **Minimap + Fast-Travel Location Menu**, **12 Hidden Collectible Tech Badges + HUD counter (`localStorage`)**, **About Me District / Photo Wall** driven by DB profile, **Speed-Trial / Drift Challenge Zone**, **Day/Night HUD toggle**, **F3 Telemetry/Debug Overlay**, **FPS Auto-Quality Scaler**, and verified `Game.destroy()` cleanup across 10 Classic <-> 3D transitions.
7. **Bundle Size & Lazy Loading (`Game.js`, `vite.config.js`)**
   - `vite build` produces a 2.89 MB main chunk because Three.js + game world modules are eagerly imported from `index.js` even when visitors land directly on Classic Reader sub-routes (`/projects/:slug`, `/about`, `/admin`). Lazy-loading heavy game bootstrap when launching 3D mode will improve Classic mobile Lighthouse performance cleanly.
