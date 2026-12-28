# Rendering Pipeline

Grainroom renders every preview frame, effect thumbnail, and export image on the GPU using a single WebGL2 (`GLSL ES 3.00`) shader program defined in [`src/engine/shaders.ts`](../src/engine/shaders.ts) and managed by [`src/engine/WebGLRenderer.ts`](../src/engine/WebGLRenderer.ts).

## Renderer Design & Memory Discipline

`WebGLRenderer` is tuned for mobile VRAM and RAM constraints:

- Context flags: `{ alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true }`.
- Draws a static full-screen quad (2 triangles / 6 vertices) into a single VAO/VBO.
- Holds **at most one source image texture** (`imageTex`). Uploading a new image deletes the previous texture first.
- `setSourceImage(bitmap, true)` uploads with `UNPACK_FLIP_Y_WEBGL = false` (matching DOM top-left UV origin) and calls `bitmap.close()` immediately.
- Texture filtering uses `LINEAR` and `CLAMP_TO_EDGE` on both the source image and LUT textures.
- Uniform locations are cached in a `Map<string, WebGLUniformLocation | null>`.
- `dispose()` deletes the source texture, all cached LUT textures, VBO, VAO, and shader program.

### Resolution Caps

Defined in [`src/lib/imageUtils.ts`](../src/lib/imageUtils.ts):

| Mode | Max Long Edge | Renderer Lifetime |
| --- | --- | --- |
| Studio grid thumbnail | `400px` JPEG (`0.82`) | Cached blob from import (`createThumbnailBlob`) |
| Filter / Effect strip preview | `140px` JPEG data URL | Ephemeral offscreen `WebGLRenderer` (`renderEffectThumbnails`) |
| Interactive editor canvas | `2048px` (`PREVIEW_MAX_EDGE`) | Long-lived per open photo in `EditorView` |
| Full export | `min(MAX_TEXTURE_SIZE, 4096)` (`EXPORT_MAX_EDGE`) | Ephemeral offscreen `WebGLRenderer` (`renderExportBlob`) |

## Fragment Shader Pipeline

The vertex shader flips Y so `v_uv = (0, 0)` is the top-left corner, matching `ImageBitmap` and DOM coordinates.

The fragment shader executes in this exact order:

### 0. Inverse Geometry Transform (`mapUv`)

Maps output UV `v_uv` back to source image UV `imgUv`:

1. **Border framing inset:** Computes symmetric normalized border thickness relative to `min(u_outSize.x, u_outSize.y)`. Pixels outside the inner frame return a sentinel (`vec2(-99.0)`) and output solid `u_borderColor`.
2. **Crop rect:** Maps `[0..1]` inside the border into `u_cropRect` (`x, y, w, h`).
3. **Perspective skew & straighten:** Centers around `(0.5, 0.5)`, applies projective trapezoid skew (`denom = 1.0 + p.y * perspective.y * 0.45 + p.x * perspective.x * 0.45`, clamped `>= 0.25`), then rotates by `-u_straighten` with aspect correction.
4. **Flip & 90° rotation:** Multiplies centered UV by `u_flip` (`±1`) and rotates by `-u_rotation`.

If `imgUv` falls outside `[0..1]`, the shader outputs solid black matte (`#000000`).

> When the interactive `CropOverlay` is open in the `Adjust → Crop` tool, `EditorView` temporarily renders with an uncropped `cropRect` (`{ x: 0, y: 0, w: 1, h: 1 }`) and zero border so the user drags the crop frame directly over the full rotated/straightened image.

### 1. Bypass (Before/After)

If `u_bypass > 0.5` (press-and-hold on canvas), the shader returns the raw sampled `base` texture immediately.

### 2. UV-Space Glitch & Optical Distortion

Applied to `workUv` before color grading so later film/tone stages react naturally:

- **Pixelate (`u_pixelate`):** Aspect-correct mosaic grid interpolating vertical cell count from `220` down to `28`.
- **Glitch Slice (`u_glitch`, `u_glitchSeed`):** Two deterministic layers of horizontal tearing (26-row VHS tracking bands and 74-row thin datamosh slices) using mirror-clamping to prevent wraparound artifacts. Torn slices also boost horizontal RGB fringe (`glitchRgbBoost`).
- **Chromatic Aberration (`u_chromaticAberration`):** Radial R/B shift increasing toward image edges.
- **RGB Split (`u_rgbSplit` + `glitchRgbBoost`):** Horizontal R/B channel separation.

### 3. Color & Tone Stages

