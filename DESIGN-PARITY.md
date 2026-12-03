# Design Parity Comparison — Current Live Site vs Reference (`ayushetty.me`)

**Target Portfolio:** Sanjaya Lakshan (`http://127.0.0.1:3000/?view=classic`)  
**Reference:** `https://ayushetty.me/` (`https://github.com/AyuShetty/PortFolio`)  
**Evidence Inspected:** Live screenshots `04`, `05`, `06`, `07`, `08`, `13-classic-hero-dark-1440.png`, `14-classic-hero-light-1440.png`, `08-classic-1024x768.png`, `08-classic-768x1024.png`, `08-classic-375x812.png`, and `15-classic-project-case-study-1440.png`.

---

## 1. Visual System & Surface Tokens

| Dimension | Reference (`ayushetty.me`) | Current Live Classic Site | Parity Gap & Target Fix |
| :--- | :--- | :--- | :--- |
| **Dark Palette** | Deep editorial charcoal (`#0d0d0d` background, `#141417` card surface, subtle warm-bronze border `rgba(196, 165, 116, 0.22)`, crisp `#f4f1ea` text) | HUD slate (`#1D1C24` / `#262430` radial gradient), translucent white cards `rgba(255,255,255,0.03)` with orange border `rgba(236,109,44,0.42)` | Decouple Classic Reader from 3D HUD palette: introduce semantic `--cr-*` CSS tokens for editorial `#0d0d0d` dark ground, `#151518` surface, `#c4a574` bronze accent |
| **Light ("Daylight") Palette** | Clean alabaster/off-white (`#fafafa` background, `#ffffff` elevated surfaces, warm deep bronze `#8b6f47` / `#7a5e38`, ink `#16161a`) | Warm cream (`#FAF7F2` / `#F4EFE6`) with bright orange `#D9581A` (`14-classic-hero-light-1440.png`) | Refine Daylight Reader to clean `#fafafa` / `#ffffff` surfaces with accessible bronze `#8b6f47` accent while keeping `>= 4.5:1` WCAG AA contrast |
| **Visual Restraint & Pills** | Minimalist hairline dividers, unboxed metadata (`01 · Web · Solo · 2025`), restrained buttons | `.portfolio-status-tag`, `.marquee-pill`, `.portfolio-availability-badge` (includes green dot `::before`), bordered `.portfolio-fact` boxes everywhere | Remove green status dot next to headings/profiles; render card metadata & tech stack lists as clean inline typography separated by `·`; reserve outlines/buttons solely for interactive links and filter tabs |

---

## 2. Typography & Hierarchy

| Dimension | Reference (`ayushetty.me`) | Current Live Classic Site | Parity Gap & Target Fix |
| :--- | :--- | :--- | :--- |
| **Display Face (`h1`, `h2`, card titles)** | Clean modern geometric sans/editorial display font with tight tracking and authoritative hierarchy | Handwritten `Amatic SC` forced on every Classic `<h1>`, `<h2>`, project index (`01`), and Admin CMS title (`h1Font = "Amatic SC", sans-serif`) | Activate the repository's configured local **`Pally-Bold` / `Pally-Medium`** (`/sources/fonts/Pally-*.woff2`) for all Classic Website & Case Study headings (`clamp(2.4rem, 4.2vw, 3.6rem)` for Hero `h1`), keeping `Amatic SC` strictly for the 3D world HUD and signage |
| **Body & Numeric Alignment** | Clean humanist/geometric sans (`15–16px`, `1.6` line height, `tabular-nums` on numbers) | `Nunito` (`0.81rem`–`1rem`), `tabular-nums` only on `.portfolio-project-number` & stat cards | Standardize Classic prose to comfortable `15.5px–16px` measure (`65–75ch`) in `Nunito`, and apply `font-variant-numeric: tabular-nums` to dates, counts, and numbered case indices |

---

## 3. Section-by-Section Layout Parity

### A. Navigation Bar (`.classic-nav`)
- **Current Defect:** 9 inline nav links + Search (`Ctrl+K`) + Daylight toggle + Admin + Classic/3D button crowd one sticky pill bar; clips `"Projects"` at `768px`, clips `Services..Resume` at `1024px`, and overflows `"Explore 3D World"` off the right edge at `375px`.
- **Reference Behavior:** Single clean bar with concise 3-zone hierarchy (`Brand` — `Core Section Links` — `Utilities + Primary Switch`), zero clipping, smooth mobile menu below tablet widths.
- **Target Action:**
  - Keep core top nav links concise (`Home`, `About`, `Projects`, `Skills`, `Journey`, `Services`, `Contact` — moving `Resume` cleanly into Hero/Footer/CTA links and revealing `Achievements` only when records exist).
  - Switch to the mobile drawer toggle at `max-width: 1060px` so `768px` and `1024px` never clip.
  - Compact utility icons and `"3D World"` CTA on `<= 480px` so `375px` fits cleanly inside `<= 15%` viewport height with zero overflow.

