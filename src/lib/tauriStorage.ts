import { invoke } from '@tauri-apps/api/core';
import {
  BaseDirectory,
  exists,
  mkdir,
  readFile,
  remove,
  writeFile,
} from '@tauri-apps/plugin-fs';
import { sanitizePreset, type PresetV1 } from '../types/preset';
import type { EditState, StudioPhoto } from '../types/studio';
import type { StudioStorageAdapter } from './studioLibrary';

const PHOTOS_DIR = 'media/photos';
const THUMBS_DIR = 'media/thumbnails';
const SAFE_STORAGE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

interface PhotoRow {
  id: string;
  name: string;
  mime_type: string;
  width: number;
  height: number;
  created_at: number;
  updated_at: number;
  edit_state_json: string;
}

interface PresetRow {
  id: string;
  source: string;
  payload_json: string;
}

let dirsReady = false;

async function ensureMediaDirs(): Promise<void> {
  if (dirsReady) return;
  await mkdir(PHOTOS_DIR, { baseDir: BaseDirectory.AppData, recursive: true });
  await mkdir(THUMBS_DIR, { baseDir: BaseDirectory.AppData, recursive: true });
  dirsReady = true;
}

function assertSafeStorageId(id: string): string {
  if (!SAFE_STORAGE_ID_RE.test(id)) {
    throw new Error(`Invalid storage id: "${id}"`);
  }
  return id;
}

function photoBlobPath(id: string): string {
  return `${PHOTOS_DIR}/${assertSafeStorageId(id)}.bin`;
}

function thumbBlobPath(id: string): string {
  return `${THUMBS_DIR}/${assertSafeStorageId(id)}.bin`;
}

async function writeBlobFile(path: string, blob: Blob): Promise<void> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  await writeFile(path, bytes, { baseDir: BaseDirectory.AppData });
}

async function readBlobFile(path: string): Promise<Blob | undefined> {
  if (!(await exists(path, { baseDir: BaseDirectory.AppData }))) {
    return undefined;
  }
  const bytes = await readFile(path, { baseDir: BaseDirectory.AppData });
  return new Blob([bytes]);
}

async function removeBlobFile(path: string): Promise<void> {
  if (await exists(path, { baseDir: BaseDirectory.AppData })) {
    await remove(path, { baseDir: BaseDirectory.AppData });
  }
}

/**
 * Native Tauri v2 local-only storage adapter:
 * - Metadata, edit states, Recipes, and AI-cached presets in SQLite (`grainroom.db`)
 *   via scoped Rust commands (`db_*`) — zero raw SQL exposed to the WebView.
 * - Photo & thumbnail binary blobs in scoped AppData (`media/photos`, `media/thumbnails`).
 */
export function createTauriStorageAdapter(): StudioStorageAdapter {
  return {
    async requestPersistentStorage() {
      // OS AppData storage is persistent by default
      return true;
    },

    async listPhotos(): Promise<StudioPhoto[]> {
      await ensureMediaDirs();
      const rows = await invoke<PhotoRow[]>('db_list_photos');
      const photos: StudioPhoto[] = [];
      for (const row of rows) {
        try {
          if (!SAFE_STORAGE_ID_RE.test(row.id)) continue;
          const editState = JSON.parse(row.edit_state_json) as EditState;
          photos.push({
            id: row.id,
            name: row.name,
            mimeType: row.mime_type,
            width: row.width,
            height: row.height,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            editState,
          });
        } catch (err) {
          console.error('Skipping corrupted photo row:', row.id, err);
        }
      }
      return photos;
    },

    async savePhoto(meta: StudioPhoto, originalBlob: Blob, thumbnailBlob: Blob): Promise<void> {
      await ensureMediaDirs();
      assertSafeStorageId(meta.id);
      await writeBlobFile(photoBlobPath(meta.id), originalBlob);
      await writeBlobFile(thumbBlobPath(meta.id), thumbnailBlob);
      const row: PhotoRow = {
        id: meta.id,
        name: meta.name,
        mime_type: meta.mimeType,
        width: meta.width,
        height: meta.height,
        created_at: meta.createdAt,
        updated_at: meta.updatedAt,
        edit_state_json: JSON.stringify(meta.editState),
      };
      await invoke('db_save_photo', { photo: row });
    },

    async updatePhotoEditState(id: string, editState: EditState, updatedAt: number): Promise<void> {
      await ensureMediaDirs();
      assertSafeStorageId(id);
      await invoke('db_update_photo_edit_state', {
        id,
        editStateJson: JSON.stringify(editState),
        updatedAt,
      });
    },

    async getPhotoBlob(id: string): Promise<Blob | undefined> {
      await ensureMediaDirs();
      return readBlobFile(photoBlobPath(id));
    },

    async getThumbnailBlob(id: string): Promise<Blob | undefined> {
      await ensureMediaDirs();
      return readBlobFile(thumbBlobPath(id));
    },

    async deletePhotos(ids: string[]): Promise<void> {
      if (ids.length === 0) return;
      await ensureMediaDirs();
      const safeIds = ids.map(assertSafeStorageId);
      await invoke('db_delete_photos', { ids: safeIds });
      for (const id of safeIds) {
        await removeBlobFile(photoBlobPath(id));
        await removeBlobFile(thumbBlobPath(id));
      }
    },

    async listStoredPresets(): Promise<PresetV1[]> {
      await ensureMediaDirs();
      const rows = await invoke<PresetRow[]>('db_list_presets');
      const presets: PresetV1[] = [];
      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.payload_json) as unknown;
          const fallbackSource =
            row.source === 'bundled' || row.source === 'ai_cached' || row.source === 'user_custom'
              ? row.source
              : 'user_custom';
          const clean = sanitizePreset(parsed, fallbackSource);
          if (clean) presets.push(clean);
        } catch (err) {
          console.error('Skipping corrupted preset row:', row.id, err);
        }
      }
      return presets;
    },

    async savePreset(preset: PresetV1): Promise<void> {
      await ensureMediaDirs();
      assertSafeStorageId(preset.id);
      const row: PresetRow = {
        id: preset.id,
        source: preset.source,
        payload_json: JSON.stringify(preset),
      };
      await invoke('db_save_preset', { preset: row });
    },

    async deletePreset(id: string): Promise<void> {
      await ensureMediaDirs();
      assertSafeStorageId(id);
      await invoke('db_delete_preset', { id });
    },
  };
}
