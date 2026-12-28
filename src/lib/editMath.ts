import {
  HSL_CHANNELS,
  NUMERIC_PARAM_KEYS,
  PARAM_BOUNDS,
  PRESET_SCHEMA_VERSION,
  clamp,
  createDefaultParams,
  createZeroHsl,
  type HslChannel,
  type NumericParamKey,
  type PresetParamsV1,
  type PresetV1,
} from '../types/preset';
import type { CopiedEdits, EditState } from '../types/studio';

const EPS = 1e-4;

const NON_SCALED_KEYS = new Set<NumericParamKey>([
  'preset_strength',
  'grain_size',
  'glitch_seed',
  'split_tone_shadow_hue',
  'split_tone_highlight_hue',
]);

/**
 * Keys that represent additive deltas scaled by preset_strength.
 * Derived from NUMERIC_PARAM_KEYS so adding a new scalar param only requires updating preset.ts.
 */
const SCALED_KEYS: NumericParamKey[] = NUMERIC_PARAM_KEYS.filter(
  (key) => !NON_SCALED_KEYS.has(key)
);

/**
 * Computes effective WebGL shader params from the two-layer model:
 * effective = clamp(presetParams * presetStrength + manualAdjustments)
 */
export function computeEffectiveParams(
  editState: EditState,
  activePreset: PresetV1 | null
): PresetParamsV1 {
  const defaults = createDefaultParams();
  const strength = activePreset ? clamp(editState.preset_strength, 0, 1) : 0;
  const base = activePreset ? activePreset.params : defaults;
  const manual = editState.manualAdjustments;

  const out: PresetParamsV1 = {
    ...defaults,
    preset_strength: strength,
    lut_id: activePreset ? base.lut_id : 'none',
    hsl: createZeroHsl(),
  };

  for (const key of SCALED_KEYS) {
    const [min, max] = PARAM_BOUNDS[key];
    const presetVal = activePreset ? base[key] * strength : 0;
    const manualVal = (manual[key as keyof typeof manual] as number | undefined) ?? 0;
    out[key] = clamp(presetVal + manualVal, min, max);
  }

  // Non-additive keys: grain_size, glitch_seed, and split tone hues
  out.grain_size = clamp(
    manual.grain_size ?? (activePreset ? base.grain_size : defaults.grain_size),
    0,
    1
  );
  out.glitch_seed = clamp(
    manual.glitch_seed ?? (activePreset ? base.glitch_seed : defaults.glitch_seed),
    0,
    1
  );
  out.split_tone_shadow_hue = clamp(
    manual.split_tone_shadow_hue ??
      (activePreset ? base.split_tone_shadow_hue : defaults.split_tone_shadow_hue),
    0,
    1
  );
  out.split_tone_highlight_hue = clamp(
    manual.split_tone_highlight_hue ??
      (activePreset ? base.split_tone_highlight_hue : defaults.split_tone_highlight_hue),
    0,
    1
  );

  // 8-channel HSL blending
  for (const ch of HSL_CHANNELS) {
    const pTuple = activePreset ? base.hsl[ch] : [0, 0, 0];
    const mTuple = manual.hsl?.[ch] ?? [0, 0, 0];
    out.hsl[ch] = [
      clamp(pTuple[0] * strength + mTuple[0], -1, 1),
      clamp(pTuple[1] * strength + mTuple[1], -1, 1),
      clamp(pTuple[2] * strength + mTuple[2], -1, 1),
    ];
  }

  return out;
}

/**
 * Checks whether a given scalar manual adjustment key has a non-zero override.
 */
export function hasManualKey(
  editState: EditState,
  key: Exclude<NumericParamKey, 'preset_strength'>
): boolean {
  const val = editState.manualAdjustments[key];
  return typeof val === 'number' && Math.abs(val) > EPS;
}

export function hasManualHslChannel(editState: EditState, channel: HslChannel): boolean {
  const t = editState.manualAdjustments.hsl?.[channel];
  if (!t) return false;
  return Math.abs(t[0]) > EPS || Math.abs(t[1]) > EPS || Math.abs(t[2]) > EPS;
}

export function hasAnyManualHsl(editState: EditState): boolean {
  return HSL_CHANNELS.some((ch) => hasManualHslChannel(editState, ch));
}

export function hasAnyManualAdjustment(editState: EditState): boolean {
  for (const key of NUMERIC_PARAM_KEYS) {
    if (key === 'preset_strength') continue;
    if (hasManualKey(editState, key)) return true;
  }
  return hasAnyManualHsl(editState);
}

/**
 * Flattens/bakes the effective color/film look (without geometry or border)
 * into a reusable v1 Preset JSON Recipe.
 */
export function flattenToRecipe(
  editState: EditState,
  activePreset: PresetV1 | null,
  name: string,
  tags: string[] = []
): PresetV1 {
  const effective = computeEffectiveParams(editState, activePreset);
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const id = `recipe_${slug || 'custom'}_${Date.now().toString(36)}`;

  return {
    version: PRESET_SCHEMA_VERSION,
    id,
    name: name.trim() || 'Custom Recipe',
    tags: tags.length > 0 ? tags : ['custom', 'recipe'],
    source: 'user_custom',
    params: {
      ...effective,
      preset_strength: 1,
      lut_id: activePreset ? activePreset.params.lut_id : 'none',
    },
  };
}

/**
 * Extracts copyable color/film stack (plus border). Never includes geometry.
 */
export function extractCopyableEdits(editState: EditState): CopiedEdits {
  return structuredClone({
    activePresetId: editState.activePresetId,
    preset_strength: editState.preset_strength,
    manualAdjustments: editState.manualAdjustments,
    border: editState.border,
  });
}

/**
 * Applies copied edits onto a target photo's EditState.
 * Leaves target photo's geometry untouched.
 */
export function applyCopiedEdits(
  target: EditState,
  copied: CopiedEdits,
  includeBorder: boolean
): EditState {
  return {
    ...target,
    activePresetId: copied.activePresetId,
    preset_strength: copied.preset_strength,
    manualAdjustments: structuredClone(copied.manualAdjustments),
    border: includeBorder ? structuredClone(copied.border) : structuredClone(target.border),
    geometry: structuredClone(target.geometry),
  };
}
