# Project Brief: VSCO Alternative (Client-Side Film Photo Editor)

## 1. Goal & Philosophy

Build a fast, non-destructive, VSCO-style photo editor that runs **on-device** (starting as a mobile-first Progressive Web App, with Android Chrome installation and optional Capacitor packaging in mind).

**Core Design Constraints:**

- **Zero-latency, client-side rendering:** All color grading, film grain, fade, vignette, clarity/sharpen, HSL, crop/perspective/transform, and 3D LUT effects must execute on the GPU (WebGL2 GLSL fragment shaders). Never send full-resolution images to an LLM API to render edits.
- **Minimal AI reliance ("Compile once, cache forever"):** Treat the Gemini API strictly as a **preset compiler**, not a runtime renderer. If a user types a vibe prompt, compile it once into deterministic shader JSON, validate/clamp the parameters, and cache it permanently in the local preset library.
- **Offline-first & low/zero cost:** Ship a strong bundled library of classic film presets and starter LUTs so 90%+ of usage requires zero network or API calls. The app works completely offline with no API key configured.
- **Mobile-first, VSCO-like experience without the friction:** Full-bleed dark-mode, photo-first canvas with thumb-friendly controls designed for phones first (and a clean centered/responsive desktop layout). Label bottom tab icons and primary top-bar actions (`Studio`, `Export`, and `Reset` on larger viewports), while keeping `Undo`, `Redo`, `Reset`, `Settings`, and `Export` visibly accessible rather than tucked in hidden menus.

---

## 2. Core VSCO Feature Parity (MVP & Beyond)

### A. Studio (Library & Workflow)

- **Local Photo Grid ("Studio"):** Minimal grid of imported photos stored locally in `IndexedDB` so edits persist non-destructively across sessions. Store cached thumbnails (~400px long edge) in `IndexedDB` for fast grid and preset-strip rendering without decoding full-resolution bitmaps.
- **Storage Persistence:** Call `navigator.storage.persist()` (best-effort) so Android Chrome does not silently evict `IndexedDB` photo data under storage pressure.
- **Import & Formats:** Multi-photo import supporting **JPEG, PNG, and WebP**, respecting EXIF orientation on decode. (HEIC/RAW/DNG are out of scope for MVP.)
- **Resolution Handling:** Render interactively on a capped working texture (max **2048px** long edge) to prevent mobile WebGL2 OOMs. On export, re-render at full source resolution clamped to `Math.min(MAX_TEXTURE_SIZE, 4096)`.
- **Export & Share:** Full-resolution JPEG/PNG export with quality slider. Strip EXIF metadata on export (default privacy-safe canvas output). Use the Web Share API (`navigator.share` with files) on mobile when available, falling back to a standard file download (`<a download>`).
- **Delete Photos:** Delete one or multiple photos from the Studio grid (removing their blobs, thumbnails, and edit states from `IndexedDB`).
- **Copy / Paste Edits:** Copy the color/film stack (`activePreset`, `preset_strength`, `manualAdjustments`) from one photo and paste it onto one or multiple other photos in the Studio grid. Optionally include **Borders** via a toggle when a border is set; always leave each target photo's **crop/geometry untouched**.
- **Recipes (Saved Custom Presets):** Save any dialed-in color/film look (flattened/baked from the active preset + strength + manual adjustments) as a reusable **Recipe** and apply it in one tap. Include JSON **Export / Import** for backing up and restoring custom Recipes and `ai_cached` presets.

### B. Editing Suite (Core Tools — All in MVP)

- **Presets & Strength Slider:** Horizontal scrollable strip of film-inspired presets with thumbnail previews generated from the active photo, plus a tap-to-open **0–100% strength/intensity slider** for any applied preset.
- **Basic Adjustments:**
  - Exposure
  - Contrast
  - Highlights & Shadows (Tone)
  - White Balance (Temperature & Tint)
  - Saturation & Vibrance
  - Sharpen & Clarity
  - Dehaze
- **Film & Color Effects:**
  - Fade (lifted blacks)
  - Grain (analog film noise with `grain` strength and `grain_size` controls)
  - Vignette
  - Bloom & Halation
  - Chromatic Aberration (Fringe)
  - Glitch (`glitch` amount & `glitch_seed`), RGB Split, Scanlines, and Pixelate
  - Split Tone (highlight & shadow tint hue/saturation)
  - Skin Tone (subtle hue shift targeting orange/red/green casts)
  - HSL (8-channel per-color Hue, Saturation, Lightness: `red`, `orange`, `yellow`, `green`, `aqua`, `blue`, `purple`, `magenta`)
  - Borders (simple white/colored frame with thickness control; stored per-photo)
