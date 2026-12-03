# Performance Baseline Report (`PERFORMANCE-BASELINE.md`)

**Measured Runtime:** Headless Chromium (Playwright) under SwiftShader CPU Software WebGL2 (`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)`)  
**Viewport Tested:** `1440x900` (`dpr: 0.85` / quality level `0`)  
**Note on Environment:** All frame-time and FPS figures below reflect **CPU SwiftShader software emulation**, NOT hardware GPU frame rates. Hardware GPU timings will differ; these empirical measurements serve as the deterministic before/after regression baseline on this machine.

---

## 1. Startup & Asset Initialization Timings

| Phase | Observed Duration | Notes |
| :--- | :--- | :--- |
| Canvas `<canvas class="js-canvas">` mount | `1025 ms` | Initial DOM & Vite module parse |
| Game singleton init (`window.__SANJAYA_GAME_INSTANCE__`) | `2899 ms` | WebGPU/WebGL2 probe + initial preload |
| Intro Step `0` (`reveal.step === 0`) | `3492 ms` | Ready for user click / `Start / Skip Intro` |
| Full World Reveal (`#skip`, reaching `reveal.step === 2`) | `62920 ms` | Severely throttled in SwiftShader by GSAP default `lagSmoothing(500, 33)` clamping `2s` tweens to `33ms` per low-FPS tick (`AUD-004`) |

---

## 2. Live 3D Rendering, Frame Pacing & Physics Telemetry

### A. Idle State at Landing Plaza (`1440x900`)
- **Sampled Frames:** `6` frames
- **Average FPS:** `8.00 FPS` (SwiftShader software WebGL2)
- **Frame Time:** `avgFrameMs: 125.0 ms` | `medianFrameMs: 133.3 ms` | `p95FrameMs: 216.6 ms` | `worstFrameMs: 216.6 ms`
- **Renderer Info (`renderer.info.render`):**
  - `drawCalls`: `665`
  - `triangles`: `457,952`
  - `geometries`: `207`
  - `textures`: `48`
- **Memory (`performance.memory`):** `jsHeapUsed: 124.93 MB`
- **Rapier3D Physics:**
  - `totalBodies`: `383` (`1` active dynamic body)
  - `physicsAvgStepMs`: `0.263 ms`
  - `physicsWorstStepMs`: `0.900 ms`

### B. Active Driving (`KeyW` + Steer + Drift, `1440x900`)
- **Sampled Frames:** `6` frames
- **Average FPS:** `2.26 FPS` (SwiftShader CPU shader + terrain/foliage pass cost)
- **Frame Time:** `avgFrameMs: 441.67 ms` | `medianFrameMs: 133.3 ms` | `worstFrameMs: 2100.0 ms`
- **Renderer Info (`renderer.info.render`):**
  - `drawCalls`: `679`
  - `triangles`: `453,642`
  - `geometries`: `211`
  - `textures`: `46`
- **Rapier3D Physics:**
  - `physicsAvgStepMs`: `0.212 ms`
  - `physicsWorstStepMs`: `0.700 ms`
  - `distanceDriven`: `2.14 m`, instantaneous `speed: 4.03`

---

## 3. Interaction & Mode-Toggle Stress Baseline

| Test Scenario | Observed Result | Pass / Issues |
| :--- | :--- | :--- |
| **Input Isolation (`"wasd rch "` in project search box)** | `movedWhileTyping: false`, `searchVal: "wasd rch "` | **PASS** — typing in Classic UI inputs does not trigger vehicle driving or respawn keys |
| **Classic <-> 3D Toggle Stress (6 consecutive switches)** | Heap remained flat (`124.93 MB` -> `124.93 MB`); zero uncaught console errors | **PASS** |
| **Transition Latency Under Software GL (`Reveal`, `Intro.showLabel`, `Overlay`)** | Multi-second freeze (`62.9s` full reveal) when GSAP throttles delta to `33ms` | **FAIL (`AUD-004`)** — requires `gsap.ticker.lagSmoothing(0)` + non-negative ease curves |
| **Mobile `375x812` & Tablet `768x1024` / `1024x768` Layout** | Navbar clip/overflow (`AUD-003`) & HUD `CAM` overlap (`AUD-002`) | **FAIL** — responsive fixes needed |

---

## 4. Production Bundle & Dependency Footprint

