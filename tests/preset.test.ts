import { describe, expect, it } from 'vitest';
import { clampHsl, clampParams, isLutId, sanitizePreset } from '../src/types/preset';

describe('preset schema & clamping', () => {
  it('clamps out-of-range numeric parameters safely', () => {
    const out = clampParams({
      exposure: 99,
      contrast: -5,
      fade: 2.5,
      grain: -0.4,
      grain_size: 1.8,
      clarity: -2.2,
      sharpen: 4,
      split_tone_shadow_hue: 1.4,
      lut_id: 'unknown_lut' as 'none',
    });

    expect(out.exposure).toBe(2);
    expect(out.contrast).toBe(-1);
    expect(out.fade).toBe(1);
    expect(out.grain).toBe(0);
    expect(out.grain_size).toBe(1);
    expect(out.clarity).toBe(-1);
    expect(out.sharpen).toBe(1);
    expect(out.split_tone_shadow_hue).toBe(1);
    expect(out.lut_id).toBe('none');
  });

  it('clamps 8-channel HSL tuples to [-1, 1]', () => {
    const hsl = clampHsl({
      red: [2, -3, 0.5],
      aqua: [NaN, 0.2, -0.4],
    });
    expect(hsl.red).toEqual([1, -1, 0.5]);
    expect(hsl.aqua).toEqual([-1, 0.2, -0.4]);
    expect(hsl.magenta).toEqual([0, 0, 0]);
  });

  it('validates lut_id enum', () => {
    expect(isLutId('portra_400_v2')).toBe(true);
    expect(isLutId('hp5_bw')).toBe(true);
    expect(isLutId('not_real')).toBe(false);
  });

  it('sanitizes untrusted preset JSON', () => {
    const clean = sanitizePreset({
      id: 'My Look!',
      name: '  Warm Film  ',
      tags: ['Warm', '', 'Film'],
      params: { exposure: 3, lut_id: 'cinestill_800t' },
    });
    expect(clean).not.toBeNull();
    expect(clean?.version).toBe(1);
    expect(clean?.id).toBe('my_look_');
    expect(clean?.name).toBe('Warm Film');
    expect(clean?.tags).toEqual(['warm', 'film']);
    expect(clean?.params.exposure).toBe(2);
    expect(clean?.params.lut_id).toBe('cinestill_800t');
  });

  it('clamps new effect parameters and validates category & new LUTs', () => {
    const out = clampParams({
      vibrance: 3.2,
      dehaze: -2.4,
      bloom: 1.5,
      halation: -0.2,
      chromatic_aberration: 2.0,
      lut_id: 'classic_chrome',
    });

    expect(out.vibrance).toBe(1);
    expect(out.dehaze).toBe(-1);
    expect(out.bloom).toBe(1);
    expect(out.halation).toBe(0);
    expect(out.chromatic_aberration).toBe(1);
    expect(out.lut_id).toBe('classic_chrome');
    expect(isLutId('bleach_bypass')).toBe(true);
    expect(isLutId('acros_bw')).toBe(true);

    const withCat = sanitizePreset({
      id: 'cat_test',
      name: 'Cat Test',
      category: 'cinematic',
      tags: ['test'],
      params: {},
    });
    expect(withCat?.category).toBe('cinematic');

    const badCat = sanitizePreset({
      id: 'bad_cat',
      name: 'Bad Cat',
      category: 'not_a_category',
      tags: [],
      params: {},
    });
    expect(badCat?.category).toBeUndefined();
  });

  it('clamps glitch effect parameters and accepts glitch category', () => {
    const out = clampParams({
      rgb_split: 2.0,
      scanlines: -0.5,
      glitch: 1.4,
      glitch_seed: -1.0,
      pixelate: 3.0,
    });
    expect(out.rgb_split).toBe(1);
    expect(out.scanlines).toBe(0);
    expect(out.glitch).toBe(1);
    expect(out.glitch_seed).toBe(0);
    expect(out.pixelate).toBe(1);

    const glitchPreset = sanitizePreset({
      id: 'vhs_test',
      name: 'VHS Test',
      category: 'glitch',
      tags: ['vhs'],
      params: { glitch: 0.5, glitch_seed: 0.77 },
    });
    expect(glitchPreset?.category).toBe('glitch');
    expect(glitchPreset?.params.glitch_seed).toBe(0.77);
  });
});
