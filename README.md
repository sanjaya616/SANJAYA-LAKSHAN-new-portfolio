# Sanjaya Lakshan — Interactive 3D Driving World & Full-Stack Portfolio

An interactive 3D driving portfolio world and accessible web application for **Gunasirige Sanjaya Lakshan Rajapaksha**, Software Engineering student at NIBM and freelance developer from Sri Lanka. Built with Three.js (TSL / WebGL), Rapier3D physics, Howler.js audio, GSAP animations, Express 5, Drizzle ORM, Cloud SQL (PostgreSQL), Firebase Authentication, and Vite 8. Based on Bruno Simon's Folio 2025 engine (MIT License).

---

## Table of Contents

1. [Features & Storytelling](#features--storytelling)
2. [Portfolio Locations in 3D](#portfolio-locations-in-3d)
3. [Camera Modes & Vehicle Controls](#camera-modes--vehicle-controls)
4. [Installation & Development Setup](#installation--development-setup)
5. [Build & Production Commands](#build--production-commands)
6. [Environment Variables](#environment-variables)
7. [Admin Account & Auth Setup](#admin-account--auth-setup)
8. [Database Configuration & Seeding](#database-configuration--seeding)
9. [Media Storage Configuration](#media-storage-configuration)
10. [Deployment Instructions](#deployment-instructions)
11. [QA & Verification Scripts](#qa--verification-scripts)
12. [License & Attributions](#license--attributions)

---

## Features & Storytelling

- **Dual-Mode Experience**: Switch seamlessly between the **Interactive 3D Driving World** and the **Accessible Classic Reader Site** (`/`, `/about`, `/projects`, `/skills`, `/journey`, `/services`, `/contact`).
- **Real Content Integration**: 11 verified software engineering projects, 5 skill categories, chronological journey milestones, professional freelance services, and verifiable academic credentials. Zero fabricated achievements.
- **Project Case Studies**: Dedicated deep routes (`/projects/:slug`) with image gallery lightboxes, architecture breakdown, implemented vs. planned features, live demo links (where deployed), and source code links (where public).
- **Startup 3D Intro**: Smoothly reveals "SANJAYA LAKSHAN" with high-DPI text geometry, smooth beveled letter physics, contact sounds, and a non-blocking "Start / Skip Intro" button.
- **Universal Accessibility**: Automatic WebGL fallback mode for devices without hardware acceleration, screen-reader semantic landmarks, keyboard navigation, and reduced-motion support.

---

## Portfolio Locations in 3D

The 3D driving world organizes Sanjaya's real portfolio into recognizable physical landmarks:

1. **About Location (Landing & Workstation Plaza)**:
   - High-contrast developer workstation (`sanjayaWorkspaceStation`) featuring dual terminal displays, IoT microcontroller prototype with active LED, developer phone dock, and dual-row 3D extruded "SANJAYA LAKSHAN" brick letters with Rapier3D physics.
   - Interactive Point: `About Sanjaya` &mdash; opens the full profile overview, bio, education at NIBM, and CV download.
2. **Projects Location (`ProjectsArea`)**:
   - Massive billboard showing verified project screenshots, rotating project title sign, blacksmith anvil, and left/right carousel arrows.
   - Interactive Point: `Projects` &mdash; clicking the sign or pressing Interact opens the full Project Detail modal with cover image, short description, technologies, View Case Study, Live Demo, and GitHub links.
3. **Skills Location (`LabArea`)**:
   - Alchemical laboratory with bubbling cauldron, candle flames, and rotating parchment display.
   - Interactive Point: `Skills & Tech Lab` &mdash; opens technical competencies across Frontend, Backend, Databases, Mobile, Hardware/IoT, and Cloud.
4. **Journey Location (`CareerArea`)**:
   - Monolithic stone roadway with rising milestone slabs and dynamic 3D year digits (2024, 2025, 2026).
   - Interactive Point: `Journey & Experience` &mdash; opens the chronological career roadmap from academic foundation to commercial client deliveries.
5. **Experience Location (`CareerArea` / Social Connection)**:
   - Connected roadway highlighting freelance client systems, PMS/POS deployments, and production delivery milestones.
6. **Contact Location (`SocialArea` & Obelisk Plaza)**:
   - Monument with surrounding social link portals (GitHub, LinkedIn, Email) and central beacon.
   - Interactive Point: `Contact Sanjaya` &mdash; opens the validated contact form modal with direct submission to Cloud SQL.

---

## Camera Modes & Vehicle Controls

### Camera Modes (`sources/Game/View.js`)
Strictly 2 switchable camera modes accessible via the top HUD camera buttons, keyboard (`C`), mobile button (`CAM`), or Gamepad (`R3`):
- **CHASE** (`1`): Smooth third-person follow camera with predictive lookahead, drift yaw compensation, and collision raycasting.
- **FIRST PERSON** (`2`): Elevated hood/cab view with horizon stabilization, acceleration pitch, steering roll, and jump damping.

### Game Controls
- **Drive / Steer**: `W A S D` or `Arrow Keys` (Desktop), On-screen virtual joystick / pedal buttons (Mobile), Left Stick / Triggers (Gamepad).
- **Brake / Reverse**: `S` / `Down Arrow` / `B` / `Ctrl` (Hold to stop and reverse).
- **Handbrake & Drift**: `Spacebar` / `Gamepad R1` (Controlled rear slide with drift multiplier, smoke particles & nitro charge).
- **Boost / Nitro**: `Shift` / `Gamepad Circle` (Consumes regenerative nitro gauge).
- **Jump / Hydraulics**: `J` / `Num 5` / `Gamepad Triangle` (Hydraulic hop).
- **Look Behind**: `Hold Q` (Rear view in both Chase and First Person).
- **Honk Horn**: `G` / `Gamepad L3`.
- **Reset Vehicle / Unstuck**: `R` key, HUD `RESET [R]` button, Unstuck banner, or Touch `RESPAWN` button.
- **Toggle Camera Mode**: `C` key, HUD `CHASE` / `FIRST PERSON` buttons, Touch `CAM` button, or Gamepad `R3`.
- **World Map & Quick-Jump**: `M` key or Map icon (supports clickable zone teleportation).
- **3D HUD Overlays & Atmosphere**:
  - `H`: Open Controls Cheat-Sheet overlay.
  - `Esc`: Open Pause Menu overlay (Resume, Respawn, Day/Night toggle, Controls, Mute, Classic Site, Portfolio Drawer).
  - `F3`: Toggle Vehicle Telemetry overlay (FPS, Speed, Steer, Front/Rear Slip, Drift Angle, Nitro, Pos, Badges).
  - **12 Floating Tech Badges**: Collectible 3D tech emblems scattered near world landmarks (`localStorage` persisted).
- **Toggle Classic Site / Search**: Click `Classic Site` in the top navigation bar or press `Ctrl+K` / `Cmd+K` for Command Palette search anytime.

---

## Installation & Development Setup

### Prerequisites
- Node.js 22+ (LTS recommended)
- npm 10+

### Clone & Install
```bash
# Clone repository
git clone https://github.com/sanjaya616/SANJAYA-LAKSHAN-new-portfolio.git
cd SANJAYA-LAKSHAN-new-portfolio

# Install dependencies
npm install

# Copy environment template
cp .env.example .env
```

### Run Dev Server
```bash
# Starts Express backend and Vite middleware on port 3000
npm run dev
```
Visit `http://localhost:3000` in your browser.

---

## Build & Production Commands

```bash
# 1. Type and schema check across all modules
npm run typecheck

# 2. Lint JS modules and Stylus stylesheets
npm run lint

# 3. Run data, schema, and vehicle dynamics unit tests
npm test
node --test scripts/portfolio-rules.test.mjs

# 4. Build optimized production bundle into dist/
npm run build

# 5. Start full-stack production server
npm start
```

---

## Environment Variables

Configure these in `.env` (refer to `.env.example`):

| Variable | Description | Default |
| :--- | :--- | :--- |
| `PORT` | HTTP server port | `3000` |
| `HOST` | Bind host address | `0.0.0.0` |
| `NODE_ENV` | Environment (`development` or `production`) | `development` |
| `SQL_HOST` | Cloud SQL / Postgres host (leave empty for verified static fallback) | `""` |
| `SQL_PORT` | PostgreSQL port | `5432` |
| `SQL_DB_NAME` | PostgreSQL database name | `""` |
| `SQL_USER` | Cloud SQL database username | `""` |
| `SQL_PASSWORD` | Cloud SQL database password | `""` |
| `FIREBASE_PROJECT_ID` | Firebase project ID for Admin Auth | `""` |
| `FIREBASE_CLIENT_EMAIL` | Service account client email | `""` |
| `FIREBASE_PRIVATE_KEY` | Service account private key (PEM formatted) | `""` |
| `FIREBASE_STORAGE_BUCKET` | Firebase storage bucket name (optional) | `""` |
| `ADMIN_ALLOWED_EMAILS` | Strict comma-separated admin email allowlist (no hardcoded defaults) | `""` |
| `ENABLE_DEV_AUTH` | Explicit local dev-only auth flag | `false` |

*Note: If Cloud SQL is unconfigured or temporarily offline, the server automatically serves the verified static dataset without crashing.*

---

## Admin Account & Auth Setup

1. **Accessing the CMS**: Navigate to `/admin` directly or via the footer **Admin CMS** link (top-bar **Admin** button appears automatically after verified admin sign-in).
2. **Authentication Flow**:
   - Client uses Firebase Google Sign-In (`sources/services/firebaseClient.js`).
   - ID tokens are passed as `Authorization: Bearer <token>` to `/api/admin/*`.
   - `src/middleware/auth.ts` verifies the token against the Firebase Admin SDK and strictly requires `decodedToken.email` to match `ADMIN_ALLOWED_EMAILS` (failing closed if unset).
3. **CMS Capabilities**:
   - **Site Profile**: Update bio, roles, avatar, location, phone, and upload PDF resumes.
   - **Projects**: Create, edit, publish/unpublish, reorder, assign tags, and set cover images.
   - **Media Library**: Upload, optimize (`sharp`), and manage project screenshots (`image/png`, `image/jpeg`, `image/webp`).
   - **Contact Messages**: Read and manage status on client inquiries stored in Cloud SQL Postgres.
   - **Audit Logs**: Automatic logging of administrative modifications.

---

## Database Configuration & Seeding

The application uses **Drizzle ORM** with **PostgreSQL** (`src/db/schema.ts`):
- `site_profile`: Personal identity, contact details, and resume asset paths.
- `projects`: Project metadata, slug, categories, status, features, and external URLs.
- `project_media`: Images and media attachments per project with cover flags.
- `media_assets`: Uploaded assets library with magic-byte validation metadata.
- `skills`: Categorized skill items and proficiency levels.
- `journey_milestones`: Chronological timeline records.
- `services`: Client offerings and delivery highlights.
- `contact_messages`: Inbound client inquiries submitted through the contact form.
- `audit_logs`: Administrative change history.

```bash
# Push schema migrations to Cloud SQL
npx drizzle-kit push

# The database is automatically seeded on server boot if empty via src/db/seed.ts
```

---

## Media Storage Configuration

- **Upload Directory**: Uploaded assets are saved to `uploads/` on the server filesystem.
- **Magic-Byte Security**: Uploads are validated using strict binary header inspection (PNG `89 50 4E 47`, JPEG `FF D8 FF`, WebP `RIFF...WEBP`, PDF `%PDF-`). File extension spoofing is rejected.
- **Serving Uploads**: Served under the `/uploads/*` route with cache control headers.

---

## Deployment Instructions

### Option 1: Full-Stack Node / Container (Cloud Run / Docker)
```dockerfile
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN npm run build
EXPOSE 3000
CMD ["npm", "start"]
```

### Option 2: AI Studio Dev Environment
The applet automatically launches `node server.ts --port 3000 --host 0.0.0.0` and serves both the Express API and Vite middleware seamlessly on port 3000.

---

## QA & Verification Scripts

Run the comprehensive test suite to verify data integrity, vehicle dynamics, APIs, and Playwright headless browser rendering:

```bash
# Run unit & schema tests
npm test
node --test scripts/portfolio-rules.test.mjs

# Run full-stack browser E2E test (Desktop, Mobile, Deep routes, WebGL fallback)
node scripts/browser-check.mjs
```

---

## License & Attributions

- **Portfolio Engine & 3D Architecture**: Copyright &copy; 2025 Bruno Simon &mdash; [MIT License](./license.md).
- **Music Tracks** (`static/sounds/musics/`): Composed by Kounine &mdash; CC0 Public Domain (`static/sounds/musics/license.md`).
- **Portfolio Identity, Projects & Content**: Copyright &copy; 2026 Gunasirige Sanjaya Lakshan Rajapaksha (`gunasirigesanjayalakshan@gmail.com`).