### B. Above-the-Fold Hero (`#reader-home`)
- **Current Defect:** `.reader-banner` sits above `#reader-home` repeating `Sanjaya Lakshan · Software Engineering Student...` and a duplicate `Enter 3D Driving World` orange CTA right above `#reader-home`, which again repeats name/role/avatar and a 3rd `Enter 3D Driving Experience` button.
- **Reference Behavior:** Direct, uncluttered above-the-fold composition with crisp kicker, commanding `h1`, focused 1–2 sentence positioning statement, single clear action group, and clean architectural identity frame.
- **Target Action:**
  - Remove the redundant `.reader-banner` box completely from the top of the Classic Homepage.
  - Design `#reader-home` as a balanced 2-column desktop split (`items-stretch`): left column with clean role kicker (`NIBM Software Engineering · Anuradhapura, Sri Lanka`), `Pally-Bold` `<h1>Sanjaya Lakshan</h1>`, concise bio lead, unboxed `English & Sinhala · Web, Mobile, Databases & 3D` metadata line, and focused CTAs (`View Projects`, `Contact Me`, conditional `Download CV`, `GitHub`, `LinkedIn`, `Enter 3D World`); right column displaying verified profile image (when set) or architectural `SL` focus frame with Education / Practice / Craft summary.

### C. Capability Marquee Strip
- **Current State:** Renders boxed `.marquee-pill` chips inside a bordered `.reader-marquee-wrap`.
- **Reference Behavior:** Light hairline top/bottom border divider with unboxed typographic phrases separated by subtle middots (`·`), smooth CSS `translateX(-50%)` loop, pauses on hover, disabled under `prefers-reduced-motion`.
- **Target Action:** Replace `.marquee-pill` boxes with clean inline editorial text + `·` separators between subtle top/bottom hairline rules.

### D. Featured Projects Showcase (`#reader-featured`)
- **Current Defect:** `.featured-snap-card` takes `min(440px, 86vw)` height-bloated vertical space (making card `01` visually dominate nearly the whole viewport height in `05-classic-featured-projects-1440.png`), while cover artwork PNGs (`lms-overview.png`) suffer from mid-word `"Syst / em"` wrapping.
- **Reference Behavior:** Balanced numbered (`01`, `02`, `03`, `04`) horizontal showcase track where 2+ cards breathe comfortably on `1440px` desktop, with crisp `16:9` imagery, unboxed tech text, restrained hover spotlight (`--spot-x` / `--spot-y`), and direct `Read Case Study` navigation.
- **Target Action:** Refine `.featured-snap-card` sizing (`flex: 0 0 clamp(320px, 39vw, 430px)`), tighten vertical card density (16:9 image, 2-line capped summary, unboxed `·` tech list, subtle action links), and regenerate/fix cluttered project artwork PNGs (`lms-overview.png`, etc.) so titles never wrap awkwardly across UI mockups.

### E. Case Study Detail Page (`/projects/:slug`)
- **Current State (`15-classic-project-case-study-1440.png`):** Already functionally rich (sticky ToC, reading progress bar, Problem, Objectives, Architecture, Process Steps, Challenge Pairs, Gallery Lightbox, Next/Prev).
- **Parity Polish Required:**
  - Upgrade headings from `Amatic SC` to `Pally-Bold` / `Pally-Medium`, replace boxed tech chips / left thick orange quote bar (`border-left: 3px`) with crisp editorial bronze accents & hairline framing (`--cr-border`), and fix `portfolioStore.js` `challengePairs` `{ title, detail }` bug (`AUD-005`) so all Admin-authored challenges render cleanly.

### F. Highlights, About, Skills, Journey, Services, Contact & Footer
- **Current Defect:** Every section sits inside uniform rounded boxes (`.reader-section` enclosing `.portfolio-card` creating "cards-within-cards"), diluting visual hierarchy.
- **Target Action:** Use generous vertical whitespace and clean top hairline dividers between major editorial sections (`#reader-about`, `#reader-featured`, `#reader-highlights`, `#reader-skills`, `#reader-projects`, `#reader-journey`, `#reader-services`, `#reader-contact`) with a single elevation level on interactive project/milestone cards, while preserving 100% of existing DOM IDs and QA selectors (`#accessible-portfolio`, `#reader-projects`, `.js-open-case-study`, `.js-contact-form`, etc.).
