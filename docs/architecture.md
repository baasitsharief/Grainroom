# Architecture

Grainroom is a strictly client-side photo editor with a thin, platform-abstracted shell. All image decoding, GPU rendering, preset resolution, and persistence run locally; the only optional outbound network call is the user-configured BYOK Gemini REST API.

## System Overview

```mermaid
flowchart TB
  UI["React UI (StudioView / EditorView / Modals)"]
  Session["EditSession + History"]
  Math["editMath / geometry"]
  Resolver["3-Tier presetResolver"]
  Gemini["BYOK geminiProvider"]
  Renderer["WebGLRenderer + LutTextureCache"]
  Library["StudioLibrary"]
  Storage["StudioStorageAdapter"]
  Secrets["SecretStore"]

  IDB["Browser IndexedDB (db.ts)"]
  TauriFS["Tauri SQLite + AppData (tauriStorage.ts)"]
  BrowserKey["localStorage / sessionStorage"]
  NativeKey["Rust keyring / Android Keystore"]

  UI --> Session
  UI --> Library
  UI --> Resolver
  UI --> Renderer
  UI --> Secrets

  Session --> Math
  Session --> Library
  Resolver --> Gemini
  Library --> Storage

  Storage --> IDB
  Storage --> TauriFS
  Secrets --> BrowserKey
  Secrets --> NativeKey
```

## Runtime Detection & Dual-Target Packaging

The same React/Vite frontend runs in three environments without conditional UI forks:

| Environment | Detection | Media & Metadata Storage | Secret Storage (`GEMINI_API_KEY_NAME`) |
| --- | --- | --- | --- |
| **Web / PWA** | `!isTauriRuntime()` | `IndexedDB` (`grainroom_photo_editor`) | `localStorage` (or optional `sessionStorage`) |
| **Tauri Desktop** | `'__TAURI_INTERNALS__' in window` | SQLite (`grainroom.db` via Rust `sqlx`) + AppData files | OS credential store via Rust `keyring` |
| **Tauri Android** | `'__TAURI_INTERNALS__' in window` | SQLite (`grainroom.db` via Rust `sqlx`) + AppData files | Android Keystore AES-256-GCM via JNI bridge |

Detection lives in [`src/lib/secretStore.ts`](../src/lib/secretStore.ts) (`isTauriRuntime()`).

## Top-Level Views & Lifecycle

[`src/App.tsx`](../src/App.tsx) holds the top-level application state:

- `photos`: loaded from `library.load()` on startup (sorted newest first by `createdAt`).
- `storedPresets`: combined `ai_cached` and `user_custom` presets persisted locally.
- `activePhotoId`: switches between [`StudioView`](../src/components/StudioView.tsx) (`null`) and [`EditorView`](../src/components/EditorView.tsx) (non-null).
- `copiedEdits`: transient clipboard for Copy/Paste edits in the Studio grid.
- `geminiApiKey`: loaded from `secretStore.get(GEMINI_API_KEY_NAME)` and edited via [`SettingsModal`](../src/components/SettingsModal.tsx).

Module-level singletons `library` and `secretStore` are created once in `App.tsx`, while `BUNDLED_PRESETS` is imported statically from [`src/presets/bundled.json`](../src/presets/bundled.json).

### Editor Lifecycle

When a photo opens in `EditorView`:

1. A single `EditSession` is created for `photo.id`, initialized with `photo.editState` and the merged preset list (`[...bundledPresets, ...storedPresets]`).
2. A `WebGLRenderer` attaches to the editor `<canvas>`, loads the original photo blob, decodes it with `PREVIEW_MAX_EDGE = 2048` (respecting EXIF orientation), uploads it to a GPU texture, and immediately calls `bitmap.close()`.
3. On the `Filters` and `Effects` tabs, `EditorView` lazily spins up a short-lived offscreen `WebGLRenderer` via `renderEffectThumbnails()` (max edge `140px`) once per photo to generate real GPU preview thumbnails for the strip cards.
4. Any change to `effectiveParams`, `geometry`, `border`, `bypass`, or crop-overlay mode triggers `ensureLut()` (if needed) and `renderer.render(...)`.
5. `EditSession` debounces persistence (`250ms` default) via `onPersistEditState`. Leaving the editor calls `session.flush()` and passes the final `editState` back to `App.tsx` to keep Studio state in sync.

## Key Modules

| Directory / File | Responsibility |
| --- | --- |
| `src/types/preset.ts` | `PresetV1` / `PresetParamsV1` schema, `LUT_IDS`, `PRESET_CATEGORIES`, `HSL_CHANNELS`, `PARAM_BOUNDS`, clamping and sanitization |
| `src/types/studio.ts` | `EditState`, `GeometryState`, `BorderState`, `CropRect`, `StudioPhoto`, `CopiedEdits` |
| `src/engine/WebGLRenderer.ts` | Managed WebGL2 context, single source texture, uniforms, ephemeral export and thumbnail rendering |
| `src/engine/shaders.ts` | GLSL ES 3.00 vertex and fragment shaders (all image processing & inverse geometry) |
| `src/engine/lutLoader.ts` | Async Hald CLUT PNG loader and per-context GPU texture cache |
| `src/lib/editMath.ts` | Two-layer blending (`computeEffectiveParams`), manual-edit detection, recipe flattening, copy/paste |
| `src/lib/editSession.ts` | Subscribable session controller bridging `EditState`, `HistoryState`, and debounced persistence |
| `src/lib/history.ts` | Pure 50-step Undo/Redo stack with continuous-drag preview/commit coalescing |
| `src/lib/geometry.ts` | Aspect presets, rotated dimensions, crop-rect drag clamping with aspect-ratio lock |
| `src/lib/imageUtils.ts` | EXIF-aware bitmap decode/downscale, 400px thumbnail creation, `canvasToBlob`, Web Share / download |
| `src/lib/presetResolver.ts` | Prompt tokenization, overlap scoring, and 3-tier resolution |
| `src/lib/geminiProvider.ts` | BYOK Gemini REST client, structured JSON schema, key verification, model persistence & 404 fallback |
| `src/lib/backup.ts` | JSON backup envelope export/import (5 MB cap) for non-bundled presets |
| `src/lib/studioLibrary.ts` | High-level library orchestrator over `StudioStorageAdapter` and `StudioMediaAdapter` |
| `src/lib/db.ts` | `IndexedDB` implementation of `StudioStorageAdapter` |
| `src/lib/tauriStorage.ts` | Tauri scoped `sqlx` invoke commands + AppData implementation of `StudioStorageAdapter` |
| `src/lib/secretStore.ts` | Platform-abstracted secret storage (`localStorage`/`sessionStorage` vs Tauri invoke commands) |
| `src/presets/bundled.json` | 47 bundled v1 presets |
| `src/presets/effects.ts` | 15 one-tap effect combo definitions (`EFFECT_PRESETS`) |
| `src-tauri/src/lib.rs` | Tauri builder, scoped `db_*` SQLite commands, `secret_*` commands (allowlisted), and Android JNI bridge |
