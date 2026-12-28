# Edit Model & Presets

All editing in Grainroom is non-destructive and expressed through two versioned JSON contracts (`version: 1`): [`PresetV1`](../src/types/preset.ts) and [`EditState`](../src/types/studio.ts).

## Two-Layer Edit Model

Each photo stores:

1. **Base Preset Layer:** `activePresetId` + `preset_strength` (`0..1`). Newly selected presets default to `DEFAULT_PRESET_STRENGTH = 0.7` (`src/lib/editSession.ts`).
2. **Manual Adjustments Layer:** `manualAdjustments` — per-photo overrides/deltas for any color/film parameter (except `preset_strength` and `lut_id`).
3. **Per-Photo Frame State:** `geometry` (aspect ratio, crop rect, rotation, flip, straighten, perspective skew) and `border` (thickness, hex color).

### Computing Effective Shader Params

`computeEffectiveParams(editState, activePreset)` in [`src/lib/editMath.ts`](../src/lib/editMath.ts) merges both layers:

```text
effective[key] = clamp(preset[key] * strength + manual[key], min, max)
```

Five keys are **non-additive** (`NON_SCALED_KEYS`):

- `preset_strength` — passed directly (`0` when no preset is active).
- `grain_size` — uses `manual.grain_size ?? preset.grain_size ?? default`.
- `glitch_seed` — uses `manual.glitch_seed ?? preset.glitch_seed ?? default`.
- `split_tone_shadow_hue` — uses `manual.split_tone_shadow_hue ?? preset.split_tone_shadow_hue ?? default`.
- `split_tone_highlight_hue` — uses `manual.split_tone_highlight_hue ?? preset.split_tone_highlight_hue ?? default`.

For **8-channel HSL**, each `[hue, saturation, lightness]` tuple blends additively:

```text
effective.hsl[ch][i] = clamp(preset.hsl[ch][i] * strength + manual.hsl[ch][i], -1, 1)
```

Switching presets swaps the base look **without wiping** `manualAdjustments`, `geometry`, or `border`.

### Active-Edit Indicators

Small dots beneath tool icons in `AdjustPanel` light up only for non-zero entries in `manualAdjustments` (or modified `geometry`/`border`). Threshold is `EPS = 1e-4`.

In `EffectsPanel`, sliders display the **effective** value (preset + manual). Dragging writes the delta `targetValue - presetContribution` into `manualAdjustments` so the slider always matches what is rendered on screen.

## Parameter Bounds & Defaults

Defined in `PARAM_BOUNDS` and `createDefaultParams()` in [`src/types/preset.ts`](../src/types/preset.ts):

| Key | Range | Default | Notes |
| --- | --- | --- | --- |
| `preset_strength` | `[0, 1]` | `1` | Blend strength for active preset & LUT |
| `exposure` | `[-2, 2]` | `0` | EV stops (`exp2(v * 0.85)`) |
| `contrast` | `[-1, 1]` | `0` | Pivot around `0.5` |
| `highlights` | `[-1, 1]` | `0` | Quadratic highlight lift |
| `shadows` | `[-1, 1]` | `0` | Quadratic shadow lift |
| `temperature` | `[-1, 1]` | `0` | Warm/cool white balance |
| `tint` | `[-1, 1]` | `0` | Green/magenta white balance |
| `saturation` | `[-1, 1]` | `0` | Global saturation |
| `vibrance` | `[-1, 1]` | `0` | Skin-protected muted saturation boost |
| `sharpen` | `[0, 1]` | `0` | 4-tap unsharp mask |
| `clarity` | `[-1, 1]` | `0` | Wide midtone-masked local contrast |
| `dehaze` | `[-1, 1]` | `0` | Positive cuts haze; negative adds mist |
| `bloom` | `[0, 1]` | `0` | Soft highlight diffusion |
| `halation` | `[0, 1]` | `0` | Warm red-orange film highlight aura |
| `chromatic_aberration` | `[0, 1]` | `0` | Radial R/B lens fringe |
| `rgb_split` | `[0, 1]` | `0` | Horizontal R/B channel offset |
| `scanlines` | `[0, 1]` | `0` | CRT/VHS horizontal scanlines |
| `glitch` | `[0, 1]` | `0` | Deterministic two-layer horizontal tearing |
| `glitch_seed` | `[0, 1]` | `0.42` | Non-additive glitch layout seed |
| `pixelate` | `[0, 1]` | `0` | Aspect-correct mosaic block size |
| `fade` | `[0, 1]` | `0` | Lifted black floor |
| `grain` | `[0, 1]` | `0` | Midtone-weighted analog grain |
| `grain_size` | `[0, 1]` | `0.4` | Non-additive grain pixel scale (`1.0–2.8`) |
| `vignette` | `[0, 1]` | `0` | Radial edge darkening |
| `skin_tone` | `[-1, 1]` | `0` | Targeted hue/sat shift around orange-red |
| `split_tone_shadow_hue` | `[0, 1]` | `0.58` | Non-additive shadow tint hue (`0–360°`) |
| `split_tone_shadow_sat` | `[0, 1]` | `0` | Shadow tint intensity |
| `split_tone_highlight_hue` | `[0, 1]` | `0.1` | Non-additive highlight tint hue (`0–360°`) |
| `split_tone_highlight_sat` | `[0, 1]` | `0` | Highlight tint intensity |
| `hsl` | `[-1, 1]` × 3 × 8 | all `0` | `[hue, saturation, lightness]` for 8 channels |
| `lut_id` | `LUT_IDS` | `'none'` | 512×512 Hald CLUT identifier |

