# Development Guide

## Project Structure

```text
Grainroom/
├── public/
│   ├── icons/                 # PWA SVG icons (192, 512)
│   └── luts/                  # 14 Hald CLUT 512×512 PNGs
├── scripts/
│   └── generate-luts.mjs      # Zero-dependency Node.js Hald CLUT generator
├── specs/first-build-spec/    # Original build spec, plan, and task checklist
├── src/
│   ├── components/            # StudioView, EditorView, panels, controls, modals
│   ├── engine/                # WebGL2 renderer, GLSL shaders, LUT texture cache
│   ├── lib/                   # Edit math, session, history, geometry, storage, AI, secrets
│   ├── presets/               # bundled.json (47 presets) & effects.ts (15 combos)
│   ├── types/                 # PresetV1 & Studio/EditState types
│   ├── App.tsx                # Top-level state and view router
│   ├── index.css              # Tailwind v4 + dark theme & custom slider styles
│   └── main.tsx               # React entry point
├── src-tauri/                 # Tauri v2 Rust shell, capabilities, config, Android gen
├── tests/                     # Vitest unit tests (9 files, 40 tests)
├── docs/                      # Implementation documentation
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Scripts

| Command | Action |
| --- | --- |
| `npm run dev` | Starts Vite dev server at `http://localhost:5173` |
| `npm run build` | Type-checks with `tsc --noEmit`, then builds production bundle via `vite build` |
| `npm run preview` | Serves the production `dist/` build locally |
| `npm test` | Runs Vitest unit tests once (`vitest run`) |
| `npm run generate:luts` | Regenerates all 14 Hald CLUT PNGs in `public/luts/` |
| `npx tauri dev` | Launches the Tauri desktop app (runs `npm run dev` automatically) |
| `npx tauri build` | Builds release desktop bundles (runs `npm run build` automatically) |

## UI Components Overview

| Component | Role |
| --- | --- |
| [`StudioView`](../src/components/StudioView.tsx) | Responsive photo grid (3 cols mobile, 4 cols `sm+`), multi-select toolbar, import, delete, copy/paste edits with optional border toggle |
| [`EditorView`](../src/components/EditorView.tsx) | Hosts `TopBar`, WebGL2 canvas with press-and-hold Before/After, optional `CropOverlay`, 5-tab bottom tray (`Filters`, `Effects`, `Adjust`, `Recipes`, `AI`), and `ExportModal` |
| [`TopBar`](../src/components/TopBar.tsx) | `Studio` back button, `Undo`, `Redo`, `Reset`, `Settings`, and `Export` |
| [`LookStripDrawer`](../src/components/LookStripDrawer.tsx) | Shared horizontal thumbnail strip with category pills and collapsible customization drawer (used by `PresetStrip` and `EffectsPanel`) |
| [`PresetStrip`](../src/components/PresetStrip.tsx) | Filter strip with CSS filter fallback until WebGL2 thumbnails finish rendering; tapping active filter toggles strength slider |
| [`EffectsPanel`](../src/components/EffectsPanel.tsx) | 15 effect combos + 9 effect parameter tools (with Shuffle button for `glitch_seed`) |
| [`AdjustPanel`](../src/components/AdjustPanel.tsx) | Category pills (`All`, `Light`, `Color`, `Detail`, `Frame`) and active tool slider tray |
| [`HslControls`](../src/components/HslControls.tsx) | 8-channel color pill selector with Hue/Sat/Light sliders and edited dots |
| [`CropControls`](../src/components/CropControls.tsx) | Aspect presets, 90° rotate, flip H/V, free crop width/height sliders, straighten (`-25°..25°`), skew X/Y |
| [`CropOverlay`](../src/components/CropOverlay.tsx) | Interactive drag/resize crop frame with rule-of-thirds grid and dimmed exterior mask |
| [`BorderControls`](../src/components/BorderControls.tsx) | Border thickness slider (`0..0.12`) and 5 preset hex swatches |
| [`RecipesPanel`](../src/components/RecipesPanel.tsx) | Save current effective look as Recipe, apply/delete saved looks, JSON backup export/import |
| [`AiPromptPanel`](../src/components/AiPromptPanel.tsx) | Vibe prompt input, example chips, Gemini model selector, tier status badge |
| [`SliderRow`](../src/components/SliderRow.tsx) & [`EditableValue`](../src/components/EditableValue.tsx) | Touch-friendly dark range slider paired with click-to-type numeric readout |
| [`HorizontalScrollStrip`](../src/components/HorizontalScrollStrip.tsx) | Horizontal scroll container converting vertical wheel to horizontal scroll, with desktop left/right buttons |
| [`SettingsModal`](../src/components/SettingsModal.tsx) | Optional BYOK Gemini API key input, live **Test** verification button, browser session-only toggle, and platform-aware storage note |
| [`ExportModal`](../src/components/ExportModal.tsx) | JPEG/PNG toggle, JPEG quality slider (`50%–100%`), full-res GPU export trigger |

