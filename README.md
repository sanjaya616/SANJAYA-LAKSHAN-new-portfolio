# Sanjaya Lakshan — Interactive 3D & Accessible Portfolio

An interactive 3D driving world and accessible classic web portfolio built with Three.js (TSL / WebGL), Rapier3D physics, Howler.js audio, GSAP animations, and Vite 8. Based on Bruno Simon's open-source Folio 2025 engine (MIT License).

## Setup

Create a `.env` file based on `.env.example`, then install dependencies and start the development server on port `3000`:

```bash
# Install dependencies
npm install

# Serve at http://localhost:3000
npm run dev

# Build for production in the dist/ directory
npm run build

# Preview the production build on port 3000
npm run preview
```

## Verification Scripts

```bash
# Static syntax and asset verification
npm run typecheck
npm run lint
npm test
```

## Camera System (`sources/Game/View.js`)

Four switchable camera modes are integrated into the world HUD, keyboard (`C`), gamepad (`R3` right-stick press), and mobile camera toggle:

- **CHASE** (`1`): Default third-person follow camera with smooth focus easing, drift/turn offset, and terrain collision awareness.
- **FIRST PERSON** (`2`): Forward hood/brow driving camera positioned clear of the vehicle chassis, with horizon stabilization, steering yaw/roll, acceleration/braking pitch, and suspension jump damping.
- **EAGLE EYE** (`3`): Elevated slight-perspective top-down camera displaying the vehicle, nearby roads, environment, and driving direction with wheel/pinch zoom.
- **FREE ORBIT** (`4`): Interactive `CameraControls` free exploration camera with terrain height and static collider clamping.

## Controls

- **Drive**: `W A S D` or Arrow keys, mobile touch controls, or Gamepad triggers/left stick
- **Boost / Drift**: `Shift` (boost), `Space` (brake / handbrake)
- **Jump / Respawn**: `B` (jump / honk), `R` (respawn)
- **Switch Camera**: `C` key, HUD camera selector, Mobile camera button, or Gamepad `R3`
- **Classic Reader Mode**: Click **Classic Site** in the top navigation bar or open any menu section

## Game Loop

1. `Time`, `Inputs`
2. `Player:pre-physics`
3. `PhysicalVehicle:pre-physics`
4. `Physics` (Rapier3D)
5. `PhysicsWireframe`, `Objects`
6. `PhysicalVehicle:post-physics`
7. `Player:post-physics`
8. `View` (Camera system & terrain collision checks)
9. `Intro`, `DayCycles`, `YearCycles`, `Weather`, `Zones`, `VisualVehicle`
10. `Wind`, `Lighting`, `Tornado`, `InteractivePoints`, `Tracks`
11. `Area++`, `Foliage`, `Fog`, `Reveal`, `Terrain`, `Trails`, `Floor`, `Grass`, `Leaves`, `RainLines`, `Snow`, `WaterSurface`, world objects
12. `InstancedGroup`, `Audio`, `Notifications`, `Title`, `Rendering`, `Monitoring`

## Asset Compression

Run `npm run compress` to compress GLB assets and UI textures into `static/` using `gltf-transform` and `toktx` (`etc1s --qlevel 255`) while preserving uncompressed originals.

## License & Attributions

- Portfolio engine & original 3D world architecture: Copyright (c) 2025 Bruno Simon — [MIT License](./license.md)
- Music tracks under `static/sounds/musics/`: Kounine — CC0 (`static/sounds/musics/license.md`)
- Portfolio identity, projects, and copy: Gunasirige Sanjaya Lakshan Rajapaksha (`sanjayalasnan327@gmail.com`)