`sanitizePreset(raw, fallbackSource)` validates and clamps every incoming preset (from AI responses or JSON imports), truncates `name` to 80 chars, normalizes `id` to lowercase `[a-z0-9_-]`, caps `tags` to 16 lowercase strings, and rejects invalid `lut_id` values to `'none'`.

## History & Session Management

[`src/lib/history.ts`](../src/lib/history.ts) implements a pure, immutable Undo/Redo stack (`MAX_HISTORY = 50`):

- `pushHistory()` — records discrete edits immediately (preset tap, rotate, flip, effect combo, batch change).
- `previewHistory()` — updates `present` during a continuous slider/crop drag while keeping the initial snapshot in `pendingBase`.
- `commitPreview()` — pushes `pendingBase` as a **single undo step** on pointer release (no-op if state is unchanged).
- `undoHistory()` / `redoHistory()` — step backward/forward with deep equality checks and cloning.
- `resetHistory()` — resets color, geometry, and border to `createDefaultEditState()` as a single undoable step.

[`src/lib/editSession.ts`](../src/lib/editSession.ts) wraps `HistoryState` into a subscribable session controller with debounced persistence (`debounceMs = 250`). `flush()` cancels any pending timer and immediately saves dirty edits when leaving the editor.

## Geometry & Crop Math

[`src/lib/geometry.ts`](../src/lib/geometry.ts) manages normalized `[0..1]` crop rectangles:

- `ASPECT_PRESETS`: `original`, `1:1`, `4:5`, `3:2`, `16:9`, `free`.
- `MIN_CROP_SIZE = 0.15` prevents collapsing the crop box.
- `dragCropRect()` handles `'move'` plus 8 resize handles (`n`, `s`, `e`, `w`, `nw`, `ne`, `sw`, `se`), enforcing `[0..1]` containment and aspect-ratio locking in rotated display space (`displayAspect`).
- `getRotatedDimensions(srcW, srcH, geometry)` computes the final output pixel dimensions after 90°/270° rotation and crop rect scaling.

## Recipes, Copy/Paste & JSON Backup

- **Save as Recipe:** `flattenToRecipe()` bakes `computeEffectiveParams()` into a `PresetV1` with `source: 'user_custom'`, `preset_strength: 1`, and the active preset's `lut_id`. Geometry and border are excluded.
- **Apply Recipe:** `session.applyRecipe(recipe)` sets `activePresetId`, applies `DEFAULT_PRESET_STRENGTH = 0.7`, and clears `manualAdjustments: {}` so baked parameters do not double-stack over prior manual edits.
- **Copy / Paste Edits:** `extractCopyableEdits()` copies `activePresetId`, `preset_strength`, `manualAdjustments`, and `border`. `applyCopiedEdits(target, copied, includeBorder)` leaves the target photo's `geometry` untouched and only overwrites `border` when the user checks **Include border**.
- **JSON Backup / Restore:** [`src/lib/backup.ts`](../src/lib/backup.ts) exports all non-bundled presets (`user_custom` and `ai_cached`) wrapped in an envelope:

