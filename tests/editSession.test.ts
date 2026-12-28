import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PRESET_STRENGTH, createEditSession } from '../src/lib/editSession';
import { PRESET_SCHEMA_VERSION, createDefaultParams, type PresetV1 } from '../src/types/preset';
import { createDefaultEditState, type EditState } from '../src/types/studio';

const samplePreset: PresetV1 = {
  version: PRESET_SCHEMA_VERSION,
  id: 'portra_400',
  name: 'Portra 400',
  tags: ['film'],
  source: 'bundled',
  params: { ...createDefaultParams(), contrast: 0.2, lut_id: 'portra_400_v2' },
};

const sampleRecipe: PresetV1 = {
  version: PRESET_SCHEMA_VERSION,
  id: 'recipe_warm',
  name: 'Warm Recipe',
  tags: ['recipe'],
  source: 'user_custom',
  params: { ...createDefaultParams(), temperature: 0.4 },
};

describe('editSession', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps manual adjustments when selecting a preset but clears them when applying a recipe', () => {
    const persist = vi.fn();
    const session = createEditSession({
      photoId: 'p1',
      initialEditState: createDefaultEditState(),
      presets: [samplePreset, sampleRecipe],
      persist,
    });

    session.setManual('exposure', 0.5);
    session.commit();
    session.selectPreset(samplePreset);
    expect(session.getSnapshot().editState.activePresetId).toBe('portra_400');
    expect(session.getSnapshot().editState.preset_strength).toBe(DEFAULT_PRESET_STRENGTH);
    expect(session.getSnapshot().editState.manualAdjustments.exposure).toBe(0.5);

    // Re-selecting the same preset preserves strength
    session.setPresetStrength(0.3);
    session.commit();
    session.selectPreset(samplePreset);
    expect(session.getSnapshot().editState.preset_strength).toBe(0.3);

    // Applying a recipe resets manual adjustments and strength
    session.applyRecipe(sampleRecipe);
    expect(session.getSnapshot().editState.activePresetId).toBe('recipe_warm');
    expect(session.getSnapshot().editState.preset_strength).toBe(DEFAULT_PRESET_STRENGTH);
    expect(session.getSnapshot().editState.manualAdjustments).toEqual({});
  });

  it('coalesces drag previews into one undo step', () => {
    const session = createEditSession({
      photoId: 'p1',
      initialEditState: createDefaultEditState(),
      presets: [samplePreset],
      persist: vi.fn(),
    });

    session.setManual('exposure', 0.2);
    session.setManual('exposure', 0.5);
    session.setManual('exposure', 0.8);
    session.commit();

    expect(session.getSnapshot().editState.manualAdjustments.exposure).toBe(0.8);
    expect(session.getSnapshot().canUndo).toBe(true);

    session.undo();
    expect(session.getSnapshot().editState.manualAdjustments.exposure).toBeUndefined();
    expect(session.getSnapshot().canUndo).toBe(false);
    expect(session.getSnapshot().canRedo).toBe(true);
  });

  it('flushes pending debounced writes immediately on flush()', async () => {
    vi.useFakeTimers();
    const saved: EditState[] = [];
    const session = createEditSession({
      photoId: 'p1',
      initialEditState: createDefaultEditState(),
      presets: [samplePreset],
      persist: (_id, state) => {
        saved.push(state);
      },
      debounceMs: 250,
    });

    session.setManual('exposure', 0.75);
    expect(saved).toHaveLength(0);

    await session.flush();
    expect(saved).toHaveLength(1);
    expect(saved[0].manualAdjustments.exposure).toBe(0.75);

    // Advancing past debounce should not double-write
    vi.advanceTimersByTime(500);
    expect(saved).toHaveLength(1);
  });
});
