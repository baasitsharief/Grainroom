import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { PresetV1 } from '../types/preset';
import type { EditState, StudioPhoto } from '../types/studio';

const DB_NAME = 'grainroom_photo_editor';
const DB_VERSION = 1;

interface PhotoBlobRecord {
  id: string;
  blob: Blob;
}

interface ThumbnailRecord {
  id: string;
  blob: Blob;
}

interface GrainroomSchema extends DBSchema {
  photos: {
    key: string;
    value: StudioPhoto;
    indexes: { 'by-created': number };
  };
  photoBlobs: {
    key: string;
    value: PhotoBlobRecord;
  };
  thumbnails: {
    key: string;
    value: ThumbnailRecord;
  };
  presets: {
    key: string;
    value: PresetV1;
    indexes: { 'by-source': string };
  };
}

let dbPromise: Promise<IDBPDatabase<GrainroomSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<GrainroomSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<GrainroomSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('photos')) {
          const photoStore = db.createObjectStore('photos', { keyPath: 'id' });
          photoStore.createIndex('by-created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('photoBlobs')) {
          db.createObjectStore('photoBlobs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('thumbnails')) {
          db.createObjectStore('thumbnails', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('presets')) {
          const presetStore = db.createObjectStore('presets', { keyPath: 'id' });
          presetStore.createIndex('by-source', 'source');
        }
      },
    });
  }
  return dbPromise;
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    const already = await navigator.storage.persisted?.();
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function listPhotos(): Promise<StudioPhoto[]> {
  const db = await getDb();
  const all = await db.getAll('photos');
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function savePhoto(
  meta: StudioPhoto,
  originalBlob: Blob,
  thumbnailBlob: Blob
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['photos', 'photoBlobs', 'thumbnails'], 'readwrite');
  await Promise.all([
    tx.objectStore('photos').put(meta),
    tx.objectStore('photoBlobs').put({ id: meta.id, blob: originalBlob }),
    tx.objectStore('thumbnails').put({ id: meta.id, blob: thumbnailBlob }),
    tx.done,
  ]);
}

export async function updatePhotoEditState(
  id: string,
  editState: EditState,
  updatedAt: number = Date.now()
): Promise<void> {
  const db = await getDb();
  const existing = await db.get('photos', id);
  if (!existing) return;
  existing.editState = editState;
  existing.updatedAt = updatedAt;
  await db.put('photos', existing);
}

export async function getPhotoBlob(id: string): Promise<Blob | undefined> {
  const db = await getDb();
  const rec = await db.get('photoBlobs', id);
  return rec?.blob;
}

export async function getThumbnailBlob(id: string): Promise<Blob | undefined> {
  const db = await getDb();
  const rec = await db.get('thumbnails', id);
  return rec?.blob;
}

export async function deletePhotos(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  const tx = db.transaction(['photos', 'photoBlobs', 'thumbnails'], 'readwrite');
  const ops: Promise<unknown>[] = [];
  for (const id of ids) {
    ops.push(tx.objectStore('photos').delete(id));
    ops.push(tx.objectStore('photoBlobs').delete(id));
    ops.push(tx.objectStore('thumbnails').delete(id));
  }
  ops.push(tx.done);
  await Promise.all(ops);
}

export async function listStoredPresets(): Promise<PresetV1[]> {
  const db = await getDb();
  return db.getAll('presets');
}

export async function savePreset(preset: PresetV1): Promise<void> {
  const db = await getDb();
  await db.put('presets', preset);
}

export async function deletePreset(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('presets', id);
}
