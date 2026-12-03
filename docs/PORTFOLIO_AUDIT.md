# Portfolio Audit & Reference Comparison

**Repository:** `https://github.com/sanjaya616/SANJAYA-LAKSHAN-new-portfolio`  
**Owner:** Gunasirige Sanjaya Lakshan Rajapaksha (`Sanjaya Lakshan`)  
**Reference Inspiration:** `https://ayushetty.me/` (`https://github.com/AyuShetty/PortFolio`)  

---

## Phase 1 — Existing Architecture Inspection

### 1. Stack, Tooling & Runtime
- **Build & Dev Server:** Vite `8.3.5` (`vite.config.js` + Express 5 middleware server in `server.ts`, running cleanly on port `3000`).
- **Backend & Persistence:** Express `5.3.0`, Drizzle ORM (`0.45.4`) + PostgreSQL (`pg` `8.23.1`) configured for Cloud SQL (`asia-south1`), Zod validation, and Firebase Authentication (`firebase` `13.4.0` client + `firebase-admin` `14.5.1` server verification) for `/admin`.
- **Frontend Architecture:** Modular Vanilla ES Modules (zero framework rewrite needed) built around `sources/Game/Game.js`, `sources/Game/PortfolioUI.js`, `sources/services/portfolioStore.js`, and `sources/services/adminApp.js`.
- **Styling & Typography:** Stylus (`0.64.0`) entry at `sources/style/index.styl` with `sources/style/fonts.styl`, `sources/style/general.styl`, and `sources/style/portfolio.styl`.
  - **Configured Fonts (Preserved):** `Pally` (`Pally-Regular`, `Pally-Medium`, `Pally-Bold`), `Nunito` (`400`, `700`, `900`), and `Amatic SC` (`700`).
- **3D World Engine & Physics:** Three.js `0.187.0` (`three/webgpu` & TSL shading nodes), `@dimforge/rapier3d` `0.19.3` (vehicle physics & static/dynamic world colliders), `camera-controls` `3.1.2`, `gsap` `3.15.1`, and `howler` `2.2.4`.

### 2. Verified Portfolio Data & Content Modules (`sources/data/` & `src/db/seed.ts`)
- `profile.js`: Verified identity (`Gunasirige Sanjaya Lakshan Rajapaksha` / `SANJAYA LAKSHAN`), Software Engineering at NIBM, Sri Lanka (`2024 – Present`), `Anuradhapura, Sri Lanka`, Freelance Software Development, `English` & `Sinhala`, email, telephone, GitHub (`https://github.com/sanjaya616`), LinkedIn (`https://www.linkedin.com/in/sanjaya-lakshan/`), and MIT/CC0 attribution metadata.
- `projects.js`: 11 verified engineering projects across 5 gallery categories (`Web`, `Mobile`, `Coursework`, `Client Work`, `Hardware`), with 4 featured items (`learning-management-system`, `granbell-hotel-system`, `smartmove-transport-solutions`, `smart-gate-access-system`) and 2 local preview PNGs per project under `static/projects/images/`.
- `skills.js`: 5 categories (`Frontend`, `Backend & Databases`, `Mobile & Games`, `Tools & Workflow`, `Creative Work`), 24 verified skills, zero fabricated proficiency percentages.
- `journey.js`: 5 verified milestones (`Ordinary Level`, `Advanced Level`, `Freelance Software Developer`, `Software Engineering at NIBM`, `Continuing Exploration and Craft`) without invented start years.
- `services.js`: 6 services split transparently into `established` (5) and `exploratory` (1 — Hardware and Automation).
- `quickGuide.js`: 10 deterministic offline Q&As linking directly to portfolio sections and project filters.

### 3. Routing & Full-Stack Endpoints
- **SPA & SSR Routes (`server.ts` + `PortfolioUI.js`):** `/`, `/about`, `/projects`, `/projects/:slug`, `/skills`, `/journey`, `/services`, `/contact`, `/guide`, `/admin`, plus dynamic `/robots.txt`, `/sitemap.xml`, and HTTP `404` status on invalid paths/slugs.
- **API Routes:** `GET /api/health`, `GET /api/portfolio`, `GET /api/portfolio/projects/:slug`, `POST /api/contact` (rate-limited + Zod validated + honeypot), `GET /api/auth/me`, and Firebase-protected `/api/admin/*` CRUD, media uploads (`/uploads/*`), message inbox, and audit logs.

