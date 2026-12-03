# Portfolio Redesign Implementation Plan

**Project:** Sanjaya Lakshan Portfolio (`https://github.com/sanjaya616/SANJAYA-LAKSHAN-new-portfolio`)  
**Goal:** Upgrade the Classic Portfolio Website Homepage and shared editorial presentation to match the craft, clarity, visual hierarchy, and scannability of `https://ayushetty.me/` while preserving 100% of verified data, full-stack APIs, configured fonts, and the interactive 3D driving portfolio.

---

## 1. Guiding Principles & Guardrails
1. **Verified Content Only:** Source every bio line, skill, milestone, project detail, service, and contact channel directly from `portfolioStore` (`Cloud SQL` + `sources/data/*` fallbacks). Never fabricate metrics, percentages, job titles, or placeholder URLs (`Download CV`, `Live Demo`, `Source Code` remain strictly conditional on real values).
2. **Configured Font Preservation:** Use `Pally-Bold` / `Pally-Medium` for crisp Classic Site display headlines, `Nunito` for readable prose and UI labels, and retain `Amatic SC` for the 3D world canvas and game HUD. Use `tabular-nums` for editorial indices (`01`..`04`) and dates.
3. **Zero-Pill Metadata & Single-Elevation Depth:** Render card metadata (category, status, dates, tech stack lists) as clean unboxed inline text with typographic separators (`·`) rather than bordered pill stacks; reserve interactive button styling strictly for functional filter controls and links.
4. **Full Preservation of 3D Engine & Selectors:** Leave Three.js/Rapier3D game modules (`VisualVehicle.js`, `PhysicsVehicle.js`, `View.js`, `LandingArea.js`, `Reveal.js`) untouched. Retain all QA and navigation hooks (`.js-classic-nav`, `.js-classic-nav-btn`, `.js-classic-mobile-toggle`, `.js-reader-toggle`, `.js-classic-admin-btn`, `#accessible-portfolio`, `#reader-projects`, `.js-open-case-study`, `.js-copy-email`, `.js-contact-form`).
5. **Dual-Theme Accessibility & Motion:** Support Dark Editorial (`#0d0d0d` canvas, `#151519` surface, `#c4a574` warm bronze accent, `#f3f1ed` ink) and Light Paper (`#fafafa` canvas, `#ffffff` surface, `#8b6f47` accessible bronze accent, `#17171a` ink) in Classic Website mode with `prefers-reduced-motion: reduce` respected across marquee, carousels, and transitions.

---

## 2. Step-by-Step Implementation Plan

### Step 1 — Classic Navigation & Editorial Theme Tokens (`sources/index.html`, `sources/style/portfolio.styl`)
- Define semantic Classic Reader CSS custom properties (`--cr-bg`, `--cr-surface`, `--cr-surface-hover`, `--cr-border`, `--cr-border-accent`, `--cr-ink`, `--cr-muted`, `--cr-accent`, `--cr-accent-contrast`) paired with `[data-classic-theme="light"]` so toggling Light/Dark theme cleanly adapts every Classic surface, card, input, modal detail, case study, and footer without `!important` inversion overrides.
- Refine `.classic-nav` styling with single-line nav links, subtle warm-bronze active underline, clean focus-visible rings, and responsive mobile drawer preserving `<= 15%` sticky header height on `390x844` mobile.

### Step 2 — Editorial Classic Homepage Architecture (`sources/Game/PortfolioUI.js`)
Restructure the Classic Reader `/` homepage inside `#accessible-portfolio`:
1. **Above-the-Fold Editorial Hero (`#reader-home`):**
   - Left column: Concise role kicker (`NIBM Software Engineering · Anuradhapura, Sri Lanka`), `<h1>` display headline (`Sanjaya Lakshan`), clear one-sentence positioning lead, unboxed language/focus line (`English & Sinhala · Web, Database, Mobile & 3D`), and single focused CTA row (**View Projects**, **Contact Me**, conditional **Download CV**, GitHub, LinkedIn, **Enter 3D Driving World**).
   - Right column: Balanced editorial Portrait / Engineering Focus Card (displays uploaded `profileImageUrl` when present, or a composed architectural `SL` monogram & active focus card featuring verified credentials — Education, Practice, Languages).
2. **Seamless Capability Marquee:**
   - Full-bleed subtle horizontal strip listing verified engineering capabilities (`Software Engineering · Full-Stack Web · Relational Databases · UI Architecture · Mobile Utilities · Client Stores · Embedded & IoT · Interactive 3D`), compositor-only CSS `translateX(-50%)` animation that pauses on hover and disables motion under `prefers-reduced-motion`.
3. **Featured Projects Horizontal Showcase:**
   - Numbered `01`–`04` horizontal editorial track powered by `projects.filter(p => p.featured)`.
   - Includes Prev/Next step buttons + smooth horizontal overflow track + pointer hover radial spotlight glow (`--spot-x` / `--spot-y`) + clean 16:9 image previews + unboxed tech metadata + direct **View Case Study** (`/projects/:slug`) and conditional external links, plus **"View All 11 Projects"** anchor action.
4. **Verified Highlights Strip:**
   - 3 balanced editorial milestone/practice blocks (`NIBM Software Engineering (2024 – Present)`, `Freelance Software & Store Systems`, `Cross-Disciplinary Craft (11 Projects across 5 Domains)`), free of fabricated metrics.
5. **About, Interactive All-Projects Gallery, Skills Explorer, Journey Timeline, Services, Quick Guide & Contact CTA:**
   - Keep full single-page scannability AND deep section routing (`/about`, `/projects`, `/skills`, `/journey`, `/services`, `/contact`, `/guide`) synced seamlessly via `IntersectionObserver` + `history.pushState`.
   - Upgrade spacing, unboxed card metadata, hairline dividers, and validated contact form UX.
6. **Structured Editorial Footer & Utility Controls:**
   - Clean Classic Theme switcher (`Dark` / `Light` in Classic Reader bar/footer), identity summary, verified social links (`GitHub`, `LinkedIn`, `Email`), section/route navigation including `3D Experience` and `Admin CMS`, copyright, and MIT/CC0 attributions.

### Step 3 — Verification & Quality Gate
1. Update `scripts/verify-portfolio.mjs` to assert audit/plan docs and static assets cleanly.
2. Run static & unit checks: `npm test`, `npm run typecheck`, `npm run lint`.
3. Run production build (`compile_applet` + `lint_applet` co-executed) and restart Express server (`restart_dev_server`).
4. Run full end-to-end automated suite (`node scripts/browser-check.mjs`) covering API endpoints, Cloud SQL seeding, desktop 3D driving & 2-camera checks, `/projects/:slug`, `/admin`, mobile `390x844`, and WebGL fallback.
5. Capture & visually inspect fresh `playwright-cli` screenshots across Desktop (`1440x900` dark & light modes) and Mobile (`390x844`), critique top defects if any, polish, and run final verification after the last edit.
