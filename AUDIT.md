# Technical & Visual Audit Report — Sanjaya Lakshan Portfolio

**Repository:** `https://github.com/sanjaya616/SANJAYA-LAKSHAN-new-portfolio`  
**Owner:** Gunasirige Sanjaya Lakshan Rajapaksha (`Sanjaya Lakshan`)  
**Design Reference:** `https://ayushetty.me/` (`https://github.com/AyuShetty/PortFolio`)  
**Audit Scope:** Stage 1 Read-Only Technical, Visual, Functional, Security, Asset & Performance Inspection  

---

## 1. Executive Summary & Stack Architecture

- **Framework & Dev Runtime:** Vanilla ES Modules SPA on Vite (`8.3.5`) mounted via Express (`5.3.0`) middleware in `/server.ts` on port `3000` (static entry at `/sources/index.html`, bundle entry `/sources/index.js`).
- **3D Engine & Physics:** Three.js `0.187.0` (`three/webgpu` with TSL shader nodes in `/sources/Game/Rendering.js`, `/sources/Game/Reveal.js`, `/sources/Game/Materials/`), `@dimforge/rapier3d` `0.19.3` (`/sources/Game/Physics/Physics.js`, `/sources/Game/Physics/PhysicsVehicle.js`), `camera-controls` `3.1.2`, `gsap` `3.15.1`, and `howler` `2.2.4`.
- **Styling System:** Stylus (`0.64.0`) entry at `/sources/style/index.styl` importing `fonts.styl`, `general.styl`, `hud.styl`, `menu.styl`, `modals.styl`, `interactiveButtons.styl`, `portfolio.styl`, etc.
- **Database & Auth:** Drizzle ORM (`0.45.4`) + PostgreSQL (`pg` `8.23.1`, Cloud SQL connected in `asia-south1`, verified live `/api/health` returning `{"ok":true,"mode":"database"}`), Zod (`4.6.7`), Sharp (`0.34.5`), and Firebase Auth (`firebase` `13.4.0` + `firebase-admin` `14.5.1`).
- **Baseline Checks Observed Before Any Edits:**
  - `npm run typecheck` — PASS (139 modules, 7 data contracts).
  - `npm run lint` — PASS (139 JS modules & Stylus verified).
  - `npm test` — PASS (11 projects, 5 gallery categories, 5 skill categories/24 skills, 5 milestones, 6 services, 10 offline Q&As; `8/8` `vehicle-dynamics.test.mjs` passed).
  - `node --test scripts/portfolio-rules.test.mjs` — PASS.
  - `git` state: Local directory has no `.git` metadata; remote `origin` (`main`) is at commit `35605d8833da7aa3c6acf018a909b5ba3d293e49`.
  - **Key Critical Observation:** `/docs/PORTFOLIO_AUDIT.md` and `/docs/PORTFOLIO_IMPLEMENTATION_PLAN.md` document an editorial `#0d0d0d`/`#fafafa` + `#c4a574` warm-bronze + `Pally` typography Classic Website redesign that was **never applied** to `/sources/style/portfolio.styl` or `/sources/Game/PortfolioUI.js`. Live inspection confirms the Classic site still renders HUD-slate `#1D1C24`, bright orange `#EC6D2C`, handwritten `Amatic SC` on every `<h1>`/`<h2>`, a redundant hero banner above the hero card, and an oversized near-full-viewport Featured Project card layout.

---

## 2. Font Asset Inventory