---

## Phase 2 — Reference Portfolio Inspection (`https://ayushetty.me/`)

### Aesthetic, Layout & UX Structure Observed
1. **Color & Surface System:** Clean dual-tone aesthetic anchored in neutral dark (`#0d0d0d` / `#141417`) and light (`#fafafa` / `#ffffff`) canvases paired with restrained Warm Bronze accents (`#c4a574`, `#b8956a` hover, subtle borders `rgba(196, 165, 116, 0.22)`).
2. **Navigation Header:** Single-row sticky top bar with concise text navigation links, crisp spacing, active underline/indicator, and theme polarity control without pill badge clutter.
3. **Homepage Editorial Rhythm:**
   - **Above-the-Fold Hero:** High-contrast display `<h1>`, concise 1-sentence positioning statement, location/context line, direct primary actions (`View Projects`, `Contact`, social links), and generous negative space.
   - **Capability Marquee Strip:** Smooth continuous horizontal marquee band showcasing core domains cleanly between Hero and Featured Projects (with reduced-motion fallback).
   - **Featured Projects Horizontal Rail:** Horizontally browsable numbered cards (`01`, `02`, ...) supporting mouse-wheel horizontal panning, prev/next buttons, subtle pointer spotlight border lighting (`--spot-x` / `--spot-y`), crisp 16:9 project imagery, clean unboxed tech tags, and direct links to dedicated case studies (`/projects/:slug`).
   - **Highlights & Milestones:** Compact verified highlight cards giving recruiters quick context without fabricated telemetry or vanity percentages.
   - **About & Skills Summary:** Focused editorial overview paired with categorized capability highlights and deep links to interactive exploration.
   - **Experience / Journey Preview:** Clean structured timeline preview connecting academic foundation and practical freelance/coursework execution.
   - **Contact CTA & Structured Footer:** Direct inquiry section + form paired with a balanced footer (identity, verified social links, internal route navigation, legal copyright, and required third-party attributions).
4. **Case Study Pages (`/projects/:slug`):** Dedicated architectural narrative covering Overview, Problem Solved, Main Objectives, Implemented vs. Planned Features, Contribution, Technical Details, Challenges, Engineering Solutions, Results, Media Lightbox, and Related Projects.

---

## Phase 3 — Side-by-Side Comparison Matrix

| Area | Current State in My Project | What Reference Provides | Gap / Decision |
| :--- | :--- | :--- | :--- |
| **Visual System** | Dark HUD slate (`#1D1C24`) with bright orange (`#EC6D2C`) & teal (`#21968B`) shared by 3D HUD and Classic site; many bordered translucent boxes. | Restrained `#0d0d0d` dark / `#fafafa` light surfaces, `#c4a574` warm bronze hairline hierarchy, spacious editorial rhythm. | **Improve Classic Reader:** Adopt `#0d0d0d`/`#fafafa` dual-theme tokens and `#c4a574` bronze accent for Classic Site while preserving 3D HUD style. |
| **Typography** | Uses `Amatic SC` (handwritten game display font) for every `h1`/`h2` on the Classic website, reducing formal editorial readability. | Clean modern geometric/editorial display typography for Classic web headings paired with readable body prose. | **Improve:** Use configured `Pally` (`Pally-Bold`/`Pally-Medium`) for Classic Site display headlines & `Nunito` for body, while keeping `Amatic SC` in the 3D world signs & HUD. |
| **Homepage Structure** | Vertically stacks a boxy banner, Hero, About, 4-card Featured grid, then all 11 projects immediately below with pill badges. | Editorial Hero -> Animated Capability Strip -> Numbered Horizontal Featured Rail (`01..04`) -> Verified Highlights -> About/Skills/Experience Previews -> Contact CTA -> Structured Footer. | **Redesign Homepage (`#accessible-portfolio`):** Introduce numbered horizontal Featured Projects showcase, capability strip, verified highlights, Light/Dark Classic mode toggle, and cleaner unboxed metadata (`·` separators). |
| **Data Integrity & Routes** | Verified `profile`, `projects`, `skills`, `journey`, `services`, `quickGuide`, `/projects/:slug`, `/admin`, Cloud SQL + Firebase Auth. | Minimal JSON/TS case studies without CMS backend or 3D world. | **Keep & Reuse:** Preserve 100% of verified data, full-stack APIs, `/projects/:slug` case studies, `/admin` CMS, and conditional CV/demo links. |
| **3D Game Experience** | Full Bruno Simon Folio 2025 interactive world, custom `sanjayaWorkspaceStation`, 3D `SANJAYA` letters, 2-camera rig. | Static 3D dome gallery aesthetic only. | **Keep Unchanged:** Preserve 3D world, Rapier vehicle physics, controls, and 2-camera switcher completely. |

