# Sanjaya Lakshan — Interactive 3D & Classic Portfolio

Dual-experience personal portfolio for **Gunasirige Sanjaya Lakshan Rajapaksha** (*Sanjaya Lakshan*), a Software Engineering student at NIBM, Sri Lanka and freelance developer.

Visitors can explore in two synchronized ways at any time:
1. **Interactive 3D World**: Drive around the open 3D landscape using Rapier3D vehicle physics, switch between four camera modes (`Chase`, `First Person`, `Eagle Eye`, `Free Orbit` via the `C` key or HUD), visit the Workspace Station, Projects gallery, Career Milestones, Skills & Creative Lab, and Social Hub.
2. **Classic Portfolio Website (`Website View`)**: Browse a full responsive portfolio layout featuring Home, About, all 11 Projects with search/category/status/featured filters and multi-slide Project Details modals, a 5-category interactive Skills Explorer (24 verified technologies, zero fabricated percentages), 5 Journey milestones, 6 Services, Direct Contact channels, and an offline 10-question Portfolio Quick Guide.

## Technology Stack

- **3D Rendering & Shaders**: Three.js (`0.187.0`, WebGPU renderer with WebGL backend fallback) & TSL (Three Shading Language)
- **Physics & Camera**: `@dimforge/rapier3d` (`0.19.3`), `camera-controls` (`3.1.2`), custom 4-mode camera controller with terrain elevation clamping
- **Audio & Motion**: Howler.js spatial audio (`2.2.4`), GSAP (`3.15.1`), CSS compositor-only transitions honoring `prefers-reduced-motion`
- **Styling & Build**: Stylus (`0.64.0`), Vite (`8.3.5`), custom SVG/Canvas UI textures
- **Verification**: Custom Node schema/typecheck, JS/Stylus lint, asset/data integrity tests, and headless Playwright Chromium E2E tests

## Development Setup

Requirements: **Node.js 20+** and **npm 10+**.

```bash
# 1. Install exact dependencies cleanly
npm ci

# 2. Optional: copy environment configuration
cp .env.example .env

# 3. Start local development server on http://localhost:3000
npm run dev
```

## Environment Configuration

Copy `.env.example` to `.env` if you want to override defaults locally (never place private secrets in `.env.example`):

| Variable | Description | Default |
| --- | --- | --- |
| `VITE_WHISPERS_COUNT` | Maximum active visitor whispers in world | `30` |
| `VITE_PLAYER_SPAWN` | Initial spawn point (`landing`, `projects`, `career`, `lab`, `social`, etc.) | `landing` |
| `VITE_COMPRESSED` | Set truthy (`true`) to load compressed KTX2/Draco assets when generated | empty (uncompressed fallback safe) |
| `VITE_SERVER_URL` | Optional multiplayer/leaderboard WebSocket server URL | empty (offline mode) |
| `VITE_MUSIC` | Optional flag to enable background music autoplay flow | empty |
| `VITE_DAY_CYCLE_PROGRESS` | Fixed day cycle progress (`0`–`1`) | empty (time-synced) |
| `VITE_YEAR_CYCLE_PROGRESS` | Fixed season progress (`0`–`1`) | empty (date-synced) |
| `VITE_LOG` | Enable debug FPS/draw-call performance stats overlay | empty |
| `VITE_GAME_PUBLIC` | Expose `window.game` instance for inspection/testing | `true` |

## Build & Local Preview

Both `dev` and `preview` run on port **3000**:

```bash
# Build production bundle into dist/
npm run build

# Preview production bundle on http://localhost:3000
npm run preview
```

## Testing & Verification Commands

Run all built-in quality, data integrity, and end-to-end verification checks:

```bash
# JS syntax & 7 central portfolio data schema checks
npm run typecheck

# Code hygiene checks across all JS modules & Stylus compilation check
npm run lint

# Data counts (11 projects, 5 skill categories/24 skills, 5 milestones, 6 services, 10 offline Q&As), asset checks & upstream vehicle GLB SHA-256 checks
npm test

# Full headless browser E2E check (Desktop 1440x900, Mobile 390x844, WebGL fallback, 4 camera modes, driving physics, Classic Website Mode)
node scripts/browser-check.mjs
```

## Asset & Compression Workflow

- Portfolio visual previews reside in `static/projects/images/`, 3D signs/milestones textures in `static/career/`, `static/lab/`, and `static/ui/`, and the upstream Folio 2025 vehicle models in `static/vehicle/default.glb` and `static/vehicle/default-compressed.glb`.
- To run asset optimization across textures and GLB files (requires GLTF/KTX tools):

```bash
npm run compress
```

- **Blender export guidance**: Keep palette texture nodes muted (Three.js `MeshDefaultMaterial` binds palette uniforms directly), export uncompressed `.glb`, and compress separately with `npm run compress`.

## Deployment Guidance

1. Run `npm run typecheck && npm run lint && npm test && npm run build`.
2. Deploy the generated static `dist/` directory to any static host or edge CDN (e.g. Cloudflare Pages, Vercel, Netlify, or Cloud Run static serving) ensuring `wasm` and `.glb`/`.ktx`/`.webp` MIME types are served normally.
3. No server-side secrets or external AI APIs are required at runtime; the Portfolio Quick Guide runs 100% offline from verified local modules in `sources/data/`.

## Attribution & Licensing

- **3D Engine & World Architecture**: Adapted under the **MIT License** (`license.md`, Copyright © 2025 Bruno Simon) from [Bruno Simon's Folio 2025](https://github.com/brunosimon/folio-2025), including the original 3D driving vehicle design and world systems.
- **Music**: Original tracks by **Kounine** ([Linktree](https://linktr.ee/Kounine)), released under **CC0 1.0 Universal** (`static/sounds/musics/license.md`).
- **Fonts**: [Nunito](https://fonts.google.com/specimen/Nunito) and [Amatic SC](https://fonts.google.com/specimen/Amatic+SC) for UI and editorial display typography, plus Pally (`static/fonts/`) for canvas labels.
- **Portfolio Content**: Personal identity, biography, projects, skills, milestones, services, and contact information © Gunasirige Sanjaya Lakshan Rajapaksha.