| Font Family | Source / Location | Configured Weights / Faces | Current Runtime Usage | Audit Recommendation |
| :--- | :--- | :--- | :--- | :--- |
| `Pally` (`Pally-Regular`, `Pally-Medium`, `Pally-Bold`, `Pally-Variable`) | Local files in `/sources/fonts/Pally-*.{woff2,woff,ttf}` declared via `@font-face` in `/sources/style/fonts.styl:1-27` and preloaded in `/sources/index.html:62` | Regular (`400`), Medium (`500`), Bold (`700`) | **Unused** across all Stylus headings (`portfolio.styl` only references `Pally-Medium` once for `.hud-speed-value` in `hud.styl:155`; `Pally-Regular` and `Pally-Bold` have 0 active CSS rules) | **Preserve & Activate:** Assign `Pally-Bold` / `Pally-Medium` to Classic Website display headings (`h1`, `h2`, project titles, section headers) per `/docs/PORTFOLIO_IMPLEMENTATION_PLAN.md` |
| `Nunito` | Google Fonts stylesheet (`/sources/index.html:41`) + `/sources/style/general.styl:30` | Regular (`400`), Bold (`700`), Black (`900`) | Active body copy, buttons, forms, navigation links, Admin UI | **Preserve:** Keep as primary readable body & UI font across Classic Website, Admin CMS, and HUD labels |
| `Amatic SC` | Google Fonts stylesheet (`/sources/index.html:41`) + `/sources/style/general.styl:66` | Bold (`700`) | Active on 3D HUD headings, **and incorrectly forced** onto every Classic Website `<h1>`, `<h2>`, project number badge, and Admin CMS heading | **Scope Properly:** Keep `Amatic SC` in the 3D canvas signs, 3D modal `.title`, and game HUD; stop using it for Classic editorial `<h1>`/`<h2>` headings |

Verified font load via `document.fonts` at live `1440x900` Classic view: `23` font faces loaded (`Amatic SC`, `Nunito`, `Pally-Medium`), with `#reader-home h1` computed `fontFamily = "Amatic SC", sans-serif`.

---

## 3. Prioritized Issues Found (Strict Verified Schema)

### Issue ID: `AUD-001` — 3D Monument `SANJAYA LAKSHAN` Letters Spelled Backwards, Overlapping & Obstructed by Tree/Crates
- **Affected feature:** 3D Landing Plaza centerpiece `SANJAYA` / `LAKSHAN` extruded 3D typography
- **Exact file path:** `/sources/Game/World/Areas/LandingArea.js:168-317`
- **Reproduction steps:**
  1. Open `http://127.0.0.1:3000/` in a desktop browser (`1440x900`).
  2. Click `Start / Skip Intro` (`.js-skip-intro`) or press `Enter` to reveal the 3D Landing Area (`#skip`).
  3. Inspect the 3D name sculpture directly ahead of the spawn plaza (`19-3d-full-world-skip.png`).
- **Actual observed result:**
  1. Letters spell right-to-left / mirrored from the spawn camera (`startPos = (38.38, 0.745, 44.25)` sits on the camera's **right**, while `endPos = (49.70, 0.745, 38.97)` sits on the camera's **left**), AND `yaw = Math.atan2(-dir.z, dir.x)` points `ExtrudeGeometry` front `+Z` face away from the camera along `(+0.422, 0, +0.906)`.
  2. `SANJAYA` (`offset: +0.68`) and `LAKSHAN` (`offset: -0.68`) rows are only `1.36m` apart with `0.44 x 0.70 x 0.24` colliders, causing visual crowding and letter contact.
  3. Existing oak tree and explosive crates sit directly intersecting the eastern end of the plinth and letters.
- **Expected result:** `SANJAYA` (top/back row) and `LAKSHAN` (front row) face the spawn/chase camera directly, read cleanly left-to-right from viewer perspective, have clear spacing without self-collision, and have clear sightlines free of intersecting trees/crates.
- **Severity:** **BLOCKER**
- **Confirmed root cause:** `sortedRefs` sorts by `a.position.x - b.position.x` (`LandingArea.js:171`), assigning `startPos` to minimum X / maximum Z (`38.38, 44.25`). Since the chase camera looks toward `(+0.422, 0, +0.906)`, the cross product `forward × up = (-0.906, 0, +0.422)` makes decreasing-X / increasing-Z map to the **right** side of the viewport, while `rotation = +yaw` orients local `+Z` away from the camera.
- **Recommended fix:** Swap traversal direction (`from = endPos`, `to = startPos`) and orient `yaw = Math.atan2(-dir.z, dir.x)` from the viewer-left-to-right vector so local `+Z` faces the spawn camera (`-normal`), adjust `offset` separation (`±1.05m` or tiered plinth Y height), widen plinth slightly, and filter/relocate overlapping trees/crates within a clearance radius around the monument plaza.

