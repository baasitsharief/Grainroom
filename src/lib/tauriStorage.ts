import Database from '@tauri-apps/plugin-sql';
import {
  BaseDirectory,
  exists,
  mkdir,
  readFile,
  remove,
  writeFile,
} from '@tauri-apps/plugin-fs';
import type { PresetV1 } from '../types/preset';
import type { EditState, StudioPhoto } from '../types/studio';
import type { StudioStorageAdapter } from './studioLibrary';

const SQLITE_DB_URL = 'sqlite:grainroom.db';
const PHOTOS_DIR = 'media/photos';
const THUMBS_DIR = 'media/thumbnails';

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

let dbPromise: Promise<Database> | null = null;
let dirsReady = false;

async function ensureMediaDirs(): Promise<void> {
  if (dirsReady) return;
  await mkdir(PHOTOS_DIR, { baseDir: BaseDirectory.AppData, recursive: true });
  await mkdir(THUMBS_DIR, { baseDir: BaseDirectory.AppData, recursive: true });
  dirsReady = true;
}

async function getSqliteDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = (async () => {
      await ensureMediaDirs();
      const db = await Database.load(SQLITE_DB_URL);
      await db.execute(`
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
      `);
      await db.execute(`
        CREATE TABLE IF NOT EXISTS presets (
          id TEXT PRIMARY KEY,
          source TEXT NOT NULL,
          payload_json TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

function photoBlobPath(id: string): string {
  return `${PHOTOS_DIR}/${id}.bin`;
}

function thumbBlobPath(id: string): string {
  return `${THUMBS_DIR}/${id}.bin`;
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
 * - Photo & thumbnail binary blobs in AppData (`media/photos`, `media/thumbnails`)
 * Completely outside browser/WebView cache so data survives restarts & cache clears.
 */
export function createTauriStorageAdapter(): StudioStorageAdapter {
  return {
    async requestPersistentStorage() {
      // OS AppData storage is persistent by default
      return true;
    },

    async listPhotos(): Promise<StudioPhoto[]> {
      const db = await getSqliteDb();
      const rows = await db.select<PhotoRow[]>(
        'SELECT id, name, mime_type, width, height, created_at, updated_at, edit_state_json FROM photos ORDER BY created_at DESC'
      );
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        mimeType: row.mime_type,
        width: row.width,
        height: row.height,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        editState: JSON.parse(row.edit_state_json) as EditState,
      }));
    },

    async savePhoto(meta: StudioPhoto, originalBlob: Blob, thumbnailBlob: Blob): Promise<void> {
      const db = await getSqliteDb();
      await writeBlobFile(photoBlobPath(meta.id), originalBlob);
      await writeBlobFile(thumbBlobPath(meta.id), thumbnailBlob);
      await db.execute(
        `INSERT OR REPLACE INTO photos (id, name, mime_type, width, height, created_at, updated_at, edit_state_json)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          meta.id,
          meta.name,
          meta.mimeType,
          meta.width,
          meta.height,
          meta.createdAt,
          meta.updatedAt,
          JSON.stringify(meta.editState),
        ]
      );
    },

    async updatePhotoEditState(id: string, editState: EditState, updatedAt: number): Promise<void> {
      const db = await getSqliteDb();
      await db.execute(
        'UPDATE photos SET edit_state_json = $1, updated_at = $2 WHERE id = $3',
        [JSON.stringify(editState), updatedAt, id]
      );
    },

    async getPhotoBlob(id: string): Promise<Blob | undefined> {
      await getSqliteDb();
      return readBlobFile(photoBlobPath(id));
    },

    async getThumbnailBlob(id: string): Promise<Blob | undefined> {
      await getSqliteDb();
      return readBlobFile(thumbBlobPath(id));
    },

    async deletePhotos(ids: string[]): Promise<void> {
      if (ids.length === 0) return;
      const db = await getSqliteDb();
      for (const id of ids) {
        await db.execute('DELETE FROM photos WHERE id = $1', [id]);
        await removeBlobFile(photoBlobPath(id));
        await removeBlobFile(thumbBlobPath(id));
      }
    },

    async listStoredPresets(): Promise<PresetV1[]> {
      const db = await getSqliteDb();
      const rows = await db.select<PresetRow[]>(
        'SELECT id, source, payload_json FROM presets'
      );
      return rows.map((row) => JSON.parse(row.payload_json) as PresetV1);
    },

    async savePreset(preset: PresetV1): Promise<void> {
      const db = await getSqliteDb();
      await db.execute(
        'INSERT OR REPLACE INTO presets (id, source, payload_json) VALUES ($1, $2, $3)',
        [preset.id, preset.source, JSON.stringify(preset)]
      );
    },

    async deletePreset(id: string): Promise<void> {
      const db = await getSqliteDb();
      await db.execute('DELETE FROM presets WHERE id = $1', [id]);
    },
  };
}
