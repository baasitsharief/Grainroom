import { createDefaultParams, type PresetParamsV1 } from '../types/preset';

export type EffectCategory = 'all' | 'glitch' | 'glow' | 'film';

export interface EffectPreset {
  id: string;
  name: string;
  category: Exclude<EffectCategory, 'all'>;
  params: PresetParamsV1;
}

function makeEffect(
  id: string,
  name: string,
  category: Exclude<EffectCategory, 'all'>,
  overrides: Partial<PresetParamsV1>
): EffectPreset {
  return {
    id,
    name,
    category,
    params: {
      ...createDefaultParams(),
      ...overrides,
    },
  };
}

export const EFFECT_PRESETS: EffectPreset[] = [
  // Glitch / CRT
  makeEffect('fx_vhs_94', 'VHS 94', 'glitch', {
    glitch: 0.42,
    glitch_seed: 0.42,
    rgb_split: 0.34,
    scanlines: 0.42,
    grain: 0.35,
    grain_size: 0.48,
    vignette: 0.28,
  }),
  makeEffect('fx_crt', 'CRT', 'glitch', {
    scanlines: 0.72,
    rgb_split: 0.18,
    bloom: 0.38,
    vignette: 0.42,
    grain: 0.2,
    grain_size: 0.3,
  }),
  makeEffect('fx_cyber', 'Cyber', 'glitch', {
    glitch: 0.56,
    glitch_seed: 0.73,
    rgb_split: 0.65,
    halation: 0.32,
    bloom: 0.26,
    vignette: 0.25,
  }),
  makeEffect('fx_anaglyph', 'Anaglyph', 'glitch', {
    rgb_split: 0.78,
    vignette: 0.2,
  }),
  makeEffect('fx_arcade', 'Arcade', 'glitch', {
    pixelate: 0.62,
    scanlines: 0.48,
    vignette: 0.25,
  }),
  makeEffect('fx_datamosh', 'Datamosh', 'glitch', {
    glitch: 0.78,
    glitch_seed: 0.28,
    pixelate: 0.36,
    rgb_split: 0.44,
    scanlines: 0.2,
  }),
  makeEffect('fx_tape_drift', 'Tape Drift', 'glitch', {
    glitch: 0.28,
    glitch_seed: 0.61,
    rgb_split: 0.28,
    scanlines: 0.34,
    grain: 0.3,
    grain_size: 0.52,
    vignette: 0.22,
  }),

  // Glow / Optics
  makeEffect('fx_soft_bloom', 'Soft Bloom', 'glow', {
    bloom: 0.58,
    vignette: 0.1,
  }),
  makeEffect('fx_dreamy_mist', 'Dreamy', 'glow', {
    bloom: 0.75,
    halation: 0.24,
    grain: 0.14,
    grain_size: 0.35,
  }),
  makeEffect('fx_cine_halation', 'Halation', 'glow', {
    halation: 0.68,
    bloom: 0.3,
    grain: 0.22,
    grain_size: 0.38,
    vignette: 0.2,
  }),
  makeEffect('fx_prism_fringe', 'Prism', 'glow', {
    chromatic_aberration: 0.78,
    bloom: 0.22,
    vignette: 0.18,
  }),

  // Film / Lens
  makeEffect('fx_35mm_grain', '35mm Grain', 'film', {
    grain: 0.52,
    grain_size: 0.38,
    vignette: 0.24,
  }),
  makeEffect('fx_heavy_grain', 'Heavy Grain', 'film', {
    grain: 0.85,
    grain_size: 0.62,
    vignette: 0.32,
  }),
  makeEffect('fx_vignette', 'Vignette', 'film', {
    vignette: 0.76,
    grain: 0.18,
    grain_size: 0.35,
  }),
  makeEffect('fx_disposable', 'Disposable', 'film', {
    grain: 0.58,
    grain_size: 0.48,
    chromatic_aberration: 0.48,
    halation: 0.34,
    vignette: 0.42,
  }),
];
