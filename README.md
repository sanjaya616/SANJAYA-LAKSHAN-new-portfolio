# Sanjaya Lakshan — Interactive 3D & Full-Stack Portfolio

An interactive 3D driving world and full-stack personal portfolio built with Three.js (TSL / WebGL), Rapier3D physics, Howler.js audio, GSAP animations, Express, Drizzle ORM, Cloud SQL (PostgreSQL), Firebase Authentication, and Vite 8. Based on Bruno Simon's open-source Folio 2025 engine (MIT License).

## Architecture Overview

- **Classic Portfolio Website & Case Studies (`/`, `/about`, `/projects`, `/projects/:slug`, `/skills`, `/journey`, `/services`, `/contact`)**: Independent responsive web portfolio with category/status filtering, full project case studies with image gallery lightbox, validated database contact form, dynamic `sitemap.xml`, `robots.txt`, and HTTP `404` handling.
- **Full-Stack Backend & Database (`server.ts`, `src/db/*`)**: Express 5 server powering both Vite development / static production assets and Postgres persistence via Drizzle ORM on Google Cloud SQL (`asia-south1`).
- **Admin CMS (`/admin`)**: Protected with Firebase Google Sign-In and server-side email allowlist verification (`/src/middleware/auth.ts`), supporting Profile & CV PDF uploads, Projects & Case Study editor, Media Library uploads (`/uploads`), Skills, Journey, Services, Settings & Contact Inbox.
- **3D Driving World (`sources/Game/*`)**: Interactive 3D portfolio world preserving the original Bruno Simon Folio 2025 vehicle GLBs (`static/vehicle/default.glb`, `static/vehicle/default-compressed.glb`).

## Setup & Environment

1. Review `.env.example` and configure runtime environment variables (`DATABASE_URL`, `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `ADMIN_ALLOWED_EMAILS`).
2. Install dependencies, push schema if needed, build, and run:

```bash
# Install dependencies
npm install

# Start development server (Express + Vite middleware on port 3000)
npm run dev

# Build production frontend bundle into dist/
npm run build

# Start production full-stack server on port 3000
npm start
```

## Camera System (`sources/Game/View.js`)

Two switchable camera modes are integrated into the HUD camera selector, keyboard (`C`), gamepad (`R3` right-stick press), and mobile toggle:

- **CHASE** (`1`): Default third-person follow camera with smooth focus easing, steering/drift offset, and terrain collision awareness.
- **FIRST PERSON** (`2`): Elevated hood/cab driving camera positioned clear of the vehicle chassis, with horizon stabilization, steering yaw/roll, acceleration/braking pitch, and jump suspension damping.

## Controls

- **Drive**: `W A S D` or Arrow keys, mobile touch controls, or Gamepad triggers/left stick
- **Boost / Handbrake Drift**: `Shift` (boost), `Space` (handbrake drift with rear smoke)
- **Jump / Hydraulics / Respawn**: `J` or `Num 5` (jump/hydraulics), `R` (respawn)
- **Switch Camera**: `C` key, HUD camera selector, Mobile camera button, or Gamepad `R3`
- **Classic Website / Admin**: Click **Classic Site** or **Admin** in the top navigation bar

## Verification Scripts

```bash
npm run typecheck
npm run lint
npm test
npm run build
node scripts/browser-check.mjs
```

## License & Attributions

- Portfolio engine & original 3D world architecture: Copyright (c) 2025 Bruno Simon — [MIT License](./license.md)
- Music tracks under `static/sounds/musics/`: Kounine — CC0 (`static/sounds/musics/license.md`)
- Portfolio identity, projects, and copy: Gunasirige Sanjaya Lakshan Rajapaksha (`sanjayalasnan327@gmail.com`)