## Testing

Tests run in Vitest's Node environment (`tests/**/*.test.ts`, configured in `vite.config.ts`). Current coverage:

| Test File | Tests | What it covers |
| --- | --- | --- |
| `tests/preset.test.ts` | 6 | Defaults, `clampParams`, `sanitizePreset`, LUT validation, categories |
| `tests/editMath.test.ts` | 5 | Two-layer blending, non-additive keys, manual detection, recipe flattening, copy/paste |
| `tests/editSession.test.ts` | 3 | Session subscriptions, debounced flush, preset/manual/undo/reset flows |
| `tests/history.test.ts` | 2 | Discrete undo/redo and continuous drag coalescing |
| `tests/geometry.test.ts` | 7 | Aspect presets, rotated dimensions, crop drag bounds & aspect locking |
| `tests/presetResolver.test.ts` | 5 | Token normalization, scoring, 3-tier resolution with and without provider |
| `tests/geminiProvider.test.ts` | 7 | Structured output request, clamping, 404 model fallback, image payload, `x-goog-api-key` header verification, safe non-JSON errors |
| `tests/secretStore.test.ts` | 2 | Browser secret store get/set/trim/remove and `sessionStorage` session-only mode |
| `tests/studioLibrary.test.ts` | 2 | Library import/delete/copy/paste/backup flows with mock adapters |

Run `npm test` before submitting changes, and `npm run build` to verify TypeScript strict mode (`noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`).

## Common Extension Recipes

### Adding a New Scalar Shader Parameter

Because `NUMERIC_PARAM_KEYS` and `SCALED_KEYS` are derived automatically from `PARAM_BOUNDS`, adding a new parameter stays concise:

1. Add the key to `PresetParamsV1`, `PARAM_BOUNDS`, and `createDefaultParams()` in [`src/types/preset.ts`](../src/types/preset.ts).
2. If the parameter is non-additive (should not scale by `preset_strength`), add it to `NON_SCALED_KEYS` in [`src/lib/editMath.ts`](../src/lib/editMath.ts) and handle it in `computeEffectiveParams()`.
3. Add the uniform and processing logic to [`src/engine/shaders.ts`](../src/engine/shaders.ts) and bind it in `WebGLRenderer.render()` ([`src/engine/WebGLRenderer.ts`](../src/engine/WebGLRenderer.ts)).
4. Expose a slider in `AdjustPanel.tsx` or `EffectsPanel.tsx` (and include it in `EFFECT_SCALAR_KEYS` if it belongs to effect combos).
5. `geminiProvider.ts` picks up the new key automatically via `NUMERIC_PARAM_KEYS`.

### Adding a New Hald CLUT LUT

1. Add the new ID to `LUT_IDS` in [`src/types/preset.ts`](../src/types/preset.ts).
2. Add its transform function to `LUT_TRANSFORMS` in [`scripts/generate-luts.mjs`](../scripts/generate-luts.mjs) (or place a custom 512×512 level-8 Hald CLUT PNG at `public/luts/<id>.png`).
3. Run `npm run generate:luts` if using the generator.
4. Reference the new `lut_id` in any preset in [`src/presets/bundled.json`](../src/presets/bundled.json).

### Adding a Bundled Preset or Effect Combo

- **Filter / Preset:** Append a valid `PresetV1` object (`version: 1`, `source: "bundled"`) to [`src/presets/bundled.json`](../src/presets/bundled.json).
- **Effect Combo:** Add a `makeEffect(...)` entry to `EFFECT_PRESETS` in [`src/presets/effects.ts`](../src/presets/effects.ts).