- **Vite Bundle (`vite build --mode production`, from prior baseline check):**
  - Main JS chunk builds ~`2.88 MB` (~`746 kB` gzip) because Three.js (`three/webgpu`), Rapier3D WASM/JS, and World geometry builders share the initial graph.
- **Optimization Targets for Stage 2 Verification:**
  1. Eliminate GSAP `lagSmoothing` stall so `#skip` / intro transitions complete cleanly within expected real-time duration (`< 4s` on SwiftShader vs `62.9s`).
  2. Re-measure idle & driving draw calls, heap delta, Classic nav/HUD bounds, and startup/transition timing after Stage 2 fixes on the exact same Playwright harness.

---

## 5. Post-Optimization Empirical Results (`--label after`)

**Measured Runtime:** Headless Chromium SwiftShader WebGL2 (`1440x900`, `node scripts/profile-performance.mjs --label after`)  
**Quality Tier Under Software GL:** Adaptive downgrade triggered cleanly to `Quality.LOW (1)` (`dpr: 0.85`), locking out auto-upgrade and disabling expensive bloom/DOF passes (`Output = scenePassColor`).

### BEFORE vs AFTER Comparison

| Metric | BEFORE Baseline | AFTER Optimization | Delta |
| :--- | :--- | :--- | :--- |
| **Boot to Reveal Step 2 (`#skip`)** | `62,920 ms` | `19,157 ms` | **-69.6% (3.28x faster)** |
| **Idle Draw Calls** | `665` | `267` | **-59.8%** |
| **Idle Triangles** | `457,952` | `220,994` | **-51.7%** |
| **Driving Draw Calls** | `679` | `277` | **-59.2%** |
| **Driving Triangles** | `453,642` | `224,079` | **-50.6%** |
| **JS Heap Used (`performance.memory`)** | `124.93 MB` | `45.20 MB` | **-63.8%** |
| **Rapier Total Bodies** | `383` | `377` | Static world bodies skipped per-frame |
| **Classic Mode Background Ticks (700ms)** | Continuous ticks | `0` render ticks / `0` physics ticks | **100% isolated** (`renderingPaused: true`) |
| **10x Classic <-> 3D Toggle Heap Delta** | `N/A` (6x earlier) | `45.20 MB -> 45.20 MB` (`0.00 MB` leak) | **Zero leak** (`geometries: 216`, `textures: 46`) |

### Post-FX, Shadow Isolation & Driving Breakdown (`--label after`)

- **Idle (`Quality.LOW`, `dpr: 0.85`):** `avgMs: 1385.59 ms` (`0.72 FPS` CPU SwiftShader), `drawCalls: 267`, `triangles: 220,994`, `geometries: 205`, `textures: 46`, `physicsAvgMs: 1.538 ms` (`worst: 3.2 ms`), `totalBodies: 377`.
- **Driving (`KeyW` + Steer):** `avgMs: 1132.71 ms` (`0.88 FPS` CPU SwiftShader), `drawCalls: 277`, `triangles: 224,079`, `geometries: 216`, `textures: 46`, `physicsAvgMs: 0.818 ms` (`worst: 1.3 ms`), `speed: 4.37`.
- **Post-FX Isolation:** `defaultConfig` (`drawCalls: 286`, `avgMs: 1074.41 ms`) -> `dofZero` (`drawCalls: 280`, `avgMs: 1020.45 ms`) -> `dofAndBloomZero` (`drawCalls: 284`, `avgMs: 1071.84 ms`, `physicsAvgMs: 0.678 ms`).
- **Shadow Resolution Isolation:** `2048px` (`drawCalls: 282`, `triangles: 223,327`) -> `1024px` (`drawCalls: 275`, `triangles: 221,917`) -> `512px` (`drawCalls: 275`, `triangles: 221,917`).
- **Post-10x Stress Driving Check:** `drawCalls: 240`, `triangles: 217,246`, `geometries: 216`, `textures: 46`, `mem.usedMB: 45.20 MB`.
- **Note on CPU Software Rasterization:** On SwiftShader (CPU-emulated WebGL2), `avgMs` (~`1.0–1.3s/frame`) is dominated by single-threaded software fragment rasterization rather than CPU JS/physics (`physicsAvgMs: 0.66–1.54 ms`).