- **Crop & Geometry (stored per-photo):**
  - Aspect ratio presets (`Original`, `1:1`, `4:5`, `3:2`, `16:9`, `Free`)
  - Rotate 90°, Flip Horizontal/Vertical
  - Straighten slider
  - Perspective skew (X/Y)

### C. Editor UX & Controls

- **Dark-mode, photo-first canvas:** True dark neutral background (`#000000` / `#0a0a0a`) so color judgments stay accurate.
- **Press-and-hold Before/After:** Pressing and holding the image temporarily shows the unedited original; releasing returns to the edited version.
- **Bottom Tabbed Toolbar:** Clean separation into `Filters`, `Effects`, `Adjust`, `Recipes`, and `AI` tabs—with **clear text labels under icons** and a thumb-friendly slider tray that sits directly beneath the photo.
- **Accessible History & Actions:** Top bar with explicit `Studio` (back), `Undo`, `Redo`, `Reset` (label hidden on narrow mobile viewports via `hidden sm:inline`), `Settings` (optional BYOK Gemini API key + verification), and `Export` buttons. Icon-only top-bar controls expose `aria-label` and `title` attributes.
- **Unified History & Reset Semantics:**
  - Single Undo/Redo stack shared across color adjustments, preset changes, crop/geometry, and borders.
  - Coalesce continuous slider drags into **one history entry on pointer release**.
  - **Reset** reverts *all* edits on the photo (color + geometry + border) as a single undoable step.
- **Active Edit Indicators:** Small dot indicator beneath any tool icon that currently has a non-zero **manual** adjustment.

---

## 3. Target Tech Stack

- **Platform:** Mobile-first **PWA** (Vite + React + TypeScript + Tailwind CSS) — installable on Android Chrome with a responsive centered desktop layout — plus a **Tauri v2** native wrapper (`src-tauri/`) for desktop and Android packaging.
- **Rendering Engine:** **WebGL2** with custom GLSL fragment shaders and 2D Hald CLUT (512×512 PNG) **3D LUT** texture lookups.
  - **Starter LUTs:** Generate a starter set of deterministic 512×512 Hald CLUT PNGs via a build/utility script (film-inspired tone curves and color matrices, zero external licensing issues) so the LUT pipeline works out of the box and custom PNGs can be swapped in later.
- **Local Persistence:** Platform-abstracted storage adapter (`StudioStorageAdapter`) backed by **SQLite + AppData files** under Tauri v2 (`src/lib/tauriStorage.ts`) and **`IndexedDB`** in browser/PWA mode (`src/lib/db.ts`). Secrets (the optional BYOK Gemini API key) use a platform-abstracted `SecretStore` (`src/lib/secretStore.ts`): OS keyring via Rust `keyring` on Tauri desktop, app-private file in `app_data_dir/secrets` on Tauri Android, and `localStorage` fallback in browser/PWA mode. Lightweight UI preferences (such as selected AI model) use `localStorage`.
- **Optional AI Layer:** Direct Gemini REST API calls via `fetch` with Structured Outputs / JSON Schema behind a clean provider interface (`GeminiPresetProvider` in `src/lib/geminiProvider.ts`), without bundling the `google-genai` SDK.
  - **MVP key strategy:** Optional **Bring-Your-Own-Key (BYOK)** entered in Settings with a live **Test** verification button (`verifyGeminiApiKey`) and stored via `SecretStore`. Includes a curated model selector (`gemini-helium`, `gemini-4-hydrogen`) with automatic fallback if a model returns 404. Tier 3 cleanly degrades to an informative prompt/stub when no key is set.
  - **Future option:** Swap provider to a lightweight proxy/worker (e.g., Cloudflare Worker) if the app is ever shared publicly.

---

## 4. Two-Layer Edit Model & 3-Tier Preset Resolution

### Two-Layer Edit Model (Per Photo)

To match VSCO/Lightroom ergonomics, each photo tracks its edits in two separate layers plus per-photo geometry/border state:

1. **Base Preset Layer (`activePreset` + `preset_strength`):** Scales *only* the selected preset's LUT blend and color/film parameter values (`0.0–1.0`).
2. **Manual Adjustments Layer (`manualAdjustments`):** User's per-photo overrides/deltas for every color/film parameter (including HSL, clarity, grain size, etc.).
3. **Effective Shader Params:** `effective = clamp(presetParams * presetStrength + manualAdjustments)`
   - Switching presets swaps the base look **without wiping** manual exposure/WB/HSL/crop tweaks, defaulting newly selected presets to `DEFAULT_PRESET_STRENGTH = 0.7`.
   - Active-edit dots light up only for non-zero `manualAdjustments`.
   - **Save as Recipe** flattens/bakes the effective color/film params into a single uniform Preset JSON object (with `source: "user_custom"` and `preset_strength: 1.0`). Applying a saved **Recipe** sets `activePresetId`, applies `DEFAULT_PRESET_STRENGTH = 0.7`, and clears `manualAdjustments: {}` so the baked recipe renders cleanly without double-stacking prior manual overrides.

