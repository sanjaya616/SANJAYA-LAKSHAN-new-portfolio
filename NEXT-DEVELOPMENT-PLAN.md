# Next Development Plan (Stage 2 Execution Roadmap)

**Source Audit:** `/AUDIT.md` | **Design Spec:** `/DESIGN-PARITY.md` | **Metrics Baseline:** `/PERFORMANCE-BASELINE.md`  
**Constraint:** Preserve existing Vite + Express + Drizzle/CloudSQL + Firebase Auth + Three.js WebGPU + Rapier3D architecture, configured fonts (`Pally`, `Nunito`, `Amatic SC`), verified content (`sources/data/*`), and all automated test selectors.

---

## Priority 0 — Blocker & High 3D World Fixes

1. **Fix 3D `SANJAYA LAKSHAN` Monument Orientation, Spacing & Obstruction (`AUD-001`)**
   - **File:** `/sources/Game/World/Areas/LandingArea.js` (`setLetters`)
   - Reverse letter line traversal (`from = endPos` to `to = startPos`) and orient `yaw = Math.atan2(-dir.z, dir.x)` so local `+Z` faces toward the landing spawn/chase camera and letters spell strictly **left-to-right** (`S-A-N-J-A-Y-A` / `L-A-K-S-H-A-N`).
   - Increase row spacing (`offset: ±1.05`) and plinth depth cleanly so rows never collide or overlap.
   - Add clearance handling / relocation for nearby oak tree & explosive crates intersecting the plinth plaza.
2. **Fix `sanjayaAboutPhotoWall` Orientation (`AUD-009`)**
   - **File:** `/sources/Game/World/Areas/LandingArea.js` (`setAboutPhotoWall`)
   - Adjust `wallRot` by `+Math.PI` (facing incoming plaza camera) so the bio plaque and 3 photo frames are visible from the landing plaza instead of the flat back wall.
3. **Fix GSAP `lagSmoothing` & Reveal/Intro/Overlay Stalls (`AUD-004`)**
   - **Files:** `/sources/Game/Game.js`, `/sources/Game/Reveal.js`, `/sources/Game/World/Intro.js`, `/sources/Game/Overlay.js`
   - Configure `gsap.ticker.lagSmoothing(0)` so tweens stay synchronized with real wall-clock time under software WebGL / low-FPS hardware.
   - Replace `back.in(1.3)` on `Reveal.distance` (`Reveal.js:198`) with non-negative `power2.in` so radial reveal distance never dips below `0`.
   - Speed up `Intro.circle.hide()` when `#skip` hash or Skip click is active (`Intro.js:154`), and ensure `Intro.showLabel()` nameplate is immediately legible at Step 0.
4. **Fix Relative Playlist Audio Paths (`AUD-007`)**
   - **File:** `/sources/Game/Audio.js:195` (`setPlaylist`)
   - Prefix `'sounds/musics/*.mp3'` with leading `/` so audio loads cleanly when starting from nested routes like `/projects/:slug`.

---

## Priority 1 — High Responsive UI, Classic Redesign & Data Fixes

5. **Fix Mobile/Desktop 3D HUD Collisions (`AUD-002`)**
   - **Files:** `/sources/style/hud.styl`, `/sources/style/portfolio.styl`
   - Offset `.game-hud-top` cleanly away from `.js-camera-mobile-btn` on `max-width: 720px` (`left: 112px; right: 12px; top: 58px`) and below `.classic-nav` on desktop (`top: 76px`) with zero overlaps.
6. **Fix Responsive Classic Nav Overflow & Clipping (`AUD-003`)**
   - **Files:** `/sources/index.html`, `/sources/style/portfolio.styl`
   - Enforce concise single-line nav links (`Home`, `About`, `Projects`, `Skills`, `Journey`, `Services`, `Contact` — keeping `Resume` accessible via Hero CTAs & Footer) and raise the mobile hamburger drawer breakpoint (`<= 1060px`) so `768px` and `1024px` never clip mid-word.
   - Compact `"3D World"` button & utility controls at `<= 440px` so `375px` viewport has zero right-edge overflow.
7. **Fix `challengePairs` Schema Normalization (`AUD-005`)**
   - **File:** `/sources/services/portfolioStore.js:142-148`
   - Map both `{ challenge, solution }` and DB/Admin `{ title, detail }` keys seamlessly so Admin-edited challenges render properly on `/projects/:slug`.
8. **Classic Website Editorial & Design Parity Upgrade (`AUD-008`)**
   - **Files:** `/sources/style/portfolio.styl`, `/sources/Game/PortfolioUI.js`
   - Apply configured **`Pally-Bold` / `Pally-Medium`** to Classic display headings (`h1`, `h2`, project titles, section headers) while reserving `Amatic SC` for 3D world signs & HUD.
   - Adopt editorial `--cr-*` theme variables (`#0d0d0d` dark / `#fafafa` light surfaces, `#c4a574` / `#8b6f47` warm bronze accent, subtle hairline dividers instead of nested cards-within-cards, zero green status dot next to headings/availability, unboxed `·` metadata instead of pills).
   - Remove redundant `.reader-banner` box above `#reader-home` and eliminate triplicate "3D World" CTAs; elevate `#reader-home` into an airy 2-column editorial hero and compact `.featured-snap-card` horizontal rail geometry (`clamp(320px, 39vw, 430px)`) with smooth pointer spotlight & keyboard navigation.
   - Replace/fix awkward wrapped text in cluttered static project preview PNGs (e.g., `static/projects/images/lms-overview.png`) if needed using crisp SVG/PNG generation or clean framing.

---

## Priority 2 — Backend Storage Durability, Security & Verification

9. **Implement Durable Media Persistence & Honest Health Status (`AUD-006`)**
   - **Files:** `/src/db/schema.ts`, `/server.ts`, `/.gitignore`
   - Persist uploaded file bytes (original + Sharp WebP variants) into PostgreSQL (`media_blobs` / byte column or DB storage fallback alongside local `./uploads/` cache) and hydrate missing cache files on `GET /uploads/:filename`, ensuring zero lost media across container restarts.
   - Report honest `storageMode` in `/api/admin/overview` (`Cloud SQL Durable Media + Local Cache` vs actual GCS bucket if implemented).
   - Update `/.gitignore` to ignore `uploads/` and explicitly allow `!.env.example`.
10. **Clean Empty Map `<img class="js-texture">` & Upgrade `sharp` (`AUD-010`)**
    - **Files:** `/sources/index.html:1156`, `/package.json`
    - Avoid uninitialized `src`-less `<img>` triggering `naturalWidth === 0` prior to map load; upgrade `sharp` via `install_applet_package` to clear the High CVE in `npm audit`.
11. **Final Verification, Cleanup & Changelog**
    - Remove temporary `/tmp/` inspection scripts & screenshots.
    - Re-run Playwright visual verification on Desktop (`1440x900` dark & light + 3D plaza + HUD), Tablet (`1024x768`, `768x1024`), and Mobile (`375x812`) after fixes, plus full automated suite:
      - `npm test`
      - `node --test scripts/portfolio-rules.test.mjs`
      - `npm run typecheck`
      - `npm run lint`
      - `npm run build`
      - `node scripts/browser-check.mjs`
    - Update `/CHANGELOG.md`, co-execute `compile_applet` and `lint_applet`, and run `restart_dev_server`.