---

### Issue ID: `AUD-002` — Mobile & Desktop 3D HUD Collision Overlaps (`Badges`, `Day`, `Help`, `Pause` vs `CAM` / `.classic-nav`)
- **Affected feature:** 3D World overlay HUD top-right controls and mobile camera toggle
- **Exact file path:** `/sources/style/hud.styl:18-41`, `/sources/style/portfolio.styl:260-340`
- **Reproduction steps:**
  1. Launch the 3D World at `375x812` mobile viewport (`09-3d-mobile-375.png`).
  2. Observe the top bar (`<= 640px`), `.js-camera-mobile-btn` (`CAM CHASE`), and `.game-hud-top`.
  3. Also inspect desktop `1440x900` (`17-3d-desktop-idle.png`, `19-3d-full-world-skip.png`) top-right corner.
- **Actual observed result:**
  - At `375x812`, `.game-hud-top` (`position: fixed; top: 60px; right: 52px; flex-wrap: wrap;`) wraps across the top width directly **on top of** `.js-camera-mobile-btn` (`CAM`), making both controls visually collide and obscure touch targets.
  - At `1440x900`, `.game-hud-top` (`top: 64px; right: 58px`) sits flush beneath `.classic-nav` with almost zero vertical breathing room and crowds the 3D corner controls.
- **Expected result:** Zero element overlap across `375px`, `414px`, `768px`, `1024px`, and `1440px` viewports; clean separation between top navigation bar, corner buttons, and 3D HUD controls, adhering to <= 15% mobile viewport overlay budget.
- **Severity:** **HIGH**
- **Confirmed root cause:** `.game-hud-top` uses hardcoded `top: 60px; right: 52px` without left bounds (`left` inset clearance for `.js-camera-mobile-btn`) and shares the exact top band as `.classic-nav` + `.camera-mobile-btn`.
- **Recommended fix:** On `max-width: 720px`, anchor `.game-hud-top` cleanly with a left safety offset (`left: 112px; right: 12px; top: 58px`) or place compact controls cleanly below/opposite `.js-camera-mobile-btn` without wrapping over it; on desktop increase `top` to `76px` with proper spacing from `.classic-nav` and right-side trigger buttons.

---

### Issue ID: `AUD-003` — Tablet & Mobile Classic Navbar Clipping and Horizontal Overflow
- **Affected feature:** `.classic-nav` global navigation bar
- **Exact file path:** `/sources/style/portfolio.styl:69-240`, `/sources/index.html:70-101`
- **Reproduction steps:**
  1. Open Classic Website at `1024x768`, `768x1024`, and `375x812` (`08-classic-1024x768.png`, `08-classic-768x1024.png`, `08-classic-375x812.png`).
  2. Inspect `.classic-nav-links` and `.classic-mode-btn` (`Explore 3D World`).
- **Actual observed result:**
  - At `768x1024`: `.classic-mobile-nav-btn` is still `display: none` (breakpoint is `max-width: 720px`), so 8 nav links try to fit inline alongside brand and utility buttons, visibly clipping `"Projects"` mid-word (`"Home About Proj"`) and cutting off `Skills..Resume`.
  - At `1024x768`: `Services..Resume` clip horizontally inside `.classic-nav-links`.
  - At `375x812`: `"Explore 3D World"` overflows outside the right border of `.classic-nav`.
- **Expected result:** Clean, unclipped navigation bar on all widths (`375px`–`1440px`): streamlined primary desktop links (or earlier mobile drawer breakpoint around `1080px` + tighter Top Bar 3-zone contract) and single-line non-overflowing `"3D World"` button on `375px` screens.
- **Severity:** **HIGH**
- **Confirmed root cause:** Too many inline items in `.classic-nav-links` (9 links) plus 4 utility controls (Search + Ctrl+K, Daylight, Admin, Classic/3D toggle) with the mobile hamburger breakpoint set too narrow (`720px`) and no responsive label compaction on `375px`.
- **Recommended fix:** Enforce the Top Bar Contract (`Brand` — `concise single-line nav links` — `primary action + theme/search icon`), switch `.classic-nav-links` to the mobile drawer below `1060px` (or trim secondary links like `Resume` into footer/CTA while keeping core nav items clean), and shorten `.classic-mode-btn` mobile label / padding at `<= 440px` so zero horizontal overflow occurs.