### 3-Tier Preset Resolution

Whenever a user selects a look or enters a natural-language prompt, resolve it in order:

1. **Tier 1 — Bundled Core Library (0 AI calls):**
   - 20–50 static JSON presets bundled directly into the app (e.g., Kodak Portra 400, Cinestill 800T, Fuji Superia, HP5 B&W, Moody Warm, Faded Matte).
   - Match against `name` and `tags` / `keywords` locally.
2. **Tier 2 — Local & Semantic Cache (0 AI calls):**
   - Normalize prompt text (lowercase, trim, strip filler words) and check saved `ai_cached` and `user_custom` (Recipe) presets in `IndexedDB`.
   - Use lightweight keyword overlap scoring to hit near-matches before ever calling an API.
3. **Tier 3 — Gemini Fallback → Save Forever (1 AI call total):**
   - Only on a Tier 1 & Tier 2 miss (and when a BYOK API key is configured), call Gemini with **Structured Outputs** conforming strictly to the Preset JSON Schema below.
   - Clamp all numerical values to safe shader ranges, restrict `lut_id` to an `enum` of bundled LUTs, apply the preset to the WebGL canvas, and persist it into `IndexedDB`.
   - **Boundary:** Gemini only outputs color/film `params` (never geometry or border properties).

---

## 5. Uniform Preset & Edit State Schemas (The Contract)

### A. Reusable Preset JSON Schema (Bundled, AI-Cached, and Recipes)

Bundled presets, AI-cached presets, and user Recipes all share this exact shape (`version: 1` enables safe future migrations):

```json
{
  "version": 1,
  "id": "moody_portra_400",
  "name": "Moody Portra",
  "category": "film",
  "tags": ["portra", "warm", "faded", "moody", "film", "analog"],
  "source": "bundled",
  "params": {
    "preset_strength": 1.0,
    "exposure": -0.15,
    "contrast": 0.12,
    "highlights": -0.3,
    "shadows": 0.25,
    "temperature": 0.18,
    "tint": 0.04,
    "saturation": -0.08,
    "vibrance": 0.0,
    "sharpen": 0.0,
    "clarity": 0.05,
    "dehaze": 0.0,
    "bloom": 0.0,
    "halation": 0.0,
    "chromatic_aberration": 0.0,
    "rgb_split": 0.0,
    "scanlines": 0.0,
    "glitch": 0.0,
    "glitch_seed": 0.0,
    "pixelate": 0.0,
    "fade": 0.14,
    "grain": 0.22,
    "grain_size": 0.4,
    "vignette": 0.18,
    "skin_tone": 0.0,
    "split_tone_shadow_hue": 0.58,
    "split_tone_shadow_sat": 0.05,
    "split_tone_highlight_hue": 0.1,
    "split_tone_highlight_sat": 0.08,
    "hsl": {
      "red": [0.0, 0.0, 0.0],
      "orange": [0.0, 0.05, 0.05],
      "yellow": [-0.05, -0.08, 0.0],
      "green": [-0.05, -0.12, -0.05],
      "aqua": [0.0, 0.0, 0.0],
      "blue": [-0.03, -0.05, 0.0],
      "purple": [0.0, 0.0, 0.0],
      "magenta": [0.0, 0.0, 0.0]
    },
    "lut_id": "portra_400_v2"
  }
}
```

- `version`: `1` (integer schema version)
- `category` *(optional)*: `"film" | "cinematic" | "moody" | "warm" | "clean" | "retro" | "glitch" | "bw"`
- `source`: `"bundled" | "ai_cached" | "user_custom"`
- `lut_id`: Must strictly match an enum of bundled LUT IDs (`"none" | "portra_400_v2" | "cinestill_800t" | "fuji_superia" | "hp5_bw" | "kodak_gold" | "matte_fade" | "classic_chrome" | "classic_neg" | "eterna" | "bleach_bypass" | "kodachrome" | "velvia" | "cross_process" | "acros_bw"`).
- `hsl`: 8 channels (`red`, `orange`, `yellow`, `green`, `aqua`, `blue`, `purple`, `magenta`), each `[hue, saturation, lightness]`.
- **Clamping bounds:**
  - `exposure`: `-2.0` to `2.0`
  - `contrast`, `highlights`, `shadows`, `temperature`, `tint`, `saturation`, `vibrance`, `clarity`, `dehaze`, `skin_tone`: `-1.0` to `1.0`
  - `hsl.<channel>[0..2]`: `-1.0` to `1.0`
  - `preset_strength`, `fade`, `grain`, `grain_size`, `vignette`, `sharpen`, `bloom`, `halation`, `chromatic_aberration`, `rgb_split`, `scanlines`, `glitch`, `glitch_seed`, `pixelate`, `split_tone_*_sat`: `0.0` to `1.0`
  - `split_tone_*_hue`: `0.0` to `1.0` (normalized 0–360°)