1. **Hald CLUT 3D LUT (`u_hasLut`, `u_presetStrength`):** Trilinear lookup blended by `u_presetStrength`.
2. **Sharpen & Clarity:** 4-tap unsharp mask (`u_sharpen`) and wide 4-tap midtone-masked local contrast (`u_clarity`, offset `4.5 * texel`).
3. **Exposure:** `color *= exp2(u_exposure * 0.85)`.
4. **White Balance:** Additive temperature (R+/B−) and tint (G−, slight R+/B+).
5. **Highlights & Shadows:** Quadratic luminance-masked lifts (`pow(lum, 2.0)` / `pow(1.0 - lum, 2.0)`).
6. **Contrast:** Pivot around `0.5` with `1.0 + u_contrast * 0.65`.
7. **Skin Tone & 8-Channel HSL:** Converts RGB → HSL. Skin tone targets hue `0.075` (orange-red). The 8 HSL channels use circular `smoothstep` hue weights masked by minimum saturation, with centers:
   - `red`: `0.0`, `orange`: `0.083`, `yellow`: `0.167`, `green`: `0.333`, `aqua`: `0.5`, `blue`: `0.667`, `purple`: `0.778`, `magenta`: `0.90`.
8. **Vibrance & Saturation:** Vibrance boosts muted colors more than already-saturated ones and softly protects skin hues (`0.55` dampening). Saturation mixes around Rec. 709 luma (`0.2126, 0.7152, 0.0722`).
9. **Dehaze:** Positive values subtract haze floor, boost contrast, and add saturation; negative values blend toward cool-neutral mist.
10. **Bloom & Halation:** 8-tap highlight extraction around `workUv` (radii `5 * texel` and `11 * texel`, thresholds `0.58` and `0.62`). Bloom screen-blends neutral glow; Halation screen-blends warm orange-red (`vec3(1.0, 0.34, 0.14)`).
11. **Split Tone:** Applies HSL-derived shadow and highlight tint colors weighted by `pow(1 - l, 1.6)` and `pow(l, 1.6)`.
12. **Fade:** Lifts blacks linearly by `u_fade * 0.14`.
13. **Vignette:** Smooth radial darkening from distance `0.32` to `0.85`.
14. **Analog Film Grain:** Deterministic spatial hash noise scaled by `u_grainSize` (`1.0` to `2.8` output pixels) and weighted toward midtones.
15. **CRT / VHS Scanlines:** Sinusoidal vertical modulation (`140` to `360` lines based on output height).

Final RGB output is clamped to `[0.0, 1.0]` with alpha `1.0`.

## Hald CLUT 3D LUTs

[`src/engine/lutLoader.ts`](../src/engine/lutLoader.ts) fetches `/luts/<lut_id>.png`, decodes it with `{ premultiplyAlpha: 'none', colorSpaceConversion: 'none' }`, and caches one `WebGLTexture` per `LutId` per renderer context. Concurrent requests for the same LUT deduplicate via an in-flight `loading` map.

### Format

Each LUT is a **512×512 PNG** (Hald CLUT level 8 → **64×64×64** color cube):

- Arranged as an **8×8 grid of 64×64 tiles**.
- Blue slice index `b` selects tile `(b % 8, floor(b / 8))`.
- Red selects `x` within the tile (`0..63`), Green selects `y` within the tile (`0..63`).
- `sampleHaldClut` performs linear sampling inside adjacent blue tiles `b0`/`b1` and manually interpolates between them (`mix(c0, c1, bFrac)`).

### Built-in LUTs (`LUT_IDS`)

Generated deterministically by [`scripts/generate-luts.mjs`](../scripts/generate-luts.mjs) (run `npm run generate:luts`):

| `lut_id` | Description |
| --- | --- |
| `none` | Bypass LUT lookup |
| `portra_400_v2` | Warm golden skin tones, slight shadow lift, gentle pastel greens/blues |
| `cinestill_800t` | Tungsten cinematic look: cool teal shadows, amber highlights |
| `fuji_superia` | Punchy emerald shadows and crisp highlights |
| `hp5_bw` | Panchromatic silver gelatin B&W with midtone bite |
| `kodak_gold` | Nostalgic warm Kodak Gold 200 palette |
| `matte_fade` | Low-contrast faded matte editorial curve |
| `classic_chrome` | Muted documentary colors with deep cool shadows |
| `classic_neg` | Amber-green shadows and punchy warm highlights |
| `eterna` | Soft low-contrast cinema stock with pastel teal shadows |
| `bleach_bypass` | Heavy metallic contrast and low saturation |
| `kodachrome` | Deep contrast with rich reds and warm amber tones |
| `velvia` | Vivid landscape saturation and crisp blacks |
| `cross_process` | E6-in-C41 yellow-green highlights, cyan-magenta shadows |
| `acros_bw` | Fine monochrome curve with rich foliage and deep blacks |

Any file in `public/luts/<lut_id>.png` can be replaced with a custom 512×512 level-8 Hald CLUT PNG as long as it matches the tile layout above.
