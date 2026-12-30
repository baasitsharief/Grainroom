# Grainroom

Fast, offline-first, non-destructive film photo editor powered by **WebGL2**, **React 19**, **TypeScript**, and **Tailwind CSS v4** — installable as a mobile-first **PWA** and packaged natively with **Tauri v2** (desktop and Android).

## Philosophy

- **Zero-latency, client-side rendering:** All color grading, 3D LUTs, grain, bloom, halation, glitch effects, HSL, crop, straighten, perspective skew, and borders run on the GPU via custom WebGL2 GLSL 300 es shaders. Photos never leave the device unless you explicitly enable the optional **Analyze photo** toggle when calling Gemini.
- **Offline-first:** Ships with **47 bundled presets**, **14 deterministic 512×512 Hald CLUT LUTs**, and **15 one-tap effect combos**. Everything works with no network connection and no API key.
- **Compile once, cache forever (optional AI):** An optional Bring-Your-Own-Key (BYOK) Gemini integration compiles natural-language vibe prompts (and optionally a resized 512px JPEG copy of the photo when **Analyze photo** is enabled) into deterministic Preset JSON once and saves them locally for reuse.
- **Non-destructive & private:** Original images are preserved separately from edit state. Exports are rendered on GPU and strip EXIF metadata by default.

## Key Features

- **Studio Library:** Local photo grid with ~400px cached thumbnails, multi-photo import (`JPEG`, `PNG`, `WebP` with EXIF orientation), bulk delete, and Copy/Paste edits (optionally including borders; geometry always stays per-photo).
- **Filters & Effects:** Horizontal preview strips with real WebGL2-rendered thumbnails, category chips, and expandable customization drawers.
  - 47 bundled presets across `film`, `cinematic`, `moody`, `warm`, `clean`, `retro`, `bw`, and `glitch`.
  - 15 effect combos (`glitch`, `glow`, `film`) plus sliders for Grain (+ size), Bloom, Halation, Chromatic Aberration (Fringe), Vignette, Glitch (+ seed & shuffle), RGB Split, Scanlines, and Pixelate.
- **Adjust & Frame:** Exposure, Contrast, Highlights/Shadows, Fade, White Balance (Temp/Tint), Saturation, Vibrance, Skin Tone, Split Tone, 8-channel HSL, Sharpen & Clarity, Dehaze, interactive Crop Overlay (aspect presets, 90° rotate, flip H/V, straighten, perspective skew X/Y), and Borders.
- **Workflow & UX:** Press-and-hold Before/After bypass on the canvas, unified 50-step Undo/Redo with slider-drag coalescing, single-step Reset, inline click-to-type numeric values, active manual-edit dot indicators, and Save as Recipe with JSON backup export/import.
- **Export:** Full-resolution GPU render (clamped to `min(MAX_TEXTURE_SIZE, 4096)`) as JPEG (adjustable quality) or PNG, using the Web Share API when supported with download fallback.

## Quick Start

### Prerequisites

- **Node.js** (with `npm`)
- Optional for native builds: **Rust 1.92+**, platform Tauri prerequisites, and Android SDK/NDK for Android builds.

### Web / PWA Development

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

### Production Build & Preview

```bash
npm run build
npm run preview
```

### Tests

```bash
npm test
```

Runs the Vitest unit test suite (9 test files, 40 tests covering preset schemas, edit math, session/history coalescing, geometry/crop math, preset resolution, Gemini provider, secret store, and studio library).

### Regenerate Built-in LUTs

```bash
npm run generate:luts
```

Rebuilds all 14 deterministic 512×512 Hald CLUT PNGs under `public/luts/` using only Node.js built-ins.

### Tauri v2 Native App

```bash
npx tauri dev      # Desktop dev window (starts npm run dev automatically)
npx tauri build    # Release bundle (desktop installers)
npx tauri android dev
```

## Documentation

| Guide | What it covers |
| --- | --- |
| [Architecture](docs/architecture.md) | System overview, data flow, module map, and runtime abstractions |
| [Rendering Pipeline](docs/rendering-pipeline.md) | WebGL2 renderer, GLSL shader stages, Hald CLUT LUTs, and export pipeline |
| [Edit Model & Presets](docs/edit-model-and-presets.md) | Two-layer edit state, schemas, history/session management, and full preset/effect catalogs |
| [AI Colorist](docs/ai-colorist.md) | 3-tier prompt resolution, BYOK Gemini provider, schema constraints, and model fallback |
| [Storage & Native Layer](docs/storage-and-native.md) | `IndexedDB` vs scoped Rust `sqlx` + AppData, keyring / Android Keystore commands, CSP, capabilities, and privacy |
| [Development Guide](docs/development.md) | Project layout, scripts, UI components, testing, and how to extend Grainroom |

Historical design notes live in [`specs/first-build-spec/`](specs/first-build-spec/spec.md).

## Tech Stack

- **UI:** React 19, TypeScript 5.8, Tailwind CSS v4, Lucide icons
- **Build / PWA:** Vite 6, `vite-plugin-pwa` (Workbox offline caching)
- **GPU Rendering:** WebGL2 (`GLSL ES 3.00`), 512×512 Hald CLUT PNG textures
- **Native Shell:** Tauri v2 (scoped Rust `sqlx` SQLite commands, scoped `tauri-plugin-fs`, debug-only `tauri-plugin-log`, `keyring` on desktop, Android Keystore AES-256-GCM on Android)
- **Testing:** Vitest 3

## AI Disclosure

Used Google Antigravity to build the application. This was not built for production, but was mostly a hobby project to help my partner with  something she was looking for. Like any hobby project, the code will have issues and will not have the best readability, as that was not the point for me here. Do whatever you want with this; I don't really care. 
