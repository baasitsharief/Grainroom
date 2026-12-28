import { describe, expect, it } from 'vitest';
import {
  commitPreview,
  createHistory,
  previewHistory,
  pushHistory,
  redoHistory,
  resetHistory,
  undoHistory,
} from '../src/lib/history';
import { createDefaultEditState } from '../src/types/studio';

describe('unified undo/redo history', () => {
  it('coalesces continuous slider previews into a single undo step', () => {
    let h = createHistory(createDefaultEditState());
    for (const v of [0.1, 0.2, 0.3, 0.4]) {
      const next = structuredClone(h.present);
      next.manualAdjustments.exposure = v;
      h = previewHistory(h, next);
    }
    expect(h.past.length).toBe(0);
    h = commitPreview(h);
    expect(h.past.length).toBe(1);
    expect(h.present.manualAdjustments.exposure).toBe(0.4);

    h = undoHistory(h);
    expect(h.present.manualAdjustments.exposure).toBeUndefined();
    h = redoHistory(h);
    expect(h.present.manualAdjustments.exposure).toBe(0.4);
  });

  it('makes Reset revert everything as a single undoable step', () => {
    let h = createHistory(createDefaultEditState());
    const modified = structuredClone(h.present);
    modified.activePresetId = 'portra_400';
    modified.geometry.rotation = 90;
    modified.border.width = 0.04;
    h = pushHistory(h, modified);

    h = resetHistory(h);
    expect(h.present.activePresetId).toBeNull();
    expect(h.present.geometry.rotation).toBe(0);
    expect(h.present.border.width).toBe(0);

    h = undoHistory(h);
    expect(h.present.activePresetId).toBe('portra_400');
    expect(h.present.geometry.rotation).toBe(90);
    expect(h.present.border.width).toBe(0.04);
  });
});
