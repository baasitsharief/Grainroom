import type { PresetV1 } from '../types/preset';
import {
  createDefaultEditState,
  type CopiedEdits,
  type EditState,
  type StudioPhoto,
} from '../types/studio';
import * as idb from './db';
import { isTauriRuntime } from './secretStore';
import { createTauriStorageAdapter } from './tauriStorage';
import { applyCopiedEdits, extractCopyableEdits, hasAnyManualAdjustment } from './editMath';
import { exportPresetsToJson, parsePresetsFromJsonFile } from './backup';
import { createThumbnailBlob, decodeImageBitmap, isSupportedImageFile } from './imageUtils';

export interface StudioStorageAdapter {
  requestPersistentStorage(): Promise<boolean>;
  listPhotos(): Promise<StudioPhoto[]>;
  savePhoto(meta: StudioPhoto, originalBlob: Blob, thumbnailBlob: Blob): Promise<void>;
  updatePhotoEditState(id: string, editState: EditState, updatedAt: number): Promise<void>;
  getPhotoBlob(id: string): Promise<Blob | undefined>;
  getThumbnailBlob(id: string): Promise<Blob | undefined>;
  deletePhotos(ids: string[]): Promise<void>;
  listStoredPresets(): Promise<PresetV1[]>;
  savePreset(preset: PresetV1): Promise<void>;
  deletePreset(id: string): Promise<void>;
}

export interface StudioMediaAdapter {
  isSupportedImageFile(file: File): boolean;
  decodeImage(file: File): Promise<{ width: number; height: number; thumbnail: Blob; close(): void }>;
  exportPresets(presets: PresetV1[]): void;
  parsePresetBackup(file: File): Promise<PresetV1[]>;
}

function createDefaultMediaAdapter(): StudioMediaAdapter {
  return {
    isSupportedImageFile,
    async decodeImage(file: File) {
      const bitmap = await decodeImageBitmap(file);
      const thumbnail = await createThumbnailBlob(bitmap);
      return {
        width: bitmap.width,
        height: bitmap.height,
        thumbnail,
        close: () => bitmap.close(),
      };
    },
    exportPresets: exportPresetsToJson,
    parsePresetBackup: parsePresetsFromJsonFile,
  };
}

export function hasPhotoEdits(editState: EditState): boolean {
  return (
    editState.activePresetId !== null ||
    hasAnyManualAdjustment(editState) ||
    editState.border.width > 0.001
  );
}

export interface StudioLibrary {
  load(): Promise<{ photos: StudioPhoto[]; storedPresets: PresetV1[] }>;
  importFiles(files: File[]): Promise<StudioPhoto[]>;
  deletePhotos(ids: string[]): Promise<void>;
  updatePhotoEditState(id: string, editState: EditState): Promise<number>;
  copyEdits(photo: StudioPhoto): CopiedEdits;
  pasteEdits(
    photos: StudioPhoto[],
    ids: string[],
    copied: CopiedEdits,
    includeBorder: boolean
  ): Promise<StudioPhoto[]>;
  getPhotoBlob(id: string): Promise<Blob | undefined>;
  getThumbnailBlob(id: string): Promise<Blob | undefined>;
  savePreset(preset: PresetV1): Promise<void>;
  deletePreset(id: string): Promise<void>;
  exportBackup(presets: PresetV1[]): void;
  importBackup(file: File): Promise<PresetV1[]>;
}

export function createDefaultStorageAdapter(): StudioStorageAdapter {
  return isTauriRuntime() ? createTauriStorageAdapter() : idb;
}

export function createStudioLibrary(
  storage: StudioStorageAdapter = createDefaultStorageAdapter(),
  media: StudioMediaAdapter = createDefaultMediaAdapter()
): StudioLibrary {
  return {
    async load() {
      await storage.requestPersistentStorage();
      const [photos, storedPresets] = await Promise.all([
        storage.listPhotos(),
        storage.listStoredPresets(),
      ]);
      return { photos, storedPresets };
    },

    async importFiles(files: File[]) {
      const supported = files.filter((f) => media.isSupportedImageFile(f));
      if (supported.length === 0) return [];

      const added: StudioPhoto[] = [];
      for (const file of supported) {
        try {
          const decoded = await media.decodeImage(file);
          const now = Date.now();
          const rand =
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
              : Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) =>
                  b.toString(16).padStart(2, '0')
                ).join('');
          const meta: StudioPhoto = {
            id: `photo_${now}_${rand}`,
            name: file.name,
            mimeType: file.type || 'image/jpeg',
            width: decoded.width,
            height: decoded.height,
            createdAt: now,
            updatedAt: now,
            editState: createDefaultEditState(),
          };
          decoded.close();
          await storage.savePhoto(meta, file, decoded.thumbnail);
          added.push(meta);
        } catch (err) {
          console.error('Failed to import photo:', file.name, err);
        }
      }
      return added.reverse();
    },

    deletePhotos(ids: string[]) {
      return storage.deletePhotos(ids);
    },

    async updatePhotoEditState(id: string, editState: EditState) {
      const updatedAt = Date.now();
      await storage.updatePhotoEditState(id, editState, updatedAt);
      return updatedAt;
    },

    copyEdits(photo: StudioPhoto) {
      return extractCopyableEdits(photo.editState);
    },

    async pasteEdits(
      photos: StudioPhoto[],
      ids: string[],
      copied: CopiedEdits,
      includeBorder: boolean
    ) {
      const idSet = new Set(ids);
      const updated: StudioPhoto[] = [];
      for (const photo of photos) {
        if (!idSet.has(photo.id)) continue;
        const nextState = applyCopiedEdits(photo.editState, copied, includeBorder);
        const updatedAt = Date.now();
        await storage.updatePhotoEditState(photo.id, nextState, updatedAt);
        updated.push({ ...photo, editState: nextState, updatedAt });
      }
      return updated;
    },

    getPhotoBlob(id: string) {
      return storage.getPhotoBlob(id);
    },

    getThumbnailBlob(id: string) {
      return storage.getThumbnailBlob(id);
    },

    savePreset(preset: PresetV1) {
      return storage.savePreset(preset);
    },

    deletePreset(id: string) {
      return storage.deletePreset(id);
    },

    exportBackup(presets: PresetV1[]) {
      media.exportPresets(presets);
    },

    async importBackup(file: File) {
      const imported = await media.parsePresetBackup(file);
      for (const preset of imported) {
        await storage.savePreset(preset);
      }
      return storage.listStoredPresets();
    },
  };
}