---

### Issue ID: `AUD-004` — GSAP `lagSmoothing` Freezes 3D Intro / `Reveal` / Nameplate / `R` Respawn Transitions on Lower-FPS Hardware
- **Affected feature:** 3D scene intro animation, radial reveal shader (`Reveal.distance`), `Intro` nameplate appearance (`showLabel()`), and `R` respawn overlay (`Overlay.show()`)
- **Exact file path:** `/sources/Game/Reveal.js:75-247`, `/sources/Game/World/Intro.js:150-175,323-342`, `/sources/Game/Overlay.js:114-137`, `/sources/Game/Game.js` (global ticker/GSAP setup)
- **Reproduction steps:**
  1. Open `http://127.0.0.1:3000/` in Chromium software WebGL (`2–8 FPS`) or constrained hardware.
  2. Observe the initial intro circle, `SANJAYA LAKSHAN` nameplate, or press `Start / Skip Intro` / `R` respawn.
  3. Measure `game.reveal.step` and `game.reveal.distance.value` over `10–30` seconds (`18-intro-true.png`, `19-3d-full-world-skip.png`).
- **Actual observed result:**
  - In `18-intro-true.png` (captured after circle hide), `Intro` nameplate `showLabel()` remained at scale `0.01` because tweens advance only `0.033s` per frame under GSAP's default `lagSmoothing(500, 33)`.
  - Clicking `#skip` triggers `back.in(1.3)` on `this.distance` (which briefly dips **negative** `-0.457`, erasing even the spawn circle) and took `62.9s` in SwiftShader to reach `step 2` instead of ~`2s`.
  - `Intro.js:154` ignores `#skip` (`location.hash.match(/skip/i)`) during `circle.hide()`, adding another delayed fade.
  - `Overlay.show()` on `R` respawn progressed to `0.01` after `1.5s`, slowing respawn recovery.
- **Expected result:** Tweens stay synchronized with real elapsed wall time (`gsap.ticker.lagSmoothing(0)` or bounded clock scaling), `Intro` nameplate (`SANJAYA LAKSHAN` + role) is immediately legible at Step 0, `Reveal.distance` never dips negative on Step 1 transition (use `power2.in` / `power3.inOut` instead of `back.in(1.3)`), `#skip` accelerates `Intro.circle.hide` too, and `R` respawn completes promptly.
- **Severity:** **HIGH**
- **Confirmed root cause:** GSAP defaults to `lagSmoothing(500, 33)`, capping tick delta to `33ms` whenever frame time > `500ms`. Combined with `back.in(1.3)` (undershoots below `0`) and missing `#skip` handling in `Intro.js:154`.
- **Recommended fix:** Configure `gsap.ticker.lagSmoothing(0)` (or safe real-time delta clamp) cleanly in `Game.js`, replace `back.in(1.3)` on `Reveal.distance` with `power2.in` (never negative), speed up `Intro.js:154` when `#skip` is active or `skipIntro()` is clicked, and ensure `showLabel()` completes cleanly even under reduced framerate.

---

### Issue ID: `AUD-005` — Schema Mismatch Silently Drops Admin-Edited Project Challenge Pairs
- **Affected feature:** Project Case Study "Engineering Challenges & Solutions" section (`/projects/:slug`)
- **Exact file path:** `/sources/services/portfolioStore.js:142-148` vs `/src/db/schema.ts:119-121`, `/server.ts:509`, `/sources/services/adminApp.js:737-740`
- **Reproduction steps:**
  1. Open `/admin`, edit any project's Case Study tab, add a Challenge & Solution pair, and save.
  2. Navigate to `/projects/:slug` on the public portfolio.
