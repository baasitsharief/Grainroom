import { describe, expect, it, vi } from 'vitest';
import {
  createStudioLibrary,
  formatImportFailureMessage,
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

  it('reports failed and skipped imports while still saving valid photos', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const storage = createMemoryStorage();
      const baseMedia = createFakeMedia();
      const media: StudioMediaAdapter = {
        ...baseMedia,
        async decodeImage(file) {
          if (file.name === 'bad.jpg') {
            throw new DOMException('Could not decode', 'NotReadableError');
          }
          return baseMedia.decodeImage(file);
        },
      };
      const lib = createStudioLibrary(storage, media);

      const good = new File(['ok'], 'good.jpg', { type: 'image/jpeg' });
      const bad = new File(['x'], 'bad.jpg', { type: 'image/jpeg' });
      const text = new File(['hi'], 'notes.txt', { type: 'text/plain' });

      const result = await lib.importFilesWithReport([bad, good, text]);
      expect(result.added.map((p) => p.name)).toEqual(['good.jpg']);
      expect(result.failed).toEqual([
        { name: 'bad.jpg', reason: 'NotReadableError: Could not decode' },
      ]);
      expect(result.skipped).toBe(1);
      expect(consoleSpy).toHaveBeenCalledTimes(1);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('reports storage save errors and closes decoded bitmaps', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const close = vi.fn();
      const storage = createMemoryStorage();
      storage.savePhoto = async () => {
        throw new Error('Disk full');
      };
      const media: StudioMediaAdapter = {
        ...createFakeMedia(),
        async decodeImage() {
          return {
            width: 800,
            height: 600,
            thumbnail: new Blob(['t'], { type: 'image/jpeg' }),
            close,
          };
        },
      };
      const lib = createStudioLibrary(storage, media);

      const result = await lib.importFilesWithReport([
        new File(['img'], 'shot.jpg', { type: 'image/jpeg' }),
      ]);
      expect(result.added).toHaveLength(0);
      expect(result.failed).toEqual([{ name: 'shot.jpg', reason: 'Error: Disk full' }]);
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('formats import failure messages for single, multiple, and unsupported files', () => {
    expect(formatImportFailureMessage([], 0)).toBe('');
    expect(
      formatImportFailureMessage([{ name: '36.jpg', reason: 'NotReadableError' }], 0)
    ).toBe('Could not import 36.jpg (NotReadableError). Please try again.');
    expect(
      formatImportFailureMessage(
        [
          { name: 'a.jpg', reason: 'EncodingError' },
          { name: 'b.jpg', reason: 'EncodingError' },
        ],
        0
      )
    ).toBe('Could not import 2 photos (EncodingError). Please try again.');
    expect(formatImportFailureMessage([], 1)).toBe(
      'Unsupported file format. Please choose a JPEG, PNG, or WebP photo.'
    );
    expect(formatImportFailureMessage([], 3)).toBe(
      '3 unsupported files skipped. Please choose JPEG, PNG, or WebP photos.'
    );
  });
});