### B. Per-Photo Studio Edit State (Never in Recipes or AI Outputs)

```json
{
  "version": 1,
  "activePresetId": "moody_portra_400",
  "preset_strength": 0.85,
  "manualAdjustments": { "...partial color/film params (deltas from 0)..." },
  "geometry": {
    "aspectRatio": "original",
    "cropRect": { "x": 0, "y": 0, "w": 1, "h": 1 },
    "rotation": 0,
    "flipX": false,
    "flipY": false,
    "straighten": 0,
    "perspectiveX": 0,
    "perspectiveY": 0
  },
  "border": {
    "width": 0,
    "color": "#ffffff"
  }
}
```

- **Geometry transform order (deterministic):** Rotate 90° / Flip → Straighten + Perspective skew (`perspectiveX`, `perspectiveY` in `-1.0..1.0`) → Crop rect → Border framing.
- **Copy / Paste default:** Copies `activePresetId`, `preset_strength`, and `manualAdjustments` (plus `border` if toggled on). Never copies `geometry`.

---

## 6. Planned Enhancements (Post-MVP)

- **Exportable 3D LUTs:** Render any JSON preset onto a neutral 512×512 identity Hald CLUT PNG in WebGL and download it as a portable LUT.
- **Film FX Extras:** Light leaks and dust/scratches overlays.
- **Reference Photo Style Matching:** Send two resized thumbnails (source + reference) to Gemini to output slider deltas matching the reference grade.
- **Semantic Masking:** Use Gemini object detection/segmentation contours as a texture mask inside the fragment shader for selective adjustments.
- **Cloudflare Worker Proxy:** Optional lightweight proxy for Tier 3 Gemini calls if sharing the app beyond personal BYOK use.
- **Native Android App Migration:** Port the PWA to a native Android app (Kotlin + Jetpack Compose) reusing the exact v1 Preset JSON schema, bundled presets, and 512×512 Hald CLUT PNGs unchanged (with optional Capacitor wrapper as an interim step for native share sheet/camera roll access).
  - **Rendering:** **OpenGL ES 3.0** (broad Android support, multi-pass effects, reliable full-res offscreen export) or **AGSL `RuntimeShader`** (Android 13+, direct Jetpack Compose integration). Our Phase 1 WebGL2 GLSL shader translates cleanly for 1:1 look parity.
  - **Optional libraries:** GPUImage (pre-built shaders, though older) or Filament (if advanced color math/rendering is needed later).

---

## 7. Initial Implementation Plan for Agent

Build the MVP incrementally so every diff is easy to review:

1. **Scaffold Project & Mobile-First VSCO Shell:** Vite + React + TypeScript + Tailwind CSS with the dark-mode **Studio grid** view (import, thumbnails, delete, copy/paste edits) and **Editor view** (top bar with Undo/Redo/Reset/Settings/Export, central `<canvas>`, press-and-hold Before/After, and bottom labeled tab bar for Presets / Adjust / Recipes / AI Prompt).
2. **Starter Hald CLUT LUT Generator:** Add a small deterministic script to generate starter 512×512 Hald CLUT PNGs in `public/luts/` for the bundled `lut_id` enum values.
3. **WebGL2 Shader Engine:** Implement the fragment shader supporting all `params` uniforms (exposure, contrast, highlights, shadows, temperature, tint, saturation, sharpen, clarity, fade, grain, grain_size, vignette, skin tone, split tone, 8-channel HSL) plus Hald CLUT 3D LUT sampling and two-layer preset strength blending.
4. **Crop, Geometry & Borders:** Add interactive crop/aspect ratio overlays, rotate 90°/flip, straighten, perspective skew (X/Y), and export-ready border framing. Enforce 2048px preview / `MAX_TEXTURE_SIZE` export caps and EXIF orientation decoding.
5. **Bundled Presets, IndexedDB Persistence & Recipes:** Create `src/presets/bundled.json` (~20 classic film looks), request `navigator.storage.persist()`, wire up `IndexedDB` persistence (photos, thumbnails, edit states, Recipes, AI cache), unified pointer-up Undo/Redo history, Copy/Paste edits, Recipe JSON export/import, and Share-or-Download export.
6. **3-Tier Preset Resolver & BYOK Gemini Provider:** Implement `src/lib/presetResolver.ts` (bundled match → `IndexedDB` cache lookup → optional BYOK Gemini API call using `localStorage` key, Structured Outputs conforming to the v1 schema, and numeric clamping).
7. **PWA Setup:** Add `manifest.json` and a basic Service Worker so it installs cleanly on Android Chrome and works offline.