- **Actual observed result:** Server/DB/Admin save `challengePairs` using keys `{ title, detail }`. However, `portfolioStore.js:144-147` filters `pair && (pair.challenge || pair.solution)` and reads `pair.challenge` / `pair.solution`. Any pair saved with `{ title, detail }` from the DB/Admin is filtered out completely and never appears on the case study page.
- **Expected result:** Both `{ challenge, solution }` (static seed shape) and `{ title, detail }` (DB/Admin CMS shape) normalize seamlessly into `{ challenge, solution }` and render in `/projects/:slug`.
- **Severity:** **HIGH**
- **Confirmed root cause:** Unaligned field names between DB/Admin schema (`title` / `detail`) and frontend normalizer (`challenge` / `solution`) in `portfolioStore.js:144-147`.
- **Recommended fix:** Update `portfolioStore.js:142-148` to map `challenge: String(pair.challenge ?? pair.title ?? '').trim()` and `solution: String(pair.solution ?? pair.detail ?? '').trim()`, filtering when either is non-empty.

---

### Issue ID: `AUD-006` — Ephemeral Local Media Storage & Misleading `/api/admin/overview` Storage Health + `.gitignore` Gaps
- **Affected feature:** Admin Media Library uploads (`/api/admin/media`), `/uploads/:filename` serving, health reporting, and gitignore hygiene
- **Exact file path:** `/server.ts:33,136-211,882-896,1131`, `/src/db/schema.ts:145-155`, `/.gitignore:1-10`
- **Reproduction steps:**
  1. Inspect `/app/applet/uploads/` (empty directory on disk) and `/server.ts:136-211`.
  2. Inspect `/server.ts:1131` and `/.gitignore`.
- **Actual observed result:**
  1. `processUploadedAsset()` writes all original images, PDFs, and Sharp `.webp` variants (`thumb`, `med`, `large`, `billboard`) strictly to local `./uploads/`, which is wiped on container rebuilds/redeploys, causing broken images on persisted DB rows.
  2. `server.ts:1131` reports `storageMode: process.env.FIREBASE_STORAGE_BUCKET ? 'Cloud Bucket + Local Cache' : 'Local Disk (/uploads)'` even though zero GCS/Firebase Storage upload logic is implemented — misleading Admins into thinking uploads are cloud-backed.
  3. `/.gitignore` uses `.env*` without `!.env.example` and does not list `uploads/`.
- **Expected result:** Uploaded media bytes (original + derivatives) persist durably (e.g., stored in PostgreSQL `media_assets` / a `media_blobs` table or real Firebase Storage bucket when configured, with local disk acting only as cache and DB hydration on `/uploads/:filename` cache miss), `/api/admin/overview` reports actual storage mode honestly, and `/.gitignore` ignores `uploads/` while explicitly tracking `!.env.example`.
- **Severity:** **HIGH**
- **Confirmed root cause:** `processUploadedAsset` only writes local files (`fs.writeFileSync` / `sharp().toFile`), `/uploads/:filename` returns 404 if disk file is missing, and `/api/admin/overview` only checks env var presence without uploading to bucket.
- **Recommended fix:** Add durable binary storage in PostgreSQL (`media_blobs` or `data_base64` / `bytea` column on `media_assets` or child derivative table, optionally uploading to Firebase Storage bucket if admin storage is available) so `/uploads/:filename` serves from disk cache or restores transparently from PostgreSQL on cache miss, accurately reflect true `storageMode` in `/api/admin/overview`, and add `uploads/` + `!.env.example` to `/.gitignore`.

---

### Issue ID: `AUD-007` — Relative Playlist Audio Paths Break on Nested Routes
- **Affected feature:** 3D World background music playlist (`Audio.js`)
- **Exact file path:** `/sources/Game/Audio.js:173-196` vs `/sources/Game/Audio.js:74-76`
- **Reproduction steps:**
  1. Visit a nested route such as `/projects/granbell-hotel-system`.
  2. Toggle into the 3D Driving World or initialize audio.
- **Actual observed result:** `register()` (`lines 74-76`) prepends a leading `/` for non-URL paths, whereas `setPlaylist()` (`lines 173-196`) initializes `Howl` directly with `src: [ song.path ]` (`'sounds/musics/Sudo.mp3'`), causing requests to `/projects/sounds/musics/Sudo.mp3` (HTTP 404).
- **Expected result:** Root-relative `/sounds/musics/*.mp3` URLs load properly regardless of the initial SPA route depth.
- **Severity:** **HIGH**
- **Confirmed root cause:** Missing leading slash normalization in `Audio.js:195`.
- **Recommended fix:** Normalize `song.path` with the same root-relative helper (`/${song.path.replace(/^\/+/, '')}`) inside `setPlaylist()`.

