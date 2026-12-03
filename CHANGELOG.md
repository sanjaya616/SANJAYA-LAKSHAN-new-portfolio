# Changelog

All notable architectural, 3D driving world, Classic Portfolio Website, Case Study, and Full-Stack CMS upgrades for **Sanjaya Lakshan's Portfolio** are documented below.

---

## [1.1.0] - Interactive Engine, Vehicle Physics, 3D HUD & Full-Stack CMS

### Lazy Boot, Lifecycle Safety & Performance
- Split `Game.js` into an asynchronous lazy chunk (`sources/index.js`) so Classic Reader routes (`/projects`, `/projects/:slug`, `/resume`, `/admin`, `/guide`, `/achievements`) load immediately without initializing WebGL until the user enters the 3D world.
- Implemented deterministic `destroy()` cleanup across `Game.js`, `View.js`, `VisualVehicle.js`, `Player.js`, `Menu.js`, `Modals.js`, `Map.js`, `Tracks.js`, `Audio.js`, `Quality.js`, `Viewport.js`, `Inputs.js`, `Keyboard.js`, `Pointer.js`, `Wheel.js`, `Rendering.js`, and `GameHUD.js`.
- Verified repeated Classic <-> 3D transitions and clean resource disposal (Three.js geometries, materials, textures, DOM listeners, ticker hooks, and Rapier physics world).

### Vehicle Restoration, Physics & 2-Mode Camera Upgrade
- Preserved original Bruno Simon Folio 2025 `default.glb` / `default-compressed.glb` geometry and visual vehicle animation hierarchy.
- Upgraded `Physics.js` with a fixed `1/60s` physics accumulator (`maxSubsteps: 3`, clamped delta `<= 0.05s`), per-substep contact draining, and continuous collision detection (`ccd: true`) on vehicle chassis and dynamic blocks.
- Upgraded `utilities/vehicleDynamics.js` and `PhysicsVehicle.js` with speed-sensitive progressive steering, separated front/rear grip drift tuning, counter-steer yaw assist, spin-out clamping, live drift angle/combo metrics, and nitro boost consumption/regeneration.
- Upgraded `View.js` to strictly two focused driving cameras (`CHASE` and `FIRST PERSON`), cockpit part culling in First Person, `Hold Q` look-behind in both modes, dynamic speed FOV scaling, camera-collision raycasting, and reduced-motion-safe drift/impact micro-shake.
- Rebound Horn to `KeyG` (`Gamepad.l3`) to reserve `KeyH` for the Controls Help overlay, added sea-boundary containment and deep-water respawn recovery.

### 3D Intro, Live Zones & Interactive Game HUD
- Upgraded `LandingArea.js` hero 3D extruded typography ("SANJAYA LAKSHAN") anchored to an architectural slate plinth with staggered reveal animation and `skipLettersIntro()` snap support.
- Connected 3D workstation, about photo wall, projects billboard (`ProjectsArea.js`), skills lab cauldron scroll (`LabArea.js`), and career stone plaques (`CareerArea.js`) directly to `portfolioStore` Cloud SQL updates with zero missing textures (`CanvasTexture` fallbacks).
- Added `GameHUD.js` & `hud.styl`:
  - Live Speedometer (`km/h`), Nitro Gauge, active `DRIFT x1..x5` combo counter, and persisted Best Drift score.
  - 12 collectible floating 3D Tech Badges (`React`, `Three.js`, `PostgreSQL`, `Flutter`, `TypeScript`, `C#`, `PHP`, `Docker`, `C / IoT`, `Tailwind`, `Rapier3D`, `Node.js`) saved in `localStorage`.
  - Smooth Day / Night environment toggle wired through `DayCycles.setTimeOfDay()` and interval-aware `Cycles`.
  - Controls Help Overlay (`KeyH`), Pause Menu Overlay (`Escape`), `F3` Telemetry Panel, Unstuck `[R]` prompt banner, Map Quick-Jump zone buttons, and dismissible Mobile Landscape toast.

### Classic Portfolio Website, Case Studies & Cloud SQL Admin CMS
- Synchronized `PortfolioUI` across Classic Reader routes (`/`, `/about`, `/projects`, `/skills`, `/journey`, `/experience`, `/highlights`, `/services`, `/resume`, `/contact`, `/guide`, `/achievements`, `/projects/:slug`, `/admin`, and 404).
- Added project filtering by category, status badge, technology dropdown, and search, plus `Ctrl+K` / `Cmd+K` Command Palette search and Daylight / Dark Reader theme toggle.
- Implemented Express 5 API (`/api/health`, `/api/portfolio`, `/api/portfolio/projects/:slug`, `/api/contact`, `/api/admin/*`) backed by Cloud SQL PostgreSQL (`asia-south1`) with Drizzle ORM (`src/db/schema.ts`, `src/db/seed.ts`), Firebase Admin fail-closed auth (`ADMIN_ALLOWED_EMAILS`), Sharp media optimization, and Playwright E2E + unit test suites.

