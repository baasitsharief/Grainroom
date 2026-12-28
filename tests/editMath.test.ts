import { describe, expect, it } from 'vitest';
import {
  applyCopiedEdits,
  computeEffectiveParams,
  extractCopyableEdits,
  flattenToRecipe,
  hasManualHslChannel,
  hasManualKey,
} from '../src/lib/editMath';
import { createDefaultParams, type PresetV1 } from '../src/types/preset';
import { createDefaultEditState } from '../src/types/studio';

const SAMPLE_PRESET: PresetV1 = {
  version: 1,
  id: 'sample_film',
  name: 'Sample Film',
  tags: ['film'],
  source: 'bundled',
  params: {
    ...createDefaultParams(),
    exposure: 0.4,
    fade: 0.2,
    lut_id: 'portra_400_v2',
    hsl: {
      ...createDefaultParams().hsl,
      orange: [0.1, 0.2, 0],
    },
  },
};

describe('two-layer edit math', () => {
  it('scales preset layer by preset_strength while keeping manual adjustments separate', () => {
    const state = createDefaultEditState();
    state.activePresetId = SAMPLE_PRESET.id;
    state.preset_strength = 0.5;
    state.manualAdjustments = {
      exposure: 0.3,
      hsl: { orange: [0.05, 0, 0.1] },
    };

    const eff = computeEffectiveParams(state, SAMPLE_PRESET);
    expect(eff.exposure).toBeCloseTo(0.5); // 0.4 * 0.5 + 0.3
    expect(eff.fade).toBeCloseTo(0.1); // 0.2 * 0.5
    expect(eff.lut_id).toBe('portra_400_v2');
    expect(eff.hsl.orange[0]).toBeCloseTo(0.1); // 0.1 * 0.5 + 0.05
    expect(eff.hsl.orange[1]).toBeCloseTo(0.1); // 0.2 * 0.5 + 0
    expect(eff.hsl.orange[2]).toBeCloseTo(0.1); // 0 + 0.1
  });

  it('tracks manual indicator dots independently of active preset', () => {
    const state = createDefaultEditState();
    state.activePresetId = SAMPLE_PRESET.id;
    expect(hasManualKey(state, 'exposure')).toBe(false);
    expect(hasManualHslChannel(state, 'orange')).toBe(false);

    state.manualAdjustments.exposure = 0.2;
    state.manualAdjustments.hsl = { orange: [0, 0.1, 0] };
    expect(hasManualKey(state, 'exposure')).toBe(true);
    expect(hasManualHslChannel(state, 'orange')).toBe(true);
  });

  it('flattens effective color look into a reusable Recipe without geometry or border', () => {
    const state = createDefaultEditState();
    state.activePresetId = SAMPLE_PRESET.id;
    state.preset_strength = 0.5;
    state.manualAdjustments = { contrast: 0.15 };
    state.geometry.rotation = 90;
    state.border.width = 0.08;

    const recipe = flattenToRecipe(state, SAMPLE_PRESET, 'My Warm Look');
    expect(recipe.source).toBe('user_custom');
    expect(recipe.params.exposure).toBeCloseTo(0.2);
    expect(recipe.params.contrast).toBeCloseTo(0.15);
    expect('geometry' in recipe).toBe(false);
    expect('border' in recipe).toBe(false);
  });

  it('copies color stack and optional border without overwriting target geometry', () => {
    const src = createDefaultEditState();
    src.activePresetId = 'portra_400';
    src.preset_strength = 0.7;
    src.manualAdjustments.fade = 0.25;
    src.border = { width: 0.05, color: '#ffffff' };
    src.geometry.rotation = 90;

    const target = createDefaultEditState();
    target.geometry.rotation = 270;
    target.border = { width: 0, color: '#000000' };

    const copied = extractCopyableEdits(src);
    const pastedNoBorder = applyCopiedEdits(target, copied, false);
    expect(pastedNoBorder.activePresetId).toBe('portra_400');
    expect(pastedNoBorder.manualAdjustments.fade).toBe(0.25);
    expect(pastedNoBorder.geometry.rotation).toBe(270);
    expect(pastedNoBorder.border.width).toBe(0);

    const pastedWithBorder = applyCopiedEdits(target, copied, true);
    expect(pastedWithBorder.border.width).toBe(0.05);
    expect(pastedWithBorder.geometry.rotation).toBe(270);
  });

  it('scales glitch intensity with preset_strength while keeping glitch_seed non-additive', () => {
    const preset: PresetV1 = {
      ...SAMPLE_PRESET,
      params: {
        ...SAMPLE_PRESET.params,
        glitch: 0.6,
        glitch_seed: 0.73,
      },
    };
    const state = createDefaultEditState();
    state.activePresetId = preset.id;
    state.preset_strength = 0.5;

    const eff = computeEffectiveParams(state, preset);
    expect(eff.glitch).toBeCloseTo(0.3);
    expect(eff.glitch_seed).toBeCloseTo(0.73);

    state.manualAdjustments.glitch_seed = 0.25;
    const effOverridden = computeEffectiveParams(state, preset);
    expect(effOverridden.glitch_seed).toBeCloseTo(0.25);
  });
});
