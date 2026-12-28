# Storage & Native Layer

Grainroom keeps all user photos, thumbnails, edit states, Recipes, and AI-cached presets locally on the device through a single `StudioStorageAdapter` contract defined in [`src/lib/studioLibrary.ts`](../src/lib/studioLibrary.ts).

## `StudioStorageAdapter` Interface

Both persistence backends implement the exact same async interface:

- `requestPersistentStorage(): Promise<boolean>`
- `listPhotos(): Promise<StudioPhoto[]>`
- `savePhoto(meta, originalBlob, thumbnailBlob): Promise<void>`
- `updatePhotoEditState(id, editState, updatedAt): Promise<void>`
- `getPhotoBlob(id): Promise<Blob | undefined>`
- `getThumbnailBlob(id): Promise<Blob | undefined>`
- `deletePhotos(ids): Promise<void>`
- `listStoredPresets(): Promise<PresetV1[]>`
- `savePreset(preset): Promise<void>`
- `deletePreset(id): Promise<void>`

`createDefaultStorageAdapter()` selects `createTauriStorageAdapter()` when `isTauriRuntime()` is true, and falls back to the `IndexedDB` module otherwise.

## Browser / PWA Storage (`IndexedDB`)

Implemented in [`src/lib/db.ts`](../src/lib/db.ts) using the `idb` library (`DB_NAME = 'grainroom_photo_editor'`, `DB_VERSION = 1`).

| Object Store | Key Path | Indexes | Contents |
| --- | --- | --- | --- |
| `photos` | `id` | `by-created` (`createdAt`) | `StudioPhoto` metadata & `editState` |
| `photoBlobs` | `id` | — | Original unmodified image `Blob` |
| `thumbnails` | `id` | — | ~400px JPEG thumbnail `Blob` |
| `presets` | `id` | `by-source` (`source`) | `user_custom` Recipes & `ai_cached` presets |

On startup, `requestPersistentStorage()` invokes `navigator.storage.persist()` (best-effort) to reduce the risk of browser eviction under storage pressure.

Offline asset caching is configured via `vite-plugin-pwa` (Workbox `autoUpdate`) in [`vite.config.ts`](../vite.config.ts), precaching `**/*.{js,css,html,svg,png,json,woff2}` up to `5 MB` per file so the app, bundled presets, and all 14 LUT PNGs work offline.

## Tauri v2 Native Storage (SQLite + AppData)

Implemented in [`src/lib/tauriStorage.ts`](../src/lib/tauriStorage.ts) using `@tauri-apps/plugin-sql` and `@tauri-apps/plugin-fs`. Data lives outside the WebView cache so it survives restarts and cache clears.

### SQLite Database (`sqlite:grainroom.db`)

```sql
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  edit_state_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS presets (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  payload_json TEXT NOT NULL
);
```

### AppData Binary Files

Stored under `BaseDirectory.AppData`:

- Original photo bytes: `media/photos/<id>.bin`
- Thumbnail JPEG bytes: `media/thumbnails/<id>.bin`

## Rust Backend & Tauri Commands

[`src-tauri/src/lib.rs`](../src-tauri/src/lib.rs) registers:

- Plugins: `tauri_plugin_sql` (SQLite), `tauri_plugin_fs`, and (debug builds only) `tauri_plugin_log`.
- Commands invoked by `createTauriSecretStore()`:
  - `secret_get(key: String) -> Result<String, String>`
  - `secret_set(key: String, value: String) -> Result<(), String>` (deletes entry if trimmed value is empty)
  - `secret_remove(key: String) -> Result<(), String>`

Platform storage for secrets:

- **Non-Android (`cfg(not(target_os = "android"))`):** `keyring` crate v3 (`windows-native`, `apple-native`, `sync-secret-service`) under service `"com.grainroom.editor"`.
- **Android (`cfg(target_os = "android")`):** Sanitizes `key` to `[a-zA-Z0-9_-]` and reads/writes `app_data_dir/secrets/<safe>.secret`.

## Permissions & Capabilities

[`src-tauri/capabilities/default.json`](../src-tauri/capabilities/default.json) grants local-only permissions to the `main` window:

- `core:default`
- `sql:default`, `sql:allow-load`, `sql:allow-execute`, `sql:allow-select`
- `fs:default`, `fs:allow-appdata-read-recursive`, `fs:allow-appdata-write-recursive`

App metadata in [`src-tauri/tauri.conf.json`](../src-tauri/tauri.conf.json):

- `productName`: `Grainroom`
- `identifier`: `com.grainroom.editor`
- `version`: `0.1.0`
- Window: `1280×800`, resizable
- `bundle.android.debugApplicationIdSuffix`: `.debug`

## Privacy & EXIF Behavior

- Photos are decoded with `createImageBitmap(blob, { imageOrientation: 'from-image' })` so rotated phone photos display upright.
- Exports render onto an offscreen WebGL2 canvas and re-encode via `canvas.toBlob()`, which naturally strips EXIF/GPS metadata.
- Deleting photos removes their metadata rows, original blobs, and cached thumbnails together.