---

## [1.2.0] - 3D Monument Architecture, Classic Editorial Polish & Durable Cloud SQL Media

### 3D Landing Plaza & HUD Layout
- Re-oriented and elevated the two-tier architectural slate monument (`SANJAYA` upper tier, `LAKSHAN` front tier) cleanly onto the grass-free paved landing courtyard (`LandingArea.js`), fixed `S` extrusion polygon geometry, and cleared obstructing trees, crates, bushes, and foreground pole lights (`Trees.js`, `ExplosiveCrates.js`, `Bushes.js`, `PoleLights.js`).
- Removed negative-overshoot intro easings (`Reveal.js`), added `gsap.ticker.lagSmoothing(0)` (`Game.js`), honored `#skip` timing (`Intro.js`), and normalized playlist audio URLs (`Audio.js`).
- Resolved compact 375px HUD top-bar collisions (`hud.styl`) and eliminated empty pre-open map `<img>` elements (`index.html`, `Map.js`).

### Classic Website Editorial Craft & Media Durability
- Upgraded Classic Portfolio Reader typography (`Pally-Bold` / `Pally-Medium`), obsidian & Daylight palettes, `1060px` responsive menu breakpoint, 2-column hero rhythm, hairline marquee strip, compact featured showcase cards, and clean case study callouts (`PortfolioUI.js`, `portfolio.styl`, `lms-overview.png`).
- Added PostgreSQL `media_blobs` table (`src/db/schema.ts`) and `/uploads/:filename` automatic hydration and cleanup (`server.ts`) so uploaded media persists durably across container restarts.

---

## [1.3.0] - Performance Optimization, Lifecycle Isolation, GameState & Telemetry Upgrade

### Dual-Mode Lifecycle & Rendering Performance
- Added explicit `GameState` state machine (`Loading`, `Intro`, `Playing`, `ModalOpen`, `Paused`, `Respawning`, `Error`) in `GameState.js` / `Game.js` with fatal WebGL/asset/physics fallback banners (`PortfolioUI.js`, `index.js`) and `window.blur` / `visibilitychange` / form focus input guards.
- Enforced complete Classic <-> 3D runtime isolation (`Game.setClassicMode`, `Rendering.setPaused`, `Audio.setLifecyclePaused`, `.is-portfolio-reader` CSS animation pausing) reducing background render & physics ticks in Classic mode to `0`, and verified `10x` repeated mode switches with zero leaked geometries or heap growth.
- Implemented 3-tier rendering quality (`LOW=1`, `MEDIUM=2`, `HIGH=0` in `Quality.js`, `Rendering.js`, `Ligthing.js`) with DPR capped `<= 1.5` and one-way adaptive downgrade locking that never auto-upgrades once lowered.
- Replaced per-frame allocations in `PhysicsVehicle`, `View`, `Tracks`, `Trails`, `Ticker`, `Audio`, and `Objects` with reusable scratch math objects, static-body filtering (`Objects.activeItems`), `InstancedMesh` drift smoke (`VisualVehicle.js`), and distance-culled grass/foliage/weather effects.

### Physics Synchronization, Camera System, Drift & `F3` Telemetry
- Fixed multi-substep Rapier synchronization (`PhysicsVehicle.stepController` invoked per fixed substep inside `Physics.update`), separated horizontal `xzSpeed` from vertical velocity in reverse braking, and guarded null wheel contact points in `Track.update`.
- Tuned drift entry/exit hysteresis (`15°` entry, `8°` / `0.3s` exit), completion Nitro burst (`+10`), velocity-blended chase azimuth, wall-collision chase ray pullback, and speed/boost FOV dynamics across Chase & First Person views.
- Added static-DOM `F3` telemetry HUD (`GameHUD.js`, `hud.styl`) updating at `~10 Hz` with FPS, Frame Time, Draw Calls, Triangles, Geometries, Textures, JS Heap, Physics Step ms, Active/Total Bodies, Active Particles, Quality/DPR, GameState, Speed, Steer, Grip F/R, Drift/Slip, Nitro, and Camera Mode.