---

## Phase 4 — Game, Vehicle, Physics, Camera & Asset Audit

1. **Vehicle GLB Integrity (`static/vehicle/default.glb` & `default-compressed.glb`):**
   - Verified presence of all required hierarchy nodes in `VisualVehicle.js`: `chassis`, `bodyPainted`, `blinkerLeft`, `blinkerRight`, `stopLights`, `backLights`, 4x `wheelContainer`, `antenna`, `cell1`, `cell2`, `cell3`, `energy`.
2. **Physics (`sources/Game/Physics/PhysicsVehicle.js`):**
   - Rapier3D dynamic chassis with 3 colliders (Main, Top, Bumper), `createVehicleController`, 4 independent suspension wheels (`low`, `mid`, `high`), `Space` handbrake drift, `J`/`Num5` hydraulics jump, `R` respawn, and audio collision triggers.
3. **Camera System (`sources/Game/View.js`):**
   - Strictly 2 public HUD/cycle modes exposed (`MODE_DEFAULT = 1` **CHASE** and `MODE_FIRST_PERSON = 2` **FIRST PERSON**), toggled via `C` key, Gamepad `R3`, desktop `.js-camera-mode-btn`, and mobile `.js-camera-mobile-btn`.
   - Terrain & static-raycast collision guard (`resolveTerrainAndStaticCollision`) prevents clipping into slopes or structures.
4. **Landing Area & Intro (`LandingArea.js`, `Intro.js`, `Reveal.js`):**
   - Replaced upstream letters with 3D `SANJAYA` block meshes synced with Rapier dynamic rigid bodies.
   - Built custom 19+ mesh `sanjayaWorkspaceStation` (desk, dual displays with animated TSL shader code screen, tower, lamp, IoT microcontroller board, mobile stand, chair, interactive proximity point).
   - `Intro.js` renders high-DPI `SANJAYA LAKSHAN` nameplate + role canvas texture, radial progress shader ring, and keyboard/click skip trigger (`.js-skip-intro`).
5. **Security & Performance Baseline:**
   - Verified Firebase token & admin email authorization on `/api/admin/*`, Zod input schemas + magic-byte upload checks (`server.ts`), no hardcoded secrets, zero `window.alert`/`window.open`, and zero `backdrop-filter` stalls on WebGL canvas fallback paths.

---

## Exact Files Scoped for the Classic Homepage Redesign
- **Create:** `/docs/PORTFOLIO_AUDIT.md`, `/docs/PORTFOLIO_IMPLEMENTATION_PLAN.md`
- **Modify:**
  - `/sources/style/portfolio.styl` (Editorial Bronze theme tokens, Light/Dark Classic mode, Capability Marquee, Horizontal Featured Rail with spotlight glow, unboxed metadata, responsive editorial Hero & Footer, keeping existing Drawer/Modal/Admin selectors intact)
  - `/sources/Game/PortfolioUI.js` (Redesigned editorial Classic Homepage markup, Classic Light/Dark theme persistence, wheel/arrow horizontal carousel controls, verified Highlights block, spotlight cursor handler, preserving all E2E selectors & existing sub-routes)
  - `/sources/index.html` (Clean single-row Classic Nav link spacing + accessible Classic theme sync hook)
  - `/scripts/verify-portfolio.mjs` (Verify documentation deliverables and zero regression on data/asset invariants)
