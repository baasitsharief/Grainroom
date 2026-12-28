import { describe, expect, it } from 'vitest';
import {
  createStudioLibrary,
  hasPhotoEdits,
  type StudioMediaAdapter,
  type StudioStorageAdapter,
} from '../src/lib/studioLibrary';
import { PRESET_SCHEMA_VERSION, createDefaultParams, type PresetV1 } from '../src/types/preset';
import { createDefaultEditState, type StudioPhoto } from '../src/types/studio';

function createMemoryStorage(): StudioStorageAdapter & {
  photos: Map<string, StudioPhoto>;
  presets: Map<string, PresetV1>;
} {
  const photos = new Map<string, StudioPhoto>();
  const photoBlobs = new Map<string, Blob>();
  const thumbnails = new Map<string, Blob>();
  const presets = new Map<string, PresetV1>();

  return {
    photos,
    presets,
    async requestPersistentStorage() {
      return true;
    },
    async listPhotos() {
      return Array.from(photos.values()).sort((a, b) => b.createdAt - a.createdAt);
    },
    async savePhoto(meta, originalBlob, thumbnailBlob) {
      photos.set(meta.id, meta);
      photoBlobs.set(meta.id, originalBlob);
      thumbnails.set(meta.id, thumbnailBlob);
    },
    async updatePhotoEditState(id, editState, updatedAt) {
      const existing = photos.get(id);
      if (!existing) return;
      photos.set(id, { ...existing, editState, updatedAt });
    },
    async getPhotoBlob(id) {
      return photoBlobs.get(id);
    },
    async getThumbnailBlob(id) {
      return thumbnails.get(id);
    },
    async deletePhotos(ids) {
      for (const id of ids) {
        photos.delete(id);
        photoBlobs.delete(id);
        thumbnails.delete(id);
      }
    },
    async listStoredPresets() {
      return Array.from(presets.values());
    },
    async savePreset(preset) {
      presets.set(preset.id, preset);
    },
    async deletePreset(id) {
      presets.delete(id);
    },
  };
}

function createFakeMedia(): StudioMediaAdapter {
  return {
    isSupportedImageFile: (file) => file.type.startsWith('image/'),
    async decodeImage() {
      return {
        width: 1600,
        height: 1200,
        thumbnail: new Blob(['thumb'], { type: 'image/jpeg' }),
        close() {},
      };
    },
    exportPresets() {},
    async parsePresetBackup() {
      return [
        {
          version: PRESET_SCHEMA_VERSION,
          id: 'imported_look',
          name: 'Imported Look',
          tags: ['imported'],
          source: 'user_custom',
          params: createDefaultParams(),
        },
      ];
    },
  };
}

describe('studioLibrary', () => {
  it('detects real edits and ignores zeroed manual adjustments', () => {
    const clean = createDefaultEditState();
    expect(hasPhotoEdits(clean)).toBe(false);

    const zeroed = { ...clean, manualAdjustments: { exposure: 0 } };
    expect(hasPhotoEdits(zeroed)).toBe(false);

    const edited = { ...clean, manualAdjustments: { exposure: 0.4 } };
    expect(hasPhotoEdits(edited)).toBe(true);
  });

  it('supports import, copy/paste without geometry, delete, and preset backup restore', async () => {
    const storage = createMemoryStorage();
    const lib = createStudioLibrary(storage, createFakeMedia());

    const f1 = new File(['a'], 'one.jpg', { type: 'image/jpeg' });
    const f2 = new File(['b'], 'two.jpg', { type: 'image/jpeg' });
    const imported = await lib.importFiles([f1, f2]);
    expect(imported).toHaveLength(2);

    const source = imported[0];
    const target = imported[1];
    source.editState.activePresetId = 'portra_400';
    source.editState.manualAdjustments = { contrast: 0.3 };
    source.editState.geometry.rotation = 90;
    target.editState.geometry.rotation = 270;

    const copied = lib.copyEdits(source);
    const updated = await lib.pasteEdits([source, target], [target.id], copied, false);
    expect(updated).toHaveLength(1);
    expect(updated[0].editState.activePresetId).toBe('portra_400');
    expect(updated[0].editState.manualAdjustments.contrast).toBe(0.3);
    expect(updated[0].editState.geometry.rotation).toBe(270);

    const presets = await lib.importBackup(new File(['{}'], 'backup.json', { type: 'application/json' }));
    expect(presets.map((p) => p.id)).toContain('imported_look');

    await lib.deletePhotos([source.id]);
    const loaded = await lib.load();
    expect(loaded.photos.map((p) => p.id)).toEqual([target.id]);
  });
});