---

### Issue ID: `AUD-008` — Classic Website UI Ignores Planned Editorial Redesign (`Amatic SC` Overuse, Duplicate Hero Banner/CTAs, Giant Featured Cards, Cluttered Case Previews)
- **Affected feature:** Classic Portfolio Website (`/`, `/projects`, UI styling)
- **Exact file path:** `/sources/style/portfolio.styl:418,1055-1082,2583-2631`, `/sources/Game/PortfolioUI.js:3959-4015,1618-1675`, `static/projects/images/*.png`
- **Reproduction steps:**
  1. Open Classic Website at `http://127.0.0.1:3000/?view=classic` (`13-classic-hero-dark-1440.png`, `14-classic-hero-light-1440.png`, `05-classic-featured-projects-1440.png`).
- **Actual observed result:**
  - Every `<h1>`, `<h2>`, project number (`01`), and Admin CMS heading uses handwritten `Amatic SC` (`"Amatic SC", sans-serif`).
  - Hero opens with `.reader-banner` duplicating name, title, and an `Enter 3D Driving World` CTA right above `#reader-home`, which repeats the exact same identity, 2 availability/mode lines, and a second `Enter 3D Driving Experience` button (3 "3D" triggers visible simultaneously above the fold including navbar).
  - Featured carousel card `.featured-snap-card` takes `min(440px, 86vw)` in a tall box while its `.portfolio-actions` and `.portfolio-card-meta-row` inflate vertical height near a full viewport block, and several generated project preview PNGs (e.g. `lms-overview.png`) wrap awkward mid-word (`"Learning Management Syst / em"`).
  - Visual tokens use HUD `#1D1C24`/`#EC6D2C` and boxed pill tags (`rounded-pill` `.portfolio-status-tag`, `.marquee-pill`) rather than the planned editorial dark (`#0d0d0d`) / light (`#fafafa`) + warm bronze (`#c4a574`) aesthetic with unboxed `·` metadata.
- **Expected result:** Intentional `Pally-Bold`/`Pally-Medium` Classic display typography + `Nunito` body, restrained `#0d0d0d`/`#fafafa` + `#c4a574` bronze tokens, zero duplicate hero banner/buttons, balanced horizontal numbered Featured showcase cards, and clean unboxed metadata.
- **Severity:** **HIGH** (Primary UX & Design Parity objective)
- **Confirmed root cause:** Planned changes in `/docs/PORTFOLIO_AUDIT.md` & `/docs/PORTFOLIO_IMPLEMENTATION_PLAN.md` were not merged into `portfolio.styl` or `PortfolioUI.js`.
- **Recommended fix:** Execute full editorial Classic Site upgrade in `portfolio.styl`, `PortfolioUI.js`, and fix warped typography in affected static project preview PNGs.

---

### Issue ID: `AUD-009` — `sanjayaAboutPhotoWall` Oriented Backwards Toward Spawn Plaza
- **Affected feature:** 3D About District Bio Plaque & Photo Wall at `(38.8, 0, 31.2)`
- **Exact file path:** `/sources/Game/World/Areas/LandingArea.js:587-591,673-679,734-740`
- **Reproduction steps:**
  1. Spawn in 3D World (`landing` respawn) and skip intro (`19-3d-full-world-skip.png`).
  2. Inspect the slate board structure to the back-left of the landing plaza (`sanjayaAboutPhotoWall`).