```json
{
  "app": "grainroom",
  "version": 1,
  "exportedAt": "2026-12-27T00:00:00.000Z",
  "presets": [ ]
}
```

Imports accept either this envelope object or a raw JSON array of presets, passing every entry through `sanitizePreset()` and skipping `bundled` entries.

## Bundled Preset Catalog (47 Presets)

Stored in [`src/presets/bundled.json`](../src/presets/bundled.json). Presets in the `glitch` category are excluded from the `Filters` strip in `EditorView` (`p.category !== 'glitch'`) because glitch looks have dedicated presets/controls in `Effects`, while remaining searchable by the `AI` tab's Tier 1 matcher.

| Category | Count | Presets (`id` · Name · `lut_id`) |
| --- | --- | --- |
| `film` | 9 | `portra_400` (P400 · `portra_400_v2`), `classic_chrome` (C-Chrome · `classic_chrome`), `classic_neg` (C-Neg · `classic_neg`), `fuji_superia` (F400 · `fuji_superia`), `fuji_pro_400h` (F400H · `fuji_superia`), `kodak_gold_200` (G200 · `kodak_gold`), `kodachrome_64` (K64 · `kodachrome`), `velvia_50` (V50 · `velvia`), `reala_ace` (Reala · `classic_chrome`) |
| `cinematic` | 6 | `cinestill_800t` (C800T · `cinestill_800t`), `tokyo_rain` (Neon Rain · `cinestill_800t`), `teal_orange` (Cinema · `cinestill_800t`), `eterna_cinema` (Eterna · `eterna`), `bleach_bypass` (Bleach · `bleach_bypass`), `emerald_night` (Emerald · `cinestill_800t`) |
| `moody` | 5 | `moody_portra` (P400 Moody · `portra_400_v2`), `forest_moody` (Forest · `fuji_superia`), `matte_fade` (M5 · `matte_fade`), `slate_overcast` (Slate · `classic_chrome`), `dusk_haze` (Dusk · `eterna`) |
| `warm` | 3 | `golden_hour` (Amber · `kodak_gold`), `desert_sun` (Desert · `kodak_gold`), `terracotta_warm` (Terracotta · `classic_neg`) |
| `clean` | 6 | `a6_analog` (A6 · `matte_fade`), `c1_chromatic` (C1 · `none`), `nordic_cool` (Nordic · `matte_fade`), `crisp_editorial` (Crisp · `none`), `fresh_daylight` (Fresh · `none`), `soft_editorial` (Soft Edit · `matte_fade`) |
| `retro` | 5 | `disposable_90s` (90s Cam · `fuji_superia`), `ccd_2004` (CCD 2004 · `classic_neg`), `cross_process` (X-Pro · `cross_process`), `polaroid_sx70` (SX-70 · `matte_fade`), `sepia_archive` (Sepia · `hp5_bw`) |
| `bw` | 6 | `hp5_bw` (HP5 · `hp5_bw`), `tri_x_400` (TX400 · `hp5_bw`), `silver_fade_bw` (B5 Fade · `hp5_bw`), `acros_bw` (Acros · `acros_bw`), `selenium_bw` (Selenium · `acros_bw`), `noir_bw` (Noir · `acros_bw`) |
| `glitch` | 7 | `vhs_94` (VHS 94 · `fuji_superia`), `crt_terminal` (CRT · `cinestill_800t`), `cyber_glitch` (Cyber · `cinestill_800t`), `anaglyph_3d` (Anaglyph · `none`), `arcade_8bit` (Arcade · `none`), `datamosh` (Datamosh · `bleach_bypass`), `tape_drift` (Tape Drift · `matte_fade`) |

## Effect Combos (15 Combos)

Defined in [`src/presets/effects.ts`](../src/presets/effects.ts). Selecting a combo calls `buildEffectComboPatch()` to replace only the 11 effect scalar keys (`EFFECT_SCALAR_KEYS`) without touching tone, color, LUT, HSL, geometry, or borders.

| Category | Effect Combos |
| --- | --- |
| `glitch` | `VHS 94`, `CRT`, `Cyber`, `Anaglyph`, `Arcade`, `Datamosh`, `Tape Drift` |
| `glow` | `Soft Bloom`, `Dreamy`, `Halation`, `Prism` |
| `film` | `35mm Grain`, `Heavy Grain`, `Vignette`, `Disposable` |