- **Actual observed result:** The bio canvas plaque (`bioMesh` at local `z = +0.12`) and photo frames (`frameMesh` at local `z = +0.125`) face `+Z` in local space; with `wallRot` set to `+Math.PI * 0.18`, local `+Z` faces `(+0.535, 0, +0.844)`, leaving the flat dark backing panel facing the vehicle and camera.
- **Expected result:** The bio plaque and 3 photo frames face the landing plaza and incoming vehicle cleanly.
- **Severity:** **MEDIUM**
- **Confirmed root cause:** Positive `+0.18 * Math.PI` Y rotation orients local `+Z` away from the spawn plaza.
- **Recommended fix:** Rotate `wallRot` by `+Math.PI` (e.g., `Math.PI * 1.18` or `Math.atan2(targetX - wallPos.x, targetZ - wallPos.z)`) so the front face aims directly at the landing plaza.

---

### Issue ID: `AUD-010` — Uninitialized Empty `<img class="js-texture texture">` & Dependency Security Audit (`sharp` High CVE)
- **Affected feature:** World Map modal image placeholder on initial page load & server image processing dependency
- **Exact file path:** `/sources/index.html:1156`, `/package.json:45`
- **Reproduction steps:**
  1. Inspect `document.querySelectorAll('img')` on initial page load before opening the 3D Map modal.
  2. Run `npm audit --json`.
- **Actual observed result:**
  - `/sources/index.html:1156` renders `<img class="js-texture texture" loading="lazy">` with no `src` or placeholder `alt`, causing DOM image checks to flag `naturalWidth === 0`.
  - `npm audit` reports **12 vulnerabilities**: **1 High** (`sharp <0.35.5-rc.1`, fix available `0.35.6`), **5 Moderate** (`glob`, `minimatch`, `stylus`), **6 Low** (`vite-plugin-node-polyfills`, `elliptic`, `browserify-sign`, `crypto-browserify`).
- **Expected result:** Zero broken/src-less `<img>` elements on initial DOM mount; zero known High severity production dependency CVEs.
- **Severity:** **MEDIUM**
- **Confirmed root cause:** Map modal initializes `img.src` lazily only when `Map.js` generates/opens the map; `sharp` pinned to `^0.34.5`.
- **Recommended fix:** Hydrate `.js-texture` safely without an empty `<img>` error state (e.g., set `src` dynamically when `Map.js` initializes or provide a clean `alt` + conditional render/placeholder SVG data URI), and upgrade `sharp` cleanly via `install_applet_package`.

---

## 4. Security, Configuration & Persistence Review

1. **Client & Server Auth:**
   - `/src/lib/firebase-admin.ts` and `/src/middleware/auth.ts`: Production auth bypass (`mock-admin-*`) was previously cleaned up; admin emails come from `process.env.ADMIN_ALLOWED_EMAILS`.
   - `/firebase-applet-config.json`: Contains strictly **public** Firebase Web SDK config (`apiKey`, `authDomain`, `projectId`, `appId`, `storageBucket`), which is safe for client bundles when Firebase security rules and server-side token verification enforce authorization.
2. **Environment Templates & Git Hygiene:**
   - `/.env.example`: Complete and free of private secrets (`SQL_*`, `FIREBASE_*`, `ADMIN_ALLOWED_EMAILS`, `ENABLE_DEV_AUTH=false`).
   - `/.gitignore`: Needs `uploads/` added and `!.env.example` exception added so `.env*` doesn't suppress tracking `.env.example` updates.
3. **Contact Persistence:**
   - `/server.ts:1024-1068` persists contact submissions to Cloud SQL `contact_messages` and uses `.contact-retry-queue.json` only if PostgreSQL write fails, flushing the retry queue on `/api/health` and `/api/admin/overview`. Still verify multi-instance cloud behavior and audit `.gitignore` (already ignores `.contact-retry-queue.json`).
4. **Media Uploads:**
   - Magic-byte verification (`PNG`, `JPEG`, `WebP`, `PDF`), path-traversal confinement (`startsWith(UPLOAD_DIR + path.sep)`), EXIF stripping via `sharp().rotate()`, and XSS-safe header `X-Content-Type-Options: nosniff` are active, **but durability fails** on container restart (`AUD-006`).
5. **Input Isolation & Live Stress Verification:**
   - Typing `"wasd rch "` inside Classic/Projects search input logged `movedWhileTyping: false` and `searchVal: "wasd rch "`.
   - 6 rapid Classic <-> 3D transitions yielded zero JS heap leak (`124.93 MB -> 124.93 MB`).
